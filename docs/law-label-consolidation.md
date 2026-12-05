# Einheitliche Fassungslabels: Fassungsart, Status, Vollständigkeit und Verifizierung

## Problem

Dieselben vier Fassungsfelder wurden an mehreren Stellen unabhängig in deutsche
Texte übersetzt:

- `src/features/knowledge/laws/reader.ts` (Reader, Vergleich, Volltextsuche),
- `src/features/knowledge/legal-admin/logic.ts` (Verwaltung),
- `src/features/knowledge/legal-admin/components/VersionEditDialog.tsx` und
  `VersionPreview.tsx` (lokale Auswahllisten),
- `src/features/knowledge/laws/annotations.ts` (Fassungsangabe in Badges und
  Zitaten).

Die Texte wichen ab: Die Verwaltung nannte „Änderungsgesetz“ und „Fachlich
verifiziert“, der Reader nicht; die Bearbeitung zeigte für eine unbekannte
Vollständigkeit „Unbekannt“, Reader und Verwaltung dagegen
„Vollständigkeit unbekannt“. Fassungsangaben in Anmerkungen und Zitaten hatten
zwei eigene Rückfalltexte.

## Regel

`src/features/knowledge/lawLabels.ts` ist die einzige Quelle für diese Labels:

| Feld | Schlüssel | Anzeige |
| --- | --- | --- |
| Fassungsart | `official_promulgation` | Amtliche Verkündung |
| | `consolidated` | Konsolidierte Lesefassung |
| | `parliamentary_draft` | Parlamentarischer Entwurf |
| | `amendment` | Änderungsgesetz |
| | unbekannt/leer | Unbekannte Fassungsart |
| Status | `in_force` | In Kraft |
| | `future` | Noch nicht in Kraft |
| | `repealed` | Aufgehoben |
| | `draft` | Entwurf |
| | unbekannt/leer | Status unbekannt |
| Vollständigkeit | `complete` | Vollständig |
| | `partial` | Unvollständig |
| | unbekannt/leer | Vollständigkeit unbekannt |
| Verifizierung | `verified` | Fachlich verifiziert |
| | `disputed` | Umstritten |
| | `rejected` | Verworfen |
| | unbekannt/leer | Ungeprüft |

Zusätzlich gilt:

- Der abgeleitete Vollständigkeitswert (`complete` als Boolean) hat Vorrang vor
  dem gespeicherten Schlüssel, weil der Reader ihn aus den geladenen Normen
  ableitet; ohne belastbaren Wert bleibt die Anzeige ausdrücklich unbekannt.
- Fassungsangaben in Badges und Zitaten nutzen denselben Rückfall
  (`version_label`, sonst `version_valid_from`, sonst „unbekannte Fassung“).
- Auswahllisten in der Verwaltung beziehen ihre Werte und Texte aus dem Modul,
  statt sie erneut zu hinterlegen.
- Das Modul leitet keinen fachlichen Zustand ab, prüft keine Berechtigung und
  verändert keine Daten. Die Schlüssel bleiben unverändert die des
  Importvertrags.

## Abgrenzung

- Der Prüfstatus von Wissensfragen (`Geprüft`/`Ungeprüft` in
  `src/features/knowledge/logic.ts`) ist ein eigener Fachstatus und bleibt
  getrennt.
- Änderungsarten im Textvergleich (`Aufgehoben` als `LawTextChangeKind`) sind
  keine Fassungsstatus und bleiben unverändert.
- Die Statuswerte des Import-Assistenten (`applied`, `unchanged`, `conflict`,
  `failed`, `superseded`) und die Importphase (`future`, `current`,
  `historical`) sind eigene Fachlichkeiten und werden nicht in dieses Modul
  gezogen.

## Prüfung

- `src/features/knowledge/lawLabels.test.ts` deckt alle Labels, unbekannte und
  leere Schlüssel, den Vollständigkeits-Vorrang, Auswahloptionen und den
  Fassungsrückfall ab.
- Der Selbsttest `law-text-reader` prüft die Labels über das gemeinsame Modul
  im Schritt `shared-law-label-rules`; der dokumentierte Prüfpunkt
  „Fassungsart, Status, Vollständigkeit und Verifizierung nennen Reader,
  Verwaltung und Auswahllisten gleich …“ gehört zu genau diesem Schritt.
- Reader- und Komponententests wurden auf die einheitliche Anzeige
  „Fachlich verifiziert“ und „Änderungsgesetz“ umgestellt.
- Der Funktionskatalog `knowledge.laws-catalog` führt Modul, Test und Doku in
  Evidence, Unit-Tests und Docs; `knowledge.legal-admin` verweist ebenfalls
  auf Modul, Test und Doku.

## Prüfungen

Ausgeführt und bestanden: `typecheck:knowledge`, `typecheck:selftest`,
`typecheck:baseline-global`, ESLint der geänderten Dateien,
Vitest `src/features/knowledge` (63 Dateien/458 Tests), Vitest
`src/features/selftest`, `test:selftest` (31/156), `check`/`audit`/`test` des
Funktionskatalogs, `check:state-artifact`, `check:pulse-areas`,
`check:selftest-coverage`, `check:local-data-registry`, die Supabase-Typ- und
RPC-Prüfungen, `check:security-hygiene`, `check:diagram-drift`,
`check:notification-types`, `test:unit-integration:ci` (423 Dateien/2761 Tests),
`test:coverage:ci` und `coverage:thresholds:warn` (nur Warnungen).

Nicht ausgeführt oder nur eingeschränkt geprüft:

- Ein Browser-Klicktest der Auswahllisten und des Readers wurde nicht
  ausgeführt; abgesichert sind Unit-Tests, Komponententests und der Selbsttest.
- Das Delta-Gate `check:type-safety-delta` vergleicht Commits. Weil der
  Arbeitsbaum uncommitted ist, wurde es gegen einen temporären Arbeitsbaum-Commit
  (`git stash create`) statt gegen einen Branch-Commit ausgeführt und bestand.
- `coverage:thresholds:warn` meldet weiterhin nicht blockierende
  Schwellenwarnungen für `timeUtils`, `useAuth`, `useNotifications` und den
  Kalender-Synchronisationsfluss; sie sind nicht Teil dieser Änderung.
- `check:selftest-coverage` meldet weiterhin Warnungen für Funktionen ohne
  Selbsttest, deren Tabellen von anderen Szenarien berührt werden; sie sind
  dokumentierte, nicht blockierende Befunde.
