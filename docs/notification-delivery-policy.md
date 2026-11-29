# Zentrale Zustellrichtlinie für Push-Meldungen

Ruhezeiten, die persönliche Push-Einstellung und die begründeten Ausnahmen
gelten für **alle** Fachbereiche gleich. Vorher prüfte nur der Zweig
`task_decision_%` diese Regeln: Aufgaben-, Vorgangs-, Termin-, Personal- und
Workflow-Meldungen gingen unabhängig von den gespeicherten Ruhezeiten raus, und
`push_enabled` wurde außerhalb der Entscheidungen gar nicht ausgewertet. Zwei
Personen mit derselben Einstellung bekamen damit je nach Fachbereich
unterschiedliches Verhalten.

## Eine Entscheidung, drei Aufrufer

Die Richtlinie steckt in vier Funktionen; Einstellen, erneute Prüfung vor dem
Versuch und Nachholen rufen ausschließlich diese auf:

| Funktion | Antwort |
|---|---|
| `notification_delivery_type_is_critical(type)` | Ist der Typ eine begründete Ausnahme? |
| `notification_quiet_hours_window(user, tenant, type)` | Welche Ruhezeit gilt (Typ, Person oder keine)? |
| `notification_quiet_hours_active(...)` / `..._end_at(...)` | Gilt sie gerade, und wann endet sie? |
| `notification_push_allowed(user, tenant, type, at)` | Darf jetzt gepusht werden? |
| `notification_delivery_mode(user, tenant, type)` | `immediate`, `digest` oder `off` (nur Entscheidungen) |

Die bisherigen Namen `decision_quiet_hours_active`,
`decision_quiet_hours_end_at`, `decision_push_allowed` und
`notification_delivery_is_urgent` bleiben als Weiterleitungen erhalten. Kein
Aufrufer und kein Selbsttest muss angepasst werden; es gibt aber nur noch eine
Implementierung.

## Regeln je Meldungsgruppe

| Gruppe | Ruhezeit | Zustellfrequenz | Sofort-Anstoß |
|---|---|---|---|
| Kritische Typen (siehe unten) | gilt nicht | gilt nicht | ja |
| Entscheidungs-Meldungen | gilt | `off`/`digest` verhindern den Einzel-Push | nein |
| Alle übrigen Fachbereiche | gilt | immer `immediate` | nein |

Dazu kommt für jede Gruppe die persönliche Einstellung: Steht in
`user_notification_settings` `is_enabled = false` oder `push_enabled = false`,
entsteht keine Zustellzeile. Fehlt die Zeile ganz, ist der Typ nicht
eingerichtet und bleibt wie bisher zugestellt – dieselbe Annahme trifft das
Urteil vor jedem Versuch.

## Ruhezeit-Auflösung

`notification_quiet_hours_window` liefert höchstens ein Fenster:

1. eine gespeicherte Ruhezeit am **konkreten Meldungstyp** hat Vorrang,
2. sonst gilt die **zuletzt geänderte Ruhezeit derselben Person im Mandanten** –
   damit wirkt eine einmal gespeicherte Ruhezeit in jedem Fachbereich, auch für
   neu hinzugekommene Meldungstypen, die noch keine eigene Zeile haben,
3. ohne gespeicherte Ruhezeit gibt es **keine** Ruhezeit.

Ein Fenster über Mitternacht (`22:00`–`08:00`) wird als Umlauf behandelt; die
Prüfung rechnet in `Europe/Berlin`, nicht in UTC. `starts_at = ends_at` bedeutet
„keine Ruhezeit“. Die Oberfläche speichert beim ersten Sichern `22:00`–`08:00`
für alle Typen; erst damit entsteht ein Fenster.

## Begründete Ausnahmen

Kritisch sind ausschließlich:

- `task_decision_deadline_reminder` – die Antwortfrist läuft bald ab,
- `task_decision_deadline_changed` – die Frist wurde verschoben,
- `task_decision_withdrawn` – die Entscheidung wurde zurückgezogen,
- `task_decision_trigger_alert` – ein Alarm wurde ausgelöst.

Diese vier werden sofort zugestellt, nie zurückgestellt und nie durch die
Zustellfrequenz gebremst. Die Liste steht an genau einer Stelle
(`notification_delivery_type_is_critical`). Ein weiterer Typ wird nicht
implizit über Priorität, Kategorie oder Namenspräfix „kritisch“, sondern nur
durch eine Migration mit Begründung – und mit einem Selbsttest, der die Ausnahme
belegt. Priorität (`notifications.priority`) bleibt eine Anzeige- und
Kanalstufe, kein Schlüssel für Ausnahmen.

## Ablauf

1. **Einstellen** (`enqueue_notification_deliveries`): prüft Einstellungen und
   Richtlinie für jeden Typ. Fällt die Meldung in eine Ruhezeit, entsteht keine
   Zustellzeile; die Meldung bekommt `push_deferred_until` und wartet. Bei
   `off`/`digest` einer Entscheidung wird bewusst nicht zurückgestellt – der
   Digest übernimmt diese Fälle. Kritische Meldungen werden eingestellt und
   sofort angestoßen.
2. **Urteil vor jedem Versuch** (`notification_delivery_verdict`): prüft
   dieselben Regeln mit dem heutigen Stand. Ruhezeit → `defer` mit Zeitpunkt,
   abgeschaltetes Push oder gebündelte/ausgeschaltete Entscheidung → `skip`.
3. **Nachholen** (`dispatch_deferred_notification_pushes`, alle fünf Minuten):
   stellt nach dem Ende der Ruhezeit die Zustellzeilen aller zurückgestellten
   Meldungen ein, unabhängig vom Fachbereich. Der bisherige Name
   `dispatch_deferred_decision_pushes` leitet weiter; der Cron-Auftrag heißt
   jetzt `dispatch-deferred-notification-pushes`.

Gesendet wird weiterhin ausschließlich über die Outbox
([notification-delivery-outbox.md](notification-delivery-outbox.md)). Die
Richtlinie entscheidet, ob eine Zustellzeile entsteht oder wartet – nicht, ob
die Meldung in der Inbox erscheint. In-App-Liste, E-Mail und die Daten in
`notifications` bleiben vollständig.

## Selbsttest

`notification_delivery_policy_selftest(p_tenant)` prüft in einer
zurückgerollten Transaktion:

- eine typgenaue Ruhezeit stellt eine Meldung zurück (keine Zustellzeile,
  `push_deferred_until` gesetzt),
- eine nur an einem **anderen** Meldungstyp gespeicherte Ruhezeit wirkt auch für
  diesen Fachbereich (personenweite Auflösung),
- eine kritische Meldung (Rückzug) geht trotz Ruhezeit sofort raus und wird
  nicht zurückgestellt,
- abgeschaltetes Push verhindert die Zustellzeile in jedem Fachbereich,
- das Urteil vor dem Versuch stellt fremde Fachbereiche zurück und sendet
  kritische Meldungen,
- der Nachhol-Lauf stellt nach dem Ende der Ruhezeit die Zustellzeilen ein und
  leert die Zurückstellung.

Der Szenario-Schritt heißt `delivery-policy` (Szenario `notification-inbox`).
Nicht geprüft: die Ruhezeiten-Oberfläche, ein echter Push über Nacht und ein
echter Cron-Lauf – die Prüfung belegt die Entscheidungen der Datenbank.
