# Arbeitskreise der Fraktion

Der Fraktionsarbeitsplatz bündelt die vorhandenen Ansichten für Entscheidungen, Aufgaben, Gesetzgebung und Wissen. Arbeitskreise ergänzen dieses Angebot um fraktionsinterne Zuständigkeiten. Sie sind keine zusätzlichen Mandanten, keine Büromodule und keine zweite Rechtequelle.

## Modell

| Bereich | Umsetzung |
| --- | --- |
| Arbeitskreis | Name, Beschreibung und Aktivstatus im aktiven Fraktionsmandanten. |
| Mitgliedschaften | Aktive Fraktionsmitglieder als `mitglied`, `vorsitz` oder `parlamentarischer_berater`. Pro Arbeitskreis ist genau ein Vorsitz zulässig. |
| Fachpolitische Sprecher | Genau eine Person je Arbeitskreisthema; die Person muss aktive:r Fraktionsangehörige:r sein. |
| Themenzuordnungen | Arbeitskreisinterne Themen mit Reihenfolge und Beschreibung. Sie verknüpfen keine Bürothemen und erzeugen keine Lesezugriffe auf Bürodaten. |
| Audit | Jede Änderung schreibt Akteur, Aktion, Arbeitskreis und eine minimierte Beschreibung. Direkte Tabellenzugriffe sind gesperrt. |

Alle schreibenden RPCs prüfen gleichzeitig:

1. aktive, typgerechte Mitgliedschaft im angegebenen Fraktionsmandanten,
2. die gespeicherte Regel in `action_permissions`,
3. die Obergrenze aus `public.fraktion_action_roles`,
4. den zum Request gehörenden `x-tenant-id`-Kontext.

Die Arbeitskreisstruktur selbst verleiht keine Rechte an Entscheidungen, Aufgaben, Gesetzgebung oder Wissen.

## Ausdrückliche Aktionen

| Aktion | Geschäftsführung | Parlamentarische Beratung | Verwaltung | Mitglied |
| --- | :---: | :---: | :---: | :---: |
| `fraktion.arbeitskreise.read` | Ja | Ja | Ja | Ja |
| `fraktion.arbeitskreise.manage` | Ja | Ja | — | — |
| `fraktion.arbeitskreise.members` | Ja | Ja | — | — |
| `fraktion.arbeitskreise.topics` | Ja | Ja | — | — |
| `fraktion.tasks.read` | Ja | Ja | Ja | Ja |
| `fraktion.law.read` | Ja | Ja | Ja | Ja |
| `fraktion.knowledge.read` | Ja | Ja | Ja | Ja |

Diese Regeln werden bei der Anlage einer Fraktion als explizite Zeilen gespeichert. Eine fehlende Regel, eine unbekannte Aktion oder eine Rolle des falschen Mandantentyps verweigert den Zugriff. Die Rechte werden nicht aus einer Büro-Fraktions-Zuordnung, einem Mandat oder einer anderen Mitgliedschaft abgeleitet.

## Arbeitsplatz

`FraktionWorkspace` zeigt nur die freigegebenen Reiter. Die Übersicht führt zu Arbeitskreisen, Entscheidungen, Aufgaben, Gesetzgebung, Wissen und Mitgliedschaften. Die eingebundenen Ansichten bleiben die bestehenden Fachansichten; es gibt keine parallele Implementierung.

- **Entscheidungen:** bestehende `DecisionOverview` mit persönlichen Fraktionskontexten.
- **Aufgaben:** bestehende `MyWorkTasksTab`.
- **Gesetzgebung:** bestehender `LawCatalog` einschließlich Fraktions-Fachvermerk.
- **Wissen:** bestehende `KnowledgeWorkspace`.
- **Mitgliedschaften:** bestehende Fraktionsrollenverwaltung.

## Prüfung

`node scripts/test-fraktion-arbeitskreise.mjs` spielt die Migration in PGlite und prüft unter anderem:

- Lesen und Schreiben nur mit aktiver Fraktionsmitgliedschaft und passendem Request-Kontext,
- Verweigerung für ein einfaches Mitglied bei Verwaltungsaktionen,
- genau einen Vorsitz,
- Sprecher nur aus aktiven Fraktionsmitgliedern,
- Themen- und Sprecherzuordnung,
- gesperrten direkten Tabellenzugriff,
- keine Lesbarkeit einer fremden Fraktion.

Der Test ersetzt keine Abnahme mit echtem JWT, RLS, Realtime und zwei echten Mandanten.
