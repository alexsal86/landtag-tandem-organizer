/** @vitest-environment node */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Architekturtest zu Audit QN-11: Schreibzugriffe auf Quick Notes laufen durch
 * `src/features/quick-notes/gateway.ts`. Jede Ausnahme steht hier mit Begründung
 * und muss tatsächlich noch gebraucht werden – ein veralteter Eintrag lässt den
 * Test scheitern, damit die Liste nicht unbemerkt verrottet.
 */
const ROOT = fileURLToPath(new URL("../../..", import.meta.url));
const ALLOWED: Record<string, string> = {
  "src/features/quick-notes/gateway.ts": "Das Gateway ist der einzige Schreibzugriff der Domäne.",
  "src/features/quick-notes/api.ts": "Transport von save_quick_note/update_quick_note für den lokalen Ausgangskorb; wird nur vom Repository aufgerufen.",
  "src/features/selftest/runner.ts": "Selbsttest räumt Testnotizen über denselben Purge-Pfad ab, ohne Oberfläche.",
  "src/features/selftest/scenarios/quick-note-lifecycle.ts": "Selbsttest prüft absichtlich Spaltenrechte, RLS und direkte Schreibversuche.",
  "src/features/test-data/seed.ts": "Demo-Daten werden ohne Oberfläche angelegt und aufgeräumt.",
  "src/hooks/useDeadlineActions.ts": "Fristenliste ändert follow_up_date als Compare-and-Set (nicht die Notizoberfläche, Audit QN-14).",
  "src/hooks/useSnoozeDeadline.ts": "Schlummern der Fristenliste setzt follow_up_date als Compare-and-Set (Audit QN-14).",
  "src/components/meetings/hooks/useMeetingsData.ts": "Beim Löschen einer Sitzung werden Notizverknüpfungen gesammelt gelöst (Audit QN-14).",
  "src/components/meetings/hooks/useMeetingSidebarData.ts": "Das Sitzungsprotokoll schreibt meeting_result beim Tippen direkt (eigene Spalte, Audit QN-14).",
};

const FROM = /\.from\(\s*["']quick_notes["']\s*\)/g;
const WRITE_METHOD = /\.(insert|update|delete|upsert)\s*\(/;
const WRITE_RPC = /\.rpc\(\s*["'](save_quick_note|update_quick_note|create_note_work|delete_quick_note_with_links|purge_quick_note_with_links)["']/g;
const SKIP_DIRS = new Set(["node_modules", "dist", "coverage", "generated"]);

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    if (entry.name.startsWith(".")) return [];
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return SKIP_DIRS.has(entry.name) ? [] : sourceFiles(full);
    if (!/\.(ts|tsx)$/.test(entry.name)) return [];
    if (/\.(test|spec)\.(ts|tsx)$/.test(entry.name)) return [];
    return [full];
  });
}

/** `.from("quick_notes")` gefolgt von einem Schreibaufruf in derselben Anweisung. */
function directTableWrites(source: string): boolean {
  for (const match of source.matchAll(FROM)) {
    const rest = source.slice(match.index ?? 0, (match.index ?? 0) + 800);
    const end = rest.indexOf(";");
    const statement = end === -1 ? rest : rest.slice(0, end);
    if (WRITE_METHOD.test(statement)) return true;
  }
  return false;
}

function writeRpcCalls(source: string): boolean {
  return [...source.matchAll(WRITE_RPC)].length > 0;
}

function violations(): string[] {
  return sourceFiles(join(ROOT, "src")).flatMap(file => {
    const source = readFileSync(file, "utf8");
    const found = directTableWrites(source) || writeRpcCalls(source);
    return found ? [relative(ROOT, file).split(sep).join("/")] : [];
  });
}

describe("quick note write architecture", () => {
  it("schreibt nur im Gateway und an begründeten Ausnahmen direkt", () => {
    const found = violations();
    const unexpected = found.filter(file => !ALLOWED[file]);
    expect(unexpected, `Direkter Quick-Notes-Schreibzugriff außerhalb des Gateways: ${unexpected.join(", ")}`).toEqual([]);
  });

  it("hält keine veralteten Ausnahmen vor", () => {
    const found = new Set(violations());
    const stale = Object.keys(ALLOWED).filter(file => !found.has(file));
    expect(stale, `Ausnahme ohne verbleibenden Schreibzugriff entfernen: ${stale.join(", ")}`).toEqual([]);
  });
});
