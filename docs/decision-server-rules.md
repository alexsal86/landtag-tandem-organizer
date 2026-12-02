# Entscheidungen: serverseitige Regeln für Fristen, Status und Optionen

Alle Kanäle (Detailansicht, Schnellabstimmung, E-Mail-Link, Matrix) laufen durch
`decision_response_record`. Damit gelten die Prüfungen überall gleich.

## Berechtigungen im Abstimmungsweg

`decision_response_record` prüft in dieser Reihenfolge:

1. Entscheidung existiert.
2. Status ist `active` oder `open` (nicht archiviert).
3. `response_deadline` ist nicht überschritten.
4. Die Teilnehmerzeile gehört zur Entscheidung.
5. Die Person ist nicht der Ersteller.
6. Die Person ist aktuell Mitglied des Büros der Entscheidung.
7. Die Antwortoption ist in `response_options` konfiguriert.
8. Bei `requires_comment` ist ein nicht-leerer Kommentar vorhanden.

`respond_to_decision` (angemeldet) und `respond_to_decision_with_token`
(E-Mail/Matrix, `service_role`) sind nur Eintrittspunkte; eigene Prüfungen
enthalten sie nicht.

## Fristen

- Nach Ablauf von `response_deadline` lehnt die Datenbank jede Stimme ab
  („Die Antwortfrist dieser Entscheidung ist abgelaufen."), unabhängig vom Kanal.
- Die Antwortseite zeigt den Fristablauf an und deaktiviert die Antwortknöpfe;
  die Entscheidung selbst bleibt lesbar.
- Eine Erstellerin oder die Büroleitung kann die Frist weiterhin verlängern;
  danach sind Antworten wieder möglich.

## Statusübergänge

Erlaubt sind ausschließlich:

| von | nach |
| --- | --- |
| `open` | `active` (veröffentlichen) |
| `active` | `open` (zurück in Entwurf) |
| `open`, `active` | `archived` (abschließen/archivieren) |
| `archived` | `active` (wiederherstellen) |

Alles andere – auch `archived → open` – wird abgewiesen.
`set_decision_status(_decision_id, _status)` ist der Weg für die Oberfläche:
nur Ersteller oder Büroleitung (`is_tenant_config_admin`), mit
`decision_status_transition_allowed` als gemeinsamer Übergangstabelle.
Der Trigger `guard_decision_status_transition` prüft dieselbe Tabelle auch bei
direkten UPDATEs (etwa der automatischen Archivierung), damit kein Client einen
Sprung erzeugen kann. `archived_at`/`archived_by` setzt die Funktion.

## Antwortoptionen

`guard_decision_response_options` verhindert Änderungen an `response_options`,
sobald eine Wurzelantwort existiert oder die Entscheidung nicht mehr offen ist.
Bereits abgegebene Stimmen bleiben damit gültig; neue Optionen erfordern eine
neue Entscheidung.

## Selbsttest

`decision_server_rules_selftest` prüft Fristablehnung über beide Eintrittspunkte,
die Annahme nach Fristverlängerung, die Optionensperre, zulässige und
unzulässige Statuswechsel sowie die Berechtigungsprüfung. Der Schritt
`server-rules` im Szenario `decision-lifecycle` führt ihn aus.
