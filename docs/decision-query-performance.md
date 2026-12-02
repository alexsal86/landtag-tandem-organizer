# Entscheidungen: Abfragen, Indizes, Pagination und Realtime

## Übersichtsabfrage

`loadDecisionOverview` lädt nur noch zwei statt drei Datenmengen und führt sie parallel aus:

- offene/aktive Entscheidungen, mandantenbezogen, sortiert nach Priorität und Erstellzeit, begrenzt auf 200 Zeilen;
- die neuesten archivierten Entscheidungen, begrenzt auf 30 Zeilen.

Teilnehmer, Themen und Profile werden danach in zwei parallelen Abfragen nur für die tatsächlich sichtbaren Entscheidungs-IDs geladen. Die frühere zusätzliche Teilnehmerabfrage mit eingebetteten Entscheidungsdaten entfällt; `participant_id` und `hasResponded` stammen aus der Hauptabfrage. Die Sichtbarkeitsprüfung bleibt unverändert (Ersteller, Teilnehmer, zugewiesene Aufgabe oder `visible_to_all`).

## Pagination

Das Archiv lädt seitenweise: 30 Einträge pro Seite, „Weitere archivierte Entscheidungen laden“ erhöht das Limit und lädt die Übersicht mit dem neuen Limit neu. Offene Entscheidungen bleiben auf 200 begrenzt; die Suche filtert weiterhin clientseitig innerhalb der geladenen Menge.

## Indizes

Migration `20261202220000_decision_query_indexes.sql` ergänzt vier Teil-/Zusammengesetzte Indizes:

| Index | Abfrage |
| --- | --- |
| `idx_task_decisions_overview_active` | Mandant, offene/aktive, nicht archiviert, Priorität/Datum |
| `idx_task_decisions_overview_archived` | Mandant, archiviert, neueste zuerst |
| `idx_task_decision_responses_thread` | Antworten je Entscheidung inkl. Thread-Sortierung |
| `idx_task_decision_comments_feed` | Sidebar-Feed der neuesten Kommentare |

Die bestehenden Indizes auf `tenant_id`, `status`, `decision_id`, `user_id` und `parent_response_id` bleiben erhalten.

## Realtime

- Die Übersicht abonniert `task_decisions` mit `tenant_id`-Filter und aktualisiert gedebounced (300 ms) statt bei jeder Änderung.
- Die Abgeordneten-Kacheln abonnieren Antworten nur noch mit `decision_id=in.(…)`, wenn gezielte IDs vorliegen; ohne IDs bleibt der globale Antwortkanal nötig, weil `task_decision_responses` keine `tenant_id` besitzt. Kanalnamen enthalten jetzt den Mandanten.
- Kommentar-Reaktionen werden nur für die sichtbaren Kommentar-IDs abonniert (`comment_id=in.(…)`), nicht mehr für alle Reaktionen aller Entscheidungen.

## Cache-Schlüssel

Der My-Work-Cache lautet jetzt `["my-work-decisions", tenantId, userId]`. Ein Mandantenwechsel kann damit keine Daten des vorherigen Mandanten anzeigen; Invalidierungen über das Präfix `["my-work-decisions"]` bleiben gültig.

## Nicht geprüft

Die Migration ist ohne Supabase-Instanz nicht ausgeführt; `EXPLAIN`-Pläne und die tatsächliche Realtime-Zustellung wurden nicht gemessen. Die Oberfläche wurde nicht im Browser geprüft.
