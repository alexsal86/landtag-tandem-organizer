# Arbeitskreise der Fraktion

Der Fraktionsarbeitsplatz bündelt die vorhandenen Ansichten für Entscheidungen, Aufgaben, Gesetzgebung und Wissen. Arbeitskreise ergänzen dieses Angebot um fraktionsinterne Zuständigkeiten, parlamentarische Fristen und fachliche Verknüpfungen. Sie sind keine zusätzlichen Mandanten, keine Büromodule und keine zweite Rechtequelle.

## Modell

| Bereich | Umsetzung |
| --- | --- |
| Arbeitskreis | Name, Beschreibung und Aktivstatus im aktiven Fraktionsmandanten. |
| Mitgliedschaften | Aktive Fraktionsmitglieder als `mitglied`, `vorsitz` oder `parlamentarischer_berater`. Pro Arbeitskreis ist genau ein Vorsitz zulässig. |
| Fachpolitische Sprecher | Genau eine Person je Arbeitskreisthema; die Person muss aktive:r Fraktionsangehörige:r sein. |
| Themenzuordnungen | Arbeitskreisinterne Themen mit Reihenfolge und Beschreibung. Sie verknüpfen keine Bürothemen und erzeugen keine Lesezugriffe auf Bürodaten. |
| Fachliche Verknüpfungen | Verweise auf vorhandene Fachobjekte: Gesetzesvorhaben (`legal_acts`), PARLIS-Vorgang (`parlis_proceedings`), Dossier (`dossiers`), Beratungsvorgang (`fraktion_berater_vorgaenge`), Fachvermerk (`law_fraktion_notes`), Entscheidung (`task_decisions`) und Aufgabe (`tasks`). Gespeichert werden Zielart, Zielkennung und ein Bezeichnungs-Snapshot, nie eine Kopie des Fachobjekts. |
| Zuständigkeiten | Federführung, Mitwirkung oder Bericht je Verknüpfung oder Thema. Pro Ziel ist höchstens eine Federführung zulässig; zuständig sind nur aktive Fraktionsmitglieder. |
| Parlamentarische Fristen | Kreisweite Fristen mit Art (`stellungnahme`, `ausschuss`, `kabinett`, `parlament`, `sonstiges`), Fälligkeit, verantwortlicher Person und Erledigungsdatum. Die Übersicht markiert überfällige Fristen. |
| Persönliche Wiedervorlagen | Gehören genau einer Person und einem Ziel des Arbeitskreises. Sie werden ausschließlich der eigenen Person ausgeliefert; niemand sonst sieht sie, auch nicht die Geschäftsführung. |
| Audit | Jede Änderung schreibt Akteur, Aktion, Arbeitskreis und eine minimierte Beschreibung. Direkte Tabellenzugriffe sind gesperrt. |

Alle schreibenden RPCs prüfen gleichzeitig:

1. aktive, typgerechte Mitgliedschaft im angegebenen Fraktionsmandanten,
2. die gespeicherte Regel in `action_permissions`,
3. die Obergrenze aus `public.fraktion_action_roles`,
4. den zum Request gehörenden `x-tenant-id`-Kontext.

## Keine Rechte aus Zuordnungen

Arbeitskreiszuordnungen verleihen keine Zugriffsrechte. Der Server prüft beim Anlegen einer Verknüpfung, ob die handelnde Person das Ziel bereits lesen darf (`private.fraktion_arbeitskreis_ziel_lesbar`):

| Zielart | Prüfung |
| --- | --- |
| Gesetzesvorhaben | Der Rechtsakt existiert im zentralen Rechtsbestand. |
| PARLIS-Vorgang | Der Vorgang existiert zu Legislaturperiode und Vorgangs-ID. |
| Dossier | Das Dossier gehört dem eigenen Fraktionsmandanten. |
| Beratungsvorgang | Der Vorgang gehört dem eigenen Fraktionsmandanten. |
| Fachvermerk | Zur Norm existiert ein Fraktions-Fachvermerk der eigenen Fraktion. |
| Entscheidung | `public.can_access_decision` bestätigt das persönliche Leserecht. |
| Aufgabe | Die Aufgabe gehört dem eigenen Fraktionsmandanten und die Person ist aktives Mitglied. |

Die Übersicht prüft dieselbe Sichtbarkeit erneut und liefert nur weiterhin lesbare Ziele. Nicht lesbare Ziele verschwinden aus der Liste, ohne die gespeicherte Zeile zu löschen. Es gibt keine RLS-Policy, die aus einer Arbeitskreismitgliedschaft ein Leserecht auf Entscheidungen, Aufgaben, Gesetze oder Wissen ableitet.

Die bestehenden Fachfunktionen bleiben unverändert:

- **Aufgaben-Stafette:** Aufgaben werden nur verknüpft. Ballbesitz, nächster Schritt und Wiedervorlage stammen aus den bestehenden Aufgabenfeldern und der Stafettenlogik; der Arbeitskreis legt keine zweite Aufgabenlogik an.
- **Entscheidungsengine:** Verknüpfungen zeigen auf vorhandene Entscheidungen; Abstimmung, Fristen und Ergebnis bleiben in der Entscheidungsengine.
- **Gesetzesbeobachtung:** Die persönliche Beobachtungsliste (`legal_watchlist`) bleibt unverändert und wird nicht in den Arbeitskreis kopiert. Fachliche Verweise auf Gesetze entstehen über die Verknüpfung, nicht über eine zweite Beobachtungsliste.

## Ausdrückliche Aktionen

| Aktion | Geschäftsführung | Parlamentarische Beratung | Verwaltung | Mitglied |
| --- | :---: | :---: | :---: | :---: |
| `fraktion.arbeitskreise.read` | Ja | Ja | Ja | Ja |
| `fraktion.arbeitskreise.manage` | Ja | Ja | — | — |
| `fraktion.arbeitskreise.members` | Ja | Ja | — | — |
| `fraktion.arbeitskreise.topics` | Ja | Ja | — | — |
| `fraktion.arbeitskreise.links` | Ja | Ja | — | — |
| `fraktion.arbeitskreise.responsibilities` | Ja | Ja | — | — |
| `fraktion.arbeitskreise.deadlines` | Ja | Ja | Ja | Ja |
| `fraktion.arbeitskreise.wiedervorlagen` | Ja | Ja | Ja | Ja |
| `fraktion.tasks.read` | Ja | Ja | Ja | Ja |
| `fraktion.law.read` | Ja | Ja | Ja | Ja |
| `fraktion.knowledge.read` | Ja | Ja | Ja | Ja |

Diese Regeln werden bei der Anlage einer Fraktion als explizite Zeilen gespeichert. Eine fehlende Regel, eine unbekannte Aktion oder eine Rolle des falschen Mandantentyps verweigert den Zugriff. Die Rechte werden nicht aus einer Büro-Fraktions-Zuordnung, einem Mandat oder einer anderen Mitgliedschaft abgeleitet.

## Arbeitskreisübersicht

Die Übersicht (`fraktion_arbeitskreis_overview`) liefert je Arbeitskreis Themen, Mitglieder, Sprecher, sichtbare Verknüpfungen, Zuständigkeiten, Fristen und die eigenen Wiedervorlagen. Zusätzlich führt sie die eigenen Wiedervorlagen über alle Arbeitskreise des Mandanten. Die Oberfläche zeigt je Arbeitskreis die Zahl der Verknüpfungen, offenen und überfälligen Fristen sowie der eigenen offenen Wiedervorlagen.

## Arbeitsplatz

`FraktionWorkspace` zeigt nur die freigegebenen Reiter. Die Übersicht führt zu Arbeitskreisen, Entscheidungen, Aufgaben, Gesetzgebung, Wissen und Mitgliedschaften. Die eingebundenen Ansichten bleiben die bestehenden Fachansichten; es gibt keine parallele Implementierung.

- **Entscheidungen:** bestehende `DecisionOverview` mit persönlichen Fraktionskontexten.
- **Aufgaben:** bestehende `MyWorkTasksTab`.
- **Gesetzgebung:** bestehender `LawCatalog` einschließlich Fraktions-Fachvermerk.
- **Wissen:** bestehende `KnowledgeWorkspace`.
- **Mitgliedschaften:** bestehende Fraktionsrollenverwaltung.

## Prüfung

`node scripts/test-fraktion-arbeitskreise.mjs` spielt beide Migrationen in PGlite und prüft unter anderem:

- Lesen und Schreiben nur mit aktiver Fraktionsmitgliedschaft und passendem Request-Kontext,
- Verweigerung für ein einfaches Mitglied bei Verwaltungs-, Verknüpfungs- und Zuständigkeitsaktionen,
- genau einen Vorsitz,
- Sprecher nur aus aktiven Fraktionsmitgliedern,
- Themen- und Sprecherzuordnung,
- Verknüpfung aller sieben Zielarten einschließlich PARLIS-Schlüssel,
- Verweigerung fremder Dossiers, unbekannter Ziele und von Entscheidungen ohne persönliches Leserecht,
- Ausblenden gespeicherter, aber nicht mehr lesbarer Verknüpfungen,
- Zuständigkeiten mit genau einer Federführung und Entfernen,
- parlamentarische Fristen inklusive Überfälligkeit, Erledigung und Pflicht zu Verknüpfung oder Thema,
- persönliche Wiedervorlagen: nur die eigene Person sieht und erledigt sie,
- gesperrten direkten Tabellenzugriff,
- keine Lesbarkeit einer fremden Fraktion.

Der Test ersetzt keine Abnahme mit echtem JWT, RLS, Realtime und zwei echten Mandanten.
