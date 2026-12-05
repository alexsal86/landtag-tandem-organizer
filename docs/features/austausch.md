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

`fraktion_buero_links`, `fraktion_exchange_audit`, `fraktion_exchange_deliveries`, `fraktion_exchange_packages`, `notification_deliveries`, `notifications`

## Selbsttest-Szenarien

| Szenario | Titel | deklarierte Tabellen | deklarierte Prüfungen | letzter Lauf |
|---|---|---:|---:|---|
| `exchange-lifecycle` | Kontrollierter Fraktion-Büro-Austausch | 0 | 6 | — |

## Selbsttest-Schritte

Diese Schritte führen die Szenarien aus; „letzter Lauf“ stammt aus `src/features/selftest/last-runs.json`, nicht aus dieser Doku.

| Szenario | Schritt | Bezeichnung | Art | letzter Lauf |
|---|---|---|---|---|
| `exchange-lifecycle` | `direction-and-types` | Richtung und Paketarten | logic | — |
| `exchange-lifecycle` | `assignment-window` | Zeitfenster der Zuordnung | logic | — |
| `exchange-lifecycle` | `fields` | Titel, Text und Metadaten | logic | — |

## Deklarierter Prüfumfang

### `exchange-lifecycle`

1. Nur Fraktion→Büro und Büro→Fraktion sind zulässig; Büro→Büro wird abgewiesen.
2. Fraktionsmitteilungen und Beschlusszusammenfassungen gehen nur von der Fraktion aus; Bürorückmeldungen nur vom Büro.
3. Titel und Text sind begrenzt und dürfen keine Steuerzeichen außer Zeilenumbruch und Tabulator enthalten.
4. Metadaten akzeptieren nur die kurze Fachliste, keine Kontaktdaten, Anhänge oder internen Büroobjekte.
5. Der Austausch verlangt nur eine im aktuellen Zeitfenster wirksame organisatorische Zuordnung, keine zusätzliche beidseitig bestätigte Beziehung.
6. Vor dem Zuordnungsbeginn und nach dem Zuordnungsende ist der Austausch gesperrt; eine erneute Zuordnung öffnet ein neues Zeitfenster.

## Funktionsdetails

### `exchange.workspace` — Kontrollierter Austauschdienst
Veröffentlicht unveränderliche Pakete nur zwischen einer Fraktion und einem Büro, solange die organisatorische Zuordnung fraktion_buero_links im aktuellen Zeitfenster wirksam ist. Eine zusätzliche beidseitig bestätigte tenant_collaborations-Zeile ist nicht erforderlich. Die Zuordnung erzeugt weder Mitgliedschaft noch Stimmrecht oder Zugriff auf interne Mandantendaten. Liefert eine Outbox-Zustellung, ermöglicht Korrekturfassungen und sperrt nach Zuordnungsende oder Widerruf Lesen, Suche und ausstehende Zustellung. Aufgaben-, Dossier-, Gesetzgebungs- und Wissensmodule des Fraktionsmandanten bleiben über ihre lokalen Aktionen nutzbar.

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
- **Datenbankfunktionen:** `publish_fraktion_exchange_package`, `revoke_fraktion_exchange_package`, `list_fraktion_exchange_packages`, `list_fraktion_exchange_partners`, `get_fraktion_exchange_package`, `get_fraktion_exchange_audit`, `can_read_fraktion_exchange_package`, `private.block_exchange_package_delete`, `private.exchange_action_allowed`, `private.exchange_collaboration`, `private.exchange_member`, `private.exchange_request_matches`, `private.expire_exchange_assignments`, `private.expire_exchange_assignment_on_end`, `private.expire_exchange_assignments_on_tenant`
- **Tabellen:** `fraktion_exchange_packages`, `fraktion_exchange_deliveries`, `fraktion_exchange_audit`, `notifications`, `notification_deliveries`, `fraktion_buero_links`
- **Abhängigkeiten:** `admin.permissions-explorer`, `fraktion.arbeitskreise`
- **Selbsttests:** `exchange-lifecycle`
- **Unit-Tests:** —
- **Integrationstests:** `scripts/test-fraktion-exchange.mjs`, `scripts/test-fraktion-modules.mjs`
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
- Der Modullauf prüft Aktionen, Seeds und die Einbindung im Fraktionsarbeitsplatz; er führt die Module nicht mit echten Mandantendaten im Browser aus.

**Offene Prüfpunkte**

- Die aktive organisatorische Zuordnung fraktion_buero_links ist die einzige Beziehungsquelle; eine zusätzliche beidseitig bestätigte tenant_collaborations-Zeile ist nicht erforderlich.
- Zuordnungsbeginn, Zuordnungsende, Deaktivierung und erneute Zuordnung werden live geprüft; das Ende sperrt ausstehende Zustellungen.
- Die Zuordnung erzeugt keine Mitgliedschaft, kein Stimmrecht und keinen Zugriff auf interne Mandantendaten; alle lokalen Rollen-, Aktions- und Request-Kontextprüfungen bleiben.
- Bürorückmeldungen bleiben freiwillig und werden weiterhin nur mit office.exchange.respond und ausdrücklicher Antwortbeziehung veröffentlicht.
- Der Widerruf löscht keine bereits wahrgenommenen Inhalte und keine Auditzeilen.

## Regeln

Fachliche Invarianten stehen in [AGENTS.md](../../AGENTS.md); Rollen und Rechte in [rollenrechte-matrix.md](../rollenrechte-matrix.md).
