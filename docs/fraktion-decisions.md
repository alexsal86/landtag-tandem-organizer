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

## Politische und administrative Verfahren

`beschluss` ist die politische Entscheidung der Fraktion. Sie wird von Abgeordneten mit persönlichem Stimmrecht getragen:

- Teilnehmende eines politischen Beschlusses müssen aktive `fraktionsmitglieder` oder über die Zuordnung ihres Büros abgeleitete `abgeordneter` sein. Geschäftsführung, parlamentarische Beratung und Fraktionsverwaltung können das Verfahren vorbereiten, verwalten und begleiten, aber weder als Stimmberechtigte aufgenommen werden noch eine persönliche Stimme abgeben.
- Die Rolle `abgeordneter` entsteht ausschließlich aus einer aktiven `fraktion_buero_links`-Zuordnung des eigenen Büros (Migration `20261204010200`). Sie wird nie von Hand vergeben: `set_fraktion_membership` und `provision_fraktion_user` lehnen sie ab. Endet die Zuordnung oder die Abgeordnetenrolle im Büro, endet die Mitgliedschaft; Fassungen und Stimmen bleiben erhalten. Abgeordnete lesen Fraktionsverfahren, aber keinen Fraktionsarbeitsbereich, keine Berater-Werkbank und keine Arbeitskreise.
- Die konfigurierte Aktion `fraktion.decisions.vote` bleibt eine notwendige Aktionsprüfung, ist für den politischen Beschluss aber nicht ausreichend. Zusätzlich gilt die Rolle `fraktionsmitglied` oder der abgeleitete `abgeordneter`.
- Die persönliche Stimme verlangt die eigene authentifizierte Teilnehmerzeile. Dienstkonten, Tokenwege und Stellvertretungen können keine persönliche Abgeordnetenstimme abgeben; die vorhandene Prüfung bleibt zuständig.
- Der Ersteller kann nicht Teilnehmender seines eigenen politischen Beschlusses werden, auch nicht über die Teilnehmerverwaltung.

`mitzeichnung` und `fachliche_freigabe` sind administrative Verfahrensarten und bleiben getrennt:

- `mitzeichnung` nutzt `fraktion.decisions.cosign` und die vorhandenen Antwortoptionen.
- `fachliche_freigabe` nutzt `fraktion.decisions.approve`.
- Für beide gelten die vorhandenen Teilnehmer- und Aktionsprüfungen aus `20261204001900` unverändert.

Büroentscheidungen bleiben unberührt. Sie besitzen keine Fraktionsfassung und laufen weiterhin ausschließlich über die bestehenden Büroregeln und den vorhandenen Schreibpfad.

Die Folge-Migration `20261204002302` ergänzt nur diese Unterscheidung. Lesepfad, unveränderliche Fassung und Löschsperre aus `20261204002301` werden nicht wiederholt.

## Tests

`scripts/test-fraktion-decisions.mjs` prüft die echten Migrationen `20261202300000`, `20261204001900`, `20261202010000`, `20261202040000`, `20261204002301`, `20261204002302` und `20261204002900` in einer isolierten PGlite-Datenbank:

- **Positiv:** Freischaltung und konfigurierte Aktionen, Rollenrechte der vier Fraktionsrollen (Lesen, Verwalten, Mitzeichnen, Freigeben), Anlegen eines politischen Beschlusses mit zwei `fraktionsmitgliedern`, idempotente Wiederholung, SHA-256-Fassung, zentrale Lese- und Fähigkeitspfade, persönliche Stimme über den vorhandenen `respond_to_decision`-Pfad, Mitzeichnung, fachliche Freigabe, Erstellerantwort, Feststellung durch die Geschäftsführung sowie eine unveränderte Büroentscheidung über denselben Schreibpfad.
- **Negativ:** fehlende Freischaltung, fremder `x-tenant-id`-Kontext, Creator als Teilnehmender, leere Teilnehmerliste, unbekannte Verfahrensart, politischer Beschluss mit parlamentarischer Beratung als Teilnehmende, typfremde Teilnahme (Fraktionsverwaltung bei Mitzeichnung, Fraktionsmitglied bei fachlicher Freigabe), Stimme ohne eigene Teilnehmerzeile, Fremdänderung der Erstellerantwort, Übertragung von Teilnahmen, direkter INSERT ohne Fassung, Löschen der Fassung, endgültiges Löschen der Entscheidung, Dienstkonto-Schreibpfad.
- **Mitzeichnungsworkflow:** parlamentarische Beratung legt ein Verfahren an, beide Abgeordneten geben ihre persönliche Stimme über `respond_to_decision` ab, die Beratung darf den Beschluss über `decide_decision` nicht feststellen (42501), und die Geschäftsführung stellt ihn über denselben Pfad fest; Ergebnis, `decided_at` und Fassung werden geprüft.
- **Mitgliedschaftsentzug:** nach Deaktivierung der Mitgliedschaft sind Fähigkeiten, Lesen, Fassung und persönliche Stimme gesperrt.
- **Regression:** Büro-Entscheidungen bleiben unverändert les- und abstimmbar; nach Entzug der Freischaltung sind Fähigkeiten, Lesen und Fassungsabruf wieder gesperrt; die Freischalttabelle bleibt leer.

Der Test lädt neben den Fraktionsmigrationen die allgemeine Beschlussermittlung `20261202300000` in produktiver Reihenfolge sowie die vorhandenen Schreibpfade `20261202010000` und `20261202040000`. Er antwortet über `respond_to_decision` und stellt den Beschluss über `decide_decision` fest, nicht über vereinfachte Testfunktionen. Er ersetzt weiterhin keine Sicherheitsabnahme gegen die vollständige Anwendung und keine realen JWT-, Storage- oder Realtime-Pfade.

### Abnahme vom 4. Dezember 2026

Geprüfter Stand: `4b8705976` (Integration) plus die nicht produktiv freigegebenen Abnahmekorrekturen im Arbeitsbaum.

| Prüfung | Ergebnis |
| --- | --- |
| Anlegen durch parlamentarische Beratung | bestanden (`create_fraktion_decision`) |
| Persönliche Stimme zweier Abgeordneter | bestanden (`respond_to_decision`) |
| Feststellung durch Beratung | abgewiesen (`42501`, `decide_decision`) |
| Feststellung durch Geschäftsführung | bestanden (`decide_decision`, Ergebnis `accepted`) |
| Mitgliedschaftsentzug | Fähigkeiten, Lesen, Fassung und Stimme gesperrt |
| Verbindliche Entwurfsfassung und Löschsperre | bestanden |
| Büro-Entscheidung als Regression | bestanden |
| PGlite-Lauf | `node scripts/test-fraktion-decisions.mjs` |
| Typecheck | `typecheck:baseline-global` und `typecheck:hooks-batch1` bestanden |
| Fokussierte Vitest-Läufe | 79 Tests in Entscheidungen, Realtime und Benachrichtigungen bestanden |

Nicht abgenommen: echte JWT-/RLS-/Supabase-Sitzung, Storage, Realtime-Zustellung, Browserlauf, Matrix-/E-Mail-Zustellung und Mehrverbindungs-Parallelität (`test-decision-concurrency.mjs` benötigt `DECISION_TEST_DATABASE_URL`). Die Freischaltsperre bleibt deshalb erhalten.

## Berechtigungen und Kontext

| Aktion | Konfigurierbare Rollen |
| --- | --- |
| `fraktion.decisions.read` | Alle vier Fraktionsrollen und der abgeleitete `abgeordneter` |
| `fraktion.decisions.manage` | Geschäftsführung und parlamentarische Beratung |
| `fraktion.decisions.vote` | Aktion für alle vier Fraktionsrollen und den abgeleiteten `abgeordneter`; politische Stimme nur `fraktionsmitglied` oder abgeleiteter `abgeordneter` |
| `fraktion.decisions.cosign` | Geschäftsführung, parlamentarische Beratung und Fraktionsmitglied |
| `fraktion.decisions.approve` | Parlamentarische Beratung |
| `fraktion.decisions.finalize` | Geschäftsführung |

Diese Rollenlisten begrenzen die konfigurierbaren Aktionsregeln. Sie gewähren allein keine Aktion. Objektregeln wie Ersteller, Teilnahme und Sichtbarkeit gelten zusätzlich. Bei einem politischen `beschluss` ist die Aktion `fraktion.decisions.vote` außerdem nur zusammen mit der Rolle `fraktionsmitglied` oder dem abgeleiteten `abgeordneten` wirksam; Mitzeichnung und fachliche Freigabe bleiben eigene Aktionspfade.

Bei HTTP-Aufrufen muss `x-tenant-id` exakt dem gewählten Fraktionsmandanten entsprechen. Die bestehenden Bürohelfer und `matches_office_request` bleiben der Bürostandard. Nur die ausdrücklich aufgeführten Entscheidungsfunktionen verwenden den erweiterten Mitgliedschaftshelfer. Die organisatorische Bürozuordnung und das Lesemuster der Fachvermerke gewähren keine Entscheidungsrechte.

Eine persönliche Antwort verlangt das eigene authentifizierte JWT, aktive Fraktionsmitgliedschaft und die eigene Teilnehmerzeile. Die jeweilige Aktion für Stimme, Mitzeichnung oder Freigabe wird erneut geprüft. Dienstkonten und Tokenabstimmungen erfüllen diese Bedingung nicht.

## Unveränderliche Fassung

`p_draft` enthält mindestens `version` und `body`. Die Datenbank speichert den vollständigen JSON-Inhalt und seinen SHA-256-Wert zusammen mit Verfahrensart, Mandant, Ersteller und Zeitpunkt. Alle Teilnehmenden eines Verfahrens antworten damit auf dieselbe Fassung. Der Client kann den Hash nicht setzen.

Titel, Beschreibung, Optionen, Regel, Frist, Sichtbarkeit und Ersteller sind nach der Anlage eingefroren. Änderungen brauchen ein neues Verfahren mit neuer Fassung. Die bestehende Abstimmungshistorie und die aktuelle Antwort bleiben der Stimmennachweis. Die unveränderliche Fassung wird aufbewahrt und blockiert die endgültige Löschung ihres Entscheidungsobjekts.

Eine Mitzeichnung wird durch die vorhandenen Antwortoptionen und deren Ergebnissemantik ausgewertet. Das Speichern einer Antwort ist eine persönliche Erklärung. Erst `decide_decision` stellt das Ergebnis nach der konfigurierten Beschlussregel fest. Es gibt keine automatische Zustimmung durch eine Rolle oder Zuordnung.

## Folgeaktionen und Grenzen

Die vorhandenen Folgeaktionspfade bleiben zuständig. Ein Fraktionsverfahren kann bei der Anlage keine Büroaufgabe, Büroakte oder Bürofallposition referenzieren. Büroaktionen wie Briefversand, Terminanlage und Aufgabenanlage bekommen durch die Erweiterung keine Fraktionsberechtigung. Deren gezielte Freigabe setzt eine separat geprüfte Fraktionsaktion und einen nachweislich passenden Zielmandanten voraus.

Die bestehende Oberfläche nutzt die zentralen Funktionen in `src/features/decisions/api.ts` und lädt persönliche Fraktionsentscheidungen parallel zum aktiven Büro. Die Karten zeigen Herkunft, Verfahrensart, verbindliche Fassung und persönliche Stimmberechtigung; die persönliche Stimme läuft über denselben `respond_to_decision`-Pfad. Parlamentarische Beratung kann Mitzeichnungen im vorhandenen Erstellerdialog anlegen. Fraktionsdaten werden nur online und nur bei `read=true` geladen; eine produktive Freischaltung und ein vollständiger Browserlauf mit mehreren Fraktionskontexten sind noch nicht abgenommen.

`20261204010200` ergänzt die Rolle `abgeordneter` als abgeleitete
Fraktionsrolle aus der Büro-Zuordnung (siehe oben);
`20261204002900` ergänzt die mandantenspezifische Profilprojektion
`list_decision_profiles` und die gebündelte Fassungsprojektion
`get_fraktion_decision_versions`. Beide prüfen die persönliche
Fraktionsmitgliedschaft und den ausdrücklichen `x-tenant-id`-Kontext; sie
erweitern keine Schreibrechte.

## Beschlussregister, Umsetzung und Büroübernahme

Die Migration `20261204009400` ergänzt das vollständige Beschlussregister auf den vorhandenen Entscheidungs-, Beratungs-, Arbeitskreis-, Fassungs- und Rundendaten. Details stehen in [fraktion-beschlussregister.md](fraktion-beschlussregister.md).

- `get_fraktion_decision_register` ersetzt die auf 50 offene Entscheidungen begrenzte Registerabfrage: Suche, Filter, serverseitige Keyset-Pagination und vollständige Zählungen für laufende und abgeschlossene Beschlüsse.
- `get_fraktion_decision_start_overview` liefert der Fraktionsstartseite die vollständige Liste der laufenden Beschlüsse und die serverseitigen Kennzahlen.
- `fraktion_decision_umsetzung_save` verfolgt Umsetzungsschritte je Beschluss; `fraktion_decision_umsetzung` ist die einzige neue Arbeitsliste.
- `adopt_fraktion_decision_task` übernimmt eine veröffentlichte Beschlusszusammenfassung ausdrücklich und idempotent als lokale Büroaufgabe. Es gibt keine automatische Rückübermittlung des Bearbeitungsstands.
- Veröffentlichungen werden ausschließlich über `fraktion_berater_vorgaenge.package_id` gelesen; das Austauschpaket besitzt keine `decision_id`.

Der PGlite-Test `scripts/test-fraktion-register.mjs` prüft diese Pfade mit Stellvertretertabellen; reale JWT-/RLS-Sitzungen, Browserlauf und Realtime bleiben offen.

## Verbindliche Abnahme vor Freischaltung

- Reale JWT-Sitzungen in Fraktion F sowie Büro A und B, einschließlich Mehrfachmitgliedschaft, Kontextkonflikten und Mitgliedschaftsentzug.
- Vollständige RLS- und RPC-Prüfung aller Entscheidungs-Kindtabellen, Listen, Suche, Profile, Storage und Realtime.
- Fassungsschutz bei parallelem Erstellen, Antworten, Bearbeiten, Teilnehmerwechsel, Rücknahme und Abschluss.
- Identische Ergebnissemantik für alle vorhandenen Beschlussregeln und frei konfigurierte Antwortoptionen.
- Persönliche Antworten über Dienstkonten, Einladungs-Token und Matrix werden abgewiesen.
- Folgeaktionen bleiben innerhalb ihres ausdrücklich autorisierten Mandanten. Fehler und Wiederholungen erzeugen keine doppelten Effekte.
- Ablauf der Frist, Rollenentzug und Entzug einzelner Aktionsrechte wirken beim nächsten Serverzugriff; die Oberfläche prüft Aktionsrechte online spätestens alle 30 Sekunden und offline gar nicht.
- Abnahme der Benutzeroberfläche mit mandantenbezogenen Cache-Schlüsseln und Entwurfsversion vor jeder Erklärung. Offline-Wechsel und Mitgliedschaftsentzug dürfen keine Fraktionszeilen oder Aktionsrechte aus dem Cache anzeigen.

Der bestehende Zugriffsschutz-Selbsttest enthält einen Schritt für die geschlossene Freischaltsperre. Er ersetzt die ausstehenden Abnahmefälle nicht.
