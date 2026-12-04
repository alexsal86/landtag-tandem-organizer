# Fraktionsverfahren in der bestehenden Entscheidungsengine

Die Migration `20261204001900` bereitet Beschlüsse, Mitzeichnungen und fachliche Freigaben vor. Die neue Funktion `create_fraktion_decision` legt eine unveränderliche Entwurfsfassung ab und ruft anschließend den vorhandenen `create_work_decision` auf. Teilnehmende, Antworten, Antwortoptionen, Fristen, Beschlussregeln, Phasen und Abschluss verwenden die bestehenden Entscheidungstabellen und zentralen RPCs.

## Freischaltung

Die private Tabelle `fraktion_decision_release` ist leer. API-Konten, Plattformkonten und `service_role` haben keine Tabellenrechte. Eine Freischaltung erfordert eine gesondert geprüfte Migration mit mandantengenauem Eintrag, Zeitpunkt und Abnahmenachweis. Zusätzlich muss jede benötigte Aktion ausdrücklich in `action_permissions` konfiguriert werden. Die Migration trägt keine Standardfreigaben ein.

Der Push auf main kann die Vorbereitungsmigration über den bestehenden Deploy-Workflow installieren. Die produktive fachliche Freischaltung bleibt gesperrt. Auf ausdrücklichen Wunsch wurden keine Tests ausgeführt. Die Implementierung besitzt damit keinen Laufzeit- oder Sicherheitsabnahmenachweis.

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
