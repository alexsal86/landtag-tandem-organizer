# Entscheidungs-Meldungen per E-Mail

Die E-Mail-Schalter in den Benachrichtigungseinstellungen sind für
Entscheidungs-Meldungen wirksam: Wer sie aktiviert, erhält die Meldung zusätzlich per
E-Mail über Resend. E-Mail ist ein Opt-in und standardmäßig aus
(`user_notification_settings.email_enabled`, Standard `false`).

## Weg der Meldung

1. `create_notification` schreibt die Meldung wie bisher in `notifications`.
2. Der Trigger `enqueue_decision_notification_email` legt für Typen
   `task_decision_%` genau eine Zeile in `decision_notification_email_dispatches` an,
   wenn `email_enabled` **und** `is_enabled` der Person für diesen Typ gelten.
3. Der alle fünf Minuten laufende Aufruf
   `dispatch_decision_notification_email_dispatches` schließt zuerst zu alte Zeilen,
   hängende letzte Versuche und Zeilen ohne aktive Büromitgliedschaft ab und stößt
   danach den Worker `dispatch-decision-notification-emails` an.
   Der Worker übernimmt fällige Zeilen atomar
   (`claim_decision_notification_email_dispatches`, `FOR UPDATE SKIP LOCKED`), prüft
   die Einstellung erneut, holt die Adresse aus `auth.users`, rendert Titel, Text und
   Link zur Entscheidung und versendet über Resend.
4. `finish_decision_notification_email_dispatch` verbucht `sent`, `skipped` oder
   `retry`. Nach drei Fehlversuchen bleibt die Zeile `failed`; fehlende Adresse und
   abgeschalteter Schalter werden als `skipped` verbucht, nicht als Fehler.

### Versuchskennung

Jeder Claim würfelt `claim_token` und gibt sie an den Worker zurück. Verbucht wird
nur eine Zeile, die noch `processing` ist **und** deren Kennung zum laufenden Versuch
gehört; die Funktion meldet mit `boolean`, ob sie verbucht hat (`false` = nichts
geschrieben). Jede Beendigung – gesendet, übersprungen, wiederholt, fehlgeschlagen
oder von der Bereinigung abgeschlossen – leert die Kennung, ein zweiter Abschluss mit
derselben Kennung ist damit wirkungslos. Das schützt vor dem Fall, der vorher offen
war: Ein abgestürzter Lauf meldet sich später und setzt eine bereits verbuchte Zeile
zurück auf `pending` (Doppelmail) oder überschreibt ein neueres Ergebnis.

Die Kennung ist **Pflicht**: `finish_decision_notification_email_dispatch(_dispatch_id,
_claim_token, _outcome, …)` – sie steht an zweiter Stelle und hat keinen
Vorgabewert; ein Aufruf mit leerer Kennung wird mit `22023` abgewiesen. Ohne
Kennung kann also kein Versuch etwas verbuchen, auch kein älterer Worker ohne
Kennung im Aufruf.

Die Antwort des Workers zählt nur verbuchte Ergebnisse: `sent`, `skipped` und `retry`
erhöhen sich erst nach `true`, abgewiesene Rückmeldungen erscheinen getrennt als
`rejected`. Weil jede Zeile in genau einen Zweig läuft, gilt
`sent + skipped + retry + rejected = claimed`.

### Hängende Versuche

Ein Absturz nach dem Claim hinterlässt `status = 'processing'`. Zwei Fälle:

- **Restbudget** (`attempts < 3`): Der nächste Claim übernimmt die Zeile nach Ablauf
  der Lease (zehn Minuten) mit neuer Kennung. Der abgestürzte Lauf wird mit seiner
  alten Kennung abgewiesen.
- **Letzter Versuch** (`attempts >= 3`): Kein Claim nimmt die Zeile mehr. Der
  Fünf-Minuten-Lauf ruft deshalb
  `fail_abandoned_decision_notification_email_dispatches()` **vor** dem Claim auf: Die
  Zeile wird nach Ablauf der Lease `failed` mit dem Vermerk „Worker hat den letzten
  Versuch nicht abgeschlossen“. Eine Lease unter einer Minute wird mit `22023`
  abgewiesen, damit niemand versehentlich laufende Versuche abschreibt.

Die Bereinigung läuft auch dann, wenn kein Weckruf möglich ist (fehlende
Vault-Konfiguration); sie hängt nicht am HTTP-Aufruf.

### Zeilen, die zu alt sind

Zeilen, die älter als sieben Tage sind, wurden bisher vom Claim stillschweigend
übersprungen: kein Versand, kein Fehler, kein Abschluss – sie blieben für immer
`pending` und behaupteten, noch zugestellt zu werden. Jetzt bekommen sie einen
Abschluss wie bei Push (`skipped` für alte Zustellungen):

- `skip_stale_decision_notification_email_dispatches(_max_age)` schließt offene
  Zeilen (`pending`, `processing`) älter als die Frist als **`skipped`** ab, mit
  `processed_at`, leerer Kennung und der Begründung „Nicht mehr versendet: älter
  als 7 Tage“ in `last_error`; eine Frist unter einem Tag wird mit `22023`
  abgewiesen.
- Der Claim ruft die Bereinigung selbst auf, bevor er Kandidaten auswählt, und
  filtert nicht mehr nach Alter. Die Frist gilt damit auch bei direkten Aufrufen
  ohne den 5-Minuten-Lauf; ein alter Datensatz wird nie spät versendet.
- Der 5-Minuten-Lauf ruft sie zusätzlich vor dem Abschluss hängender letzter
  Versuche und vor dem Weckruf auf.

`skipped` heißt hier bewusst „nicht mehr versendet“ und nicht „Empfänger
abgeschaltet“; beides ist derselbe Endzustand, aber die Begründung in
`last_error` unterscheidet sie. In der Zustelllage zählt eine solche Zeile nicht
mehr als offen.

### Wer nicht mehr im Büro ist, bekommt nichts mehr

Die Mitgliedschaft im Büro wurde bisher nur beim Einstellen geprüft. Wer das Büro
verließ, bekam eine bereits eingeplante Meldung trotzdem per E-Mail – der Worker
prüfte vor dem Versand nur die persönlichen Einstellungen. Push macht das anders:
Dort prüft `notification_delivery_verdict` bei jedem Versuch `is_tenant_member`.
E-Mail folgt jetzt derselben Regel mit derselben Begründung:

- `settle_decision_notification_email_dispatches(_limit)` schließt offene Zeilen
  (`pending` – auch zurückgestellte – und abgestürzte `processing`) von Personen ohne
  aktive Mitgliedschaft als **`skipped`** ab, mit `processed_at`, leerer Kennung und
  der Begründung „Empfänger ist kein aktives Büromitglied mehr“.
- Der Claim ruft die Bereinigung selbst auf, bevor er Kandidaten auswählt. Jeder
  Versuch prüft die Berechtigung damit erneut, auch bei direktem Aufruf ohne den
  Fünf-Minuten-Lauf.
- Der Fünf-Minuten-Lauf ruft sie ebenfalls auf, nach dem Abschluss zu alter Zeilen
  und hängender letzter Versuche.
- Ein gerade laufender Versuch wird nicht angefasst: Erst nach Ablauf der Lease
  (zehn Minuten) gilt ein `processing` als abgestürzt und wird bereinigt.

Eine Ruhezeit ist kein Aufschub für jemanden, der nicht mehr im Büro ist – auch
zurückgestellte Zeilen enden `skipped`. Kehrt die Person ins Büro zurück, gilt das
sofort für neue Zeilen; bereits abgeschlossene bleiben abgeschlossen.

## Frequenz und Ruhezeiten

- `immediate`: jede aktivierte Meldung geht sofort per E-Mail raus.
- `digest`: gebündelte Typen (Anfrage, Kommentar, Antwort, Reaktion, Ergebnis) gehen
  **nicht** einzeln per E-Mail; die Digest-Meldung `task_decision_digest` übernimmt den
  Versand. Das Ergebnis des Erstellers bleibt sofort.
- `off`: gebündelte Typen werden nicht per E-Mail versendet. Frist-, Rückzugs-,
  Alarm-, Erwähnungs-, Digest- und Tagesüberblicksmeldungen bleiben erreichbar, weil
  sie auch in der App nicht unterdrückt werden.
- Ruhezeiten verwerfen keine Mail: `decision_quiet_hours_end_at` setzt `defer_until`,
  der Worker übernimmt die Zeile erst nach Ende der Ruhezeit.

## Zustelllage

Offene und endgültig fehlgeschlagene E-Mail-Zeilen stehen in der Kennzahlen-Sicht
`notification_delivery_health` (`email_open_count`, `email_failed_count`,
`email_oldest_open_at`, `email_oldest_open_age_seconds`). Die Kachel
„Zustell-Outbox (Push und E-Mail)“ im System-Puls zeigt sie und bewertet sie mit
denselben Schwellen wie Push: fehlgeschlagen ist rot, offen älter als 15 Minuten
ist gelb. Die Outbox-Tabelle selbst bleibt service-role-only.

## Oberfläche

In den Benachrichtigungseinstellungen zeigen nur Entscheidungs-Meldungstypen einen
E-Mail-Schalter; alle anderen Bereiche tragen an dieser Stelle ein ausgegrautes
E-Mail-Symbol mit dem Hinweis, dass E-Mail derzeit nur für Entscheidungen zugestellt
wird. Die Karte „Entscheidungs-Meldungen“ erklärt, dass die E-Mail-Schalter der
gewählten Zustellfrequenz folgen.

## Betrieb

Benötigte Secrets der Edge Function: `RESEND_API_KEY` und eine App-URL
(`PUBLIC_APP_URL`, `APP_URL`, `SITE_URL` oder `VITE_PUBLIC_APP_URL`) für den Link.
Fehlt eines davon, antwortet der Worker mit 503 und die Zeilen bleiben `pending`.
Absender ist `Entscheidungs-Meldungen <noreply@alexander-salomon.de>`; die Adresse
kommt aus `auth.users`, nicht aus Profilfeldern.

## Prüfung

`decision_notification_email_selftest` prüft: Outbox-Zeile bei aktivierter E-Mail im
Sofort-Modus, keine Zeile bei abgeschaltetem Schalter, keine Einzelmail im
Digest-Modus (aber Mail für die Digest-Meldung), sofortige Mail für das Ergebnis des
Erstellers, Erwähnungen trotz Modus `off`, Zurückstellen während der Ruhezeiten samt
Ausbleiben im selben Lauf sowie Übernahme und Verbuchung als `sent`. Der
Szenario-Schritt heißt `notification-email`.

`decision_notification_email_expiry_selftest` prüft den Verfall in einer
zurückgerollten Transaktion: eine acht Tage alte offene Zeile wird `skipped` mit
Begründung und ohne Kennung, eine acht Tage alte Zeile in Bearbeitung ebenso,
eine einen Tag alte bleibt offen, eine bereits abgeschlossene bleibt unberührt,
der Claim schließt die alte Zeile ab statt sie auszuliefern und liefert die
frische, und eine zu kurze Frist wird mit `22023` abgewiesen. Der
Szenario-Schritt heißt `email-expiry`.

`decision_notification_email_membership_selftest` prüft die Berechtigung in einer
zurückgerollten Transaktion: Mit Mitgliedschaft bleibt eine Zeile offen, nach dem
Austritt wird sie `skipped` mit Begründung (Zeitpunkt gesetzt, Kennung und Lease
geleert), auch eine zurückgestellte Zeile endet so, `sent` und ein gerade laufender
Versuch bleiben unberührt, nach der Rückkehr ins Büro bleibt eine neue Zeile offen,
und der Claim liefert eine Zeile nach dem Austritt nicht mehr aus. Der
Szenario-Schritt heißt `email-membership`.

`notification_delivery_health_email_selftest` prüft die Kennzahlen in einer
zurückgerollten Transaktion: offene Zeilen (`pending`, `processing`) zählen,
`failed` zählt getrennt, `sent`/`skipped` bleiben außen vor, und das Alter der
ältesten offenen E-Mail kommt aus der Sicht. Der Szenario-Schritt heißt
`delivery-health-email`.

`decision_notification_email_claim_token_selftest` prüft die Versuchskennung in einer
zurückgerollten Transaktion: Claim vergibt eine Kennung, eine falsche Kennung wird
abgewiesen, die richtige verbucht genau einmal, `retry` gibt die Zeile mit neuer
Kennung frei und die alte Kennung wird danach abgewiesen, ein hängender dritter
Versuch bleibt innerhalb der Lease unangetastet und wird nach Ablauf als `failed`
abgeschlossen (spätes Verbuchen danach abgewiesen), ein hängender Versuch mit
Restbudget wird erneut beansprucht, und eine zu kurze Lease wird mit `22023`
abgewiesen. Der Szenario-Schritt heißt `email-claim-token`.

Nicht geprüft: echter Resend-Versand, echter Cron-Lauf und die Darstellung der
Einstellungen im Browser. Die Zählung im Worker (`rejected`) hat keinen eigenen Test;
sie setzt auf der geprüften `boolean`-Rückgabe der Verbuchung auf.
