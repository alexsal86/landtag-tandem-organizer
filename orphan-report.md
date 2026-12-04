# Nicht erreichte Dateien (Import-Erreichbarkeit)

Generiert von `scripts/find-orphans.mjs` – nicht von Hand bearbeiten.
Einstiegspunkt: `src/main.tsx`. Alias: `@/*` → `src/*`.

## Kennzahlen

| Kennzahl | Wert |
|---|---:|
| Geprüfte Dateien unter src/ | 2418 |
| Von src/main.tsx aus erreicht | 1973 |
| Testdateien/-infrastruktur (erwartet) | 420 |
| Produktionsdateien nur über Tests erreicht | 8 |
| Nur über Skripte/e2e/Konfiguration referenziert | 5 |
| Nur über Vite-Bundler-Alias (node_modules) | 2 |
| Deklarationsdateien (.d.ts, ambient) | 7 |
| **Nirgendwo erreicht** | **1** |
| Nicht aufgelöste interne Importe | 3 |

## A. Nirgendwo erreicht (echt verwaist)

- `src/features/knowledge/legal-import/legal-act-import.v1.schema.json`

## B. Produktionsdateien, die nur Tests kennen

- `src/components/tasks/hooks/useTaskOperations.ts`
- `src/features/automation/domain/workflowDefinition.ts`
- `src/features/automation/runtime/workflowRuntime.ts`
- `src/features/knowledge/legal-import/fixtures.ts`
- `src/types/protocol.ts`
- `src/utils/jsonProtocolParser.ts`
- `src/utils/pdfParser.ts`
- `src/utils/protocolGuards.ts`

## C. Nur über Skripte/e2e/Konfiguration referenziert

- `src/features/feature-catalog/exceptions.json`
- `src/features/selftest/__schema-snapshot__/public-tables.json`
- `src/features/selftest/coverage-config.ts`
- `src/features/system-pulse/pulse-areas.config.json`
- `src/supabase-fix.d.ts`

## D. Nur über Vite-Bundler-Alias erreichbar

- `src/lib/radix-compose-refs-patch.ts`
- `src/lib/radix-slot-patch.tsx`

## E. Deklarationsdateien (.d.ts, ambient – kein Import nötig)

- `src/types/leaflet-plugins.d.ts`
- `src/types/lexical-nodes.d.ts`
- `src/types/react-router-dom.d.ts`
- `src/types/recharts.d.ts`
- `src/types/speech-recognition.d.ts`
- `src/types/supabase-auth.d.ts`
- `src/vite-env.d.ts`

## G. Katalogdaten (per Verzeichnis-Scan geladen, kein Import)

- `src/features/feature-catalog/inventory/austausch.json`
- `src/features/feature-catalog/inventory/fraktion.json`

## F. Nicht aufgelöste interne Importe

- `index.html` → `/manifest.webmanifest`
- `index.html` → `/favicon.svg`
- `index.html` → `/favicon.ico`
