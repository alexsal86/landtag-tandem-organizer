# Fachlicher Austausch

_Auto-generiert mit `npm run update:feature-catalog` aus dem zentralen Funktionskatalog (`src/features/feature-catalog/inventory/austausch.json`). Nicht von Hand bearbeiten._

**Zweck:** Freigegebene, versionierte Fraktionsmitteilungen, Beschlusszusammenfassungen und freiwillige Bürorückmeldungen mit expliziten Empfängerfreigaben, Widerruf und Audit.

## Kennzahlen

- Funktionen: **1** in **1** Unterbereichen
- implementiert: **1**, teilweise: **0**, deaktiviert: **0**, potenziell verwaist: **0**
- ohne zugeordneten Test: **0**
- ohne Dokumentationsverweis: **0**

## Funktionen

| Funktion | Unterbereich | Kategorie | Implementierung | Einbindung | Abdeckung |
|---|---|---|---|---|---|
| `exchange.workspace` Kontrollierter Austauschdienst | Fraktion & Büro | fachlich | implementiert | rollenabhängig | Selbsttest |

## Unterbereiche

- Fraktion & Büro

## Rollen

`fraktionsgeschaeftsfuehrer`, `parlamentarischer_berater`, `fraktionsverwaltung`, `fraktionsmitglied`, `abgeordneter`, `bueroleitung`, `mitarbeiter`, `praktikant`

## Datenbanktabellen

`fraktion_exchange_audit`, `fraktion_exchange_deliveries`, `fraktion_exchange_packages`, `notification_deliveries`, `notifications`, `tenant_collaborations`

## Selbsttest-Szenarien

| Szenario | Titel | deklarierte Tabellen | deklarierte Prüfungen | letzter Lauf |
|---|---|---:|---:|---|
| `exchange-lifecycle` | Kontrollierter Fraktion-Büro-Austausch | 0 | 4 | — |

## Selbsttest-Schritte

Diese Schritte führen die Szenarien aus; „letzter Lauf“ stammt aus `src/features/selftest/last-runs.json`, nicht aus dieser Doku.

| Szenario | Schritt | Bezeichnung | Art | letzter Lauf |
|---|---|---|---|---|
| `exchange-lifecycle` | `direction-and-types` | Richtung und Paketarten | logic | — |
| `exchange-lifecycle` | `fields` | Titel, Text und Metadaten | logic | — |

## Deklarierter Prüfumfang

### `exchange-lifecycle`

1. Nur Fraktion→Büro und Büro→Fraktion sind zulässig; Büro→Büro wird abgewiesen.
2. Fraktionsmitteilungen und Beschlusszusammenfassungen gehen nur von der Fraktion aus; Bürorückmeldungen nur vom Büro.
3. Titel und Text sind begrenzt und dürfen keine Steuerzeichen außer Zeilenumbruch und Tabulator enthalten.
4. Metadaten akzeptieren nur die kurze Fachliste, keine Kontaktdaten, Anhänge oder internen Büroobjekte.

## Funktionsdetails

### `exchange.workspace` — Kontrollierter Austauschdienst
Veröffentlicht unveränderliche Pakete nur zwischen einer Fraktion und einem ausdrücklich bestätigten Büro, liefert eine Outbox-Zustellung, ermöglicht Korrekturfassungen und sperrt nach Widerruf Lesen, Suche und ausstehende Zustellung.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** bestanden (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `fraktionsgeschaeftsfuehrer`, `parlamentarischer_berater`, `fraktionsverwaltung`, `fraktionsmitglied`, `abgeordneter`, `bueroleitung`, `mitarbeiter`, `praktikant`
- **Routen:** `/exchange`
- **Frontend-Komponenten:** `src/features/exchange/ExchangeWorkspace.tsx`
- **Services:** `src/features/exchange/api.ts`
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `publish_fraktion_exchange_package`, `revoke_fraktion_exchange_package`, `list_fraktion_exchange_packages`, `list_fraktion_exchange_partners`, `get_fraktion_exchange_package`, `get_fraktion_exchange_audit`, `can_read_fraktion_exchange_package`, `private.block_exchange_package_delete`, `private.exchange_action_allowed`, `private.exchange_collaboration`, `private.exchange_member`, `private.exchange_request_matches`
- **Tabellen:** `fraktion_exchange_packages`, `fraktion_exchange_deliveries`, `fraktion_exchange_audit`, `tenant_collaborations`, `notifications`, `notification_deliveries`
- **Abhängigkeiten:** `admin.permissions-explorer`
- **Selbsttests:** `exchange-lifecycle`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/fraktion-exchange.md`

**Nachweise im Quellcode**

- supabase/migrations/20261204003100_fraktion_exchange.sql
- scripts/test-fraktion-exchange.mjs
- src/features/exchange/ExchangeWorkspace.tsx
- src/features/exchange/api.ts

**Bekannte Einschränkungen**

- Der PGlite-Lauf belegt die Datenbankregeln, aber nicht JWT, RLS und Realtime gegen eine echte Supabase-Instanz.
- Die Oberfläche wurde noch nicht mit zwei echten Mandanten und einer echten Outbox durchgeklickt.

**Offene Prüfpunkte**

- Die Empfängerfreigabe stützt sich auf eine beidseitig bestätigte tenant_collaborations-Zeile; die organisatorische Fraktion-Büro-Verknüpfung allein genügt nicht.
- Der Widerruf löscht keine bereits wahrgenommenen Inhalte und keine Auditzeilen.

## Regeln

Fachliche Invarianten stehen in [AGENTS.md](../../AGENTS.md); Rollen und Rechte in [rollenrechte-matrix.md](../rollenrechte-matrix.md).
