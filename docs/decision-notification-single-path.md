# Ein Benachrichtigungspfad je Entscheidungs-Ereignis

Entscheidungen hatten zwei E-Mail-Wege, die sich überschnitten: die
Einladungs-Outbox und die Meldungs-Outbox. Eine neue Teilnehmerin oder ein neuer
Teilnehmer erhielt dadurch zwei E-Mails zum selben Ereignis, sobald
E-Mail-Meldungen aktiviert waren. Zusätzlich ließ sich der Renderer
`send-decision-email` von angemeldeten Erstellerinnen und Erstellern direkt
aufrufen, und der Client kannte noch alte Meldungstypnamen.

## Zentrale Architektur

Alle In-App-Meldungen entstehen ausschließlich über `create_notification`
(Typ, Priorität, Mandant, Einstellungen). Der Trigger
`enqueue_notification_deliveries` stellt Push-Zustellungen in
`notification_deliveries`; der Entscheidungs-E-Mail-Trigger
`enqueue_decision_notification_email` stellt E-Mail-Zustellungen in
`decision_notification_email_dispatches`. Der Worker
`dispatch-decision-notification-emails` leert diese Outbox.

## Was entfernt wurde

| Pfad | Grund |
| --- | --- |
| Meldungs-E-Mail für `task_decision_request` | Dublette zur tokenbasierten Einladungs-E-Mail |
| Direktaufruf von `send-decision-email` durch die Oberfläche | kein Client-Aufrufer mehr; E-Mails entstehen nur aus Outboxen |
| Client-Typen `decision_request`, `decision_response`, `decision_completed`, `task_decision_complete`, `decision_requested`, `decision_finalized` | werden von der Datenbank nicht mehr erzeugt |

## Einladungen bleiben tokenbasiert

`task_decision_request` wird weiterhin als In-App-Meldung erzeugt (Toast,
Glocke, Direktabstimmung), aber nicht mehr in die Meldungs-Outbox gestellt.
Die Einladungs-Outbox (`decision_invitation_dispatches` →
`dispatch-decision-invitations`) verschickt dafür genau eine E-Mail mit dem
Teilnehmer-Token und dem Antwortlink ohne Anmeldung. Damit gibt es je Ereignis
genau eine E-Mail, und der Token bleibt erhalten.

`send-decision-email` ist nur noch intern aufrufbar: Service-Role, optional
zusätzlich `DECISION_DISPATCH_SECRET`; `app_base_url` ist Pflicht. Der frühere
Mandanten-Zugriff für Ersteller entfällt.

## Selbsttest

`decision_notification_single_path_selftest(p_tenant)` legt eine Entscheidung
mit einer zweiten aktiven Person an und prüft:

- die Anfrage-Meldung wird erzeugt,
- die Einladungs-Outbox enthält genau eine Zeile,
- die Meldungs-Outbox enthält **keine** Zeile für diese Einladung,
- eine Friständerung erzeugt weiterhin Meldung und E-Mail-Zustellung.

Alle Testdaten (Meldungen, Outbox-Zeilen, Einstellung, Entscheidung) werden
anschließend gelöscht.

Der Selbsttest sucht beide Meldungstypen ausschließlich im eigenen, aktiven
Bestand (`tenant_id` und `is_active`). Fehlen sie, meldet er ausdrücklich
`skipped`, statt eine fremde oder inaktive Typzeile zu verwenden. Die Migration
`20261202920000_decision_lifecycle_notification_types_repair.sql` stellt die vier
Lebenszyklus-Typen für alle Büros wieder her und aktiviert sie; ohne den Typ im
eigenen Büro legt `create_notification` bewusst keine Meldung an.
