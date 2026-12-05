# Fraktionsarbeitsplatz

_Auto-generiert mit `npm run update:feature-catalog` aus dem zentralen Funktionskatalog (`src/features/feature-catalog/inventory/fraktion.json`). Nicht von Hand bearbeiten._

**Zweck:** Rollenabhängiger parlamentarischer Arbeitsplatz mit Entscheidungen, Aufgaben, Gesetzgebung und Wissen im Fraktionsmandanten. Fraktion und Abgeordnetenbüros teilen vorhandene Entscheidungen und Aufgaben über die Büro-Zuordnung; Austauschpakete, Berater-Werkbank, Arbeitskreise und Fachvermerke sind nicht mehr benötigt und bleiben nur als Bestand erhalten.

## Kennzahlen

- Funktionen: **4** in **4** Unterbereichen
- implementiert: **1**, teilweise: **0**, deaktiviert: **0**, potenziell verwaist: **0**
- ohne zugeordneten Test: **0**
- ohne Dokumentationsverweis: **0**

## Funktionen

| Funktion | Unterbereich | Kategorie | Implementierung | Einbindung | Abdeckung |
|---|---|---|---|---|---|
| `fraktion.arbeitskreise` Arbeitskreise und parlamentarische Zuständigkeiten | Arbeitskreise | fachlich | veraltet | rollenabhängig | Selbsttest |
| `fraktion.berater-werkbank` Parlamentarische Berater-Werkbank | Berater-Werkbank | fachlich | veraltet | rollenabhängig | Selbsttest |
| `fraktion.fachvermerke` Strukturierte parlamentarische Fachvermerke | Fachvermerke | fachlich | veraltet | rollenabhängig | Selbsttest |
| `fraktion.startseite` Rollenabhängige operative Fraktionsstartseite | Startseite | fachlich | implementiert | rollenabhängig | Selbsttest |

## Unterbereiche

- Arbeitskreise
- Startseite
- Fachvermerke
- Berater-Werkbank

## Rollen

`fraktionsgeschaeftsfuehrer`, `parlamentarischer_berater`, `fraktionsverwaltung`, `fraktionsmitglied`, `abgeordneter`, `bueroleitung`, `mitarbeiter`

## Datenbanktabellen

`fraktion_arbeitskreis_audit`, `fraktion_arbeitskreis_fristen`, `fraktion_arbeitskreis_mitglieder`, `fraktion_arbeitskreis_sprecher`, `fraktion_arbeitskreis_themen`, `fraktion_arbeitskreis_verknuepfungen`, `fraktion_arbeitskreis_wiedervorlagen`, `fraktion_arbeitskreis_zustaendigkeiten`, `fraktion_arbeitskreise`, `fraktion_berater_audit`, `fraktion_berater_entwuerfe`, `fraktion_berater_runden`, `fraktion_berater_veroeffentlichungen`, `fraktion_berater_vorgaenge`, `fraktion_fachvermerk_freigaben`, `fraktion_fachvermerk_pruefungen`, `fraktion_fachvermerk_quellen`, `fraktion_fachvermerk_uebernahmen`, `fraktion_fachvermerk_versionen`, `fraktion_fachvermerke`, `task_decisions`

## Selbsttest-Szenarien

| Szenario | Titel | deklarierte Tabellen | deklarierte Prüfungen | letzter Lauf |
|---|---|---:|---:|---|
| `fraktion-arbeitskreise` | Arbeitskreise der Fraktion | 9 | 6 | — |
| `fraktion-berater-werkbank` | Parlamentarische Berater-Werkbank | 5 | 8 | — |
| `fraktion-fachvermerke` | Strukturierte Fachvermerke der Fraktion | 6 | 6 | — |
| `fraktion-startseite` | Rollenabhängige operative Fraktionsstartseite | 5 | 5 | — |

## Selbsttest-Schritte

Diese Schritte führen die Szenarien aus; „letzter Lauf“ stammt aus `src/features/selftest/last-runs.json`, nicht aus dieser Doku.

| Szenario | Schritt | Bezeichnung | Art | letzter Lauf |
|---|---|---|---|---|
| `fraktion-arbeitskreise` | `role-boundaries` | Rollen und Zuständigkeiten | logic | — |
| `fraktion-arbeitskreise` | `visibility-rules` | Sichtbarkeit von Verknüpfungen und Wiedervorlagen | logic | — |
| `fraktion-berater-werkbank` | `workbench-boundaries` | Werkbank- und Rundengrenzen | logic | — |
| `fraktion-berater-werkbank` | `deputy-participation` | Abgeordnete aus der Büro-Zuordnung | logic | — |
| `fraktion-fachvermerke` | `art-und-pruefung` | Arten, Fassungsbindung und Prüfungstrennung | logic | — |
| `fraktion-fachvermerke` | `freigabe-und-herkunft` | Empfängerfreigabe und Herkunft | logic | — |
| `fraktion-startseite` | `rollenlayout` | Rollenlayouts | logic | — |
| `fraktion-startseite` | `registerauswahl` | Mitzeichnungen, Beschlüsse und Folgeaufgaben | logic | — |
| `fraktion-startseite` | `arbeitskreise-und-wiedervorlagen` | Fristen, Zuständigkeiten und Wiedervorlagen | logic | — |
| `fraktion-startseite` | `kennzahlen` | Kennzahlen ohne zweite Engine | logic | — |
| `fraktion-startseite` | `beschlussregister` | Vollständige Registerprojektion und Umsetzung | logic | — |

## Deklarierter Prüfumfang

### `fraktion-arbeitskreise`

1. Alle vier Fraktionsrollen dürfen Arbeitskreise und parlamentarische Fristen lesen und pflegen; Verknüpfungen, Zuständigkeiten, Mitglieder und Themen verwalten nur Geschäftsführung und parlamentarische Beratung.
2. Ein Arbeitskreis hat höchstens einen Vorsitz.
3. Fachpolitische Sprecher und Themenzuordnungen sind getrennte Zuständigkeiten.
4. Verknüpfungen zeigen nur Ziele, die die handelnde Person bereits lesen darf; eine Zuordnung verleiht keine Zugriffsrechte.
5. Persönliche Wiedervorlagen gehören genau einer Person und erscheinen bei niemandem sonst.
6. Mitgliedschaften, Themen, Verknüpfungen und Zuständigkeiten erzeugen keine Rechte an Entscheidungen, Aufgaben, Gesetzgebung oder Wissen.

### `fraktion-berater-werkbank`

1. Alle Fraktionsrollen dürfen die Werkbank lesen; nur Geschäftsführung und parlamentarische Beratung führen den internen Arbeitsstand und die Runden.
2. Ein Vorgang ist an ein Dossier derselben Fraktion und optional an einen zentralen Rechtsakt gebunden.
3. Nur eine festgestellte, unveränderliche Fassung eröffnet eine Runde; jede Runde bleibt dauerhaft an Fassung, Version und Inhalt gebunden.
4. Mehrere Runden sind nacheinander möglich; eine laufende Runde sperrt den Arbeitsstand, eine abgelehnte Runde eröffnet die Überarbeitung.
5. Fachliche Freigaben sind administrativ; Mitzeichnung und Beschluss sind politisch. Ein politischer Beschluss setzt eine angenommene fachliche Freigabe derselben Fassung voraus.
6. Die bestehende Entscheidungsengine bleibt allein maßgeblich; die Werkbank übernimmt deren festgestelltes Ergebnis in die Runde.
7. Veröffentlicht wird nur das festgestellte Ergebnis der letzten politischen Runde, an ausdrücklich ausgewählte Empfänger, mit ausdrücklich bestätigtem Text.
8. Interne Entwürfe werden nie automatisch zum Veröffentlichungstext; die Werkbankprojektion enthält keinen Pakettext.

### `fraktion-fachvermerke`

1. Ein Fachvermerk hat genau eine der sechs Arten; ein Normkommentar braucht Rechtsvorschrift und Norm.
2. Jede Änderung erzeugt eine unveränderliche Fassung; eine neue Fassung setzt die Freigabe zurück.
3. Wer eine Fassung erstellt hat, kann sie nicht selbst fachlich freigeben.
4. Nur Argumentationsbausteine und freigegebene Veröffentlichungen werden an verknüpfte Büros freigegeben; der Widerruf ist endgültig.
5. Eine Übernahme ist nur aus einer aktiven Freigabe der neuesten Fassung möglich und speichert Fraktion, Vermerk, Fassung, Autor und Quellen als Herkunft.
6. Fachvermerke führen keinen zweiten Wissensbestand: Quellen verweisen auf Normen, Dossiers, Wissen, Entscheidungen und Aufgaben.

### `fraktion-startseite`

1. Geschäftsführung, Beratung, Verwaltung und Mitglied erhalten unterschiedliche, stabile Reihenfolgen.
2. Offene Mitzeichnungen sind eigene, unbeantwortete, laufende Verfahren mit nicht abgelaufener Frist.
3. Fristen, Zuständigkeiten und Wiedervorlagen respektieren den Rollen- und Personenbezug; Erledigtes entfällt.
4. Folgeaufgaben stammen aus entschiedenen Beschlüssen des Registers, nicht aus einer zweiten Liste.
5. Die Startseite kennt keinen Bereich für interne Büroaktivitäten.

## Funktionsdetails

### `fraktion.arbeitskreise` — Arbeitskreise und parlamentarische Zuständigkeiten
Verwaltet Arbeitskreise mit Mitgliedschaften, genau einem Vorsitz, fachpolitischen Sprechern je Thema, parlamentarischen Beratern und Themenzuordnungen. Jeder Arbeitskreis verweist auf vorhandene Fachobjekte: Gesetzesvorhaben, PARLIS-Vorgänge, Dossiers, Beratungsvorgänge, Fachvermerke, Entscheidungen und Aufgaben. Zuständigkeiten, parlamentarische Fristen und persönliche Wiedervorlagen ergänzen die Übersicht. Eine Zuordnung verleiht niemals Zugriff: sichtbar bleiben nur Ziele, die die handelnde Person bereits lesen darf. Der Fraktionsarbeitsplatz bindet die bestehenden Ansichten für Entscheidungen, Aufgaben, Gesetzgebung, Gesetzesbeobachtung und Wissen nur über ausdrücklich konfigurierte Fraktionsaktionen ein.

- **Kategorie:** fachlich
- **Implementierung:** veraltet
- **Einbindung:** rollenabhängig
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** bestanden (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `fraktionsgeschaeftsfuehrer`, `parlamentarischer_berater`, `fraktionsverwaltung`, `fraktionsmitglied`
- **Routen:** —
- **Frontend-Komponenten:** `src/features/fraktion/FraktionWorkspace.tsx`, `src/features/fraktion/ArbeitskreisWorkspace.tsx`
- **Services:** `src/features/fraktion/api.ts`
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `fraktion_arbeitskreis_overview`, `fraktion_arbeitskreis_save`, `fraktion_arbeitskreis_delete`, `fraktion_arbeitskreis_thema_save`, `fraktion_arbeitskreis_thema_delete`, `fraktion_arbeitskreis_mitglied_set`, `fraktion_arbeitskreis_sprecher_set`, `fraktion_arbeitskreis_link_save`, `fraktion_arbeitskreis_link_delete`, `fraktion_arbeitskreis_zustaendigkeit_set`, `fraktion_arbeitskreis_frist_save`, `fraktion_arbeitskreis_frist_erledigen`, `fraktion_arbeitskreis_wiedervorlage_set`, `fraktion_arbeitskreis_wiedervorlage_erledigen`, `private.fraktion_workspace_allowed`, `private.fraktion_workspace_audit`, `private.fraktion_arbeitskreis_ziel_lesbar`, `private.fraktion_arbeitskreis_persoenlich_lesbar`
- **Tabellen:** `fraktion_arbeitskreise`, `fraktion_arbeitskreis_themen`, `fraktion_arbeitskreis_mitglieder`, `fraktion_arbeitskreis_sprecher`, `fraktion_arbeitskreis_verknuepfungen`, `fraktion_arbeitskreis_zustaendigkeiten`, `fraktion_arbeitskreis_fristen`, `fraktion_arbeitskreis_wiedervorlagen`, `fraktion_arbeitskreis_audit`
- **Abhängigkeiten:** `admin.fraktion-roles`, `decisions.vote`, `tasks.create`, `knowledge.ask`, `knowledge.legal-corpus`, `knowledge.legal-watchlist`, `parlis.proceedings`, `dossiers.manage`
- **Selbsttests:** `fraktion-arbeitskreise`
- **Unit-Tests:** —
- **Integrationstests:** `scripts/test-fraktion-arbeitskreise.mjs`
- **Browser-Tests:** —
- **Dokumentation:** `docs/fraktion-arbeitskreise.md`, `docs/fraktion-permissions.md`

**Nachweise im Quellcode**

- supabase/migrations/20261204004000_fraktion_arbeitskreise.sql
- supabase/migrations/20261204009100_fraktion_arbeitskreis_verknuepfungen.sql
- scripts/test-fraktion-arbeitskreise.mjs
- src/features/fraktion/FraktionWorkspace.tsx
- src/features/fraktion/ArbeitskreisWorkspace.tsx
- src/features/fraktion/api.ts

**Bekannte Einschränkungen**

- Der PGlite-Test belegt die Datenbankregeln, nicht JWT, RLS und Realtime gegen eine echte Supabase-Instanz.
- Die eingebundenen Ansichten für Aufgaben, Gesetzgebung und Wissen wurden nicht mit echten Fraktionsdaten im Browser durchgeklickt.
- PARLIS-Vorgänge und Gesetzesvorhaben sind zentrale Bestände; der Arbeitskreis speichert nur den Verweis, keine Kopie.
- Die Aufgaben-Stafette wird über die bestehenden Aufgabenfelder gelesen; der Arbeitskreis legt keine zweite Aufgabenlogik an.

**Offene Prüfpunkte**

- Arbeitskreise sind eigene Fraktionsstrukturen und erzeugen keine zusätzlichen Mandanten oder Bürorechte.
- Themenzuordnungen sind arbeitskreisintern; sie verknüpfen keine Bürothemen und leiten daraus keine Lesezugriffe ab.
- Eine Verknüpfung ist nur zulässig, wenn die handelnde Person das Ziel bereits lesen darf; die Übersicht filtert nicht mehr lesbare Ziele erneut.
- Persönliche Wiedervorlagen werden ausschließlich der eigenen Person geliefert; Fristen gehören dem Arbeitskreis.
- Jede schreibende Aktion prüft aktive Fraktionsmitgliedschaft, explizite action_permissions-Regel und den x-tenant-id-Kontext.

### `fraktion.startseite` — Rollenabhängige operative Fraktionsstartseite
Die Übersicht des FraktionWorkspace ist eine operative Startseite je Fraktionsrolle. Geschäftsführung, parlamentarische Beratung, Fraktionsverwaltung und Fraktionsmitglieder erhalten eine eigene Reihenfolge und Reichweite für laufende Gesetzesvorhaben, offene Mitzeichnungen, parlamentarische Fristen, Arbeitskreiszuständigkeiten, Beschlüsse, Folgeaufgaben und persönliche Wiedervorlagen. Die Startseite liest ausschließlich das Beschlussregister (get_decision_page und Fraktionsfassungen), die Berater-Werkbank und die Arbeitskreisübersicht, verlinkt in die vorhandenen Arbeitsbereiche und führt keine eigene Kennzahlen- oder Dashboard-Abfrage. Interne Aktivitäten einzelner Büros werden nicht ausgewertet.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** bestanden (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `fraktionsgeschaeftsfuehrer`, `parlamentarischer_berater`, `fraktionsverwaltung`, `fraktionsmitglied`
- **Routen:** —
- **Frontend-Komponenten:** `src/features/fraktion/startseite/FraktionStartseite.tsx`, `src/features/fraktion/FraktionWorkspace.tsx`
- **Services:** `src/features/fraktion/startseite/startseiteModel.ts`, `src/features/fraktion/startseite/useFraktionStartseite.ts`
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `get_decision_page`, `get_fraktion_decision_versions`, `fraktion_berater_overview`, `fraktion_arbeitskreis_overview`
- **Tabellen:** `task_decisions`, `fraktion_arbeitskreise`, `fraktion_berater_vorgaenge`
- **Abhängigkeiten:** `fraktion.arbeitskreise`, `fraktion.berater-werkbank`
- **Selbsttests:** `fraktion-startseite`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/fraktion-startseiten.md`

**Nachweise im Quellcode**

- src/features/fraktion/startseite/startseiteModel.ts
- src/features/fraktion/startseite/useFraktionStartseite.ts
- src/features/fraktion/startseite/FraktionStartseite.tsx
- src/features/fraktion/FraktionWorkspace.tsx

**Bekannte Einschränkungen**

- Die Startseite löst keine Schreibaktionen aus; Antworten, Fristen und Wiedervorlagen werden in den verlinkten Arbeitsbereichen bearbeitet.
- Sie wurde nicht mit echten Mandantendaten im Browser geprüft.
- Beschlüsse und Mitzeichnungen werden über das bestehende Beschlussregister geladen; die Startseite dupliziert keine Entscheidungslogik.

**Offene Prüfpunkte**

- Rollenlayout und Reichweite (alle/eigene) liegen als reine Regeln in startseiteModel.ts und sind durch das Szenario fraktion-startseite abgedeckt.
- Keine zweite Dashboard-Engine: die Startseite verwendet get_decision_page, get_fraktion_decision_versions, fraktion_berater_overview und fraktion_arbeitskreis_overview.
- Keine Überwachung interner Büroaktivitäten: es werden ausschließlich Fraktionsvorgänge, Beschlüsse und Arbeitskreisbezüge ausgewertet.
- Persönliche Wiedervorlagen bleiben personenbezogen; die Fraktion sieht sie nicht als Teamliste.

### `fraktion.fachvermerke` — Strukturierte parlamentarische Fachvermerke
Führt Fachvermerke in sechs getrennten Arten: Normkommentare, interne Bewertungen, politische Positionen, Handlungsempfehlungen, Argumentationsbausteine und freigegebene Veröffentlichungen. Fachvermerke bauen auf dem vorhandenen Wissens- und Dossiersystem auf und verweisen als Quellen auf Normen, Dossiers, Wissensdokumente, Entscheidungen und Aufgaben; ein zweiter Wissensbestand entsteht nicht. Jede Änderung erzeugt eine unveränderliche, versionierte Fassung. Die fachliche Prüfung ist personengetrennt: Autor und prüfende Person sind verschieden. Argumentationsbausteine und Veröffentlichungen werden ausdrücklich an einzelne verknüpfte Büros freigegeben und können widerrufen werden. Büros übernehmen freigegebene Bausteine ausdrücklich in Brief, Rede oder redaktionellen Inhalt; die Übernahme speichert Fraktion, Vermerk, Fassung, Autor und Quellen als Herkunft und verändert den Zielinhalt nicht.

- **Kategorie:** fachlich
- **Implementierung:** veraltet
- **Einbindung:** rollenabhängig
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** bestanden (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `fraktionsgeschaeftsfuehrer`, `parlamentarischer_berater`, `fraktionsverwaltung`, `fraktionsmitglied`, `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** `src/features/fraktion/FraktionWorkspace.tsx`, `src/features/fraktion/FachvermerkWorkspace.tsx`, `src/features/exchange/ExchangeWorkspace.tsx`, `src/features/exchange/FreigegebeneFachvermerke.tsx`
- **Services:** `src/features/fraktion/fachvermerkApi.ts`
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `fraktion_fachvermerk_overview`, `fraktion_fachvermerk_save`, `fraktion_fachvermerk_version_save`, `fraktion_fachvermerk_quelle_save`, `fraktion_fachvermerk_quelle_delete`, `fraktion_fachvermerk_pruefen`, `fraktion_fachvermerk_freigeben`, `fraktion_fachvermerk_freigabe_widerrufen`, `fraktion_fachvermerk_archivieren`, `buero_fachvermerk_freigaben`, `buero_fachvermerk_uebernehmen`, `buero_fachvermerk_uebernahmen`, `private.fraktion_fachvermerk_lesbar`, `private.fraktion_fachvermerk_freigabefaehig`, `private.fraktion_fachvermerk_quellenart_lesbar`, `private.fraktion_fachvermerk_aktuelle_fassung`, `private.fraktion_fachvermerk_version_guard`, `private.fraktion_fachvermerk_freigabe_guard`, `private.fraktion_fachvermerk_uebernahme_guard`, `private.buero_fachvermerk_allowed`
- **Tabellen:** `fraktion_fachvermerke`, `fraktion_fachvermerk_versionen`, `fraktion_fachvermerk_quellen`, `fraktion_fachvermerk_pruefungen`, `fraktion_fachvermerk_freigaben`, `fraktion_fachvermerk_uebernahmen`
- **Abhängigkeiten:** `knowledge.legal-corpus`, `knowledge.ask`, `dossiers.manage`, `decisions.vote`, `tasks.create`
- **Selbsttests:** `fraktion-fachvermerke`
- **Unit-Tests:** —
- **Integrationstests:** `scripts/test-fraktion-fachvermerke.mjs`
- **Browser-Tests:** —
- **Dokumentation:** `docs/fraktion-fachvermerke.md`, `docs/fraktion-permissions.md`

**Nachweise im Quellcode**

- supabase/migrations/20261204009200_fraktion_fachvermerke.sql
- scripts/test-fraktion-fachvermerke.mjs
- src/features/fraktion/FachvermerkWorkspace.tsx
- src/features/fraktion/fachvermerkApi.ts
- src/features/exchange/FreigegebeneFachvermerke.tsx
- src/features/exchange/ExchangeWorkspace.tsx

**Bekannte Einschränkungen**

- Der PGlite-Test belegt die Datenbankregeln, nicht JWT, RLS und Realtime gegen eine echte Supabase-Instanz.
- Die Oberfläche für Fraktion und Büro wurde nicht mit echten Mandantendaten im Browser durchgeklickt.
- Die Übernahme dokumentiert die Herkunft als Datensatz; sie fügt keinen Zitatblock in den Zielinhalt ein.
- Normkommentare verweisen auf Rechtsvorschrift und Norm; die Textpflege der Normen bleibt im bestehenden Rechtsbestand.

**Offene Prüfpunkte**

- Fachvermerke sind keine zweite Wissensablage: Quellen verweisen auf bestehende Normen, Dossiers, Wissen, Entscheidungen und Aufgaben.
- Fassungen sind unveränderlich; jede Korrektur erzeugt eine neue Fassung und setzt die Freigabe zurück.
- Die eigene Fassung kann nicht selbst geprüft werden; Freigaben sind an Fassung und Empfängerbüro gebunden und widerrufbar.
- Eine Übernahme ist nur aus einer aktiven Freigabe möglich und speichert die Herkunft als unveränderlichen Snapshot.
- Es gibt keinen direkten Tabellenzugriff; alle Lese- und Schreibpfade prüfen Fraktions- oder Büromitgliedschaft, action_permissions und den x-tenant-id-Kontext.

### `fraktion.berater-werkbank` — Parlamentarische Berater-Werkbank
Verbindet die bestehenden Funktionen für zentrale Gesetze, intelligente Suche, Volltext, Norm-Notizen, persönliche Markierungen, Fraktions-Fachvermerke, PARLIS, Themenzuordnungen, Dossiers, Positionsversionen und Talking Points zu einem internen Vorgang. Der Vorgang führt eine versionierte Antragsfassung und mehrere aufeinanderfolgende Runden: fachliche Freigaben, Mitzeichnungen, Überarbeitungsrunden und politische Beschlüsse. Jede Runde ist dauerhaft an ihre festgestellte Fassung gebunden; administrative Freigaben sind von politischen Beschlüssen getrennt. Veröffentlicht wird erst nach dem festgestellten politischen Ergebnis, an mehrere ausdrücklich gewählte Empfänger, mit ausdrücklich bestätigtem Text über den Austauschdienst.

- **Kategorie:** fachlich
- **Implementierung:** veraltet
- **Einbindung:** rollenabhängig
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** bestanden (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `fraktionsgeschaeftsfuehrer`, `parlamentarischer_berater`, `fraktionsverwaltung`, `fraktionsmitglied`
- **Routen:** —
- **Frontend-Komponenten:** `src/features/fraktion/BeraterWerkbank.tsx`, `src/features/fraktion/FraktionWorkspace.tsx`, `src/features/dossiers/components/DossierDetailView.tsx`, `src/features/knowledge/laws/components/LawDetail.tsx`, `src/components/task-decisions/StandaloneDecisionCreator.tsx`
- **Services:** `src/features/fraktion/beraterApi.ts`, `src/features/decisions/api.ts`, `src/features/exchange/api.ts`
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `fraktion_berater_overview`, `fraktion_berater_save`, `fraktion_berater_entwurf_save`, `fraktion_berater_entwurf_feststellen`, `fraktion_berater_entscheidung_verknuepfen`, `fraktion_berater_veroeffentlichen`, `private.fraktion_berater_audit`, `private.fraktion_berater_lock_reason`, `private.fraktion_berater_approved_draft`, `private.fraktion_berater_entscheidung_fuer`, `private.keep_fraktion_berater_veroeffentlichung`, `create_fraktion_decision`, `publish_fraktion_exchange_package`
- **Tabellen:** `fraktion_berater_vorgaenge`, `fraktion_berater_entwuerfe`, `fraktion_berater_runden`, `fraktion_berater_veroeffentlichungen`, `fraktion_berater_audit`
- **Abhängigkeiten:** `admin.fraktion-roles`, `decisions.fraktion-procedures`, `decisions.vote`, `exchange.workspace`, `knowledge.legal-corpus`, `knowledge.law-text-reader`, `knowledge.law-faction-notes`, `parlis.proceedings`
- **Selbsttests:** `fraktion-berater-werkbank`
- **Unit-Tests:** —
- **Integrationstests:** `scripts/test-fraktion-berater-werkbank.mjs`
- **Browser-Tests:** —
- **Dokumentation:** `docs/fraktion-berater-werkbank.md`, `docs/fraktion-permissions.md`, `docs/fraktion-decisions.md`, `docs/fraktion-architecture.md`

**Nachweise im Quellcode**

- supabase/migrations/20261204005000_fraktion_berater_werkbank.sql
- supabase/migrations/20261204009000_fraktion_berater_vorgangsmanagement.sql
- scripts/test-fraktion-berater-werkbank.mjs
- src/features/fraktion/BeraterWerkbank.tsx
- src/features/fraktion/beraterApi.ts
- src/features/fraktion/FraktionWorkspace.tsx

**Bekannte Einschränkungen**

- Der PGlite-Test belegt die Datenbank- und Vertragsregeln, nicht JWT, RLS und Realtime gegen eine echte Supabase-Instanz.
- Die echte Zustellung an mehrere Büros über den Austauschdienst wurde im PGlite-Test durch den vorhandenen Vertragspunkt ersetzt; ein echter Zwei-Mandanten-Versand steht aus.
- Die eingebettete Gesetzes-, Dossier- und Entscheidungsansicht wurde nicht mit echten Fraktionsdaten im Browser durchgeklickt.
- Die produktive Fraktionsfreigabe bleibt gesperrt.

**Offene Prüfpunkte**

- Positionen, Talking Points, Norm-Notizen, Markierungen, Fachvermerke, Suche und Entscheidungsergebnisse werden wiederverwendet und nicht in der Werkbank dupliziert.
- Jede Runde ist unveränderlich an Fassungs-ID, Version und Inhalt gebunden; die Verknüpfung prüft die exakte Übereinstimmung mit der privaten Verfahrensfassung.
- Fachliche Freigaben sind administrativ, Mitzeichnung und Beschluss politisch; ein politischer Beschluss setzt eine angenommene fachliche Freigabe derselben Fassung voraus.
- Eine laufende Runde sperrt den Arbeitsstand; eine abgelehnte Runde eröffnet die Überarbeitung mit neuer Fassung und neuer Runde, ein angenommener politischer Beschluss schließt den Vorgang.
- Interne Entwürfe und veröffentlichte Pakete sind getrennt; die Werkbankprojektion enthält keinen Pakettext, und der Veröffentlichungstext wird nie automatisch aus dem Entwurf übernommen.
- Veröffentlicht wird nur das festgestellte Ergebnis der letzten politischen Runde, an bis zu 20 ausdrücklich ausgewählte Büros, über den bestehenden Austauschdienst.

## Regeln

Fachliche Invarianten stehen in [AGENTS.md](../../AGENTS.md); Rollen und Rechte in [rollenrechte-matrix.md](../rollenrechte-matrix.md).
