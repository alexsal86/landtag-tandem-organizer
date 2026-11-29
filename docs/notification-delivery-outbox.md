# Zustell-Outbox für Push-Benachrichtigungen

Push wird nicht mehr beim Insert einer Meldung „abgeschickt und als gesendet
markiert“, sondern über eine persistente Outbox zugestellt. Der Status einer
Zustellung entsteht erst aus der Rückmeldung des Kanals.

## Warum

Der bisherige Weg hatte drei Schwächen:

1. `net.http_post` arbeitet asynchron. Der Trigger setzte `is_pushed` und
   `push_sent_at` trotzdem sofort – der Status behauptete eine Zustellung, die
   niemand bestätigt hatte.
2. Fehler blieben als `RAISE WARNING` im Postgres-Log. Es gab keine
   Wiederholung und keine Stelle, an der ein Fehlschlag sichtbar wurde.
3. Web- und Mobile-Push wurden getrennt angestoßen. Für Mobile fehlte die zweite
   Expo-Stufe (Receipt); ein angenommenes Ticket galt als Zustellung.

## Modell

`notification_deliveries` (eine Zeile je Meldung, Kanal und Zielgerät):

| Spalte | Bedeutung |
|---|---|
| `notification_id`, `tenant_id`, `user_id` | Bezug zur Meldung und zum Mandanten |
| `channel` | `web_push` oder `mobile_push` |
| `target_id` | `push_subscriptions.id` bzw. `mobile_push_tokens.id` |
| `status` | `pending`, `processing`, `sent`, `failed`, `skipped` |
| `attempts` | Anzahl der Beanspruchungen (max. 5) |
| `next_attempt_at` | frühester nächster Versuch (Backoff) |
| `provider_status`, `provider_message_id` | HTTP-Status bzw. Expo-Ticket-ID |
| `receipt_status`, `receipt_checked_at` | Mobile: `pending`, `ok`, `error` |

Eindeutig ist `(notification_id, channel, target_id)`; ein erneutes Einstellen
derselben Zustellung ist damit wirkungslos.

## Ablauf

1. `enqueue_notification_deliveries` (Trigger `notification_deliveries_enqueue`
   auf `notifications`) prüft wie bisher Typ, Einstellungen, Mandant,
   Zustellfrequenz und Ruhezeiten. Danach stellt er je aktivem Web-Abo und je
   aktivem Mobile-Gerät eine Zeile mit `status = 'pending'` ein. Er sendet
   nichts. Bei einer kritischen Meldung stößt er den Worker zusätzlich sofort an
   (siehe unten).
2. `dispatch_notification_deliveries()` läuft jede Minute über pg_cron. Der Lauf
   markiert gelesene, abgelaufene oder mehr als einen Tag alte Meldungen als
   `skipped` und stößt die Edge Function `dispatch-notification-deliveries` an.
3. Die Edge Function beansprucht fällige Zeilen mit
   `claim_notification_deliveries` (`FOR UPDATE SKIP LOCKED`, `attempts + 1`,
   `status = 'processing'`, neue `claim_token`) und ruft den Kanal auf:
   - `web_push` → `send-push-notification`
   - `mobile_push` → `dispatch-mobile-push`
   Die Versuchskennung reist mit (`claim_token`) und ist der einzige Schlüssel,
   mit dem der Kanal sein Ergebnis verbuchen kann.
4. Der Kanal verbucht das Ergebnis über `finish_notification_delivery(...,
   _claim_token)`; nur der laufende Versuch darf verbuchen:
   - bestätigt → `sent`, `sent_at`, `provider_status`; **erst jetzt** setzt die
     Funktion `notifications.is_pushed` und `push_sent_at`.
   - temporärer Fehler → `pending` mit Backoff.
   - endgültiger Fehler (410/404, `DeviceNotRegistered`) → `failed`; das Ziel
     wird deaktiviert.
   - kein Ziel mehr → `skipped`.
5. Antwortet der Kanal gar nicht (HTTP-Fehler, Timeout), verbucht der Worker
   `retry`. Bleibt eine Zeile in `processing` hängen, übernimmt sie der nächste
   Lauf nach zehn Minuten erneut (At-least-once).

## Sofortiger Anstoß kritischer Meldungen

Der Minutenriss des Cron ist für Fristen, Rückzüge und Alarme zu langsam. Diese
Meldungen werden deshalb direkt beim Einstellen angestoßen:

- Kritisch sind `task_decision_deadline_reminder` (Frist-Erinnerung),
  `task_decision_deadline_changed` (Frist geändert), `task_decision_withdrawn`
  (Rückzug) und `task_decision_trigger_alert` (Alarm) –
  `notification_delivery_is_urgent`. Es sind dieselben Typen, die auch von
  Ruhezeiten und Zustellfrequenz ausgenommen sind.
- Nach dem Einstellen prüft der Trigger `notification_dispatch_payload`: Es gibt
  nur dann ein Anstoß-Paket (`notification_id`, `limit`), wenn die Meldung
  kritisch ist **und** noch eine offene Zustellzeile hat. Leere oder bereits
  beanspruchte Meldungen lösen nichts aus.
- `request_notification_delivery_dispatch` queued den HTTP-Aufruf über `pg_net`
  und kehrt sofort zurück; ausgeliefert wird er nach dem Commit der
  einstellenden Transaktion. Die Transaktion wartet also nicht auf den Worker.
- `notification_deliveries.dispatch_requested_at` hält fest, wann der Anstoß
  angefordert wurde. Der Wert belegt keine Zustellung – das tut weiterhin nur
  `status`/`sent_at` nach der Kanalrückmeldung.
- Fehlt `pg_net`, fehlt die Vault-Konfiguration oder scheitert die Verbindung,
  bleibt es bei einer Warnung im Postgres-Log. Der Cron-Lauf holt die Zeile
  spätestens eine Minute später.

**Parallele Doppelzustellungen verhindert der Claim.** Beide Wege rufen
denselben Claim auf: `claim_notification_deliveries` setzt die Zeile unter
`FOR UPDATE SKIP LOCKED` auf `processing`. Ein paralleler oder wiederholter
Anstoß findet keine offene Zeile mehr (`notification_dispatch_payload` liefert
dann `NULL`) und schickt nichts. Läuft der Cron gleichzeitig, überspringt er die
bereits beanspruchten Zeilen.

**Eine garantierte Einmalzustellung gibt es trotzdem nicht.** Die Outbox
liefert *mindestens einmal*: Nimmt der Push-Dienst einen Push an und stürzt der
Worker ab, bevor er das Ergebnis verbucht, bleibt die Zeile `processing`, wird
nach Ablauf der Lease erneut beansprucht und derselbe Push geht ein zweites Mal
raus. Das lässt sich mit einem externen Kanal nicht ausschließen – der Dienst
kennt unsere Transaktion nicht. Ebenso kann ein Kanal mit mehreren Zielgeräten
je Gerät eine Zeile haben, die unabhängig zugestellt wird.

Was die Outbox stattdessen zusichert:

- je Versuch genau eine Kennung (`notification_deliveries.claim_token`),
- nur die Rückmeldung des **laufenden** Versuchs wird verbucht; ein verspäteter
  älterer Worker wird mit `false` abgewiesen und kann weder eine neuere
  Zustellung überschreiben noch eine bereits abgeschlossene erneut als
  „gesendet“ markieren,
- jede Beendigung (gesendet, wiederholt, fehlgeschlagen, übersprungen, durch die
  Bereinigung abgeschlossen) verbraucht die Kennung; ein zweiter Abschluss mit
  derselben Kennung ändert nichts.

Die Folge ist eine bewusste Abwägung: Im Zweifel eine doppelte Meldung statt
einer verlorenen. Für Fristen und Rückzüge ist das die richtige Richtung – und
der Grund, warum dieselbe Meldung auf dem Gerät erkennbar bleibt (gleiche
Meldungs-ID in `data`) statt als neue Meldung zu erscheinen.

Nicht kritische Meldungen (Kommentar, Erwähnung, Digest, Einladung,
Fach-Trigger) warten weiterhin auf den Minutenlauf; sie sind nicht
zeitkritisch, und ein Anstoß je Meldung würde bei Bündeln viele Aufrufe
erzeugen.

## Prioritäten

`notifications.priority` ist eine interne Skala (`low`, `medium`, `high`,
`urgent`) und **kein** Kanalwert. Beide Kanäle übersetzen sie über
`supabase/functions/_shared/pushPriority.ts`:

| Meldung | Expo (`priority`) | Web Push (`Urgency`) |
|---|---|---|
| `urgent` | `high` | `high` |
| `high` | `high` | `high` |
| `medium` | `default` | `normal` |
| `low` | `default` | `low` |
| unbekannt/leer | `default` | `normal` |

Expo kennt nur zwei Stufen; `default` ist dort gleichbedeutend mit `normal`.
Unbekannte Werte werden auf `medium` abgebildet statt durchgereicht, damit ein
Tippfehler keine Meldung verliert. Vorher gingen `medium` und `urgent`
unübersetzt an Expo, und der Web-Push setzte `Urgency` unabhängig von der
Meldung fest auf `normal` – eine Frist erreichte das Gerät damit wie eine
beiläufige Notiz.

## Retry und Backoff

- Höchstens fünf Versuche je Zustellung.
- Wartezeit nach einem Fehlversuch: `min(3600 s, 30 s · 2^attempts)`, also
  etwa 60 s, 120 s, 240 s, 480 s, 960 s.
- Nach dem fünften Fehlversuch bleibt die Zeile `failed` mit `last_error`
  stehen; sie wird nicht weiter versucht.

### Abgebrochener letzter Versuch

`claim_notification_deliveries` nimmt nur Zeilen mit `attempts < 5`. Bricht der
Worker genau im fünften Versuch ab (Crash, Timeout, Deployment), steht die Zeile
mit `attempts = 5` in `processing` – kein Claim greift sie mehr an, und ohne
Gegenmaßnahme bliebe die Meldung dauerhaft „in Zustellung“.

Deshalb beendet `fail_abandoned_notification_deliveries(_lease)` solche Zeilen
endgültig:

- betroffen sind ausschließlich `status = 'processing'` **und** `attempts >= 5`,
- erst nach Ablauf der Lease (Standard zehn Minuten, gerechnet ab
  `claimed_at`); ein noch laufender fünfter Versuch bleibt unangetastet,
- Ergebnis ist `failed` mit `failed_at`, geleertem `claimed_at` und dem
  Fehlertext „Worker hat den letzten Versuch nicht abgeschlossen“ (ein
  vorhandener Kanal-Fehler davor bleibt erhalten),
- Zeilen mit Restbudget (`attempts < 5`) fasst die Bereinigung nicht an; sie
  übernimmt nach Ablauf der Lease weiterhin der Claim mit Backoff,
- eine Lease unter einer Minute wird mit `22023` abgewiesen, damit niemand
  versehentlich laufende Versuche abschreibt.

Der Minutenlauf `dispatch_notification_deliveries()` ruft die Bereinigung vor
dem Zustellaufruf auf – auch dann, wenn `pg_net` oder die Vault-Konfiguration
fehlt. Eine hängende Zeile ist damit spätestens eine Minute nach Ablauf der
Lease abgeschlossen und erscheint in der Zustelllage als fehlgeschlagen.

### Versuchskennung im Ablauf

1. `claim_notification_deliveries` setzt `processing`, zählt `attempts` und
   würfelt `claim_token`; die Kennung geht mit der Zeile an den Worker.
2. Der Worker reicht sie im Aufruf an den Kanal weiter (`claim_token`).
3. Der Kanal verbucht sein Ergebnis mit `finish_notification_delivery(_delivery_id,
   _claim_token, …)`; die Kennung ist der zweite **Pflichtparameter**. Die
   Datenbank verbucht nur, wenn die Kennung zum laufenden Versuch gehört, die
   Zeile `processing` ist und die Kennung noch nicht verbraucht wurde. Sonst
   Rückgabe `false`, keine Änderung.
4. Absturz nach der Annahme: Nach zehn Minuten übernimmt ein neuer Lauf mit
   neuer Kennung. Meldet sich der alte Lauf später, wird er abgewiesen.

Ein Aufruf ohne Kennung ist nicht möglich – die Funktion hat an dieser Stelle
keinen Vorgabewert –, und eine ausdrücklich leere Kennung wird mit `22023`
abgewiesen. Damit kann kein Worker, der das Feld vergessen hat, ein Ergebnis
verbuchen; ein Kanal ohne Kennung antwortet mit `400`, die Zeile bleibt offen
und der nächste Lauf übernimmt sie.

## Mobile-Receipts

Expo bestätigt in zwei Stufen:

1. `push/send` liefert ein Ticket. `status = 'sent'`,
   `provider_message_id = <ticket id>`, `receipt_status = 'pending'`.
2. `check-mobile-push-receipts` läuft alle fünf Minuten, beansprucht offene
   Receipts (`claim_notification_delivery_receipts`) und fragt
   `push/getReceipts` ab. Ergebnis:
   - `ok` → `receipt_status = 'ok'`
   - noch nicht verfügbar → bleibt `pending`, nächste Abfrage nach fünf Minuten
   - Fehler → `receipt_status = 'error'`, Zustellung `failed`; bei
     `DeviceNotRegistered` wird das Gerät deaktiviert.

### Was der Worker als Ergebnis meldet

Die Antwort von `check-mobile-push-receipts` zählt nur, was die Datenbank
wirklich verbucht hat:

- `ok`, `failed` und `pending` erhöhen sich erst, wenn
  `finish_notification_delivery_receipt` `true` zurückgibt – also nach dem
  tatsächlichen Schreiben der Zeile,
- ein abgewiesenes Ergebnis (abgelöste Kennung, bereits abgeschlossene oder
  nicht mehr zugestellte Zeile, Fehler der RPC) zählt als `rejected` und in
  keiner Erfolgszahl,
- `claimed` bleibt die Zahl der beanspruchten Zeilen; weil jede Zeile in genau
  einen Zweig läuft, gilt `ok + failed + pending + rejected = claimed`.

Zuvor zählte der Worker, bevor die Verbuchung bestätigt war: Ein abgewiesener
Abruf erschien als Erfolg, und die Antwort meldete Verbuchungen, die es nicht
gab. Für die Überwachung ist `rejected` das Signal für einen überholten Abruf –
die Zeile selbst bleibt dabei unverändert und wird im nächsten Lauf erneut
abgefragt.

### Was ein Receipt belegt – und was nicht

Ein erfolgreiches Receipt belegt die **Übergabe an APNs bzw. FCM**. Es belegt
**nicht**, dass die Meldung auf dem Gerät angezeigt wurde: Betriebssystem und
Nutzer entscheiden darüber (Fokus-Modus, Stummschaltung, Energiesparmodus,
Zusammenfassung mehrerer Pushs, deaktivierte Mitteilungen der App). Die Outbox
formuliert deshalb bewusst „für das Gerät angenommen“ und nicht „zugestellt“.

Damit ist auch die Reichweite der Kennzahlen begrenzt: `receipt_status = 'ok'`
heißt „der Push-Dienst hat die Meldung angenommen“, nicht „die Person hat sie
gesehen“. Für „gesehen“ gibt es das Gelesen-Merkmal der Inbox – nicht den Push.

### Frist für nicht verfügbare Receipts

Ein Receipt, das innerhalb der Aufbewahrung von Expo nicht auftaucht, kommt
auch später nicht. Ohne Frist hätte `claim_notification_delivery_receipts` die
Zeile endlos alle fünf Minuten erneut angefragt und die Meldung wäre für immer
„unbestätigt“ geblieben.

Deshalb schließt `resolve_stale_notification_delivery_receipts(_max_age)`
solche Zeilen ab:

- betroffen sind Mobile-Zustellungen mit `status = 'sent'` und
  `receipt_status = 'pending'`, deren `sent_at` älter als die Frist ist
  (Standard: sechs Stunden – deutlich über der üblichen Verfügbarkeit),
- Ergebnis ist `receipt_status = 'unknown'` mit `receipt_checked_at`; die
  Zustellung bleibt `sent`, weil das Ticket angenommen war,
- die Zeile wird nicht weiter abgefragt,
- eine Frist unter einer Stunde wird mit `22023` abgewiesen.

Die Frist greift an zwei Stellen: `dispatch_notification_receipts` (Minutenriss,
auch ohne Vault-Konfiguration) und `claim_notification_delivery_receipts` selbst.
Damit kann keine Zeile weiterlaufen, auch wenn der Cron-Lauf ausfällt.

`unknown` ist ein regulärer Abschluss, kein Fehler: Die Zustelllage zählt solche
Zeilen nicht mehr als unbestätigt (sie sind abgeschlossen), und der Zustand ist
an `receipt_status` ablesbar. Wer die Grenze anders ziehen will, ruft
`resolve_stale_notification_delivery_receipts(interval '…')` mit eigener Frist
auf.

### Receipt-Kennung

Der Receipt-Abruf ist ein eigener Versuch und bekommt deshalb eine eigene
Kennung – wie die Zustellung selbst:

1. `claim_notification_delivery_receipts` setzt `receipt_claim_token` (neue UUID
   je Abruf) und gibt sie an den Worker zurück.
2. `check-mobile-push-receipts` reicht sie als `_receipt_token` an
   `finish_notification_delivery_receipt`.
3. Verbucht wird nur, wenn die Kennung zum laufenden Abruf gehört **und** die
   Zeile offen ist (`status = 'sent'`, `receipt_status = 'pending'`). Sonst
   Rückgabe `false` und keine Änderung.

Damit kann ein verspäteter Abruf nicht mehr

- eine als `unknown` abgeschlossene Zustellung wieder auf `ok` setzen,
- einen `error` samt `status = 'failed'` auf eine bereits bestätigte Zeile
  schreiben,
- ein verbuchtes Ergebnis überschreiben,
- ein Gerät deaktivieren: Die Deaktivierung hängt am erfolgreichen Verbuchen,
  nicht am abgewiesenen Ergebnis.

Jede Verbuchung – auch „noch kein Receipt“ – verbraucht die Kennung; der nächste
Abruf bekommt eine neue. `resolve_stale_notification_delivery_receipts` leert sie
mit, sodass ein überfälliger Abruf die Zeile danach nicht mehr verändern kann.
Auch hier ist die Kennung Pflicht: `finish_notification_delivery_receipt(_delivery_id,
_receipt_token, …)`; eine fehlende Kennung wird mit `22023` abgewiesen.

## Vertraulichkeit auf dem Sperrbildschirm

Eine Push-Meldung erscheint auf dem Sperrbildschirm, bevor sich jemand angemeldet
hat. Titel und Text einer Entscheidungs-, Personal- oder Terminmeldung sind dort
für jeden lesbar, der das Gerät in die Hand bekommt. Deshalb gilt **standardmäßig**
ein datensparsamer Modus: Der Sperrbildschirm zeigt nur „Neue Benachrichtigung“
und den Hinweis „Details in der App – bitte nach der Anmeldung öffnen.“

`user_notification_privacy` hält je **Person** einen Modus (nicht je Büro – der
Schutz gilt am Gerät):

| Modus | Sperrbildschirm |
| --- | --- |
| `generic` (Standard, auch ohne Zeile) | neutraler Titel und Hinweis, kein Inhalt |
| `hidden` | nur neutraler Titel, kein Text |
| `full` | Titel und Text wie in der App |

Durchgesetzt wird das an der Übergabe an die Kanäle: `claim_notification_deliveries`
liefert Titel und Text bereits über `notification_push_text`, Web-Push und Expo
senden unverändert, was sie bekommen. Die Maskierung ändert nur diese beiden
Textspalten: Auswahl, Lease, Versuchszähler, Berechtigungsprüfung und die
Claim-Kennung bleiben wie in `20261128301000_notification_delivery_claim_token` –
jeder Beanspruchung würfelt weiterhin `claim_token`, und die Rückgabe enthält ihn.
Sonst könnte kein Worker sein Ergebnis verbuchen, weil
`finish_notification_delivery` die Kennung als zweiten Pflichtparameter verlangt. Die Meldung selbst (`notifications`), die
Inbox und der E-Mail-Versand bleiben vollständig – der Modus betrifft nur die
Anzeige außerhalb der angemeldeten Sitzung.

Gesetzt wird er ausschließlich über `set_notification_privacy_mode(_mode)`; die
Funktion schreibt immer die angemeldete Person und weist unbekannte Werte mit
`22023` ab. In den Benachrichtigungseinstellungen steht dafür die Karte
„Sperrbildschirm und Vertraulichkeit“.

Nicht abgedeckt: Inhalte in `data` (etwa IDs) und der Absendertext – sie
tauchen auf dem Sperrbildschirm nicht auf. Wer den vollen Text will, wählt `full`
bewusst.

## Ruhezeiten und Nachholen

Ruhezeiten, persönliche Push-Einstellung und die begründeten Ausnahmen regelt
seit `20261128305300_notification_delivery_policy.sql` eine zentrale Richtlinie
für **alle** Fachbereiche – nicht mehr nur für `task_decision_%`. Details:
[notification-delivery-policy.md](notification-delivery-policy.md).

Sie gilt beim Einstellen **und** vor jedem Versuch (siehe unten): Fällt eine
Zustellung in eine Ruhezeit, wartet sie bis zu deren Ende.
`dispatch_deferred_notification_pushes()` setzt nach Ende der Ruhezeit für jeden
zurückgestellten Typ nur noch die Zustellzeilen; den Versand übernimmt die
Outbox. `dispatch_deferred_decision_pushes()` bleibt als Weiterleitung erhalten.
Die Spalten `push_deferred_until` und `push_catchup_sent_at` behalten ihre
Bedeutung („wann wurde der Nachhol-Lauf verbucht“), `is_pushed` heißt jetzt aber
ausschließlich „mindestens ein Kanal hat bestätigt“.

Kritisch – und damit von der Ruhezeit ausgenommen – sind ausschließlich
`task_decision_deadline_reminder`, `task_decision_deadline_changed`,
`task_decision_withdrawn` und `task_decision_trigger_alert`
(`notification_delivery_type_is_critical`). Die Liste ist die einzige Stelle für
Ausnahmen.

## Erneute Prüfung vor jedem Versuch

Zwischen dem Einstellen und einem Versuch Minuten oder Stunden später kann sich
vieles geändert haben: Jemand verlässt das Büro, schaltet Push für einen
Meldungstyp ab, verschiebt seine Ruhezeiten, meldet sein Gerät ab, liest die
Meldung in der Inbox, oder die Entscheidung dahinter ist zurückgezogen. Im
parlamentarischen Alltag mit Personalwechsel und Rücknahmen ist das kein
Randfall, sondern der Regelfall – und ein Datenschutzthema: Eine Meldung darf
niemanden mehr erreichen, der sie nicht mehr bekommen soll.

Deshalb beantwortet `notification_delivery_verdict(delivery_id, at)` für eine
Zustellzeile jederzeit drei mögliche Antworten – `send`, `skip`, `defer` – mit
Begründung und, bei `defer`, dem Zeitpunkt des Weiterversands:

| Prüfung | Ergebnis |
|---|---|
| Meldung existiert nicht mehr, ist gelesen oder abgelaufen | `skip` |
| Empfänger ist kein aktives Büromitglied mehr | `skip` |
| Web-Abo oder Mobilgerät ist nicht mehr aktiv | `skip` |
| `push_enabled` oder `is_enabled` des Meldungstyps ist aus | `skip` |
| Entscheidung existiert nicht mehr oder ist archiviert (zurückgezogen/abgeschlossen) – außer bei den Meldungen, die genau das ankündigen (`task_decision_withdrawn`, `task_decision_completed`) | `skip` |
| Ruhezeit aktiv und Einzelmeldung derzeit nicht vorgesehen | `defer` bis zum Ende der Ruhezeit |
| Zustellfrequenz `off`/`digest` ohne Ruhezeit | `skip` (der Digest übernimmt) |
| sonst | `send` |

Die Prüfung nutzt dieselben Funktionen wie das Einstellen
(`decision_push_allowed`, `decision_quiet_hours_active`,
`decision_quiet_hours_end_at`, `is_tenant_member`) – nur mit dem heutigen Stand
und den heutigen Einstellungen. Kritische Typen bleiben wie bisher von den
Ruhezeiten ausgenommen.

`settle_notification_deliveries(at, limit)` wendet das Urteil an:

- `skip` → `status = 'skipped'`, `claimed_at` leer, Begründung in `last_error`,
  kein weiterer Versuch; der Versuchszähler bleibt unverändert,
- `defer` → bleibt `pending`, `next_attempt_at` ist das Ende der Ruhezeit
  (mindestens eine Minute in der Zukunft),
- `send` → Zeile bleibt unangetastet.

Betrachtet werden nur Zeilen, die als Nächstes an der Reihe sind: fällige
`pending`-Zeilen und verwaiste `processing`-Zeilen mit abgelaufener Lease. Ein
gerade laufender Versuch wird nie mitten im Sendevorgang abgeschrieben.

Angestoßen wird die Prüfung an zwei Stellen:

1. `claim_notification_deliveries` räumt vor jedem Anspruch auf. Damit gilt die
   Prüfung für **jeden** Versuch, auch für den fünften.
2. `dispatch_notification_deliveries` (Minutenriss) prüft ebenfalls – also auch
   dann, wenn der Worker nicht erreichbar ist. Ein Büroaustritt wirkt damit
   spätestens eine Minute später, unabhängig von `pg_net`.

Eine Zustellung, die wegen fehlender Berechtigung übersprungen wurde, bleibt als
`skipped` mit Begründung sichtbar – sie verschwindet nicht spurlos, zählt aber
nicht als Fehlschlag in der Zustelllage.

## Betrieb

- Cron: `dispatch-notification-deliveries` (jede Minute, prüft die
  Zustellberechtigung neu und schließt abgebrochene Zustellungen ab) und
  `check-mobile-push-receipts` (alle fünf Minuten). Beide Funktionen brauchen
  `pg_cron`, `pg_net` und die Vault-Einträge `supabase_url`/`project_url` sowie
  `service_role_key`. Fehlt die Konfiguration, bleibt die Zeile `pending` und
  der nächste Lauf holt sie.
- Secrets der Kanäle: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`,
  `VAPID_SUBJECT` für Web-Push; Expo benötigt kein Secret, aber gültige
  Projekt-IDs im Client.
- Die Outbox ist service-role-only (`REVOKE ALL` für `anon`/`authenticated`);
  Clients lesen oder schreiben sie nicht.
- Beobachtung: `notification_deliveries` nach `status`, `attempts`,
  `dispatch_requested_at` und `last_error` filtern. Die bisherige Kennzahl „Push“ in
  `notification_metrics` zählt nur noch bestätigte Zustellungen
  (`is_pushed`/`push_sent_at`).
- Zustelllage je Büro: `notification_delivery_health` (siehe unten).

## Monitoring: Kennzahlen-Sicht und Puls-Kachel

Die Outbox selbst bleibt service-role-only. Damit Betrieb und Administration
trotzdem sehen, ob Zustellungen hängen, gibt es die Sicht
`notification_delivery_health`. Sie hat **eine Zeile je Mandant** und filtert
über `is_tenant_member(auth.uid(), tenant_id)`; die Tabellenrechte der Outbox
bleiben unverändert.

| Spalte | Bedeutung |
|---|---|
| `open_count` | Zustellungen mit `status = 'pending'` (noch nicht beansprucht) |
| `processing_count` | vom Worker beansprucht (`processing`), Rückmeldung steht aus |
| `failed_count` | endgültig fehlgeschlagen (5 Versuche, 4xx oder Receipt-Fehler) |
| `oldest_open_at`, `oldest_open_age_seconds` | Zeitpunkt und Alter der ältesten offenen Zustellung |
| `urgent_unconfirmed_count` | kritische Meldungen ohne Bestätigung: `pending`/`processing`/`failed` und Mobile-Zustellungen, deren Receipt noch fehlt (`unknown` zählt nicht – abgeschlossen) |
| `urgent_unconfirmed_since` | Zeitpunkt der ältesten davon – Grundlage der Warnung |
| `email_open_count` | Entscheidungs-E-Mails mit `status = 'pending'` oder `'processing'` |
| `email_failed_count` | endgültig fehlgeschlagene Entscheidungs-E-Mails (3 Versuche) |
| `email_oldest_open_at`, `email_oldest_open_age_seconds` | Zeitpunkt und Alter der ältesten offenen E-Mail-Zeile |

E-Mail-Zeilen kommen aus `decision_notification_email_dispatches`; „überfällig“
ist keine eigene Spalte, sondern die Bewertung im Puls (siehe unten). Ein
Mandant mit E-Mail-Zeilen, aber ohne Push-Zustellungen, erscheint jetzt ebenfalls
– vorher fehlte seine Zeile ganz. Mandanten ohne Zustellungen in beiden Kanälen
erscheinen nicht; die Oberfläche liest das als Nullen, nicht als unbekannte
Lage. Wer die Sicht als Dienstrolle oder direkt
in der Datenbank abfragt, erhält keine Zeilen (`auth.uid()` fehlt) und liest
stattdessen `notification_deliveries`.

### Kachel im System-Puls

`SystemPulse.tsx` zeigt unter den fehlgeschlagenen Selbsttests die Kachel
„Zustell-Outbox (Push und E-Mail)“ mit Offen, In Zustellung, Fehlgeschlagen,
Älteste offene, E-Mail offen und E-Mail fehlgeschlagen. Die Bewertung kommt aus
`src/features/notifications/deliveryHealth.ts` (reine Funktion, dieselbe im
Selbsttest) und benutzt für beide Kanäle dieselben Schwellen:

| Lage | Ampel | Text |
|---|---|---|
| `failed_count > 0` | rot | „N Zustellungen sind endgültig fehlgeschlagen“ |
| `email_failed_count > 0` | rot | „N E-Mail-Zustellungen sind endgültig fehlgeschlagen“ |
| kritische Meldung ohne Bestätigung, älter als 5 Minuten | rot | „… ist seit X ohne Bestätigung“ |
| dieselbe Meldung jünger als 5 Minuten | gelb | „… wird seit X zugestellt“ |
| offene Zustellung älter als 15 Minuten | gelb | „Älteste offene Zustellung ist X alt“ |
| offene E-Mail älter als 15 Minuten | gelb | „Älteste offene E-Mail-Zustellung ist X alt“ |
| sonst | grün | keine Warnung |

Fehlgeschlagene E-Mails zählen sofort rot, weil die Zeile nach drei Versuchen
nicht mehr angefasst wird – sie ist so endgültig wie eine fehlgeschlagene
Push-Zustellung. Ein unbekanntes Alter einer unbestätigten kritischen Meldung gilt bewusst als
rot: Eine fehlende Zeitangabe ist keine Entwarnung. Die Kulanzzeit von fünf
Minuten deckt Anstoß, Worker-Lauf und Kanalrückmeldung ab; die 15 Minuten für
offene Zustellungen liegen deutlich über dem Minutenriss des Cron und über dem
ersten Backoff.

Die Warnung ist eine **Anzeige**: Sie erscheint im System-Puls und versendet
selbst keine Meldung an einen Administrator. Wer zusätzlich einen Alarm will,
braucht dafür einen eigenen Kanal (z. B. eine kritische Meldung an die
Administration), nicht diese Sicht.

## Prüfung

`notification_delivery_outbox_selftest(p_tenant)` prüft in einer
zurückgerollten Transaktion:

- je Kanal und Zielgerät entsteht eine Zeile, `notifications.is_pushed` bleibt
  vor der Bestätigung falsch,
- Beanspruchen setzt `processing` und zählt den Versuch,
- bestätigter Versand setzt `sent` und erst dann `is_pushed`,
- Mobile bleibt nach dem Ticket `receipt_status = 'pending'`,
- ein Receipt-Fehler beendet die Zustellung und deaktiviert das Gerät,
- ein Fehlversuch wartet (Backoff) und wird vorher nicht erneut beansprucht,
- nach fünf Versuchen bleibt `failed`,
- gelesene Meldungen werden übersprungen,
- die vier kritischen Typen werden erkannt, andere nicht,
- eine kritische Meldung wird beim Einstellen verbucht (`dispatch_requested_at`)
  und hat ein Anstoß-Paket; eine nicht kritische nicht,
- ein zweiter Anspruch auf dieselbe kritische Zustellung liefert keine Zeile
  mehr (keine Doppelzustellung), solange sie in `processing` steht.

Der Szenario-Schritt heißt `delivery-outbox` im Szenario `notification-inbox`.
Nicht geprüft: echter Web-Push, echter Expo-Versand, echter Receipt-Abruf, der
Cron-Lauf und der HTTP-Aufruf des Sofort-Anstoßes. Der Selbsttest prüft die
Entscheidung (kritischer Typ, offene Zeile, einmaliger Anspruch) und rollt die
Transaktion zurück; ein echter Aufruf an den Worker entsteht dabei nicht.

### Kennzahlen-Sicht

`notification_delivery_health_selftest(p_tenant)` prüft die Sicht in einer
zurückgerollten Transaktion und arbeitet mit Differenzen zum Ausgangsstand,
damit echte Zustellungen des Mandanten die Erwartung nicht verschieben:

- die Sicht zeigt genau eine Zeile – den eigenen Mandanten –, obwohl zuvor
  fremde Mandanten ausgefiltert werden,
- eine offene Zeile erhöht `open_count`, das Alter der ältesten offenen
  Zustellung ist messbar (zehn Minuten zurückdatiert),
- Beanspruchen erhöht `processing_count`, die Zeile bleibt aber unbestätigt
  (`urgent_unconfirmed_count` unverändert),
- ein endgültiger Fehler erhöht `failed_count` und verlässt `open_count`,
- eine kritische Meldung zählt als unbestätigt und nennt ihren Zeitpunkt.

Das Szenario `notification-inbox` prüft zusätzlich zwei Schritte:
`delivery-health-rules` (Logik: Schwellen und Warntexte ohne Datenbank) und
`delivery-health` (die Sicht ist für den Client lesbar, liefert nur den eigenen
Mandanten und plausible Zahlen, und die RPC-Prüfung besteht).

### Bereinigung hängender Zustellungen

`notification_delivery_cleanup_selftest(p_tenant)` stellt den Abbruch im
fünften Versuch nach und prüft in einer zurückgerollten Transaktion:

- nach fünf Beanspruchungen ohne Verbuchung steht die Zeile in `processing`
  mit `attempts = 5`,
- eine junge Lease lässt sie stehen (der Worker könnte noch laufen),
- nach abgelaufener Lease wird sie `failed`, `claimed_at` ist leer und der
  Abbruch steht in `last_error`,
- ein weiterer Claim liefert für sie keine Zeile mehr,
- eine Zeile mit `attempts = 1` bleibt `processing` und wird beim nächsten
  Claim mit `attempts = 2` übernommen.

Der Szenario-Schritt heißt `delivery-cleanup`. Nicht geprüft: ein echter
Worker-Absturz und ein echter Cron-Lauf; der Test bildet nur deren Zeitverhalten
ab.

### Erneute Zustellberechtigung

`notification_delivery_permission_selftest(p_tenant)` stellt die vier
Alltagsfälle nach und prüft in einer zurückgerollten Transaktion:

- im berechtigten Zustand lautet das Urteil `send`,
- abgeschaltetes Push (`push_enabled = false`) → `skip` mit Push-Begründung,
- abgemeldetes Web-Abo → `skip`,
- inzwischen gelesene Meldung → `skip`,
- ausgetretenes Mitglied → `skip` mit Mitgliedschaftsbegründung, nach der
  Rückkehr wieder `send`,
- zurückgezogene (archivierte) Entscheidung → `skip`, die Meldung über den
  Rückzug selbst bleibt `send`,
- nachträglich verschobene Ruhezeiten → `defer` mit einem Ende in der Zukunft,
- die Bereinigung verbucht den Austritt als `skipped` mit Begründung, lässt die
  berechtigte Zeile `pending` und die Ruhezeit-Zeile wartend,
- der Anspruch nimmt die übersprungene Zeile nicht mehr mit, die berechtigte
  schon.

Der Szenario-Schritt heißt `delivery-permission`. Nicht geprüft: ein echter
Push-Versand und die Bedienung der Einstellungen in der Oberfläche – der Test
erzeugt Austritt, Ruhezeitverschiebung und Rückzug direkt in der Datenbank.

### Versuchskennung

`notification_delivery_claim_token_selftest(p_tenant)` stellt den Absturz nach
der Annahme nach und prüft in einer zurückgerollten Transaktion:

- der Claim liefert eine Kennung,
- nach Ablauf der Lease vergibt der nächste Claim eine andere Kennung,
- die verspätete Rückmeldung des ersten Laufs wird abgewiesen (`false`) und
  lässt die Zeile `processing` mit der Kennung des zweiten Laufs,
- die Kennung des laufenden Versuchs verbucht `sent`,
- ein zweiter Abschluss mit derselben Kennung wird abgewiesen und ändert den
  Status nicht mehr,
- eine Wiederholung (`retry`) gibt die Kennung frei,
- ein abgebrochener fünfter Versuch verliert seine Kennung, wenn die
  Bereinigung ihn abschließt,
- eine übersprungene Zustellung (Meldung inzwischen gelesen) verliert ihre
  Kennung ebenfalls.

Der Szenario-Schritt heißt `delivery-claim-token`. Nicht geprüft: ein echter
Push, der doppelt beim Dienst ankommt – der Test belegt nur, dass die zweite
Rückmeldung nichts mehr ändert, nicht dass der Kanal sie nicht erneut sendet.

### Receipt-Frist

`notification_delivery_receipt_resolution_selftest(p_tenant)` prüft in einer
zurückgerollten Transaktion:

- eine Mobile-Zustellung mit überfälligem Receipt (sieben Stunden) wird
  `unknown` und behält `receipt_status`-Zeitstempel sowie `status = 'sent'`,
- eine frische Zustellung (zwei Minuten) bleibt `pending`,
- eine bereits bestätigte bleibt `ok`,
- der Receipt-Abruf nimmt die abgeschlossene Zeile nicht mehr mit, die frische
  schon,
- eine Frist unter einer Stunde wird mit `22023` abgewiesen.

Der Szenario-Schritt heißt `delivery-receipts`. Nicht geprüft: ein echter
`push/getReceipts`-Aufruf und die tatsächliche Anzeige auf einem Gerät – der
Test belegt nur die Verbuchung der Frist.

### Receipt-Kennung

`notification_delivery_receipt_token_selftest(p_tenant)` prüft in einer
zurückgerollten Transaktion:

- der Receipt-Abruf liefert eine Kennung, und diese verbucht `ok`,
- ein zweiter Abschluss mit derselben Kennung ändert nichts mehr,
- nach einem neuen Abruf wird die alte Kennung abgewiesen, die neue verbucht,
- ein spätes `ok` nach der Frist lässt `unknown` und `status = 'sent'`
  unverändert,
- ein spätes `error` mit `DeviceNotRegistered` kippt ein bestätigtes Receipt
  nicht und lässt das Gerät aktiv,
- „noch kein Receipt“ gilt als verbucht und gibt die Kennung frei,
- das Abschließen als `unknown` leert die Kennung.

Der Szenario-Schritt heißt `delivery-receipt-token`. Nicht geprüft: ein echter
`push/getReceipts`-Aufruf; der Test bildet nur die Verbuchung ab. Die Zählung im
Worker selbst (`ok`/`failed`/`pending`/`rejected`) hat keinen eigenen Test – sie
setzt auf der geprüften Rückgabe von `finish_notification_delivery_receipt` auf.

Nicht geprüft: ein zweiter echter Mandant mit eigenen Zustellungen (die
Mandantentrennung belegt die Zeilenzahl der Sicht), echte Push-Zustellungen im
Bestand und die Darstellung der Kachel im Browser – die Kachel ist nur durch
Unit- und Komponententests mit gemockter Sicht abgedeckt.

### Vertraulichkeitsmodus

`notification_privacy_mode_selftest(p_tenant)` prüft in einer zurückgerollten
Transaktion an derselben Übergabe, an der die Kanäle ihre Texte bekommen:

- ohne gespeicherte Wahl ist der Titel neutral, der Text enthält den Inhalt
  nicht, und die Meldung in der App bleibt vollständig,
- `full` gibt Titel und Text unverändert weiter,
- `hidden` liefert einen neutralen Titel ohne Text,
- ein unbekannter Modus wird mit `22023` abgewiesen und ändert nichts,
- die gespeicherte Zeile gehört der angemeldeten Person.

Der Szenario-Schritt heißt `notification-privacy`. Nicht geprüft: die
tatsächliche Darstellung auf einem Sperrbildschirm und die Bedienung der Karte
im Browser.

### Zentrale Zustellrichtlinie

`notification_delivery_policy_selftest(p_tenant)` prüft in einer
zurückgerollten Transaktion, dass Ruhezeit und Push-Einstellung in jedem
Fachbereich gleich wirken:

- eine typgenaue Ruhezeit stellt die Meldung zurück (keine Zustellzeile,
  `push_deferred_until` gesetzt),
- eine nur an einem anderen Meldungstyp gespeicherte Ruhezeit wirkt auch hier,
- eine kritische Meldung geht trotz Ruhezeit sofort raus,
- abgeschaltetes Push blockiert in jedem Fachbereich,
- das Urteil vor dem Versuch stellt fremde Fachbereiche zurück und sendet
  kritische Meldungen,
- der Nachhol-Lauf stellt die Zustellzeilen nach dem Ende der Ruhezeit ein.

Der Szenario-Schritt heißt `delivery-policy`. Nicht geprüft: die
Ruhezeiten-Oberfläche, ein echter Push über Nacht und ein echter Cron-Lauf.

### Pflichtkennung

`notification_delivery_token_required_selftest(p_tenant)` prüft in einer
zurückgerollten Transaktion, dass die Kennung in allen drei Verbuchungswegen
Pflicht ist:

- `finish_notification_delivery`, `finish_decision_notification_email_dispatch`
  und `finish_notification_delivery_receipt` führen die Kennung als zweiten
  Parameter und ohne Vorgabewert,
- ein Aufruf mit leerer Kennung endet mit `22023`, die Zeile bleibt
  `processing` mit ihrer Kennung,
- eine fremde Kennung liefert `false` und ändert nichts,
- die eigene Kennung verbucht weiterhin normal (`sent`).

Der Szenario-Schritt heißt `finish-token-required`. Nicht geprüft: ein Worker
in einer älteren Version, der die Kennung gar nicht mitschickt – er scheitert
bereits am fehlenden Parameter der Funktion und an der `400`-Antwort der beiden
Push-Kanäle.
