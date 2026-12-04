# Fraktionsverfahren in der bestehenden Entscheidungsengine

Die Migration `20261204001900` bereitet Beschlüsse, Mitzeichnungen und fachliche Freigaben vor. Die neue Funktion `create_fraktion_decision` legt eine unveränderliche Entwurfsfassung ab und ruft anschließend den vorhandenen `create_work_decision` auf. Teilnehmende, Antworten, Antwortoptionen, Fristen, Beschlussregeln, Phasen und Abschluss verwenden die bestehenden Entscheidungstabellen und zentralen RPCs.

Die Folge-Migration `20261204002301` vervollständigt die Vorbereitung: Sie schließt den zentralen Lesepfad an die Fraktionsmitgliedschaft an und sperrt das endgültige Löschen einer Entscheidung mit aufbewahrter Fassung. Die vorbereitete Migration bleibt unverändert, weil sie bereits auf main liegt und über den Deploy-Workflow angewendet worden sein kann.

## Freischaltung

Die private Tabelle `fraktion_decision_release` ist leer. API-Konten, Plattformkonten und `service_role` haben keine Tabellenrechte. Eine Freischaltung erfordert eine gesondert geprüfte Migration mit mandantengenauem Eintrag, Zeitpunkt und Abnahmenachweis. Zusätzlich muss jede benötigte Aktion ausdrücklich in `action_permissions` konfiguriert werden. Die Migration trägt keine Standardfreigaben ein.

Der Push auf main kann die Vorbereitungsmigration über den bestehenden Deploy-Workflow installieren. Die produktive fachliche Freischaltung bleibt gesperrt.

Der PGlite-Isolationstest `scripts/test-fraktion-decisions.mjs` wurde ausgeführt und prüft die Datenbankregeln ohne Freischaltung. Er ist kein Laufzeit- oder Sicherheitsabnahmenachweis: Reale JWT-Sitzungen, eine echte Supabase-/PostgreSQL-Instanz, Storage, Realtime und die Oberfläche bleiben ausstehend.

## Vervollständigung

Die Migration `20261204002301` ändert ausschließlich die vorbereitete Engine, nicht die Freischaltsperre:

- `can_access_decision` und `user_can_access_task_decision` verwenden den erweiterten Mitgliedschaftshelfer. Erst damit greift `fraktion_decision_read` nach einer Freischaltung auch für Fraktionsmitglieder. Ohne diese Ergänzung wären Lesen, Anhänge, Kommentare und Reaktionen trotz erlaubter Aktionen leer, weil `can_access_decision` weiterhin `is_tenant_member` und damit nur Büros prüft.
- Eine aufbewahrte Fassung blockiert das endgültige Löschen ihrer Entscheidung ausdrücklich mit `42501`. Der aufschiebbare Fremdschlüssel hätte das Löschen erst beim Commit mit `23503` und ohne verständliche Meldung scheitern lassen. Der Trigger gilt für `delete_decision`, `service_role` und direkte `DELETE`s; die RLS-Sperre bleibt die erste Verteidigungslinie.
- Die Ergänzung ist idempotent und läuft nach `20261204001900` sowie nach den zwischenzeitlichen Migrationen `20261204002100`, `20261204002200` und `20261204002300` (Gesetzesmarkierung). Die Tageszettel-Entwicklung bleibt unberührt.
- Alle Entscheidungs-RPCs behalten den ausdrücklichen Mandantenparameter aus `20261202320000`; die mandantenlosen Überladungen bleiben für `authenticated` gesperrt. Der Mandantenwechsel leert den Query-Client und setzt den aktiven Scope neu, sodass keine Antwort, Fassung oder Teilnehmerzeile aus dem vorherigen Mandanten weiterverwendet wird. Bei HTTP-Aufrufen muss `x-tenant-id` dem gewählten Fraktionsmandanten entsprechen.
- Es gibt weiterhin keine Standardfreigabe: `private.fraktion_decision_release` bleibt leer, `action_permissions` erhält keinen Fraktionsstandard, und alle sechs Aktionen bleiben ohne ausdrücklich konfigurierte Regel gesperrt.

## Tests

`scripts/test-fraktion-decisions.mjs` prüft die echten Migrationen `20261204001900` und `20261204002301` in einer isolierten PGlite-Datenbank:

- **Positiv:** Freischaltung und konfigurierte Aktionen, Rollenrechte aller vier Fraktionsrollen, Anlegen eines Beschlusses, idempotente Wiederholung, SHA-256-Fassung, zentrale Lese- und Fähigkeitspfade, persönliche Stimme, Mitzeichnung, fachliche Freigabe, Erstellerantwort, Feststellung durch die Geschäftsführung.
- **Negativ:** fehlende Freischaltung, fremder `x-tenant-id`-Kontext, Creator als Teilnehmender, leere Teilnehmerliste, unbekannte Verfahrensart, typfremde Teilnahme (Fraktionsverwaltung bei Mitzeichnung, Fraktionsmitglied bei fachlicher Freigabe), fremde Stimme, Stimme ohne eigene Teilnehmerzeile, Fremdänderung der Erstellerantwort, Übertragung von Teilnahmen, direkter INSERT ohne Fassung, Löschen der Fassung, endgültiges Löschen der Entscheidung, Dienstkonto-Schreibpfad.
- **Regression:** Büro-Entscheidungen bleiben unverändert lesbar; nach Entzug der Freischaltung sind Fähigkeiten, Lesen und Fassungsabruf wieder gesperrt; die Freischalttabelle bleibt leer.

Der Test läuft gegen ein minimales Schema mit den vorhandenen Entscheidungsschnittstellen. Er ersetzt keine Sicherheitsabnahme gegen die vollständige Anwendung und keine realen JWT-, Storage- oder Realtime-Pfade.

## Berechtigungen und Kontext

| Aktion | Konfigurierbare Rollen |
| --- | --- |
| `fraktion.decisions.read` | Alle vier Fraktionsrollen |
| `fraktion.decisions.manage` | Geschäftsführung und parlamentarische Beratung |
| `fraktion.decisions.vote` | Alle vier Fraktionsrollen |
| `fraktion.decisions.cosign` | Geschäftsführung, parlamentarische Beratung und Fraktionsmitglied |
| `fraktion.decisions.approve` | Parlamentarische Beratung |
| `fraktion.decisions.finalize` | Geschäftsführung |

Diese Rollenlisten begrenzen die konfigurierbaren Aktionsregeln. Sie gewähren allein keine Aktion. Objektregeln wie Ersteller, Teilnahme und Sichtbarkeit gelten zusätzlich.

Bei HTTP-Aufrufen muss `x-tenant-id` exakt dem gewählten Fraktionsmandanten entsprechen. Die bestehenden Bürohelfer und `matches_office_request` bleiben der Bürostandard. Nur die ausdrücklich aufgeführten Entscheidungsfunktionen verwenden den erweiterten Mitgliedschaftshelfer. Die organisatorische Bürozuordnung und das Lesemuster der Fachvermerke gewähren keine Entscheidungsrechte.

Eine persönliche Antwort verlangt das eigene authentifizierte JWT, aktive Fraktionsmitgliedschaft und die eigene Teilnehmerzeile. Die jeweilige Aktion für Stimme, Mitzeichnung oder Freigabe wird erneut geprüft. Dienstkonten und Tokenabstimmungen erfüllen diese Bedingung nicht.

## Unveränderliche Fassung

`p_draft` enthält mindestens `version` und `body`. Die Datenbank speichert den vollständigen JSON-Inhalt und seinen SHA-256-Wert zusammen mit Verfahrensart, Mandant, Ersteller und Zeitpunkt. Alle Teilnehmenden eines Verfahrens antworten damit auf dieselbe Fassung. Der Client kann den Hash nicht setzen.

Titel, Beschreibung, Optionen, Regel, Frist, Sichtbarkeit und Ersteller sind nach der Anlage eingefroren. Änderungen brauchen ein neues Verfahren mit neuer Fassung. Die bestehende Abstimmungshistorie und die aktuelle Antwort bleiben der Stimmennachweis. Die unveränderliche Fassung wird aufbewahrt und blockiert die endgültige Löschung ihres Entscheidungsobjekts.

Eine Mitzeichnung wird durch die vorhandenen Antwortoptionen und deren Ergebnissemantik ausgewertet. Das Speichern einer Antwort ist eine persönliche Erklärung. Erst `decide_decision` stellt das Ergebnis nach der konfigurierten Beschlussregel fest. Es gibt keine automatische Zustimmung durch eine Rolle oder Zuordnung.

## Folgeaktionen und Grenzen

Die vorhandenen Folgeaktionspfade bleiben zuständig. Ein Fraktionsverfahren kann bei der Anlage keine Büroaufgabe, Büroakte oder Bürofallposition referenzieren. Büroaktionen wie Briefversand, Terminanlage und Aufgabenanlage bekommen durch die Erweiterung keine Fraktionsberechtigung. Deren gezielte Freigabe setzt eine separat geprüfte Fraktionsaktion und einen nachweislich passenden Zielmandanten voraus.

Die bestehende Oberfläche wird durch die zentralen Funktionen in `src/features/decisions/api.ts` vorbereitet. Eine produktive Freischaltung und ein vollständiger Fraktions-Dialog sind noch nicht abgenommen.

## Verbindliche Abnahme vor Freischaltung

- Reale JWT-Sitzungen in Fraktion F sowie Büro A und B, einschließlich Mehrfachmitgliedschaft, Kontextkonflikten und Mitgliedschaftsentzug.
- Vollständige RLS- und RPC-Prüfung aller Entscheidungs-Kindtabellen, Listen, Suche, Profile, Storage und Realtime.
- Fassungsschutz bei parallelem Erstellen, Antworten, Bearbeiten, Teilnehmerwechsel, Rücknahme und Abschluss.
- Identische Ergebnissemantik für alle vorhandenen Beschlussregeln und frei konfigurierte Antwortoptionen.
- Persönliche Antworten über Dienstkonten, Einladungs-Token und Matrix werden abgewiesen.
- Folgeaktionen bleiben innerhalb ihres ausdrücklich autorisierten Mandanten. Fehler und Wiederholungen erzeugen keine doppelten Effekte.
- Ablauf der Frist, Rollenentzug und Entzug einzelner Aktionsrechte wirken beim nächsten Serverzugriff.
- Abnahme der Benutzeroberfläche mit mandantenbezogenen Cache-Schlüsseln und Entwurfsversion vor jeder Erklärung.

Der bestehende Zugriffsschutz-Selbsttest enthält einen Schritt für die geschlossene Freischaltsperre. Er ersetzt die ausstehenden Abnahmefälle nicht.
