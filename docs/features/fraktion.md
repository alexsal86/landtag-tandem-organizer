# Fraktionsarbeitsplatz

_Auto-generiert mit `npm run update:feature-catalog` aus dem zentralen Funktionskatalog (`src/features/feature-catalog/inventory/fraktion.json`). Nicht von Hand bearbeiten._

**Zweck:** Rollenabhängiger parlamentarischer Arbeitsplatz mit Berater-Werkbank, Arbeitskreisen, Entscheidungen, Aufgaben, Gesetzgebung und Wissen im Fraktionsmandanten.

## Kennzahlen

- Funktionen: **2** in **2** Unterbereichen
- implementiert: **2**, teilweise: **0**, deaktiviert: **0**, potenziell verwaist: **0**
- ohne zugeordneten Test: **0**
- ohne Dokumentationsverweis: **0**

## Funktionen

| Funktion | Unterbereich | Kategorie | Implementierung | Einbindung | Abdeckung |
|---|---|---|---|---|---|
| `fraktion.arbeitskreise` Arbeitskreise und parlamentarische Zuständigkeiten | Arbeitskreise | fachlich | implementiert | rollenabhängig | Selbsttest |
| `fraktion.berater-werkbank` Parlamentarische Berater-Werkbank | Berater-Werkbank | fachlich | implementiert | rollenabhängig | Selbsttest |

## Unterbereiche

- Arbeitskreise
- Berater-Werkbank

## Rollen

`fraktionsgeschaeftsfuehrer`, `parlamentarischer_berater`, `fraktionsverwaltung`, `fraktionsmitglied`

## Datenbanktabellen

`fraktion_arbeitskreis_audit`, `fraktion_arbeitskreis_mitglieder`, `fraktion_arbeitskreis_sprecher`, `fraktion_arbeitskreis_themen`, `fraktion_arbeitskreise`, `fraktion_berater_audit`, `fraktion_berater_entwuerfe`, `fraktion_berater_vorgaenge`

## Selbsttest-Szenarien

| Szenario | Titel | deklarierte Tabellen | deklarierte Prüfungen | letzter Lauf |
|---|---|---:|---:|---|
| `fraktion-arbeitskreise` | Arbeitskreise der Fraktion | 5 | 4 | — |
| `fraktion-berater-werkbank` | Parlamentarische Berater-Werkbank | 3 | 6 | — |

## Selbsttest-Schritte

Diese Schritte führen die Szenarien aus; „letzter Lauf“ stammt aus `src/features/selftest/last-runs.json`, nicht aus dieser Doku.

| Szenario | Schritt | Bezeichnung | Art | letzter Lauf |
|---|---|---|---|---|
| `fraktion-arbeitskreise` | `role-boundaries` | Rollen und Zuständigkeiten | logic | — |
| `fraktion-berater-werkbank` | `workbench-boundaries` | Werkbankgrenzen | logic | — |

## Deklarierter Prüfumfang

### `fraktion-arbeitskreise`

1. Alle vier Fraktionsrollen dürfen Arbeitskreise lesen; nur Geschäftsführung und parlamentarische Beratung dürfen sie verwalten.
2. Ein Arbeitskreis hat höchstens einen Vorsitz.
3. Fachpolitische Sprecher und Themenzuordnungen sind getrennte Zuständigkeiten.
4. Mitgliedschaften und Themen erzeugen keine Rechte an Entscheidungen, Aufgaben, Gesetzgebung oder Wissen.

### `fraktion-berater-werkbank`

1. Alle Fraktionsrollen dürfen die Werkbank lesen; nur Geschäftsführung und parlamentarische Beratung führen den internen Arbeitsstand.
2. Ein Vorgang ist an ein Dossier derselben Fraktion und optional an einen zentralen Rechtsakt gebunden.
3. Nur eine festgestellte, unveränderliche Fassung kann an ein Fraktionsverfahren übergeben werden.
4. Der Verfahrensstart nutzt die bestehende Entscheidungsengine; die Werkbank berechnet keine Stimmen oder Ergebnisse.
5. Veröffentlicht wird ausschließlich eine Beschlusszusammenfassung über den Austauschdienst, und erst nach der Beschlussfassung.
6. Der veröffentlichte Pakettext ist nicht Teil der internen Werkbankprojektion.

## Funktionsdetails

### `fraktion.arbeitskreise` — Arbeitskreise und parlamentarische Zuständigkeiten
Verwaltet Arbeitskreise mit Mitgliedschaften, genau einem Vorsitz, fachpolitischen Sprechern je Thema, parlamentarischen Beratern und Themenzuordnungen. Der Fraktionsarbeitsplatz bindet die bestehenden Ansichten für Entscheidungen, Aufgaben, Gesetzgebung und Wissen nur über ausdrücklich konfigurierte Fraktionsaktionen ein.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** bestanden (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `fraktionsgeschaeftsfuehrer`, `parlamentarischer_berater`, `fraktionsverwaltung`, `fraktionsmitglied`
- **Routen:** —
- **Frontend-Komponenten:** `src/features/fraktion/FraktionWorkspace.tsx`, `src/features/fraktion/ArbeitskreisWorkspace.tsx`
- **Services:** `src/features/fraktion/api.ts`
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `fraktion_arbeitskreis_overview`, `fraktion_arbeitskreis_save`, `fraktion_arbeitskreis_delete`, `fraktion_arbeitskreis_thema_save`, `fraktion_arbeitskreis_thema_delete`, `fraktion_arbeitskreis_mitglied_set`, `fraktion_arbeitskreis_sprecher_set`, `private.fraktion_workspace_allowed`, `private.fraktion_workspace_audit`
- **Tabellen:** `fraktion_arbeitskreise`, `fraktion_arbeitskreis_themen`, `fraktion_arbeitskreis_mitglieder`, `fraktion_arbeitskreis_sprecher`, `fraktion_arbeitskreis_audit`
- **Abhängigkeiten:** `admin.fraktion-roles`, `decisions.vote`, `tasks.create`, `knowledge.ask`, `knowledge.legal-corpus`
- **Selbsttests:** `fraktion-arbeitskreise`
- **Unit-Tests:** —
- **Integrationstests:** `scripts/test-fraktion-arbeitskreise.mjs`
- **Browser-Tests:** —
- **Dokumentation:** `docs/fraktion-arbeitskreise.md`, `docs/fraktion-permissions.md`

**Nachweise im Quellcode**

- supabase/migrations/20261204004000_fraktion_arbeitskreise.sql
- scripts/test-fraktion-arbeitskreise.mjs
- src/features/fraktion/FraktionWorkspace.tsx
- src/features/fraktion/ArbeitskreisWorkspace.tsx
- src/features/fraktion/api.ts

**Bekannte Einschränkungen**

- Der PGlite-Test belegt die Datenbankregeln, nicht JWT, RLS und Realtime gegen eine echte Supabase-Instanz.
- Die eingebundenen Ansichten für Aufgaben, Gesetzgebung und Wissen wurden nicht mit echten Fraktionsdaten im Browser durchgeklickt.

**Offene Prüfpunkte**

- Arbeitskreise sind eigene Fraktionsstrukturen und erzeugen keine zusätzlichen Mandanten oder Bürorechte.
- Themenzuordnungen sind arbeitskreisintern; sie verknüpfen keine Bürothemen und leiten daraus keine Lesezugriffe ab.
- Jede schreibende Aktion prüft aktive Fraktionsmitgliedschaft, explizite action_permissions-Regel und den x-tenant-id-Kontext.

### `fraktion.berater-werkbank` — Parlamentarische Berater-Werkbank
Verbindet die bestehenden Funktionen für zentrale Gesetze, intelligente Suche, Volltext, Norm-Notizen, persönliche Markierungen, Fraktions-Fachvermerke, PARLIS, Themenzuordnungen, Dossiers, Positionsversionen und Talking Points zu einem internen Vorgang. Der Vorgang führt eine versionierte Antragsfassung, übergibt die festgestellte Fassung an die bestehende Mitzeichnungs- und Entscheidungsengine und veröffentlicht erst nach der Beschlussfassung eine getrennte Beschlusszusammenfassung über den Austauschdienst.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** bestanden (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `fraktionsgeschaeftsfuehrer`, `parlamentarischer_berater`, `fraktionsverwaltung`, `fraktionsmitglied`
- **Routen:** —
- **Frontend-Komponenten:** `src/features/fraktion/BeraterWerkbank.tsx`, `src/features/fraktion/FraktionWorkspace.tsx`, `src/features/dossiers/components/DossierDetailView.tsx`, `src/features/knowledge/laws/components/LawDetail.tsx`, `src/components/task-decisions/StandaloneDecisionCreator.tsx`
- **Services:** `src/features/fraktion/beraterApi.ts`, `src/features/decisions/api.ts`, `src/features/exchange/api.ts`
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `fraktion_berater_overview`, `fraktion_berater_save`, `fraktion_berater_entwurf_save`, `fraktion_berater_entwurf_feststellen`, `fraktion_berater_entscheidung_verknuepfen`, `fraktion_berater_veroeffentlichen`, `private.fraktion_berater_audit`, `create_fraktion_decision`, `publish_fraktion_exchange_package`
- **Tabellen:** `fraktion_berater_vorgaenge`, `fraktion_berater_entwuerfe`, `fraktion_berater_audit`
- **Abhängigkeiten:** `admin.fraktion-roles`, `decisions.fraktion-procedures`, `decisions.vote`, `exchange.workspace`, `knowledge.legal-corpus`, `knowledge.law-text-reader`, `knowledge.law-faction-notes`, `parlis.proceedings`
- **Selbsttests:** `fraktion-berater-werkbank`
- **Unit-Tests:** —
- **Integrationstests:** `scripts/test-fraktion-berater-werkbank.mjs`
- **Browser-Tests:** —
- **Dokumentation:** `docs/fraktion-berater-werkbank.md`, `docs/fraktion-permissions.md`, `docs/fraktion-decisions.md`, `docs/fraktion-architecture.md`

**Nachweise im Quellcode**

- supabase/migrations/20261204005000_fraktion_berater_werkbank.sql
- scripts/test-fraktion-berater-werkbank.mjs
- src/features/fraktion/BeraterWerkbank.tsx
- src/features/fraktion/beraterApi.ts
- src/features/fraktion/FraktionWorkspace.tsx

**Bekannte Einschränkungen**

- Der PGlite-Test belegt die Datenbank- und Vertragsregeln, nicht JWT, RLS und Realtime gegen eine echte Supabase-Instanz.
- Die eingebettete Gesetzes-, Dossier- und Entscheidungsansicht wurde nicht mit echten Fraktionsdaten im Browser durchgeklickt.
- Die produktive Fraktionsfreigabe bleibt gesperrt; die Abnahme mit zwei echten Mandanten steht aus.

**Offene Prüfpunkte**

- Positionen, Talking Points, Norm-Notizen, Markierungen, Fachvermerke, Suche und Entscheidungsergebnisse werden wiederverwendet und nicht in der Werkbank dupliziert.
- Nur eine festgestellte, unveränderliche Fassung wird an das Fraktionsverfahren übergeben; die Verknüpfung prüft die exakte Übereinstimmung.
- Interne Entwürfe und veröffentlichte Pakete sind getrennt; die Werkbankprojektion enthält keinen Pakettext.
- Die Veröffentlichung ist erst nach der Beschlussfassung möglich und nutzt ausschließlich den bestehenden Austauschdienst.

## Regeln

Fachliche Invarianten stehen in [AGENTS.md](../../AGENTS.md); Rollen und Rechte in [rollenrechte-matrix.md](../rollenrechte-matrix.md).
