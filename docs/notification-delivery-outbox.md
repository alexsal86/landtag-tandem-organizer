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
   nichts.
2. `dispatch_notification_deliveries()` läuft jede Minute über pg_cron. Der Lauf
   markiert gelesene, abgelaufene oder mehr als einen Tag alte Meldungen als
   `skipped` und stößt die Edge Function `dispatch-notification-deliveries` an.
3. Die Edge Function beansprucht fällige Zeilen mit
   `claim_notification_deliveries` (`FOR UPDATE SKIP LOCKED`, `attempts + 1`,
   `status = 'processing'`) und ruft den Kanal auf:
   - `web_push` → `send-push-notification`
   - `mobile_push` → `dispatch-mobile-push`
4. Der Kanal verbucht das Ergebnis über `finish_notification_delivery`:
   - bestätigt → `sent`, `sent_at`, `provider_status`; **erst jetzt** setzt die
     Funktion `notifications.is_pushed` und `push_sent_at`.
   - temporärer Fehler → `pending` mit Backoff.
   - endgültiger Fehler (410/404, `DeviceNotRegistered`) → `failed`; das Ziel
     wird deaktiviert.
   - kein Ziel mehr → `skipped`.
5. Antwortet der Kanal gar nicht (HTTP-Fehler, Timeout), verbucht der Worker
   `retry`. Bleibt eine Zeile in `processing` hängen, übernimmt sie der nächste
   Lauf nach zehn Minuten erneut (At-least-once).

## Retry und Backoff

- Höchstens fünf Versuche je Zustellung.
- Wartezeit nach einem Fehlversuch: `min(3600 s, 30 s · 2^attempts)`, also
  etwa 60 s, 120 s, 240 s, 480 s, 960 s.
- Nach dem fünften Fehlversuch bleibt die Zeile `failed` mit `last_error`
  stehen; sie wird nicht weiter versucht.

## Mobile-Receipts

Expo bestätigt in zwei Stufen:

1. `push/send` liefert ein Ticket. `status = 'sent'`,
   `provider_message_id = <ticket id>`, `receipt_status = 'pending'`.
2. `check-mobile-push-receipts` läuft alle fünf Minuten, beansprucht offene
   Receipts (`claim_notification_delivery_receipts`) und fragt
   `push/getReceipts` ab. Ergebnis:
   - `ok` → `receipt_status = 'ok'` (Gerätezustellung belegt)
   - noch nicht verfügbar → bleibt `pending`, nächste Abfrage nach fünf Minuten
   - Fehler → `receipt_status = 'error'`, Zustellung `failed`; bei
     `DeviceNotRegistered` wird das Gerät deaktiviert.

## Ruhezeiten und Nachholen

Die Ruhezeiten-Logik der Entscheidungs-Meldungen bleibt unverändert: Sie
verhindert das Einstellen einer Zustellzeile, nicht den Versand.
`dispatch_deferred_decision_pushes()` setzt nach Ende der Ruhezeit nur noch die
Zustellzeilen; den Versand übernimmt die Outbox. Die Spalten
`push_deferred_until` und `push_catchup_sent_at` behalten ihre Bedeutung
(„wann wurde der Nachhol-Lauf verbucht“), `is_pushed` heißt jetzt aber
ausschließlich „mindestens ein Kanal hat bestätigt“.

## Betrieb

- Cron: `dispatch-notification-deliveries` (jede Minute) und
  `check-mobile-push-receipts` (alle fünf Minuten). Beide Funktionen brauchen
  `pg_cron`, `pg_net` und die Vault-Einträge `supabase_url`/`project_url` sowie
  `service_role_key`. Fehlt die Konfiguration, bleibt die Zeile `pending` und
  der nächste Lauf holt sie.
- Secrets der Kanäle: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`,
  `VAPID_SUBJECT` für Web-Push; Expo benötigt kein Secret, aber gültige
  Projekt-IDs im Client.
- Die Outbox ist service-role-only (`REVOKE ALL` für `anon`/`authenticated`);
  Clients lesen oder schreiben sie nicht.
- Beobachtung: `notification_deliveries` nach `status`, `attempts` und
  `last_error` filtern. Die bisherige Kennzahl „Push“ in
  `notification_metrics` zählt nur noch bestätigte Zustellungen
  (`is_pushed`/`push_sent_at`).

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
- gelesene Meldungen werden übersprungen.

Der Szenario-Schritt heißt `delivery-outbox` im Szenario `notification-inbox`.
Nicht geprüft: echter Web-Push, echter Expo-Versand, echter Receipt-Abruf und
der Cron-Lauf.
