# Termine, Anfragen & Briefings

_Auto-generiert mit `npm run update:feature-catalog` aus dem zentralen Funktionskatalog (`src/features/feature-catalog/inventory/termine.json`). Nicht von Hand bearbeiten._

**Zweck:** Kalender führen, Termine anlegen und abstimmen, Einladungen und Erinnerungen versenden, Briefings vorbereiten und nachbereiten.

## Kennzahlen

- Funktionen: **22** in **8** Unterbereichen
- implementiert: **22**, teilweise: **0**, deaktiviert: **0**, potenziell verwaist: **0**
- ohne zugeordneten Test: **4**
- ohne Dokumentationsverweis: **16**

## Funktionen

| Funktion | Unterbereich | Kategorie | Implementierung | Einbindung | Abdeckung |
|---|---|---|---|---|---|
| `appointments.transit-connection` Bahn-/ÖPNV-Verbindung und Fahrtzeit-Brücke | Briefings | fachlich | implementiert | UI | Unit-Test |
| `appointments.travel-weather-suggestions` Fahrtzeit-Schätzung und Wetterprognose | Briefings | fachlich | implementiert | UI | Selbsttest |
| `appointments.briefing-live` Live-Briefing und Nachbereitung | Briefings | fachlich | implementiert | UI | Selbsttest |
| `appointments.feedback-drafts` Private Rückmeldungsentwürfe und verzahnte Nachbereitung | Briefings | fachlich | implementiert | UI | Selbsttest |
| `appointments.briefing` Terminbriefing erstellen | Briefings | fachlich | implementiert | rollenabhängig | Selbsttest |
| `appointments.focus-templates` Wiederverwendbare Terminvorlagen | Briefings | fachlich | implementiert | UI | Selbsttest |
| `appointments.jour-fixe` Jour-fixe-Agende und Systempunkte | Jour fixe | fachlich | implementiert | UI | Selbsttest |
| `calendar.holidays` Feiertage synchronisieren | Kalender | automatisiert | implementiert | systemseitig | kein Test |
| `calendar.guests` Gäste und Teilnehmende verwalten | Kalender | fachlich | implementiert | UI | teilweise |
| `calendar.private-appointments` Private Termine und Zeitblöcke | Kalender | fachlich | implementiert | rollenabhängig | Selbsttest |
| `calendar.create-appointment` Termin anlegen | Kalender | fachlich | implementiert | rollenabhängig | Selbsttest |
| `calendar.edit-move` Termin bearbeiten und verschieben | Kalender | fachlich | implementiert | UI | teilweise |
| `calendar.invitations` Termineinladungen und Kalendereinträge versenden | Kalender | integration | implementiert | UI | Unit-Test |
| `calendar.reminders` Terminerinnerungen | Kalender | automatisiert | implementiert | systemseitig | kein Test |
| `calendar.view` Terminkalender anzeigen | Kalender | fachlich | implementiert | UI | Selbsttest |
| `calendar.categories-locations` Terminkategorien und -orte pflegen | Kalender | administrativ | implementiert | rollenabhängig | kein Test |
| `appointments.debrief` Nachbereitung und Büro-Feedback | Nachbereitung | fachlich | implementiert | UI | Selbsttest |
| `appointments.feedback` Termin-Feedback erfassen | Nachbereitung | automatisiert | implementiert | systemseitig | kein Test |
| `daily.briefing` Tagesbriefing und Tageszettel | Tagesbriefing | fachlich | implementiert | UI | Selbsttest |
| `calendar.polls` Terminumfrage erstellen | Terminabstimmung | fachlich | implementiert | UI | Selbsttest |
| `appointments.requests` Terminanfrage stellen und entscheiden | Terminanfragen | fachlich | implementiert | rollenabhängig | Selbsttest |
| `appointments.preparation` Terminvorbereitung mit Vorschlägen | Vorbereitung | fachlich | implementiert | UI | teilweise |

## Unterbereiche

- Kalender
- Terminanfragen
- Briefings
- Nachbereitung
- Vorbereitung
- Jour fixe
- Tagesbriefing
- Terminabstimmung

## Rollen

`abgeordneter`, `bueroleitung`, `mitarbeiter`, `praktikant`, `system`, `superadmin`, `admin`

## Datenbanktabellen

`appointment_categories`, `appointment_change_alerts`, `appointment_contacts`, `appointment_feedback`, `appointment_feedback_drafts`, `appointment_feedback_settings`, `appointment_focus_templates`, `appointment_guests`, `appointment_locations`, `appointment_polls`, `appointment_preparation_documents`, `appointment_preparation_templates`, `appointment_preparations`, `appointment_reminder_dispatches`, `appointment_requests`, `appointment_statuses`, `appointment_topics`, `appointments`, `case_items`, `contact_briefing_memory`, `daily_briefing_reads`, `daily_briefings`, `day_slips`, `default_appointment_guests`, `email_logs`, `external_events`, `meeting_agenda_items`, `meetings`, `notifications`, `poll_participants`, `poll_time_slots`, `public_holidays`, `quick_notes`, `sender_information`, `starred_appointments`, `task_decisions`, `tasks`

## Selbsttest-Szenarien

| Szenario | Titel | deklarierte Tabellen | deklarierte Prüfungen | letzter Lauf |
|---|---|---:|---:|---|
| `appointment-briefing-lifecycle` | Briefing-Lifecycle (vergeben → Aufgabe → vorlegen → freigeben) | 3 | 23 | — |
| `appointment-lifecycle` | Termin-Lifecycle (Kalender + Briefing + Feedback) | 4 | 0 | — |
| `appointment-request-lifecycle` | Terminanfragen-Lifecycle (Eingang → Sperre → Entscheidung → Termin) | 2 | 4 | — |
| `daily-briefing-lifecycle` | Tages-Briefings (Vortag-Regel) | 1 | 0 | — |
| `day-slip-lifecycle` | Tageszettel-Lifecycle (Links → Neuladen → Übernahme auf Folgetag) | 3 | 27 | — |
| `decision-lifecycle` | Entscheidungs-Lifecycle (active → open → archived) | 17 | 23 | — |
| `jour-fixe-platform-integration` | Jour Fixe: Plattformquellen & Stafetten-Abschluss | 4 | 4 | — |
| `poll-lifecycle` | Terminabstimmung (Gewinner-Slot übernehmen + Nachfassen) | 5 | 6 | — |

## Selbsttest-Schritte

Diese Schritte führen die Szenarien aus; „letzter Lauf“ stammt aus `src/features/selftest/last-runs.json`, nicht aus dieser Doku.

| Szenario | Schritt | Bezeichnung | Art | letzter Lauf |
|---|---|---|---|---|
| `appointment-briefing-lifecycle` | `personal-sent-changes` | Gemeldete Änderungen nur heute und persönlich ausblendbar | logic | — |
| `appointment-briefing-lifecycle` | `day-appointment-progress` | Dein Tag: vergangen, laufend und als nächstes | logic | — |
| `appointment-briefing-lifecycle` | `transit-connection-fallback` | Bahnverbindung: beste Wahl und stiller Rückfall auf die Schätzung | logic | — |
| `appointment-briefing-lifecycle` | `travel-known-axes` | Bekannte Büro-Achsen: verifizierte Reisezeit ohne Geokodierung | logic | — |
| `appointment-briefing-lifecycle` | `appointment-change-rules` | Terminänderung: Schnellwahl, eigene Zeit, Ort und Hinweis-Chip | logic | — |
| `appointment-briefing-lifecycle` | `preparation-after-change` | Terminänderung: Zeit- und Ortsänderung macht die Vorbereitung zur persönlichen Handlung | logic | — |
| `appointment-briefing-lifecycle` | `dashboard-briefing-status` | Dashboard-Briefing: Auftrag, Entscheidung und Freigabe | logic | — |
| `appointment-briefing-lifecycle` | `appointment-dashboard-contact` | Termin-Fokus: Telefon hat Vorrang vor E-Mail | logic | — |
| `appointment-briefing-lifecycle` | `appointment-dashboard-key-points` | Termin-Fokus: markierte Stichpunkte und Dauer des Beitrags | logic | — |
| `appointment-briefing-lifecycle` | `appointment-dashboard-sources` | Termin-Fokus: Kalenderangabe vor Briefing, Ausblenden bleibt Ausblenden | logic | — |
| `appointment-briefing-lifecycle` | `appointment-deputy-focus-editor` | Editor „Für den Abgeordneten“: nur geänderte Terminfelder, kein zweiter Datensatz | logic | — |
| `appointment-briefing-lifecycle` | `appointment-dress-code-vocabulary` | Kleiderordnung: ein Wortschatz in Kalender, Briefing und Dashboard | logic | — |
| `appointment-briefing-lifecycle` | `appointment-briefing-key-points` | Das Wichtigste: Markierungen als Referenz, Freigabe entscheidet | logic | — |
| `appointment-briefing-lifecycle` | `appointment-focus-preview` | Vorschau: dieselbe Karte und Ableitung wie „Als Nächstes“, ohne Speichern | logic | — |
| `appointment-briefing-lifecycle` | `appointment-focus-timing` | Fokuszeit: Countdown, Puffer, überfällige Abfahrt und Anschlusskonflikte | logic | — |
| `appointment-briefing-lifecycle` | `appointment-focus-window` | Große Terminkarte ab sechs Stunden und Anschlusstermin in Dein Tag | logic | — |
| `appointment-briefing-lifecycle` | `appointment-focus-precedence-changes` | Datenvorrang, Terminänderung, Abfahrtskonflikt und Ladefehler | logic | — |
| `appointment-briefing-lifecycle` | `briefing-role-approval` | Rollenrechte und Freigaben: Zuarbeit reicht nicht zum Entscheiden | logic | — |
| `appointment-briefing-lifecycle` | `mobile-focus-layout` | Mobile Darstellung: kurze interne Termine als Hinweis, sonst kompakt | logic | — |
| `appointment-briefing-lifecycle` | `appointment-focus-templates` | Terminvorlagen: mandantenbezogen, übernehmbar und vor dem Speichern änderbar | logic | — |
| `appointment-briefing-lifecycle` | `appointment-focus-templates-edit` | Terminvorlagen bearbeiten und umbenennen: gleiche Prüfung wie beim Anlegen | logic | — |
| `appointment-briefing-lifecycle` | `appointment-feedback-drafts-memory` | Private Entwürfe, Zusage-Gedächtnis und eindeutige Personennamen | logic | — |
| `appointment-briefing-lifecycle` | `office-debrief-memory-handoff` | Nachbereitung und Abgeordneten-Dialog: Zusage und Erkenntnis ins Kontaktgedächtnis, ohne doppelte Aufgabe | logic | — |
| `appointment-briefing-lifecycle` | `appointment-travel-weather-forecast` | Fahrtzeit-Schätzung mit Ausgangsort und Wetterprognose zum Termin | logic | — |
| `appointment-briefing-lifecycle` | `appointment-focus-suggestions` | Vorschläge: eindeutige Quellen, keine Überschreibung | logic | — |
| `appointment-briefing-lifecycle` | `appointment-dashboard-focus` | Termin-Fokus: Größe, Abfahrt und laufender Termin | logic | — |
| `appointment-briefing-lifecycle` | `office-debrief-inbox` | Nachbereitung: Zusagen priorisieren und Quelle anzeigen | logic | — |
| `appointment-briefing-lifecycle` | `today-priorities` | Heute zuerst: Rangfolge und Berliner Tagesgrenzen | logic | — |
| `appointment-briefing-lifecycle` | `visible-seven` | Heute zuerst: bevorstehender Termin bleibt unter den sieben sichtbaren Empfehlungen | logic | — |
| `appointment-briefing-lifecycle` | `comparable-deadlines` | Heute zuerst: gleiche Frist ergibt unabhängig von der Objektart dasselbe Fristband | logic | — |
| `appointment-briefing-lifecycle` | `debrief-waiting` | Terminrückmeldungen: Relevanz nach Wartezeit, bewusste Skips zählen nicht | logic | — |
| `appointment-briefing-lifecycle` | `promise-preparation` | Zusagen: Vorlauf vor der Frist, ferner nur Rückläufer | logic | — |
| `appointment-briefing-lifecycle` | `office-feedback` | Bürorückmeldung: Abschluss, Erinnerung und ältere Termine | logic | — |
| `appointment-briefing-lifecycle` | `office-feedback-promise-suggestions` | Bürorückmeldung: Vorschläge für Zusagen | logic | — |
| `appointment-briefing-lifecycle` | `office-debrief-edit-promise` | Nachbereitung: Zusage und Frist im Büro bearbeiten | logic | — |
| `appointment-briefing-lifecycle` | `day-summary` | Tagesüberblick: leere Tage, laufende Termine, Briefings und offene Rückmeldungen | logic | — |
| `appointment-briefing-lifecycle` | `preparation-lead` | Briefing-Vorlauf nach Aufwand statt 24 Stunden vor der Frist | logic | — |
| `appointment-briefing-lifecycle` | `approval-priority` | Briefing-Freigabe: vorgelegte Briefings bei Entscheidern nach dem Termin | logic | — |
| `appointment-briefing-lifecycle` | `reminder` | Briefing-Hinweis: Zuständigkeit, Vorlauf und Montag | logic | — |
| `appointment-briefing-lifecycle` | `rules` | Regeln: nur Entscheider geben frei; Frist am Vortag 12:00 | logic | — |
| `appointment-briefing-lifecycle` | `model` | Regeln: Kurz/Dossier-Umrechnung, Live nur am Termintag, Folgeaufgabe, Abschluss | logic | — |
| `appointment-briefing-lifecycle` | `create` | Termin anlegen (Briefing offen) | db | — |
| `appointment-briefing-lifecycle` | `appointment-tenant-boundary` | Termin bleibt im eigenen Büro | workflow | — |
| `appointment-briefing-lifecycle` | `change-alert` | Eil-Änderung mit neuer Zeit und Hinweis speichern | workflow | — |
| `appointment-briefing-lifecycle` | `assign` | Briefing vergeben → Aufgabe entsteht | workflow | — |
| `appointment-briefing-lifecycle` | `submit` | Vorlegen → Ball bei Abgeordnete/r | workflow | — |
| `appointment-briefing-lifecycle` | `approve` | Freigeben → Aufgabe erledigt | workflow | — |
| `appointment-briefing-lifecycle` | `none` | „Kein Briefing“ setzt Status und löst Aufgabe | workflow | — |
| `appointment-briefing-lifecycle` | `accept-with-briefing` | Zusage im Jour Fixe vergibt Briefing in einem Schritt | workflow | — |
| `appointment-lifecycle` | `private-calendar-tenant-scope` | Private Zeitblöcke sind auf den eigenen Mandanten begrenzt | db | — |
| `appointment-lifecycle` | `birthday-congratulations-options` | Dashboard und Jour fixe teilen die Glückwunsch-Optionen | logic | — |
| `appointment-lifecycle` | `dashboard-occasions` | Geburtstage und ganztägige Termine getrennt darstellen | logic | — |
| `appointment-lifecycle` | `invitation-uid-sequence` | Einladungen: stabile UID und fortlaufende SEQUENCE | logic | — |
| `appointment-lifecycle` | `invitation-guest-identity` | Einladungen: Gäste per E-Mail angleichen, RSVP und Antwortlink erhalten | logic | — |
| `appointment-lifecycle` | `poll-slot-suggestions` | Terminabstimmung: Slots aus Frei/Gebucht samt Puffer | logic | — |
| `appointment-lifecycle` | `poll-answer-followup` | Terminabstimmung: automatisches Nachfassen ohne Antwort | logic | — |
| `appointment-lifecycle` | `poll-followup-queue` | Terminabstimmung: Versandwarteschlange mit Wiederholungen | logic | — |
| `appointment-lifecycle` | `appointment-reminder-due` | Termin-Erinnerung: Vorlauf, Fälligkeit und ein Versand je Termin | logic | — |
| `appointment-lifecycle` | `appointment-reminder-reset-on-move` | Terminverschiebung macht die Erinnerung wieder scharf | logic | — |
| `appointment-lifecycle` | `create-appointment` | Termin anlegen (heute, 2h Block) | db | — |
| `appointment-lifecycle` | `create-preparation` | Briefing/Vorbereitung mit allen Strukturfeldern | db | — |
| `appointment-lifecycle` | `create-feedback` | Feedback (abgeschlossen, mit Notizen) | db | — |
| `appointment-lifecycle` | `feedback-unique` | Zweite Rückmeldung zum selben Termin wird abgewiesen | workflow | — |
| `appointment-request-lifecycle` | `request-urgency` | Automatische und manuelle Dringlichkeit | logic | — |
| `appointment-request-lifecycle` | `create` | Anfrage anlegen | db | — |
| `appointment-request-lifecycle` | `guard` | Direkte Statusänderung wird blockiert | db | — |
| `appointment-request-lifecycle` | `decide` | Über Freigabe-Funktion zusagen → Termin entsteht | workflow | — |
| `appointment-request-lifecycle` | `repeat-decision` | Erneute Zusage wird abgewiesen; kein doppelter Termin | workflow | — |
| `appointment-request-lifecycle` | `urgent-in-today-priorities` | Eilige Anfrage steht zwischen den Handlungsschritten – nur bei Zuständigkeit | logic | — |
| `daily-briefing-lifecycle` | `relative-read-day` | Lesebestätigung unterscheidet heute und gestern in Berlin | logic | — |
| `daily-briefing-lifecycle` | `read-ahead` | Vorliegende Tagesbriefings vorab lesen | logic | — |
| `daily-briefing-lifecycle` | `collapse-read-briefing` | Nur gelesene Tagesbriefings einklappen | logic | — |
| `daily-briefing-lifecycle` | `read-receipt-time` | Lesezeitpunkt als Berliner Uhrzeit anzeigen | logic | — |
| `daily-briefing-lifecycle` | `date-chips` | Morgen und übermorgen sind Berliner Kalendertage | logic | — |
| `daily-briefing-lifecycle` | `appointment-readiness` | Tagesbriefing zeigt fehlende Terminangaben und Ausfüllstand | logic | — |
| `daily-briefing-lifecycle` | `office-preparation-window` | Büro-Vorbereitungsliste: sieben Tage, kein Briefing ohne Auftrag | logic | — |
| `daily-briefing-lifecycle` | `reject-today` | Vortag-Regel: Briefing für heute wird abgelehnt | db | — |
| `daily-briefing-lifecycle` | `create-yesterday` | Briefing für morgen anlegen | db | — |
| `daily-briefing-lifecycle` | `create-today` | Briefing für übermorgen anlegen | db | — |
| `daily-briefing-lifecycle` | `verify-list` | Beide Briefings für Tenant lesbar | db | — |
| `day-slip-lifecycle` | `list-filters` | Tageszettel nach Dringlichkeit, Verknüpfung und offenen Zeilen filtern | logic | — |
| `day-slip-lifecycle` | `write` | Tageszettel mit 4 verlinkten Zeilen speichern | db | — |
| `day-slip-lifecycle` | `reload` | Neuladen: alle Links + Sprungziele vorhanden | db | — |
| `day-slip-lifecycle` | `carry` | Offene Zeilen auf Folgetag übernehmen (Links bleiben) | db | — |
| `day-slip-lifecycle` | `no-duplicate-carry` | Erneute Übernahme erzeugt keine doppelten Zeilen | logic | — |
| `day-slip-lifecycle` | `foreign-tenant-blocked` | Schreiben in einen fremden Mandanten wird serverseitig verweigert | db | — |
| `day-slip-lifecycle` | `tenant-scoped-ids` | Export-Schlüssel und lokaler Cache sind am Mandanten getrennt | logic | — |
| `day-slip-lifecycle` | `merge-parallel-edits` | Parallele Änderungen werden über die Zeilen-IDs zusammengeführt | logic | — |
| `day-slip-lifecycle` | `merge-three-way` | Dreiseitige Zusammenführung: Löschung, Formatierung, Reihenfolge, Wiedereröffnung und Metadaten | logic | — |
| `day-slip-lifecycle` | `template-flag-persisted` | Vorlagenentscheidung bleibt nach Speichern und Neuladen erhalten | db | — |
| `day-slip-lifecycle` | `link-state-reconcile` | Verknüpfte Zeilen folgen Erledigung, Wiedereröffnung, Frist und Löschung | logic | — |
| `day-slip-lifecycle` | `local-undo` | Lokales Rückgängig: Übernahme, Vorlage und Verschiebung nur unverändert, bearbeitete Zeile bleibt | logic | — |
| `day-slip-lifecycle` | `template-from-appointment` | Ausschuss-Vorlage zählt nur die Terminkategorie, nie den Titel | logic | — |
| `day-slip-lifecycle` | `start-injection-once` | Vorlage, Wochenplan und Routinen entscheiden einmal pro Tag | logic | — |
| `day-slip-lifecycle` | `week-plan-manual-adoption` | Fehlende Wochenplan-Zeilen bleiben sichtbar und lassen sich nachtragen | logic | — |
| `day-slip-lifecycle` | `navigation-rules` | Frühere Tage lesbar, Zukunft gesperrt | logic | — |
| `day-slip-lifecycle` | `open-past-days` | Offene frühere Tage werden aufgelistet | logic | — |
| `day-slip-lifecycle` | `snooze-presets` | Snooze-Vorschläge ohne doppeltes Ziel | logic | — |
| `day-slip-lifecycle` | `template-decision` | Wochentag-Vorlage nur an unbegonnenen Zetteln, Entscheidung je Tag festgehalten | logic | — |
| `day-slip-lifecycle` | `complete-linked-task` | Abhaken erledigt die verknüpfte Originalaufgabe | db | — |
| `day-slip-lifecycle` | `export-idempotent` | Export trifft dasselbe Ziel ohne Dublette | db | — |
| `day-slip-lifecycle` | `foreign-slip-blocked` | Fremder Zettel bleibt schreib- und lesegeschützt | db | — |
| `day-slip-lifecycle` | `mood-persisted` | Stimmung bleibt nach Speichern und Neuladen erhalten | db | — |
| `day-slip-lifecycle` | `archive-after-reload` | Archiv trennt abgeschlossene und offene Tage nach dem Neuladen | db | — |
| `day-slip-lifecycle` | `delete-undo` | Löschen mit Rückgängig erhält Reihenfolge und Verknüpfung | logic | — |
| `day-slip-lifecycle` | `undo-after-actions` | Abhaken, Löschen und Abschließen lassen sich zurücknehmen | logic | — |
| `day-slip-lifecycle` | `sync-transparency` | Sync-Zustand, Wochenrückblick und Zeilenverlauf sagen die Wahrheit | logic | — |
| `day-slip-lifecycle` | `carry-age` | Dreimal mitgenommene Zeilen tragen ein Alterszeichen und fragen „Noch aktuell?“ | logic | — |
| `day-slip-lifecycle` | `line-shortcuts` | Getippte Kürzel werden erkannt und aufgelöst | logic | — |
| `day-slip-lifecycle` | `outline-rules` | Alt+↑/↓ verschiebt Zeilen, Tab rückt Unterpunkte ein | logic | — |
| `day-slip-lifecycle` | `archive-status` | Archiv trennt erledigt von zugewiesen und bleibt durchsuchbar | logic | — |
| `day-slip-lifecycle` | `cross-day-search` | Volltextsuche filtert Zeilen nach Text, Status, Entität und Zeitraum | logic | — |
| `day-slip-lifecycle` | `close-overview` | Tagesabschluss bündelt Fristen, Zusagen, Aufgaben, Unzugeordnetes und Wiedervorlagen | logic | — |
| `decision-lifecycle` | `dashboard-nudges` | Anstupsen: zehn Sekunden und 24-Stunden-Sperre | logic | — |
| `decision-lifecycle` | `dashboard-nudge-visibility` | Anstups-Hinweis mit relativen Tagen, Ausblenden und Ablauf | logic | — |
| `decision-lifecycle` | `dashboard-voting` | Dashboard: nur eigene ausstehende Abstimmungen, keine eigenen Anfragen | logic | — |
| `decision-lifecycle` | `create` | Entscheidung anlegen (active) | db | — |
| `decision-lifecycle` | `add-participant` | Teilnehmer (sich selbst) hinzufügen | db | — |
| `decision-lifecycle` | `withdraw-responses` | Ja, Nein und Rückfrage speichern und nachweisbar zurücknehmen | workflow | — |
| `decision-lifecycle` | `withdraw-task-vote` | Rücknahme eines Votums an einer verknüpften Aufgabe | workflow | — |
| `decision-lifecycle` | `check-options` | Default-Antwortoptionen prüfen | db | — |
| `decision-lifecycle` | `change-vote-history` | Antwort ändern und den bisherigen Stand im Verlauf behalten | workflow | — |
| `decision-lifecycle` | `decision-attachments` | Anhang-Metadaten an die Entscheidung hängen, lesen und entfernen | workflow | — |
| `decision-lifecycle` | `comments-and-reactions` | Kommentar, Antwort und Emoji-Reaktion speichern und entfernen | workflow | — |
| `decision-lifecycle` | `notifications` | Meldungen entstehen im Mandanten der Entscheidung | workflow | — |
| `decision-lifecycle` | `invitation-dispatch` | Einladungsversand wird serverseitig eingestellt und übernommen | workflow | — |
| `decision-lifecycle` | `lifecycle-notifications` | Frist, Rückzug, Ergebnis und direkte Antwort melden | workflow | — |
| `decision-lifecycle` | `delivery-preferences` | Persönliche Zustellfrequenz und Ruhezeiten respektieren | workflow | — |
| `decision-lifecycle` | `digest-items` | Digest zeigt Einzelmeldungen mit Person und Sprungziel | workflow | — |
| `decision-lifecycle` | `comment-mentions` | Direkte Erwähnungen sofort und außerhalb des Digests zustellen | workflow | — |
| `decision-lifecycle` | `deadline-reminders` | Frist-Erinnerungen 24 h/2 h einmalig und mit Ruhezeiten | workflow | — |
| `decision-lifecycle` | `deadline-rearm` | Verlängerte Frist erinnert Teilnehmende und Ersteller erneut | workflow | — |
| `decision-lifecycle` | `notification-effect-insights` | Wirkungsansicht priorisiert Abschaltungen, Push-Lücken und Trigger-Fehler | logic | — |
| `decision-lifecycle` | `notification-email` | Entscheidungs-Meldungen per E-Mail aus der Outbox | workflow | — |
| `decision-lifecycle` | `creator-deadline-warnings` | Ersteller-Warnung vor Ablauf, bei Überfälligkeit und zu offenen Rückfragen | workflow | — |
| `decision-lifecycle` | `inbox-hygiene` | Anfrage-Meldungen beim Öffnen lesen und beim Archivieren verfallen lassen | workflow | — |
| `decision-lifecycle` | `digest-result-person` | Digest-Ergebnis ohne Person, Kommentar und Reaktion mit Person | workflow | — |
| `decision-lifecycle` | `result-summary` | Ergebniszahlen in Meldung und Digest | workflow | — |
| `decision-lifecycle` | `quiet-push-catchup` | Ruhezeit-Pushes nach Ende der Ruhezeit einmalig nachholen | workflow | — |
| `decision-lifecycle` | `daily-digest` | Optionaler Tagesüberblick über mehrere Entscheidungen und eigene Rückfragen | workflow | — |
| `decision-lifecycle` | `notification-metrics` | Zustellungen, Abschaltquote, Antwortzeit, Anstupser und Trigger-Fehler messen | workflow | — |
| `decision-lifecycle` | `notification-actions` | Aus der Meldung abstimmen und Antwort aktualisieren | workflow | — |
| `decision-lifecycle` | `single-vote-path` | Detailansicht und Link/Matrix schreiben dieselbe Antwortzeile | workflow | — |
| `decision-lifecycle` | `discussion-write-path` | Ersteller-Antwort und Rückfragen laufen serverseitig | workflow | — |
| `decision-lifecycle` | `email-vote-confirmation` | E-Mail-Link stimmt nie ohne Bestätigung ab | logic | — |
| `decision-lifecycle` | `token-security` | Antwortlinks laufen ab, sind widerrufbar und prüfen die Büromitgliedschaft | workflow | — |
| `decision-lifecycle` | `read-access-guards` | Lesende Token- und Matrix-Pfade prüfen die zentrale Berechtigung | workflow | — |
| `decision-lifecycle` | `server-rules` | Frist, Statusübergänge und Antwortoptionen prüft die Datenbank | workflow | — |
| `decision-lifecycle` | `vote-idempotency` | Wiederholte Stimmen ändern nichts und erzeugen keine Duplikate | workflow | — |
| `decision-lifecycle` | `follow-ups` | Brief- und Terminfolgen wendet die Datenbank für jeden Kanal an | workflow | — |
| `decision-lifecycle` | `follow-up-retries` | Fehlgeschlagene Folgeaktionen werden persistent und idempotent wiederholt | workflow | — |
| `decision-lifecycle` | `outcome-rules` | Beschlussermittlung wertet alle Antwortoptionen und die Regel aus | workflow | — |
| `decision-lifecycle` | `digest` | Meldungen werden gebündelt und nur der Digest wird gepusht | workflow | — |
| `decision-lifecycle` | `set-open` | Status auf 'open' | db | — |
| `decision-lifecycle` | `archive` | Archivieren | db | — |
| `decision-lifecycle` | `verify` | Verifikation | db | — |
| `decision-lifecycle` | `search-cursor` | Volltextsuche und Cursor-Seiten für offen und archiviert | workflow | — |
| `decision-lifecycle` | `archive-retention-audit` | Löschsperren, Aufbewahrung und Audit für Entscheidungen | workflow | — |
| `decision-lifecycle` | `nudge-boundary` | Fremde oder unbekannte Entscheidung lässt sich nicht anstupsen | workflow | — |
| `decision-lifecycle` | `deputy-queue-tasks` | Beim Abgeordneten: offene Aufgaben mit Handlungsschritt, verknüpfte Entscheidung ohne Dopplung | workflow | — |
| `decision-lifecycle` | `deputy-queue-approvals` | Beim Abgeordneten: Briefe, Presse, Social und Protokolle aus der Unterschriftenmappe | workflow | — |
| `decision-lifecycle` | `deputy-queue-briefing` | Beim Abgeordneten: Terminbriefing zur Freigabe mit bevorstehendem Termin | workflow | — |
| `decision-lifecycle` | `deputy-queue-requests` | Beim Abgeordneten: entscheidungsreife Terminanfragen | workflow | — |
| `decision-lifecycle` | `deputy-queue-leave` | Beim Abgeordneten: eigene Urlaubs- und Stornierungsanträge | workflow | — |
| `decision-lifecycle` | `deputy-queue-nudges` | Beim Abgeordneten: Freigaben anstupsen, letzte Erinnerung und 24-Stunden-Sperre | workflow | — |
| `decision-lifecycle` | `deputy-queue-handovers` | Beim Abgeordneten: übergebene Vorgangsschritte und Gesprächsanfragen | workflow | — |
| `decision-lifecycle` | `outbox-hardening` | Outbox: Nachttrag, Doppelversand, Worker-Abbruch und Backoff | workflow | — |
| `decision-lifecycle` | `vote-revision` | Rücknahme und Änderung von Voten samt Folgeaktionen | workflow | — |
| `decision-lifecycle` | `phase-model` | Statusmodell: Abstimmung, Rückfragen, Beschluss, Umsetzung, Archiv | workflow | — |
| `decision-lifecycle` | `security-boundaries` | Sicherheit: Mandantengrenzen, RLS, RPC- und Storage-Rechte | workflow | — |
| `decision-lifecycle` | `notification-single-path` | Benachrichtigungen: ein E-Mail-Pfad je Ereignis | workflow | — |
| `decision-lifecycle` | `edit-transaction` | Bearbeiten als Transaktion: Teilnehmerwechsel und Votenschutz | workflow | — |
| `decision-lifecycle` | `typed-references` | Typisierte Verknüpfungen: Brief- und Terminbezug ohne Textmarker | workflow | — |
| `decision-lifecycle` | `nudge-open-decision` | Offene Entscheidung anmahnen: Eintrag, Meldung und 24-Stunden-Sperre | workflow | — |
| `jour-fixe-platform-integration` | `agenda-combine` | Agenda: Hauptpunkt mit Unterpunkten unter anderen Hauptpunkt verschieben | logic | — |
| `jour-fixe-platform-integration` | `agenda-timing` | Agenda: nur Hauptpunkte zählen, Altbestand ohne erfundene Endzeit | logic | — |
| `jour-fixe-platform-integration` | `radar-rules` | Radar: mehrfache Anstupser, 7-Tage-Grenze und abgeschlossene Aufgaben | logic | — |
| `jour-fixe-platform-integration` | `horizon-rules` | Zeitfenster: Redaktion 10, Briefings/Abwesenheiten 14 und Veranstaltungen 60 Tage | logic | — |
| `jour-fixe-platform-integration` | `zombie-points` | Agenda: Zombie-Punkte ab der dritten Verschiebung | logic | — |
| `jour-fixe-platform-integration` | `actual-times` | Agenda: Ist-Zeiten, Rundung und Abweichung | logic | — |
| `jour-fixe-platform-integration` | `meeting-decision-note` | Beschluss: Entscheidungsblock verliert keine bestehende Notiz | logic | — |
| `jour-fixe-platform-integration` | `create` | Sitzung, Hauptpunkt, alle Systemtypen und zwei gleichnamige Entscheidungen | db | — |
| `jour-fixe-platform-integration` | `archive` | Gemeinsamen Sitzungsabschluss ausführen und Stafetten-Aufgabe zurücklesen | workflow | — |
| `jour-fixe-platform-integration` | `retry` | Erneuter Abschluss erzeugt keine zweite Folgeaufgabe | workflow | — |
| `poll-lifecycle` | `create-poll` | Abstimmung mit Slots und Teilnehmern anlegen | db | — |
| `poll-lifecycle` | `confirm-winner` | Gewinner-Slot übernehmen (idempotent, genau ein Termin) | db | — |
| `poll-lifecycle` | `confirm-winner-guards` | Ersteller-, Slot- und Mandantenprüfung | db | — |

## Deklarierter Prüfumfang

### `appointment-briefing-lifecycle`

1. Regeln für Freigabe und Fristvorschlag
2. Aufgabe entsteht beim Vergeben
3. Ball wechselt bei Vorlage
4. Freigabe erledigt Aufgabe
5. Kein Briefing schließt Aufgabe
6. Bevorstehende Termine behalten einen der sieben sichtbaren Plätze vor älteren Wiedervorlagen
7. Entscheidung, Aufgabe, Vorbereitung und Zusage mit gleicher Frist werden gleich eingeordnet
8. Kalenderangabe vor Briefing; ausgeblendete Stichpunkte bleiben ausgeblendet
9. Der Editor „Für den Abgeordneten“ schreibt nur geänderte Terminfelder und behält beim Neuladen den Entwurf
10. Die Kleiderordnung heißt in Kalender, Briefing und Dashboard gleich; alte Kurzcodes bleiben sichtbar
11. Vorschläge nennen ihre Quelle und überschreiben keine manuellen Angaben; eingeklappt nennt der Kopf die Anzahl
12. Markierungen für „Das Wichtigste“ sind Referenzen, auf fünf begrenzt, erst mit der Freigabe sichtbar; verwaiste Markierungen werden gekennzeichnet und beim Speichern entfernt
13. Die Live-Vorschau nutzt dieselbe Karte und Ableitung wie „Als Nächstes“ und speichert nichts
14. Zusagen und Erkenntnisse aus dem Nachbereitungseingang werden als Aufgabe und Kontaktgedächtnis-Eintrag mit Terminbezug gespeichert, ohne bei einem Fehler eine zweite Aufgabe anzulegen
15. Countdown, Abfahrtspuffer, überfällige Abfahrt und Anschlusskonflikte folgen einer Regel; der persönliche Standard ist auch in der Kalenderbearbeitung wählbar
16. Terminvorlagen übernehmen nur gesetzte Werte und bleiben vor dem Speichern änderbar
17. Bestehende Terminvorlagen lassen sich mit denselben Regeln bearbeiten und umbenennen
18. Kalenderangabe vor Briefing, Terminänderung verschiebt Abfahrt und Anschlusskonflikt
19. Nur Entscheidungsberechtigte geben frei; Zuarbeit darf einreichen
20. Termine lassen sich keinem fremden Büro zuordnen
21. Externe Termine nehmen am selben Fokus teil
22. Ein Ladefehler blendet bekannte Termindaten nicht aus
23. Schmale Darstellung nutzt Hinweis- und Kompaktmodus ohne Detailblock

### `appointment-lifecycle`

Keine Prüfungen deklariert.

### `appointment-request-lifecycle`

1. Statussperre bei direktem Schreiben
2. Zusage über die Anwendungs-RPC
3. Verknüpfter Termin
4. Wiederholung erzeugt keinen zweiten Termin

### `daily-briefing-lifecycle`

Keine Prüfungen deklariert.

### `day-slip-lifecycle`

1. Speichern und erneutes Laden
2. Fremder Mandant wird beim Speichern abgewiesen
3. Export-Ziele und lokaler Cache sind je Mandant getrennt
4. Parallele Bearbeitung wird dreiseitig über stabile Zeilen-IDs zusammengeführt (Löschung, Formatierung, Reihenfolge, Wiedereröffnung, Metadaten)
5. Zustandsabgleich verknüpfter Zeilen (erledigt, wieder geöffnet, Frist, gelöscht)
6. Link-Erhalt bei Übernahme
7. Keine doppelte Übernahme
8. Abschluss der verknüpften Originalaufgabe
9. Wochentag-Vorlage, Wochenplan und Routinen entscheiden einmal pro Tag; nur leere Zettel erhalten Vorlage und Plan
10. Ausschuss-Vorlage aus den heutigen Terminarten (Kategorie, auch wiederkehrend)
11. Archivierte Vorlagenentscheidung übersteht Speichern und Neuladen
12. Export trifft dasselbe Ziel ohne Dublette (Aufgabe und Notiz)
13. Schreiben in einen fremden Zettel wird verweigert, fremde Zettel bleiben unlesbar
14. Stimmung übersteht Speichern und Neuladen
15. Archiv trennt abgeschlossene und offene Tage nach dem Neuladen
16. Frühere Tage ohne Abschluss bleiben lesbar
17. Snooze-Vorschläge ohne doppeltes Ziel
18. Löschen mit Rückgängig
19. Abhaken und Tagesabschluss lassen sich zurücknehmen
20. Lokales Rückgängig nimmt nur unveränderte Übernahme, Vorlage und Verschiebung zurück; bearbeitete Zeile bleibt
21. Offline: wartende Tage, Versuchsgrenze, Wochenrückblick, Zeilenverlauf und Wiedervorlage-Grund
22. Alte Punkte: Alter aus Vortagen abgeleitet, dritte Mitnahme, Alterszeichen, dauerhafte Antwort „Noch aktuell?“, Rückgängig und Zusammenführung
23. Getippte Kürzel ohne Automatik
24. Outliner: Alt+↑/↓ verschiebt Zeilen mit Unterpunkten, Tab rückt Unterpunkte ein, Shift+Tab aus
25. Archiv: erledigt/zugewiesen/offen, Suche, Datumsnachbarn
26. Volltextsuche über alle Tage mit Datums-, Status- und Entitätsfiltern und Zeilensprung
27. Tagesabschluss bündelt Fristen, Zusagen, Aufgaben, Unzugeordnetes, Wiedervorlagen und verlangt eine Bestätigung für offene Vortage

### `decision-lifecycle`

1. Ja, Nein und Rückfrage werden gespeichert und nachweisbar zurückgenommen
2. Die Rücknahme eines Votums an einer verknüpften Aufgabe gibt Ball und nächsten Schritt zurück und entfernt den Votum-Eintrag
3. Eine geänderte Antwort schreibt den bisherigen und den neuen Stand in task_decision_response_history
4. Anhang-Metadaten hängen an der Entscheidung, sind für Teilnehmende lesbar und wieder entfernbar (ohne Datei-Upload)
5. Kommentar und Antwort werden gespeichert; Emoji-Reaktionen folgen der Allowlist, sind je Person eindeutig und wieder entfernbar
6. Das Anmahnen speichert den Eintrag mit Absender und Notiz und weist die zweite Mahnung innerhalb von 24 Stunden ab
7. Anstupsen ist auf die eigene offene Entscheidung beschränkt; ohne wartenden Abgeordneten wird abgewiesen
8. Beim Abgeordneten erscheinen offene Aufgaben mit nächstem Schritt; eine verknüpfte Entscheidung ersetzt ihre Aufgabe statt sie zu doppeln
9. Beim Abgeordneten erscheinen Briefe, Pressemitteilungen, Social-Media-Beiträge und Sitzungsprotokolle, die in der Unterschriftenmappe beim Abgeordneten liegen; ein Brief mit Freigabe-Entscheidung erscheint nur einmal
10. Beim Abgeordneten erscheinen zur Freigabe vorgelegte Terminbriefings mit ihrem bevorstehenden Termin; vergangene Termine und die bloße Freigabe-Aufgabe erscheinen nicht zusätzlich
11. Beim Abgeordneten erscheinen entscheidungsreife Terminanfragen einmal mit der vorbereiteten Empfehlung und ihrem Termin; Anfragen ohne Empfehlung und solche mit „Rückfrage nötig“ erscheinen nicht
12. Beim Abgeordneten erscheinen eigene offene Urlaubs- und Abwesenheitsanträge sowie Stornierungswünsche mit ihrem Beginn; genehmigte Anträge und die Anträge anderer Personen erscheinen nicht
13. Freigaben, Briefings, Terminanfragen und Anträge in „Beim Abgeordneten“ lassen sich anstupsen; die Kachel zeigt die letzte Erinnerung mit Absender, und dieselbe Handlung ist für alle Mitarbeiter 24 Stunden gesperrt
14. Beim Abgeordneten erscheinen eigene Vorgänge mit einem an einen Abgeordneten übergebenen nächsten Schritt sowie die eigene offene Gesprächsanfrage; Wiedervorlagen und fremde vertrauliche Vorgänge erscheinen nicht
15. Die Entscheidungsübersicht sucht serverseitig in Titel und Beschreibung und liefert offene wie archivierte Treffer über getrennte, überschneidungsfreie Cursor-Seiten
16. Endgültig löschen ist nur für archivierte, nie verwendete Entscheidungen erlaubt; Voten, Beschlüsse, Folgeaktionen, Kommentare, Anhänge und Verknüpfungen bleiben geschützt, und Aufbewahrungslöschungen werden auditiert
17. Anfrage-, Kommentar-, Reaktions-, Ersteller-Antwort- und Abschlussmeldung entstehen im Mandanten der Entscheidung
18. Der Ersteller erhält vor Ablauf und einmalig bei Überfälligkeit eine Warnung mit der Zahl fehlender Antworten und offener Rückfragen samt Alter der ältesten
19. Eine verlängerte Frist setzt die gespeicherten Erinnerungsstufen zurück, sodass Teilnehmende und Ersteller erneut erinnert werden; beim Vorziehen entstehen keine Doppelungen
20. Der E-Mail-Schalter für Entscheidungs-Meldungen stellt eine Outbox-Zeile ein; Frequenz, Ruhezeiten und Verbuchung werden auf demselben Weg geprüft
21. Die Wirkungsansicht sortiert Abschaltungen nach Quote, erkennt Push-Lücken und stellt Trigger-Alarme nach oben
22. Der Tagesüberblick nennt offene Rückfragen einer eigenen Entscheidung samt Alter der ältesten
23. Teilnehmer-Insert stellt genau eine Einladungs-Versandzeile ein, die der Worker übernimmt und verbucht

### `jour-fixe-platform-integration`

1. Quellenabfragen unter bestehenden Zugriffsrechten
2. Folgeaufgaben mit Zuständigkeit und Verlauf
3. Notizen ändern keine Abstimmung
4. Wiederholung erzeugt keine Duplikate

### `poll-lifecycle`

1. confirm_poll_winner legt genau einen Termin an und verknüpft ihn mit der Abstimmung
2. Zweiter Aufruf (gleicher und anderer Slot) liefert denselben Termin und den tatsächlich gespeicherten Slot
3. Externe Teilnehmer werden als Gäste am Termin angelegt, interne nicht
4. Fremde Slots und unbekannte Abstimmungen werden abgelehnt
5. Fremde Abstimmungen im Mandanten können nicht übernommen werden
6. get_poll_availability verweigert fremde Mandanten

## Funktionsdetails

### `calendar.view` — Terminkalender anzeigen
Stellt Termine in Monats-, Wochen- und Tagesansicht dar, inklusive Quellen, Kollisionen und Statusfiltern.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`, `praktikant`
- **Routen:** `/calendar`
- **Frontend-Komponenten:** `src/features/calendar/components/CalendarView.tsx`
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** —
- **Tabellen:** `appointments`, `appointment_statuses`, `appointment_categories`, `external_events`, `starred_appointments`
- **Abhängigkeiten:** —
- **Selbsttests:** `appointment-lifecycle`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/rollenrechte-matrix.md`

**Nachweise im Quellcode**

- src/features/calendar/components/CalendarView.tsx
- src/features/selftest/scenarios/appointment-lifecycle.ts

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `calendar.private-appointments` — Private Termine und Zeitblöcke
Abgeordnete können private Einzeltermine und Serien mit Titel, Ort und Beschreibung anlegen, bearbeiten und löschen. Für das Team sind nur „Privater Termin“ und der reservierte Zeitraum sichtbar. Die Kalenderfunktion liefert Details ausschließlich an den eigenen Abgeordnetenzugang. Die Kalenderquelle „Private Termine“ erscheint nach dem ersten privaten Termin im Mandanten und lässt sich ein- und ausblenden. Serien werden in Berliner Ortszeit berechnet; Änderungen an einem Serientermin gelten für die gesamte Serie.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`, `praktikant`
- **Routen:** `/calendar`
- **Frontend-Komponenten:** `src/features/calendar/components/CalendarView.tsx`, `src/features/calendar/components/PrivateAppointmentDialog.tsx`
- **Services:** —
- **Hooks:** `src/features/calendar/usePrivateCalendarAppointments.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** `has_private_calendar_source`, `list_private_calendar_appointments`, `save_private_calendar_appointment`, `delete_private_calendar_appointment`, `calendar_private.enable_calendar_source`
- **Tabellen:** —
- **Abhängigkeiten:** —
- **Selbsttests:** `appointment-lifecycle`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- supabase/migrations/20261202430000_private_calendar_appointments.sql
- supabase/migrations/20261202580000_private_calendar_source.sql
- src/features/selftest/scenarios/appointment-lifecycle.ts

**Bekannte Einschränkungen**

- Der Selbsttest prüft die Mandantengrenze. Er beobachtet die Darstellung unter zwei verschiedenen Konten nicht.

**Offene Prüfpunkte**

- Keine.

### `calendar.create-appointment` — Termin anlegen
Legt Termine mit Zeitraum, Ort, Kategorie, Kontakten, Gästen und Vorbereitungsbezug an. Beim Anlegen und Bearbeiten lässt sich eine Ansprechperson für die ausführliche Dashboard-Darstellung hinterlegen. Ohne Auswahl gilt das eigene Büro. Beim Anlegen und Bearbeiten stehen Beitragstyp, Dauer, Dresscode und bis zu fünf einzeln markierbare Stichpunkte für das Dashboard zur Verfügung. Der gemeinsame optionale Editor „Für den Abgeordneten“ bündelt Darstellung, Fahrtzeit, Beitrag mit Dauer, Dresscode, Stichpunkte und Ansprechperson; er steht außer in Terminanlage und Kalenderbearbeitung auch im Kurz- und Langbriefing und schreibt ausschließlich die Dashboard-Spalten des Termins, ohne einen zusätzlichen Datensatz. Der Editor schlägt Ansprechperson aus verknüpften Kontakten, Beitrag und Redezeit aus eindeutigen Programmpunkten sowie die Fahrtzeit aus vorhandenen Logistikdaten vor; jeder Vorschlag nennt seine Quelle und wird nur auf ausdrückliche Auswahl übernommen, ausgefüllte Angaben bleiben unverändert. Ist der Editor eingeklappt, nennt sein Kopf die Anzahl offener Vorschläge, damit sie nicht übersehen werden; übernommen wird dadurch nichts. Für bekannte Orte schätzt er die Fahrtzeit aus Ausgangsort und Zieladresse, kennzeichnet sie als Schätzung und lässt sie vor dem Speichern korrigieren; eine Angabe am Termin oder im Briefing hat Vorrang.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`, `praktikant`
- **Routen:** —
- **Frontend-Komponenten:** `src/features/appointments/components/CreateAppointmentDialog.tsx`, `src/features/appointments/components/DashboardFocusContentFields.tsx`, `src/features/appointments/components/DeputyFocusPanel.tsx`
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** —
- **Tabellen:** `appointments`, `appointment_categories`, `appointment_locations`, `appointment_contacts`
- **Abhängigkeiten:** `calendar.categories-locations`
- **Selbsttests:** `appointment-lifecycle`
- **Unit-Tests:** `src/features/appointments/dashboardFocus.test.ts`, `src/features/appointments/focusSuggestions.test.ts`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/features/appointments/components/DashboardContactField.tsx
- src/features/appointments/components/DashboardFocusContentFields.tsx
- src/features/appointments/components/DeputyFocusPanel.tsx
- src/features/appointments/components/useFocusSuggestionSources.ts
- src/features/appointments/focusSuggestions.ts
- supabase/migrations/20261130190000_appointment_dashboard_content.sql
- supabase/migrations/20261130180000_appointment_dashboard_contact.sql
- src/features/appointments/components/CreateAppointmentDialog.tsx
- src/pages/Index.tsx

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `calendar.edit-move` — Termin bearbeiten und verschieben
Ändert Termine, verschiebt sie im Kalender und erzeugt bei relevanten Änderungen Hinweise an Beteiligte. Zeit- und Ortsänderungen werden in „Heute zuerst“ zur konkreten Vorbereitungshandlung („Terminänderung“, Rang 4, am Termintag Rang 0), wenn die Person die Zuarbeit/Briefing verantwortet; eine bestehende Vorbereitung bleibt der eine Eintrag und nennt die Änderung, freie Hinweise und Termine ohne eigene Vorbereitung lösen keinen Schritt aus. Der Abfahrtspuffer des Termins wird in der Kalenderbearbeitung direkt angezeigt und ist dort neben den Zeitangaben als ganze Zahl von 0 bis 60 Minuten einstellbar; ein leerer Wert bedeutet den persönlichen Standard, und die Änderung wird mit dem bestehenden Termin-Speichervorgang übernommen.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** teilweise
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** `src/features/appointments/change-alerts/AppointmentChangeAlerts.tsx`, `src/components/calendar/AppointmentDetailsSidebar.tsx`
- **Services:** `src/features/appointments/change-alerts/changeModel.ts`, `src/features/appointments/change-alerts/preparationChanges.ts`
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `reset_appointment_reminders_on_move`, `reopen_changed_appointment_briefing`
- **Tabellen:** `appointments`, `appointment_change_alerts`, `appointment_reminder_dispatches`
- **Abhängigkeiten:** `calendar.create-appointment`
- **Selbsttests:** `appointment-lifecycle`, `appointment-briefing-lifecycle`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/features/appointments/change-alerts/AppointmentChangeAlerts.tsx
- src/features/appointments/change-alerts/changeModel.ts
- src/features/appointments/change-alerts/preparationChanges.ts
- src/features/appointments/change-alerts/preparationChanges.test.ts

**Bekannte Einschränkungen**

- Geprüft sind die Verschieberegel für Erinnerungen und das Lesen von Änderungshinweisen. Ein echter Termin wird nicht verschoben; die Hinweise entstehen im Client und nicht über einen Datenbanktrigger.

**Offene Prüfpunkte**

- Keine.

### `calendar.guests` — Gäste und Teilnehmende verwalten
Verwaltet Termingäste, Standardgäste und Zu-/Absagen mit E-Mail-Normalisierung.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** teilweise
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`, `praktikant`
- **Routen:** —
- **Frontend-Komponenten:** `src/features/appointments/components/GuestManager.tsx`, `src/features/appointments/components/DefaultGuestsAdmin.tsx`
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `upsert_appointment_guests`, `normalize_appointment_guest_email`
- **Tabellen:** `appointment_guests`, `default_appointment_guests`, `appointments`
- **Abhängigkeiten:** `calendar.create-appointment`
- **Selbsttests:** `appointment-lifecycle`, `poll-lifecycle`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/features/appointments/components/GuestManager.tsx
- src/features/appointments/components/DefaultGuestsAdmin.tsx

**Bekannte Einschränkungen**

- Geprüft sind Gästeabgleich und RSVP-Regeln bei Einladungen sowie die Gästezeilen aus einer Terminabstimmung. default_appointment_guests und das nachträgliche Entfernen eines Gastes haben keinen Schritt.

**Offene Prüfpunkte**

- Keine.

### `calendar.reminders` — Terminerinnerungen
Versendet In-App-, Push- und optional E-Mail-Erinnerungen gemäß reminder_minutes und verhindert Doppelversand.

- **Kategorie:** automatisiert
- **Implementierung:** implementiert
- **Einbindung:** systemseitig
- **Testabdeckung:** kein Test
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `system`, `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** `supabase/functions/_shared/appointmentReminder.ts`, `src/features/appointments/reminderRules.ts`
- **Hooks:** —
- **Edge Functions:** `send-appointment-reminders`
- **Datenbankfunktionen:** `dispatch_due_appointment_reminders`, `seed_appointment_reminder_type`
- **Tabellen:** `appointments`, `appointment_reminder_dispatches`, `notifications`
- **Abhängigkeiten:** `calendar.create-appointment`
- **Selbsttests:** —
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/operations`

**Nachweise im Quellcode**

- src/features/appointments/reminderRules.ts
- supabase/functions/send-appointment-reminders/index.ts
- supabase/functions/_shared/appointmentReminder.ts

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `calendar.invitations` — Termineinladungen und Kalendereinträge versenden
Erzeugt ICS-Einladungen, versendet sie und stempelt den Versand am Termin.

- **Kategorie:** integration
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Unit-Test
- **Letztes Testergebnis:** unbekannt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** `supabase/functions/_shared/appointmentInvite.ts`, `src/features/appointments/invitations/invitationRules.ts`
- **Hooks:** —
- **Edge Functions:** `generate-calendar-invite`, `send-appointment-invitation`
- **Datenbankfunktionen:** `stamp_appointment_calendar_invite`
- **Tabellen:** `appointments`, `appointment_guests`, `email_logs`
- **Abhängigkeiten:** `calendar.guests`, `integration.email`
- **Selbsttests:** —
- **Unit-Tests:** `supabase/functions/_shared/appointmentInvite.test.ts`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- supabase/functions/_shared/appointmentInvite.ts
- supabase/functions/generate-calendar-invite/index.ts
- supabase/functions/send-appointment-invitation/index.ts

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `appointments.requests` — Terminanfrage stellen und entscheiden
Erfasst Terminanfragen in einer eigenen Tabelle; nur die Entscheiderrolle darf über decide_appointment_request zusagen und damit atomar einen Termin erzeugen. Eilige offene Anfragen (vor dem nächsten Jour fixe, sonst innerhalb von sieben Tagen) erscheinen zusätzlich zwischen den Handlungsschritten von „Heute zuerst“ – für Entscheider, für die Person, die die Anfrage erfasst hat, und für die Person, die die Empfehlung vorbereitet hat und damit die Entscheidung nachhält; je Anfrage bleibt es bei einem Eintrag. Entscheidungsreife Anfragen mit vom Büro vorbereiteter Empfehlung (Zusage, Absage, Vertretung) erscheinen zusätzlich in „Beim Abgeordneten“; Anfragen ohne Empfehlung und solche mit „Rückfrage nötig“ warten noch auf das Büro und erscheinen dort nicht. Im Abgeordneten-Dashboard stehen eilige Anfragen mit dem Chip „Eilig“ unter „Braucht deine Entscheidung“. Die erste eilige Anfrage ist standardmäßig geöffnet. Zusage und Absage verwenden dieselbe Schaltflächenkomponente und dieselben Optionen wie Ja und Nein. Die Büroempfehlung erscheint auch bei eingeklappten eiligen Anfragen als farbiger Chip; geöffnet stehen Empfehlung und Begründung zusammen, und die empfohlene Zusage oder Absage erhält denselben Ring wie bei anderen Entscheidungen. Eilig-Badge und Büro-Chip stehen nebeneinander; die graue Unterzeile nennt Termindatum und gegebenenfalls Uhrzeit, während das Eilig-Badge eine vorhandene Rückmeldefrist zeigt. Geöffnete Anfragen und Entscheidungen haben denselben Zeilenabstand. Im Erfassungsdialog ist „Rückmeldung bis“ immer sichtbar. Die automatische Vorschau nennt Termindatum und Rückmeldefrist als Gründe, sobald sie bis zum Jour fixe (oder ohne Jour fixe innerhalb von sieben Tagen) liegen. „Eilige Entscheidung erforderlich“ wird als eigenes Datenbankfeld gespeichert und ergänzt die automatische Einstufung in den Übersichten. Die Entscheidungszeilen verwenden eine gemeinsame Auswahl, sodass immer nur eine Zeile geöffnet ist.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** `src/components/my-work/MyWorkDashboardTab.tsx`, `src/features/appointment-requests/AppointmentRequestHost.tsx`, `src/features/appointment-requests/AppointmentRequestCreateDialog.tsx`, `src/features/appointment-requests/AppointmentRequestDetailDialog.tsx`, `src/features/appointment-requests/AppointmentRequestList.tsx`, `src/components/task-decisions/DecisionOptionButton.tsx`
- **Services:** —
- **Hooks:** `src/features/appointment-requests/useAppointmentRequests.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** `decide_appointment_request`, `appointment_requests_guard`
- **Tabellen:** `appointment_requests`, `appointments`
- **Abhängigkeiten:** `calendar.create-appointment`
- **Selbsttests:** `appointment-request-lifecycle`, `decision-lifecycle`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/rollenrechte-matrix.md`

**Nachweise im Quellcode**

- src/features/appointment-requests/AppointmentRequestHost.tsx
- src/features/appointment-requests/logic.ts
- src/features/selftest/scenarios/appointment-request-lifecycle.ts
- supabase/migrations/20261205131000_appointment_request_manual_urgency.sql

**Bekannte Einschränkungen**

- Ein direkter Statuswechsel wird durch einen Trigger blockiert; der Negativpfad ist im Szenario geprüft.

**Offene Prüfpunkte**

- Keine.

### `appointments.briefing` — Terminbriefing erstellen
Erstellt Kurz-, 7-Phasen- und Live-Briefings auf einem gemeinsamen preparation_data-Datensatz, erzeugt Folgeaufgaben und zeigt zur Freigabe vorgelegte Briefings mit bevorstehendem Termin in „Beim Abgeordneten“; vergangene Termine verlangen keine Handlung mehr. Im Dashboard für Abgeordnete erscheint bei Terminen ohne Briefing-Auftrag kein Hinweis darauf, weder in „Als Nächstes“ noch in „Dein Tag“. Der gemeinsame Editor „Für den Abgeordneten“ steht im Kurz- und im Langbriefing (Phase Briefing-Freigabe) und schreibt ausschließlich die Dashboard-Spalten des Termins; der preparation_data-Datensatz bleibt dafür unverändert und es entsteht kein zusätzlicher Datensatz. Der Editor schlägt dort Ansprechperson, Beitrag, Redezeit und Fahrtzeit aus verknüpften Kontakten und dem Briefing vor und überschreibt keine manuellen Angaben. Ein Neuladen der Terminabfrage mit demselben gespeicherten Stand verwirft laufende, noch nicht gespeicherte Eingaben nicht; erst ein inhaltlich neuer Terminstand ersetzt den Entwurf. Die Kleiderordnung im Briefing bietet denselben Wortschatz wie Kalender und Dashboard (Sakko, Sakko ohne Krawatte, Anzug mit Krawatte, Business Casual, Leger) statt eigener Kurzcodes; bereits gespeicherte alte Codes werden weiterhin auf dieselbe Bezeichnung abgebildet, unbekannte Altbestände wie „Festlich“ bleiben als zusätzliche Auswahl sichtbar, und ein benutzerdefinierter Text wird unverändert angezeigt. Ohne Fahrtzeitangabe im Termin oder Briefing schätzt er sie für bekannte Orte aus Ausgangs- und Zieladresse, kennzeichnet den Schätzwert und lässt ihn vor dem Speichern korrigieren. Im Kurz- und Langbriefing lassen sich bis zu fünf Aussagen für „Das Wichtigste“ markieren; gespeichert werden nur Referenzen auf die Briefing-Aussage, der Text wird erst mit der Freigabe aus dem Briefing aufgelöst. Wird die markierte Aussage im Briefing gelöscht oder ersetzt, gilt die Markierung als verwaist: Der Editor nennt sie ausdrücklich, sie belegt keinen der fünf Plätze mehr und wird beim Speichern entfernt; gültige Markierungen und eigene Stichpunkte bleiben erhalten. Der gemeinsame Editor zeigt eine Live-Vorschau der Karte „Als Nächstes“ aus den aktuellen Eingaben; sie rendert dieselbe Komponente und dieselbe Ableitung wie das Dashboard und speichert nichts vor dem Speichern der Ansicht. Eingeklappt nennt der Editor-Kopf die Anzahl offener Vorschläge, ohne etwas zu übernehmen. Mandantenbezogene Terminvorlagen liefern Beitrag, Redezeit, Dresscode, Darstellungsmodus und Abfahrtspuffer; übernommene Werte landen im Entwurf und bleiben vor dem Speichern änderbar.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** `/appointment-preparation/:id`
- **Frontend-Komponenten:** `src/features/appointments/components/AppointmentPreparationSidebar.tsx`, `src/features/appointments/briefing/CompactBriefingEditor.tsx`, `src/features/appointments/briefing/AppointmentBriefingStatusCard.tsx`, `src/features/appointments/components/DeputyFocusPanel.tsx`, `src/features/appointments/components/DeputyFocusPreview.tsx`, `src/components/my-work/DeputyFocusCardView.tsx`
- **Services:** —
- **Hooks:** `src/features/appointments/briefing/useBriefing.ts`, `src/hooks/useAppointmentPreparation.tsx`
- **Edge Functions:** —
- **Datenbankfunktionen:** `set_appointment_briefing`, `set_appointment_briefing_depth`, `advance_appointment_briefing`, `complete_appointment_briefing`, `create_briefing_follow_up_task`, `appointment_preparation_ready`, `auto_archive_completed_preparations`, `create_preparation_followup`, `preserve_preparation_task_links`, `record_preparation_history`, `validate_appointment_briefing_status`
- **Tabellen:** `appointment_preparations`, `appointment_preparation_documents`, `appointments`, `tasks`
- **Abhängigkeiten:** `tasks.create`, `integration.ai-suggestions`
- **Selbsttests:** `appointment-briefing-lifecycle`, `decision-lifecycle`
- **Unit-Tests:** `src/features/appointments/briefing.test.ts`, `src/features/appointments/briefingKeyPoints.test.ts`, `src/features/appointments/focusCardModel.test.ts`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/dossier-umsetzungsplan.md`

**Nachweise im Quellcode**

- src/features/appointments/briefing/briefingModel.ts
- src/features/appointments/briefing.ts
- src/features/appointments/briefingKeyPoints.ts
- src/features/appointments/focusCardModel.ts
- src/features/selftest/scenarios/appointment-briefing-lifecycle.ts
- supabase/migrations/20261201020000_briefing_depth_for_office_staff.sql

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `appointments.focus-templates` — Wiederverwendbare Terminvorlagen
Mandantenbezogene Vorlagen für die Angaben „Für den Abgeordneten“: Beitrag, Redezeit, Dresscode, Darstellungsmodus und Abfahrtspuffer. Die Vorlagen werden im gemeinsamen Editor angeboten, übernehmen nur ihre gesetzten Felder in den Entwurf und lassen sich vor dem Speichern der Ansicht ändern; gespeichert wird ausschließlich am Termin, nie automatisch. Mandanten-Admins können eine ausgewählte Vorlage direkt bearbeiten und umbenennen; Name und Werte werden dabei mit denselben Regeln wie beim Anlegen geprüft, entfernte Werte ausdrücklich geleert und doppelte Namen abgewiesen. Lesen dürfen alle Mitglieder, anlegen/ändern nur Mandanten-Admins (RLS). Bewusst eine eigene Tabelle statt appointment_preparation_templates, deren template_data den Briefingaufbau beschreibt.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** `/calendar`, `/appointment-preparation/:id`
- **Frontend-Komponenten:** `src/features/appointments/components/FocusTemplatePicker.tsx`, `src/features/appointments/components/DashboardFocusContentFields.tsx`
- **Services:** —
- **Hooks:** `src/features/appointments/components/useFocusTemplates.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** —
- **Tabellen:** `appointment_focus_templates`, `appointments`
- **Abhängigkeiten:** `appointments.briefing`
- **Selbsttests:** `appointment-briefing-lifecycle`
- **Unit-Tests:** `src/features/appointments/focusTemplates.test.ts`, `src/features/appointments/components/FocusTemplatePicker.test.tsx`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/features/appointments/focusTemplates.ts
- src/features/appointments/components/useFocusTemplates.ts
- src/features/selftest/scenarios/appointment-briefing-lifecycle.ts
- supabase/migrations/20261130270000_appointment_focus_templates.sql

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `appointments.feedback-drafts` — Private Rückmeldungsentwürfe und verzahnte Nachbereitung
Rückmeldungsentwürfe zum laufenden oder vergangenen Termin liegen privat pro Person in appointment_feedback_drafts (RLS nur Eigentümer, kein Admin- oder Bürozugriff) und werden über alle Geräte synchronisiert; lokal bleibt ein Puffer, der beim ersten Laden einmalig in die Datenbank übernommen wird. Erst „Ans Büro senden“ übermittelt den Text als Rückmeldung. Eine Zusage aus der Nachbereitung wird über save_appointment_debrief_memory als Aufgabe und Kontaktgedächtnis-Eintrag (role_note) mit Terminbezug in einer Transaktion gespeichert; schlägt der Eintrag fehl, entsteht auch keine Aufgabe, und ein erneuter Klick legt nichts doppelt an. Erkenntnisse aus demselben Dialog laufen über dieselbe Serverfunktion (ohne Aufgabe) und tragen ebenfalls den Terminbezug; ein direktes Schreiben in contact_briefing_memory gibt es dort nicht mehr. Nachbereitung und Erinnerungen nennen die erwartete Person ausdrücklich („Rückmeldung von …“), statt nur den Termin zu zeigen. „Rückmeldung ans Büro“ zeigt im Kartenkopf keine Terminanzahl.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** `/mywork`, `/appointment-preparation/:id`
- **Frontend-Komponenten:** `src/components/my-work/RunningAppointmentFeedback.tsx`, `src/features/appointments/briefing/OfficeFeedbackCard.tsx`, `src/features/appointments/briefing/OfficeDebriefInboxCard.tsx`, `src/features/appointments/briefing/DebriefQuickActions.tsx`
- **Services:** —
- **Hooks:** `src/features/appointments/briefing/useOfficeFeedbackDrafts.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** `save_appointment_debrief_memory`, `write_debrief_memory`, `create_briefing_follow_up_task`
- **Tabellen:** `appointment_feedback_drafts`, `appointment_feedback`, `contact_briefing_memory`, `tasks`
- **Abhängigkeiten:** `appointments.briefing`
- **Selbsttests:** `appointment-briefing-lifecycle`
- **Unit-Tests:** `src/features/appointments/briefing/feedbackDraftStore.test.ts`, `src/features/appointments/briefing/debriefActions.test.ts`, `src/features/appointments/briefing/officeDebriefInbox.test.ts`, `src/features/appointments/briefing/DebriefQuickActions.preview.test.tsx`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/features/appointments/briefing/feedbackDraftStore.ts
- src/features/appointments/briefing/useOfficeFeedbackDrafts.ts
- src/features/appointments/briefing/debriefActions.ts
- src/features/appointments/briefing/officeDebriefHandoff.ts
- src/features/appointments/briefing/officeDebriefInbox.ts
- src/features/selftest/scenarios/appointment-briefing-lifecycle.ts
- supabase/migrations/20261201010000_private_feedback_drafts.sql
- supabase/migrations/20261201120000_debrief_memory_shared_core.sql

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `appointments.travel-weather-suggestions` — Fahrtzeit-Schätzung und Wetterprognose
Schätzt die Fahrtzeit für bekannte Orte (appointment_locations mit Adresse) aus dem Ausgangsort des Büros (Wahlkreis-, sonst Landtagsadresse aus sender_information) und der Zieladresse. Grundlage sind Luftlinie, ein Straßenfaktor und eine Durchschnittsgeschwindigkeit plus Grundzeit; das Ergebnis wird auf fünf Minuten aufgerundet und im Vorschlag ausdrücklich als Schätzung mit Entfernung und Quelle gekennzeichnet. Eine Fahrtzeit am Termin oder im Briefing hat Vorrang, manuelle Korrekturen bleiben jederzeit möglich; ohne Adresse oder Geokodierung entsteht kein Vorschlag. Das Wetter zeigt eine stündliche Prognose von Bright Sky für den Terminbeginn am aufgelösten Terminort; liegt der Termin in der Vergangenheit oder unmittelbar bevor, erscheint die aktuelle Messung. Die Prognose gilt nur im Prognosehorizont von sieben Tagen und nur für eine Stunde im Abstand von höchstens 90 Minuten zum Terminbeginn; außerhalb dieses Fensters bleibt das Wetter leer, statt die nächstgelegene Stunde eines anderen Tages als Prognose auszugeben. Für typische Achsen des Mandanten (z. B. Wahlkreisbüro ↔ Landtag Stuttgart bzw. Haus der Abgeordneten) ist die Reisezeit verifiziert hinterlegt (65 Min. PKW / 51 Min. IRE 1); sie gilt sofort in beiden Richtungen, ohne Geokodierungsabruf und ohne Luftlinien-Schätzung. Unbekannte Orte bleiben bei der Schätzung.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** `/calendar`, `/appointment-preparation/:id`, `/mywork`
- **Frontend-Komponenten:** `src/features/appointments/components/DashboardFocusContentFields.tsx`, `src/components/my-work/DeputyAppointmentDetails.tsx`
- **Services:** —
- **Hooks:** `src/features/appointments/components/useTravelEstimate.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** —
- **Tabellen:** `appointments`, `appointment_locations`, `sender_information`
- **Abhängigkeiten:** `appointments.briefing`
- **Selbsttests:** `appointment-briefing-lifecycle`
- **Unit-Tests:** `src/features/appointments/travelEstimate.test.ts`, `src/features/appointments/focusSuggestions.test.ts`, `src/utils/dashboard/weatherApi.test.ts`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/features/appointments/travelEstimate.ts
- src/features/appointments/components/useTravelEstimate.ts
- src/utils/dashboard/weatherApi.ts
- src/features/selftest/scenarios/appointment-briefing-lifecycle.ts

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `appointments.transit-connection` — Bahn-/ÖPNV-Verbindung und Fahrtzeit-Brücke
Fragt bei „🚆 Bahn“ kostenfrei die Verbindung über v6.db.transport.rest ab – ohne API-Key, mit 2-Sekunden-Timeout, gebündelten gleichzeitigen Anfragen und kurzem Cache. Wählt die beste Verbindung (pünktlich vor verspätet, wenige Umstiege vor vielen, frühe Ankunft vor später) und zeigt Abfahrt, Ankunft, Zugnummer, Zugtyp, Gleis, Umstiege und die aktuelle Verspätung als Live-Status („Pünktlich“/„+10 Min.“, Ausfälle als „Fällt aus“). Erzeugt einen DB-Navigator-Deeplink für den mobilen Abruf. Bei Netzwerkfehlern, Timeout oder Ausfall der Quelle fällt die Anzeige still auf die Fahrtzeit-Schätzung (PKW/Luftlinie) zurück; es erscheint keine Fehlermeldung.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Unit-Test
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** Keine besondere Rolle deklariert
- **Routen:** `/calendar`, `/mywork`
- **Frontend-Komponenten:** `src/components/calendar/TravelTimeBridge.tsx`, `src/components/my-work/DeputyAppointmentFocus.tsx`, `src/components/my-work/DeputyAppointmentDetails.tsx`
- **Services:** —
- **Hooks:** `src/features/appointments/transit/useTransitConnection.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** —
- **Tabellen:** —
- **Abhängigkeiten:** `appointments.travel-weather-suggestions`
- **Selbsttests:** `appointment-briefing-lifecycle`
- **Unit-Tests:** `src/features/appointments/transit/transportRest.test.ts`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/features/appointments/transit/transportRest.ts
- src/features/appointments/transit/useTransitConnection.ts
- src/features/appointments/travelMode.ts
- src/components/calendar/TravelTimeBridge.tsx
- src/features/selftest/scenarios/appointment-briefing-lifecycle.ts

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `appointments.briefing-live` — Live-Briefing und Nachbereitung
Führt das Briefing im Termin, erlaubt Statusfortschritt und erzeugt Nachbereitungsaufgaben mit Stafette-Feldern.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** `/briefing-live/:id`
- **Frontend-Komponenten:** `src/pages/BriefingLivePage.tsx`, `src/features/appointments/briefing/PendingBriefingNotice.tsx`
- **Services:** `src/features/appointments/briefing/briefingModel.ts`
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `advance_appointment_briefing`, `complete_appointment_briefing`
- **Tabellen:** `appointment_preparations`, `tasks`
- **Abhängigkeiten:** `appointments.briefing`, `integration.transcription`
- **Selbsttests:** `appointment-briefing-lifecycle`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/pages/BriefingLivePage.tsx
- src/features/appointments/briefing/useBriefingEditorView.ts
- src/features/appointments/briefing/debriefActions.ts

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `appointments.debrief` — Nachbereitung und Büro-Feedback
Sammelt Rückmeldungen aus dem Termin, zeigt offene Nachbereitungen und schließt Feedback-Erinnerungen. Nach dem Diktat können Abgeordnete Zusagen bestätigen und regelbasierte Vorschläge vor dem Versand bearbeiten. Mitarbeitende können Zusagen und Fristen in offenen Nachbereitungen ergänzen, ändern oder entfernen. Wie der Zusagen-Vorschlag ankommt, wird ohne Gesprächsinhalt gemessen: erschienene Vorschläge sowie die Ausgänge unverändert gesendet, geändert und verworfen. Fehlende Rückmeldungen werden in „Heute zuerst“ mit der Wartezeit dringlicher und lösen keine neue Frist aus; bewusst als nicht erforderlich geschlossene Termine (`skipped`) stehen dort nicht und werden in der Nachbereitungsliste getrennt von tatsächlich fehlenden geführt, eine Rückmeldung ohne Text gilt als fehlend. Zusagen gegenüber Dritten erscheinen in „Heute zuerst“ ab drei Kalendertagen vor ihrer Frist als wichtige Ergänzung mit der Frist als Bezug, fernere Zusagen bleiben normale Rückläufer, eine Zusage ohne Frist steht als eigener Handlungsschritt. Zusagen und Erkenntnisse aus einem Bericht lassen sich im Nachbereitungseingang ins Kontaktgedächtnis mit Terminbezug übernehmen; eine Zusage wird dabei Aufgabe und Eintrag in einer Datenbanktransaktion, sodass ein fehlgeschlagener Eintrag beim erneuten Klick keine zweite Aufgabe anlegt.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`, `superadmin`
- **Routen:** —
- **Frontend-Komponenten:** `src/features/appointments/briefing/OfficeDebriefInboxCard.tsx`, `src/features/appointments/briefing/OfficeFeedbackCard.tsx`, `src/features/appointments/briefing/DeputyDebriefReview.tsx`, `src/features/appointments/briefing/PromiseHintStatsReadout.tsx`
- **Services:** `src/features/appointments/briefing/officeDebriefInbox.ts`, `src/features/appointments/briefing/officeFeedback.ts`, `src/features/appointments/briefing/officeFeedbackPromises.ts`, `src/features/appointments/briefing/officeFeedbackPromiseHintStats.ts`, `src/features/appointments/briefing/officeDebriefHandoff.ts`
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `list_office_debriefs`, `update_office_debrief`, `save_office_debrief_memory`, `write_debrief_memory`, `close_office_feedback_reminder`, `get_office_feedback_promise_hint_stats`
- **Tabellen:** `appointment_feedback`, `appointment_preparations`, `contact_briefing_memory`, `tasks`
- **Abhängigkeiten:** `appointments.briefing`
- **Selbsttests:** `appointment-lifecycle`, `appointment-briefing-lifecycle`
- **Unit-Tests:** `src/features/appointments/briefing/officeDebriefHandoff.test.ts`, `src/features/appointments/briefing/officeDebriefInbox.test.ts`, `src/features/appointments/briefing/officeFeedbackPromises.test.ts`, `src/features/appointments/briefing/officeFeedbackPromiseHintStats.test.ts`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/features/appointments/briefing/OfficeDebriefInboxCard.tsx
- src/features/appointments/briefing/officeDebriefInbox.ts
- src/features/appointments/briefing/officeDebriefHandoff.ts
- src/features/appointments/briefing/OfficeFeedbackCard.tsx
- src/features/appointments/briefing/PromiseHintStatsReadout.tsx
- supabase/migrations/20261130120000_office_debrief_missing_classification.sql
- supabase/migrations/20261201100000_office_debrief_memory_handoff.sql

**Bekannte Einschränkungen**

- Die Messung liegt als Zähler-JSON in user_preferences (pro Nutzer und Tenant) und hat keine Auswertungsoberfläche; per RLS sind nur die eigenen Zähler sichtbar, eine Gesamtauswertung braucht SQL mit Service-Rolle.
- Ein Vorschlag zählt einmal pro Termin als erschienen, auch wenn mehrere Trigger (Diktat-Ende, Stopp, Weiter) denselben Vorschlag melden; erneutes Diktat zum selben Termin erhöht shown nicht.
- shown zählt auch ohne gesendete Rückmeldung; die Trefferquote ist gegen shown zu rechnen, nicht gegen die Summe der Ausgänge. Abgebrochene Sitzungen bleiben als wirkungslos stehen.
- Die Erhöhung läuft clientseitig und um 500 ms entprellt; ein sofort geschlossener Tab kann die letzte Erhöhung verlieren. Der Zähler wird nie vom Gesprächsinhalt abgeleitet, sondern nur aus Vorschlag und gesendeter Zusage.
- Externe Termine haben keinen Terminbezug im Kalender; dort bleibt die Übernahme aus der Textauswahl als Aufgabe, ein Kontaktgedächtnis-Eintrag entsteht nur für Termine mit Kalenderbezug.

**Offene Prüfpunkte**

- Keine.

### `appointments.feedback` — Termin-Feedback erfassen
Erfasst Feedback zu vergangenen Terminen, erzeugt Feedback-Einträge automatisch und steuert Erinnerungen.

- **Kategorie:** automatisiert
- **Implementierung:** implementiert
- **Einbindung:** systemseitig
- **Testabdeckung:** kein Test
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`, `system`
- **Routen:** —
- **Frontend-Komponenten:** `src/components/dashboard/AppointmentFeedbackWidget.tsx`
- **Services:** —
- **Hooks:** —
- **Edge Functions:** `create-daily-appointment-feedback`
- **Datenbankfunktionen:** `create_appointment_feedback_entry`, `create_appointment_feedback_on_past`, `create_feedback_for_past_appointment`, `dispatch_office_feedback_reminders`, `request_birthday_congratulations`
- **Tabellen:** `appointment_feedback`, `appointment_feedback_settings`
- **Abhängigkeiten:** `calendar.create-appointment`
- **Selbsttests:** —
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- supabase/functions/create-daily-appointment-feedback/index.ts
- src/components/dashboard/AppointmentFeedbackWidget.tsx

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `appointments.preparation` — Terminvorbereitung mit Vorschlägen
Bereitet Termine mit Dokumenten, Themen, Kontaktwissen und KI-Vorschlägen vor.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** teilweise
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** `/appointment-preparation/:id`
- **Frontend-Komponenten:** `src/pages/AppointmentPreparationDetail.tsx`, `src/components/appointment-preparations`
- **Services:** —
- **Hooks:** `src/hooks/useAppointmentPreparation.tsx`, `src/hooks/useAppointmentPreparationShortcuts.ts`
- **Edge Functions:** `generate-preparation-suggestions`, `detect-appointment-district`
- **Datenbankfunktionen:** —
- **Tabellen:** `appointment_preparations`, `appointment_preparation_templates`, `appointment_topics`, `appointment_preparation_documents`
- **Abhängigkeiten:** `appointments.briefing`, `integration.ai-suggestions`
- **Selbsttests:** `appointment-lifecycle`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/pages/AppointmentPreparationDetail.tsx
- src/hooks/useAppointmentPreparation.tsx

**Bekannte Einschränkungen**

- Vorbereitungsstruktur, Checkliste und Notizen sind vollständig geprüft. Vorlagen, Themenverknüpfung und vorbereitete Dokumente haben keinen Schritt.

**Offene Prüfpunkte**

- Keine.

### `appointments.jour-fixe` — Jour-fixe-Agende und Systempunkte
Füllt die Jour-fixe-Agende aus Vorgängen, Aufgaben, Geburtstagen und weiteren Quellen und reserviert Termine.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** `src/components/meetings/PlatformAgendaSection.tsx`
- **Services:** —
- **Hooks:** `src/hooks/useMyWorkJourFixeMeetings.ts`, `src/hooks/useMyWorkJourFixeSystemData.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** `claim_jour_fixe_reservations`, `capture_archived_jour_fixe_task`, `restore_jour_fixe_task_provenance`, `sync_jour_fixe_agenda_timer`, `respond_to_meeting_invitation`
- **Tabellen:** `meetings`, `meeting_agenda_items`, `case_items`, `tasks`
- **Abhängigkeiten:** `meetings.agenda`
- **Selbsttests:** `jour-fixe-platform-integration`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/team-rituals.md`

**Nachweise im Quellcode**

- src/components/meetings/PlatformAgendaSection.tsx
- src/hooks/useMyWorkJourFixeSystemData.ts
- src/features/selftest/scenarios/jour-fixe-platform-integration.ts

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `daily.briefing` — Tagesbriefing und Tageszettel
Erzeugt Tagesbriefings und Tageszettel mit Terminen und Aufgaben, hält Lesebestätigungen fest und archiviert Tageszettel. Die sichtbare Kürzelhilfe öffnet am ?-Button; ? öffnet sie außerhalb des Editors auch als Panel-Kurzbefehl, ein eigener Menüpunkt ist dafür nicht nötig. Die Zeile beginnt links mit kleinem Abstand; das Abhaken zeigt sich als echter, fokussierbarer X-Button bei Hover, Tastaturfokus und auf Touch-Geräten ohne Hover; bestehende Punkte zeigen sofort das X, ohne dass ein Plus dorthin dreht; die neue Zeile trägt vorne dauerhaft ein Plus mit dem grauen Hinweis „Neuen Punkt eintragen“, der beim Schreiben verschwindet, steht im Editor auch unter vorhandenem Text und in der gruppierten Ansicht unter jeder Gruppe außer Verknüpft; in der flachen Ansicht bleiben Anlegezeile und Plus-Button der Werkzeugleiste unter dem Filter „Verknüpft“ aus, während Alle, Dringend und Offen sie unverändert zeigen, wechselt beim Anlegen nicht in die flache Ansicht und kehrt nach dem Bestätigen der Zeile mit Enter zur Gruppe zurück; im Editor erscheint die Anlegezeile erst, wenn die letzte Zeile nicht mehr bearbeitet wird, und richtet sich an deren tatsächlicher Zeilenhöhe und Absatzabstand aus; sie weicht dem Hinweis „weitere Zeilen“ und dem Seitenende aus, statt hineinzuragen oder abgeschnitten zu werden, und der Editor lässt unten Platz zum Scrollen, zieht die Ansicht beim Verlassen der letzten Zeile so weit nach, dass die Anlegezeile sichtbar bleibt, statt sie unbemerkt unter dem Rand verschwinden zu lassen; das X blendet sich erst ein, während der Titel nach innen rückt, damit sich beide nicht überlagern, die Quellvorschau steht als echter, fokussierbarer Typ-Chip (Aufgabe, Notiz, Vorgang, Entscheidung) mit Pfeil rechts, ohne Icon vor dem Titel, und trägt bei verknüpften Zeilen den Status (erledigt, überfällig, heute fällig) als kleines Symbol; unter „Verknüpft“ ohne Treffer erklärt ein Leertext, dass keine verknüpften Punkte vorhanden sind; die Chip-Farben vergibt der Superadmin unter „Workflow-Farben“ plattformweit (dunkle Schrift und dunkler Rand auf heller Fläche, gespeichert in `app_settings`); die Punkte einer Gruppe bleiben enger zusammen. Die sichtbare Triage-Legende ist in 11 px lesbar. Die Einstellungen zeigen Vorlagenkarten mit Zeilen- und Prioritätszahlen, eine Live-Vorschau beim Bearbeiten und eine Löschbestätigung. Einstellungen, Archiv, Suche und Abschlussansicht bieten einen Rückweg zum Zettel. Der heutige Zettel zeigt Filter für alle, dringende, verknüpfte und offene Zeilen mit Zählern; Filter und gruppierte bzw. flache Ansicht werden je Konto und Mandant gemerkt und beim nächsten Öffnen wiederhergestellt, ohne dass der interne Wechsel beim Bearbeiten einer Zeile die gemerkte Wahl überschreibt. Die einklappbaren Gruppen Dringend, Verknüpft und Weitere zeigen jeweils die Zahl sichtbarer offener Zeilen; beim Bearbeiten öffnet sich die flache Editoransicht. Beim ausdrücklichen Öffnen eines Tages mit vorhandenen Zeilen fokussiert die erste sichtbare Listenzeile, nicht der von der gruppierten Liste verdeckte Editor; ein leerer Tag fokussiert den Editor. Beim Zurückkehren aus Editor, Suche oder Triage markiert das vorhandene Sprung-Highlight die Ausgangszeile kurz und blendet die Markierung nach einigen Sekunden wieder aus. Das schwebende Panel ist ein Dialog mit aria-modal und hält Tab/Shift+Tab zyklisch im Panel; Escape bleibt unverändert (zuerst Dialog/Popover, dann Zettel). Heutige Termine werden bei Bedarf als Chips angezeigt und per Klick als Zeile übernommen. Die ersten zwei Termine sind direkt sichtbar, weitere lassen sich aufklappen. Ein Blätterhinweis zählt die Zeilen unterhalb des sichtbaren Ausschnitts. Der Typ-Chip öffnet zuerst eine Vorschau mit Objektart und verfügbaren Details; „Öffnen“ führt zur Quelle. Die Triage lässt sich per Tastatur bedienen: ↑/↓ wandert mit Wrap durch offene Einträge, Home/End springen zur ersten bzw. letzten offenen Zeile, ←/→ wählt das Ziel (Notiz, Aufgabe, Entscheidung), Enter weist es nur dem fokussierten Eintrag zu, danach springt der Fokus auf den nächsten offenen Eintrag und das Ziel bleibt gewählt, Esc geht eine Ebene zurück (Ziel → Liste → Zettel), auch wenn der Fokus auf einem Ziel-Button liegt; Fokus und Legende sind sichtbar, Sammelzuweisungen oder automatisches Abarbeiten gibt es nicht. Shift+F10 öffnet das vorhandene Zeilenmenü an der fokussierten Zeile in Liste oder Editor, setzt den Fokus auf die erste Aktion und gibt ihn mit Esc an die Zeile zurück; das Menü enthält zusätzlich „Neue Zeile darunter“, das eine leere Zeile direkt unter der gewählten Zeile anlegt und den Cursor hineinsetzt, und Strg/⌘+Enter tut dasselbe im Editor. Die tagesübergreifende Volltextsuche durchsucht den gespeicherten Klartext aller Tage des Kontos im gewählten Mandanten, seitenweise und mit Datums-, Status- und Entitätsfiltern; ein Treffer öffnet den Tag und springt zur Zeile. Vergangene Zettel bleiben auch ohne Abschluss lesbar; die Liste offener Vortage öffnet den Tag als Lesefassung und bietet dort „Offene Punkte in heute übernehmen“ an, das nur dessen offene und fällige Zeilen auf den heutigen Zettel legt, während der Vortag die Übernahme vermerkt und die Liste verlässt; ein nachträgliches Abschließen vergangener Tage gibt es nicht. Abhaken, Löschen und der Tagesabschluss lassen sich einige Sekunden lang über „Rückgängig“ in derselben Meldung zurücknehmen: Das Häkchen geht zurück, die gelöschte Zeile kehrt mit Reihenfolge, Link und Zeitstempel an ihren Platz, und ein abgeschlossener Tag wird wieder geöffnet. Auch unveränderte automatisch übernommene Zeilen, automatisch eingefügte Vorlagen und Verschiebungen lassen sich lokal über „Rückgängig“ zurücknehmen; bearbeitete, abgehakte oder zugeordnete Zeilen bleiben stehen, und der Tagesabschluss bleibt beim Wiederöffnen. Bei einer verknüpften Aufgabe bleibt die Originalaufgabe erledigt; sie lässt sich in der Aufgabenansicht wieder öffnen. Getippte Kürzel (+ Aufgabe, ~ Notiz, ? Entscheidung, @Person, >Fälligkeit) belegen die Zuordnung am Tagesende vor. Kürzel mitten in der Zeile wirken beim Abschluss direkt: @Fr/@12.12. schieben die Zeile auf diesen Tag, 14:30 hängt sie an den Termin um diese Uhrzeit, und @Name delegiert sie – die Aufgabe erscheint über ihre Verknüpfung auf dem Zettel der Person. Je Zeile gilt ein Ziel (Wochentag vor Namensvetter); ein zweites Ziel oder eine unmögliche Angabe bleibt Text. Alt+↑/↓ verschiebt eine Zeile samt ihren Unterpunkten, Tab rückt sie zum Unterpunkt der Zeile davor ein und Shift+Tab wieder aus (etwa Pressemitteilung mit drei Teilschritten), höchstens drei Ebenen tief; ohne Zeile davor oder ohne Geschwister bleibt die Zeile stehen, und die Einrückung bleibt im gespeicherten HTML erhalten. Cursor und Auswahl bleiben beim Einrücken und Verschieben an ihrer Stelle in der Zeile, statt ans Zeilenende zu springen. Die Abschlussübersicht nennt vor dem Abschluss an jeder offenen Zeile das Ziel eines Kürzels: @Fr/@12.12. den Ziel-Tag, 14:30 den Termin, damit die Wirkung beim Abschluss nicht überrascht. Das Archiv ist durchsuchbar, per Datum anwählbar und zeigt je Zeile, ob sie erledigt, zugewiesen oder offen ist. Die Stimmung wird einmal im Tagesabschluss erfasst; der separate 14-Tage-Verlauf mit automatischem Zusammenklappen entfällt, und der Wochenrückblick zeigt den Durchschnitt. Tagesvorlagen lassen sich je Wochentag fest zuordnen (Standard: Dienstag Plenartag, Donnerstag Ausschusstag) und werden nur an noch leeren, unbegonnenen Tagen einmalig automatisch eingefügt; steht im Kalender ein Termin vom Typ Ausschuss, gilt die Ausschuss-Vorlage auch an einem anderen Wochentag, während Plenartage und Tage ohne Ausschuss bei der Wochentag-Zuordnung bleiben; dafür zählen nur Terminkategorie und deren Bezeichnung, nie der freie Titel, sodass ein Termin wie „Rücksprache Ausschuss“ den Tag nicht umstellt; Für diese Wahl lädt der Zettel nur die heutigen Terminarten (Kategorie und Bezeichnung, wiederkehrende Termine eingeschlossen) oder nutzt bereits geladene Kalenderdaten, statt beim Start die vollständigen Kalenderdaten abzurufen; die Vorlagenentscheidung wird für den Tag festgehalten, sodass auch ein später geleerter, bereits begonnener Zettel unverändert bleibt. Über „Heute zuerst“ übernommene Aufgaben behalten ihre Verknüpfung ohne doppelte Zeile. Beim Abhaken wird die Originalaufgabe als erledigt gespeichert und bleibt über den Link erreichbar. Parallele Bearbeitung desselben Tages – zwei Tabs, Laptop und Telefon – verliert keine Zeile: Jeder Tag trägt eine Server-Revision (`day_slips.revision`), und `save_day_slip` schreibt nur auf genau der gelesenen Revision. Weicht sie ab, gibt der Server seinen aktuellen Stand zurück, und der Client führt beide Stände zeilenweise über die stabilen `data-line-id` zusammen: Zeilen, die nur eine Seite kennt, werden übernommen, Haken, Quell-Links, Erledigt-Zuordnungen und Tagesflags vereinigt. Ändern beide Seiten dieselbe Zeile, bleibt die lokale Fassung an der Zeile stehen und die fremde bleibt als eigene Kopie (`data-merge-copy`) sichtbar, statt still zu verschwinden. Danach lädt der Editor den vereinigten Stand neu, damit der nächste Tastendruck die fremden Zeilen nicht wieder überschreibt. Bleibt es nach drei Anläufen bei einem Konflikt, steht der Zettel sichtbar als Fehler und wird nicht still verworfen. Der Tageszettel ist durchgängig am Mandanten getrennt: eindeutige Zeile ist (`tenant_id`, `user_id`, `day_key`), Abfragen und RLS verlangen eine aktive Mitgliedschaft im Mandanten, und `save_day_slip` verweigert fremde Mandanten, bevor es eine Zeile anfasst. Beim Konto- oder Mandantenwechsel wird kein Zustand des vorherigen Büros weiterverwendet; wartende Tage bleiben im lokalen Cache des alten Büros und werden dort geschrieben. Export-Ziele leiten ihre ID aus Konto, Mandant, Tag, Zeile und Ziel ab; ein vor der Trennung abgeleiteter Schlüssel dient nur noch dem Wiederfinden eines bereits angelegten Ziels, nie dem Anlegen. Jede verknüpfte Tageszettelzeile folgt dem tatsächlichen Stand ihres Objekts (Aufgabe, Notiz, Vorgang, Entscheidung): Der Abgleich läuft beim Start, bei Fokus/Rückkehr ins Fenster, online, alle 60 Sekunden und nach jedem Realtime-Ereignis, sodass auch verpasste Ereignisse nachgeholt werden. Erledigt hakt die Zeile ab; eine Wiedereröffnung nimmt nur das automatisch gesetzte Häkchen zurück, ein von Hand gesetztes bleibt. Eine gelöschte oder nicht mehr zugängliche Verknüpfung wird gelöst, der Zeilentext bleibt als eigener Eintrag erhalten; eine unveränderte Fristerinnerung verschwindet, sobald ihre Frist auf einen anderen Tag wandert, während auf einen anderen Tag übernommene und bearbeitete Zeilen stehen bleiben. Ein geänderter „nächster Schritt“ eines Vorgangs löst die Zeile vom Schritt, statt beim Abhaken einen fremden Schritt zu schließen. Live-Markierung und nachgeholter Abgleich nutzen dieselben Statusregeln; harte Löschungen lösen über ein eigenes DELETE-Abonnement einen vollständigen, mandantengefilterten Abgleich aus, und ein fehlgeschlagener Lesevorgang wendet gar nichts an – ein Netzfehler löst keine Verknüpfung. Die Statusregeln folgen dem tatsächlichen Schema (`task_decisions_status_check` erlaubt nur active/open/archived; `case_item_status` mit erledigt/archiviert; Notizen mit `is_archived`, `archived_at` und `deleted_at`; Aufgaben gelten nur mit `completed` als erledigt): Eine Entscheidung ist nur archiviert abgeschlossen, eine Notiz auch über `archived_at`, und abgebrochene oder archivierte Aufgaben setzen kein Erledigungshäkchen. Ein Häkchen entsteht nie ohne bestätigte Schreiboperation: Lehnt die Datenbank das Lösen des nächsten Vorgangsschritts ab oder schlägt die Erstellung von Notiz, Aufgabe oder Entscheidung fehl, wird das Häkchen zurückgenommen, die Zeile bleibt offen und der Fehler steht an ihr; nur eine getroffene Zeile oder ein nachgelesener leerer Schritt gilt als erledigt. Der Tageszettel arbeitet offline-first: Zettel, Einstellungen und wartende Fassungen liegen dauerhaft in IndexedDB (Rückfall auf localStorage, wenn IndexedDB fehlt), und ein fehlgeschlagener Serverabruf hält den Zettel nicht mehr auf – zuerst erscheint der lokale Stand, bearbeitbar und mit sichtbarem Hinweis auf den ausstehenden Abgleich; danach wird der Serverstand zusammengeführt. Jede Bearbeitung steht mit Fassung, Zeitpunkt, Versuchszähler und letztem Fehler in einer dauerhaften Warteschlange: je Tag genau eine Fassung, FIFO, bestätigt wird nur die tatsächlich übertragene Fassung, ein Fehlschlag verliert nichts. Automatisch übertragen wird beim Start, bei Fokus, `online`, beim Zurückkehren ins Fenster, periodisch und nach Fehlern mit begrenztem Backoff; Konflikte löst weiterhin die zeilenweise Zusammenführung vor der erneuten Übertragung. Nach drei erfolglosen Anläufen bleibt der Tag sichtbar als Fehler mit „Erneut versuchen“ stehen. Die kontoungebundene Altkopie aus der Zeit vor der Kontotrennung wird nicht mehr automatisch importiert: Sie erscheint nur als ausdrücklicher Hinweis, übernimmt ausschließlich fehlende Tage (eigene Tage und Einstellungen gewinnen immer) und verschwindet von diesem Gerät erst nach bestätigter Speicherung; schlägt das Speichern fehl, bleibt die Altkopie erhalten; ein ausdrücklicher Import oder eine Übernahme startet die Speicherung erneut, statt alte Tage als „wartend“ liegen zu lassen. Gelöscht werden ausschließlich `day-slip-v2`, `day-slip-recurring-v2` und `day-slip-day-templates-v1`, nie eine kontogebundene Kopie. Der gespeicherte Tag folgt einem eindeutigen, versionierten Dokumentmodell (`schemaVersion` 2): Das HTML ist die Inhaltswahrheit, `struckLineIds` der Erledigt-Zustand, `plainText` wird immer daraus abgeleitet, und der Lexical-Editorstand (`nodes`) bleibt nur als treuer Cache erhalten, wenn er zeilengleich zum HTML ist. Lesepfade aus Datenbank, Cache, Offline-Ablage und Altimport normalisieren verlustfrei; die DB-Migration `20261202223000` führt nur die alte Erledigungsliste zusammen und setzt die Version. Für mehrjährige Nutzung lädt der Zettel beim Öffnen nur das Arbeitsfenster (45 Tage) und zusätzlich offene Vortage (bis 120, unabhängig vom Alter); abgeschlossene ältere Tage holt das Archiv seitenweise (30 pro Anfrage, Index `20261202223100`), ein Direktsprung lädt genau einen Tag. Die lokale Kopie in localStorage und IndexedDB bleibt auf Fenster plus ungespeicherte/offene Tage begrenzt, und gespeichert wird weiterhin nur der tatsächlich geänderte Tag statt einer Neuverarbeitung des Bestands. Die IndexedDB-Kopie gilt erst nach dem Abschluss der Transaktion als gespeichert; Schreib- und Löschfehler werden gemeldet, statt einen dauerhaften Stand vorzutäuschen. Sie enthält Zettel, Einstellungen, bestätigte Revisionen sowie je wartender Fassung Basisrevision und Ausgangsstand und wird auch dann geschrieben, wenn localStorage (etwa wegen voller Quota) ausfällt. Ungespeicherte Änderungen behalten über einen Offline-Neustart ihre tatsächliche Basisrevision und den Ausgangsstand; solange die Grundlage unbekannt ist, wird kein Schreibvorgang auf einer frisch geladenen Serverrevision zugelassen. Trifft die lokale Fassung auf einen neueren Serverstand, führt eine dreiseitige Zusammenführung über die stabilen Zeilen-IDs nur die tatsächlich lokal geänderten Zeilen zusammen, sodass veraltete lokale Zeilen weder überschreiben noch als Kopie bestehen bleiben. Sie berücksichtigt Löschungen (nur bei unveränderter Gegenzeile), Formatierung, Reihenfolge, Wiedereröffnung und Erledigt-Zustand sowie Stimmung, Abschluss, Quellen, Auflösungen und Übernahme-/Fristzuordnungen; haben beide Seiten dieselbe Zeile unterschiedlich geändert, bleiben beide Fassungen mit ihrer Formatierung erhalten. Ohne bekannten Ausgangsstand bleibt eine vorsichtige Rückfallebene, die nichts löscht. Die Erstellung des Tagesbriefings listet die Termine des gewählten Tages mit Ausfüllstand und fehlenden Angaben (Briefing-Auftrag, Zuordnung, Frist, Ort, Ansprechperson); unvollständige Termine stehen zuerst. Die Ausführlichkeit (kurz/lang) lässt sich dort direkt setzen, ein offenes oder begonnenes Briefing öffnet sich zum Ausfüllen. Mitarbeiter dürfen dafür die Briefing-Tiefe im eigenen Mandanten setzen; Vergabe und Freigabe bleiben Abgeordneten und Büroleitung vorbehalten. Der Tagesabschluss bündelt die offenen Punkte vor dem Abschluss in fünf Gruppen: Fristen (für heute hinterlegte Erinnerungen oder heute fällige Aufgaben), Zusagen (einer anderen Person versprochene Aufgaben), offene Aufgaben (mit einer Aufgabe verknüpfte Zeilen), unzugeordnete Einträge und Wiedervorlagen. Fällige Wiedervorlagen aus früheren Tagen und offene, nie abgeschlossene Vortage erscheinen mit Datum; der Tag lässt sich erst abschließen, wenn sie übernommen oder ausdrücklich als geprüft bestätigt wurden. So kann kein offener Punkt still mit dem Tag verschwinden. Ein Tagesabschluss bleibt auch ohne Serverbestätigung bestehen und steht als wartender Tag in der Anzeige; nur eine fehlgeschlagene Zuordnung hält den Tag offen. Der Kopf zeigt den Abgleichstand als Symbol neben der Suche: Wolke für abgeglichen, eigenes Übertragungssymbol für laufend, Wolke mit Strich für offline und Warndreieck für Fehler; das Symbol öffnet Offline-Stand, wartende Tage, Fehler und den letzten Verknüpfungsabgleich, und jeder offene Tag lässt sich dort erneut übertragen. Nach drei erfolglosen Versuchen startet nur noch ein ausdrücklicher Wiederholversuch; offene Fassungen werden zusätzlich jede Minute versucht, und die dauerhafte Ablage schreibt ihre Schnappschüsse gebündelt und nacheinander, damit kein älterer Stand einen neueren überholt. Die Suche arbeitet offline über die auf dem Gerät vorhandenen Tage und sagt diese Einschränkung ausdrücklich. Zusammengeführte Zeilen eines anderen Geräts werden gemeldet, statt still als Doppelzeile zu erscheinen. Der Zeilenverlauf zeigt Anlage, Haken, Verschiebung, Verknüpfung, Zuordnung und Wiedervorlage; beim Vertagen lässt sich ein Grund notieren, der beim Fälligwerden und im Verlauf erscheint. Der Wochenrückblick steht direkt über dem Tagesabschluss, fasst die letzten sieben Tage zusammen, und der gestrige Zettel lässt sich als Vorlagenentwurf übernehmen. Alte Punkte tragen das Alterszeichen schon beim Öffnen: Das Alter wird aus gleichem Zeilentext an Vortagen bzw. der carriedTo-Kette abgeleitet und als abgeleitet gekennzeichnet; jede Übernahme zählt mit, ab der dritten Mitnahme trägt die Zeile ein dezentes Alterszeichen, und der Zettel fragt „Noch aktuell?“ mit „Ja, bleibt“ oder „Prüfen“; erledigte oder zugeordnete Zeilen lösen die Frage nicht mehr aus. Der Zähler reist über Tage, übersteht Rückgängig und Zusammenführung (höchster bekannter Stand) und bleibt bei der verlustfreien Normalisierung nur für vorhandene Zeilen erhalten. Die Antwort „Ja, bleibt“ wird dauerhaft am Tag gespeichert und fragt beim nächsten Öffnen nicht erneut; Zusammenführung behält sie, Rückgängig nimmt sie ausdrücklich zurück.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** `src/components/dayslip/daySlipWindow.ts`, `src/components/dayslip/daySlipRepository.ts`, `src/components/dayslip/daySlipDocument.ts`, `src/components/dayslip/daySlipLegacyMigration.ts`, `src/features/briefings/components/TodayBriefingPanel.tsx`, `src/features/briefings/components/BriefingComposerCard.tsx`, `src/features/briefings/components/BriefingAppointmentsOverview.tsx`, `src/components/dayslip/GlobalDaySlipPanel.tsx`, `src/components/dayslip/DaySlipLexicalEditor.tsx`, `src/components/dayslip/DaySlipAppointments.tsx`, `src/components/dayslip/DaySlipCommandHelp.tsx`, `src/components/dayslip/daySlipOutline.ts`, `src/components/lexical/DaySlipLineNode.ts`, `src/components/dayslip/WeekPlanningBanner.tsx`, `src/components/dayslip/daySlipReconcile.ts`, `src/components/dayslip/daySlipLinkStates.ts`, `src/components/dayslip/daySlipLinkStatus.ts`, `src/components/dayslip/daySlipWriteGuard.ts`, `src/components/dayslip/offline/offlineStore.ts`, `src/components/dayslip/offline/changeQueue.ts`, `src/components/dayslip/daySlipSearch.ts`, `src/components/dayslip/daySlipSearchRepository.ts`, `src/components/dayslip/DaySlipSearchView.tsx`, `src/components/dayslip/DaySlipPanelHeader.tsx`, `src/components/dayslip/daySlipCloseOverview.ts`, `src/components/dayslip/DaySlipTriagePanel.tsx`
- **Services:** —
- **Hooks:** `src/features/briefings/hooks/useTodayBriefings.ts`, `src/features/briefings/hooks/useMarkBriefingRead.ts`, `src/features/briefings/hooks/useMyDraftBriefing.ts`, `src/features/briefings/hooks/useBriefingDayAppointments.ts`, `src/components/dayslip/hooks/useDaySlipStore.ts`, `src/components/dayslip/hooks/useDaySlipPersistence.ts`, `src/components/dayslip/hooks/useDaySlipSearch.ts`, `src/components/dayslip/hooks/useDaySlipLineJump.ts`, `src/components/dayslip/hooks/useDaySlipPanelChrome.ts`, `src/components/dayslip/hooks/useDaySlipArchiveView.ts`, `src/components/dayslip/hooks/useDaySlipSettingsForm.ts`, `src/components/dayslip/hooks/useDaySlipDayClose.ts`, `src/components/dayslip/hooks/useDaySlipLineContextMenu.ts`, `src/components/dayslip/hooks/useDaySlipDragDrop.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** `can_view_daily_briefing_receipt`, `get_authored_daily_briefing_read_status`, `validate_daily_briefing_date`, `save_day_slip`, `day_slip_tenant_guard_selftest`, `search_day_slips`, `set_appointment_briefing_depth`
- **Tabellen:** `daily_briefings`, `daily_briefing_reads`, `day_slips`, `tasks`, `quick_notes`, `case_items`, `task_decisions`, `appointments`, `appointment_preparations`, `appointment_contacts`
- **Abhängigkeiten:** —
- **Selbsttests:** `daily-briefing-lifecycle`, `day-slip-lifecycle`
- **Unit-Tests:** `src/components/dayslip/__tests__/daySlipWindow.test.ts`, `src/components/dayslip/__tests__/daySlipPaging.test.tsx`, `src/components/dayslip/__tests__/daySlipDocument.test.ts`, `src/components/dayslip/__tests__/daySlipLegacyMigration.test.ts`, `src/components/dayslip/offline/changeQueue.test.ts`, `src/components/dayslip/offline/offlineStore.test.ts`, `src/components/dayslip/__tests__/GlobalDaySlipPanel.test.tsx`, `src/components/dayslip/__tests__/daySlipNavigation.test.ts`, `src/components/dayslip/__tests__/daySlipShorthand.test.ts`, `src/components/dayslip/__tests__/daySlipArchive.test.ts`, `src/components/dayslip/__tests__/daySlipState.test.ts`, `src/components/dayslip/__tests__/daySlipLocalUndo.test.ts`, `src/components/dayslip/__tests__/daySlipUndo.test.tsx`, `src/components/dayslip/__tests__/DaySlipLexicalEditor.test.tsx`, `src/components/dayslip/__tests__/daySlipLifecycle.test.tsx`, `src/components/dayslip/__tests__/daySlipMerge.test.ts`, `src/components/dayslip/__tests__/daySlipReconcile.test.ts`, `src/components/dayslip/__tests__/daySlipLinkSync.test.tsx`, `src/components/dayslip/__tests__/daySlipLinkStatus.test.ts`, `src/components/dayslip/__tests__/daySlipWriteGuard.test.ts`, `src/components/dayslip/__tests__/daySlipExport.test.ts`, `src/components/dayslip/__tests__/daySlipSearch.test.ts`, `src/components/dayslip/__tests__/daySlipSearchPanel.test.tsx`, `src/features/selftest/scenarios/day-slip-lifecycle.test.ts`, `src/features/selftest/scenarios/daily-briefing-lifecycle.test.ts`, `src/features/briefings/appointmentBriefingReadiness.test.ts`, `src/features/briefings/components/BriefingAppointmentsOverview.test.tsx`, `src/components/dayslip/__tests__/daySlipCloseOverview.test.ts`, `src/components/dayslip/__tests__/DaySlipTriagePanel.test.tsx`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/my-work-architecture.md`

**Nachweise im Quellcode**

- src/components/dayslip/DaySlipList.tsx
- src/components/dayslip/daySlipListModel.ts
- src/components/dayslip/DaySlipAppointments.tsx
- src/components/dayslip/DaySlipPages.tsx
- src/components/dayslip/DaySlipSourcePreview.tsx
- src/components/dayslip/__tests__/DaySlipPages.test.tsx
- src/components/dayslip/__tests__/GlobalDaySlipPanel.test.tsx
- src/components/dayslip/daySlipWindow.ts
- src/components/dayslip/daySlipRepository.ts
- src/components/dayslip/__tests__/daySlipWindow.test.ts
- src/components/dayslip/__tests__/daySlipPaging.test.tsx
- src/components/dayslip/daySlipDocument.ts
- src/components/dayslip/__tests__/daySlipDocument.test.ts
- src/components/dayslip/__tests__/daySlipOutline.test.ts
- src/components/dayslip/__tests__/daySlipTemplateChoice.test.ts
- src/components/dayslip/daySlipLegacyMigration.ts
- src/components/dayslip/__tests__/daySlipLegacyMigration.test.ts
- src/components/dayslip/offline/offlineStore.ts
- src/components/dayslip/offline/changeQueue.ts
- src/components/dayslip/offline/changeQueue.test.ts
- src/components/dayslip/offline/offlineStore.test.ts
- src/components/dayslip/daySlipWriteGuard.ts
- src/components/dayslip/__tests__/daySlipWriteGuard.test.ts
- src/features/briefings/components/TodayBriefingPanel.tsx
- src/features/briefings/hooks/useTodayBriefings.ts
- src/features/briefings/appointmentBriefingReadiness.ts
- src/components/dayslip/GlobalDaySlipPanel.tsx
- src/components/dayslip/daySlipNavigation.ts
- src/components/dayslip/daySlipShorthand.ts
- src/components/dayslip/daySlipArchive.ts
- src/components/dayslip/daySlipState.ts
- src/components/dayslip/daySlipLocalUndo.ts
- src/components/dayslip/daySlipMerge.ts
- src/components/dayslip/daySlipTaskCompletion.ts
- src/components/dayslip/daySlipReconcile.ts
- src/components/dayslip/daySlipLinkStates.ts
- src/components/dayslip/daySlipLinkStatus.ts
- src/components/dayslip/__tests__/daySlipLinkSync.test.tsx
- src/components/dayslip/hooks/useDaySlipStore.ts
- src/components/dayslip/hooks/useDaySlipPersistence.ts
- src/components/dayslip/__tests__/daySlipNavigation.test.ts
- src/features/selftest/scenarios/daily-briefing-lifecycle.ts
- src/features/selftest/scenarios/day-slip-lifecycle.ts
- src/components/dayslip/daySlipSearch.ts
- src/components/dayslip/daySlipSearchRepository.ts
- src/components/dayslip/DaySlipSearchView.tsx
- src/components/dayslip/hooks/useDaySlipSearch.ts
- src/components/dayslip/hooks/useDaySlipLineJump.ts
- src/components/dayslip/__tests__/daySlipSearch.test.ts
- src/components/dayslip/__tests__/daySlipSearchPanel.test.tsx

**Bekannte Einschränkungen**

- Frühere Tage sind schreibgeschützt; abgeschlossen werden kann nur der aktuelle Tag.
- Wochentag-Vorlage, Wochenplan und wiederkehrende Punkte werden als eine Startentscheidung einmal pro Tag getroffen: Vorlage und Wochenplan kommen nur in noch unbegonnene Zettel und auch nach späterem Leeren nicht nachträglich; Routinen höchstens einmal, auch auf einem bereits begonnenen Zettel. Die Entscheidung wird auch dann festgehalten, wenn nichts eingefügt wurde. Manuell gewählte Vorlagen ersetzen sie für den Tag. Fehlende Wochenplan-Zeilen eines bereits begonnenen Zettels zeigt der Zettel mit Anzahl und manueller Übernahme an, statt sie stillschweigend zu übergehen.
- Ausschuss wird nur an der Kategorie des heutigen Kalendertermins erkannt, nicht am freien Titel; die Vorlagenentscheidung wartet auf diese Tagesdaten; dafür werden nur die heutigen Terminarten geladen, nicht die vollständigen Kalenderdaten und bleibt ohne Kalender bei der Wochentag-Zuordnung. Ein Ausschuss-Vortag ohne heutigen Termin wählt keine Ausschuss-Vorlage.
- Aufgabe, Notiz und Entscheidung belegen die Zuordnung nur vor; mehrdeutige Namen und unbekannte Fälligkeiten bleiben Text und werden in der Zuordnung geklärt. @Fr/@12.12. schieben eine Zeile nur auf künftige, nicht abgeschlossene Tage (frühere Tage bleiben Nachweis, ein zweites Schieben ändert nichts); 14:30 hängt sie als Terminzeile an den heutigen Zettel, ohne sie zu entscheiden; @Name erscheint auf dem Zettel der Person als zugewiesene Aufgabe.
- Die Zusammenführung arbeitet auf Zeilen-IDs: Bearbeiten zwei Geräte dieselbe Zeile unterschiedlich, bleiben beide Fassungen sichtbar, statt automatisch eine zu verwerfen; ein solcher Widerspruch wird nicht stillschweigend aufgelöst. Nach einem Offline-Neustart steht dafür die persistierte Basisrevision samt Ausgangsstand zur Verfügung; ohne bekannte Grundlage wird bewusst ein Serverkonflikt erzwungen, statt auf einer frisch geladenen Revision zu schreiben. Trennlinien tragen keine `data-line-id` und werden über ihren Inhalt identifiziert; eine beidseitig unterschiedlich geänderte Trennlinie bleibt deshalb als zweite Linie sichtbar.
- Tageszettel-Zeilen ohne Mandant (Benutzer ohne Profil und ohne Mitgliedschaft) bleiben nach der Migration unverändert bestehen, sind über die RLS aber für niemanden mehr lesbar; sie werden nicht automatisch gelöscht.
- Die Tastatur-Triage ist durch Komponententests abgesichert; eine visuelle Prüfung im Browser mit echten Mandantendaten steht aus.
- Die Volltextsuche durchsucht nur den gespeicherten Klartext des eigenen Kontos im gewählten Mandanten; ungespeicherte lokale Änderungen erscheinen erst nach dem Speichern. Gesucht werden Teilwörter, alle Suchwörter müssen in derselben Zeile vorkommen.
- Der Status einer gefundenen Zeile folgt der Zuordnung vor dem Häkchen: Eine Zeile mit Notiz-, Aufgaben-, Entscheidungs-, Wiedervorlagen- oder Archivziel erscheint als zugewiesen, Wiedervorlage oder archiviert, auch wenn sie zugleich abgehakt ist. „Erledigt“ meint ein Häkchen ohne Zuordnung.
- Status- und Entitätsfilter gelten je Zeile; weil sie im Dokument stehen, wendet der Client sie auf die geladenen Tage an und lädt bei vielen ausgeblendeten Tagen bis zu vier Datenseiten nach. Der Sprung zur Zeile lädt den Treffer-Tag bei Bedarf einzeln nach und markiert die Zeile nur kurz.
- Der Tagesabschluss ordnet Zuordnungsentwürfe den Gruppen Fristen/Zusagen/Aufgaben zu; die Bestätigung für Vortagspunkte wird im Browser gesetzt, der Selbsttest prüft die Regel dahinter. Übernommene Vortagspunkte werden zu heutigen Zeilen und müssen dort erneut zugeordnet werden.
- Offene Vortagspunkte und fällige Wiedervorlagen werden aus den geladenen Tagen (Arbeitsfenster 45 Tage) geprüft; ältere, nie abgeschlossene Tage erscheinen erst nach dem Nachladen im Archiv.
- Das lokale Rückgängig für Übernahmen, automatische Vorlagen und Verschiebungen wirkt nur, solange die betroffenen Zeilen unverändert sind; es gibt kein serverseitiges Rückgängig, und der Tagesabschluss bleibt beim vorhandenen Wiederöffnen.

**Offene Prüfpunkte**

- Keine.

### `calendar.categories-locations` — Terminkategorien und -orte pflegen
Verwaltet konfigurierbare Terminkategorien, Status und Orte in der Administration.

- **Kategorie:** administrativ
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** kein Test
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `admin`, `bueroleitung`
- **Routen:** —
- **Frontend-Komponenten:** `src/components/administration/ConfigurableTypeSettings.tsx`
- **Services:** —
- **Hooks:** `src/hooks/useAppointmentCategories.tsx`
- **Edge Functions:** —
- **Datenbankfunktionen:** `config_delete_guard`, `delete_config_item`, `rename_config_item`, `config_rename_keys`
- **Tabellen:** `appointment_categories`, `appointment_statuses`, `appointment_locations`
- **Abhängigkeiten:** —
- **Selbsttests:** —
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/components/administration/ConfigurableTypeSettings.tsx
- src/hooks/useAppointmentCategories.tsx

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `calendar.polls` — Terminumfrage erstellen
Erstellt Terminumfragen mit Zeitfenstern und Teilnehmenden und wertet Antworten aus.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** `src/features/polls/pollRules.ts`
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `create_appointment_poll_with_details`
- **Tabellen:** `appointment_polls`, `poll_time_slots`, `poll_participants`
- **Abhängigkeiten:** `polls.manage`
- **Selbsttests:** `poll-lifecycle`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/features/polls/pollRules.ts
- supabase/functions/_shared/pollSlotSuggestion.ts

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `calendar.holidays` — Feiertage synchronisieren
Lädt gesetzliche Feiertage und stellt sie Kalender- und Fristberechnungen zur Verfügung.

- **Kategorie:** automatisiert
- **Implementierung:** implementiert
- **Einbindung:** systemseitig
- **Testabdeckung:** kein Test
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `system`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** —
- **Hooks:** —
- **Edge Functions:** `sync-holidays`
- **Datenbankfunktionen:** —
- **Tabellen:** `public_holidays`
- **Abhängigkeiten:** —
- **Selbsttests:** —
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- supabase/functions/sync-holidays/index.ts

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Der Sync-Lauf wurde nicht ausgeführt; Datenquelle und Aktualisierungsintervall sind nicht dokumentiert.

## Regeln

Fachliche Invarianten stehen in [AGENTS.md](../../AGENTS.md); Rollen und Rechte in [rollenrechte-matrix.md](../rollenrechte-matrix.md).
