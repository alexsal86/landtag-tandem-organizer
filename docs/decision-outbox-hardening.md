# Entscheidungs-Outbox: Verlust, Doppelversand, Abstürze, Retries

Die E-Mail-Outbox der Entscheidungs-Meldungen
(`decision_notification_email_dispatches`) hatte vier Lücken:

1. **Verlorene Ereignisse** — der Trigger `enqueue_decision_notification_email`
   fing jeden Fehler ab und schrieb nur eine Warnung. Die Meldung blieb ohne
   Outbox-Zeile und wurde nie gemailt.
2. **Verwaiste Zeilen** — wurde eine Meldung gelöscht, blieb ihre Zeile
   `pending`/`processing`; der Claim verwarf sie still, bis die Versuche
   aufgebraucht waren.
3. **Worker-Abbruch** — ein Absturz nach dem Provider-Aufruf verhinderte die
   Verbuchung. Nach Ablauf der Lease übernahm ein zweiter Lauf die Zeile und
   schickte dieselbe Mail erneut.
4. **Fehlgeschlagene Wiederholungen** — `defer_until` blieb bei einem Retry
   unverändert, der nächste 5-Minuten-Lauf versuchte es sofort wieder.

## Gegenmaßnahmen

| Risiko | Mechanismus |
| --- | --- |
| Verlust | `reconcile_decision_notification_email_dispatches` trägt Entscheidungs-Meldungen ohne Outbox-Zeile nach (außer `task_decision_request`, das die Einladungs-Outbox besitzt) und läuft vor jedem Versandlauf |
| Gelöschte Entscheidung | Meldungen, deren `decision_id` nicht mehr in `task_decisions` existiert, erhalten keine Outbox-Zeile (Trigger und Abgleich) und werden vor dem Limit übersprungen; ein einzelner Rest bricht den Versand nicht mehr mit `23503` ab |
| Verwaiste Zeilen | derselbe Abgleich schließt Zeilen ohne Meldung endgültig als `skipped`; der Claim nimmt nur noch Zeilen mit existierender Meldung |
| Doppelversand | Unique-Regel auf `notification_id` (eine Zeile je Meldung), Claim mit `FOR UPDATE SKIP LOCKED` und neuer `claim_token`, `finish_...` verbucht nur die laufende Kennung; zusätzlich `Idempotency-Key: <dispatch_id>` an Resend |
| Worker-Abbruch | Lease (10 Minuten) erlaubt die Übernahme; `fail_abandoned_...` schließt den dritten hängenden Versuch endgültig als `failed`; abgestürzte frühere Versuche werden erneut beansprucht |
| Retry-Fehler | `finish_...` setzt Backoff 1 Minute (Versuch 1) und 4 Minuten (Versuch 2); der dritte Fehlversuch wird `failed`, Erfolg/Überspringen räumen `defer_until` |
| Dauerfehler | der Worker behandelt 4xx außer 429 als `skipped` (kein Retry), 5xx/429/Netzfehler als `retry` |

Zustände bleiben `pending`, `processing`, `sent`, `skipped`, `failed`.
`attempts` zählt die Beanspruchungen; `claim_token` und `claimed_at` werden bei
jeder Verbuchung geleert.

## Selbsttest

`decision_outbox_hardening_selftest(p_tenant)` prüft:

- eine Meldung ohne Outbox-Zeile wird nachgetragen,
- eine Meldung zu einer gelöschten Entscheidung erhält keine Zeile und bricht den Abgleich nicht ab,
- je Meldung existiert genau eine Zeile (Unique-Regel),
- eine falsche Versuchskennung verbucht nichts,
- ein Retry setzt `pending`, `attempts = 1` und `defer_until > now()`,
- der dritte Fehlversuch endet als `failed`.

Die Testmeldung, ihre Outbox-Zeile und Push-Zustellungen werden anschließend
gelöscht. Echte Mails werden nicht versendet.
