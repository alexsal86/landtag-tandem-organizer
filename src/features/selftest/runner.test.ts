import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ScenarioRunState, TestScenario, TestStep } from "./types";

const mock = vi.hoisted(() => ({
  role: "bueroleitung", session: true, membership: true, denyDelete: false,
  rows: new Set<string>(), deletes: [] as string[], purges: [] as string[], storageDeletes: [] as string[], storageError: false,
  getSession: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {
  auth: { getSession: mock.getSession },
  rpc: async (name: string, args: Record<string, string>) => {
    if (name === "delete_decision_selftest_record") {
      mock.deletes.push(`task_decisions/${args._decision_id}`);
      mock.rows.delete(args._decision_id);
    }
    if (name === "purge_quick_note_with_links") {
      mock.purges.push(args.p_note_id);
      mock.rows.delete(args.p_note_id);
    }
    return { data: null, error: null };
  },
  from: (table: string) => {
    let id = "";
    let deleting = false;
    const query = {
      select: () => query,
      eq: (key: string, value: string) => { if (key === "id") id = value; return query; },
      delete: () => { deleting = true; return query; },
      update: () => query,
      maybeSingle: async () => ({ data: table === "user_tenant_memberships" ? mock.membership ? { id: "m1", role: mock.role } : null : mock.rows.has(id) ? { id } : null, error: null }),
      then: (resolve: (value: unknown) => void) => {
        if (deleting) { mock.deletes.push(`${table}/${id}`); if (!mock.denyDelete) mock.rows.delete(id); }
        return Promise.resolve({ error: null, data: null }).then(resolve);
      },
    };
    return query;
  },
  storage: { from: (bucket: string) => ({ remove: async (paths: string[]) => {
    paths.forEach(path => mock.storageDeletes.push(`${bucket}/${path}`));
    return { error: mock.storageError ? new Error("Datei gesperrt") : null };
  } }) },
} }));

import { CASE_DOCUMENT_BUCKET, CLEANABLE_STORAGE_BUCKETS } from "@/features/documents/documentStorage";
import { CLEANUP_ORDER, cleanupCreated, runScenario, runSuite } from "./runner";

const scenario = (steps: TestStep[], extra: Partial<TestScenario> = {}): TestScenario => ({ id: "test", title: "Test", description: "Test", features: [], touches: ["tasks"], steps, ...extra });
const options = () => ({ tenantId: "tenant-1", userId: "user-1", onUpdate: vi.fn<(state: ScenarioRunState) => void>() });
const ok: TestStep = { id: "ok", label: "OK", run: async () => ({ ok: true, message: "OK" }) };
// Quelltext aller Szenarien: geprüft wird, welche Tabellen sie aufzeichnen.
const scenarioSources = import.meta.glob("./scenarios/*.ts", { query: "?raw", import: "default", eager: true }) as Record<string, string>;

beforeEach(() => {
  mock.role = "bueroleitung"; mock.session = true; mock.membership = true; mock.denyDelete = false; mock.storageError = false;
  mock.rows.clear(); mock.deletes.length = 0; mock.purges.length = 0; mock.storageDeletes.length = 0;
  mock.getSession.mockImplementation(async () => ({ data: { session: mock.session ? { access_token: "test-only", user: { id: "user-1" } } : null }, error: null }));
});

describe("Selbsttest-Runner", () => {
  it("führt reine Regeln ohne Anmeldung und ohne Preflight aus", async () => {
    mock.session = false;
    const result = await runScenario(scenario([{ ...ok, kind: "logic" }]), options());
    expect(result.status).toBe("ok");
    expect(mock.getSession).not.toHaveBeenCalled();
  });
  it.each(["session", "membership", "role"])("kennzeichnet fehlende Voraussetzung %s als blockiert, ohne zu schreiben", async missing => {
    if (missing === "session") mock.session = false;
    if (missing === "membership") mock.membership = false;
    if (missing === "role") mock.role = "mitarbeiter";
    const run = vi.fn(ok.run);
    const result = await runScenario(scenario([{ ...ok, run }], { requiredRoles: ["bueroleitung"] }), options());
    expect(result.status).toBe("blocked"); expect(result.steps[0].status).toBe("skipped"); expect(run).not.toHaveBeenCalled();
  });
  it("räumt auch nach einer Exception auf und überspringt abhängige Schritte", async () => {
    const next = vi.fn(ok.run);
    const config = options();
    const result = await runScenario(scenario([{ id: "write", label: "Schreiben", run: async ctx => {
      mock.rows.add("created"); ctx.trackRecord({ table: "tasks", id: "created" }); throw new Error("Speichern abgebrochen");
    } }, { ...ok, run: next }]), config);
    expect(result.status).toBe("failed"); expect(result.cleanup.status).toBe("ok"); expect(mock.rows.size).toBe(0); expect(next).not.toHaveBeenCalled();
    expect(config.onUpdate.mock.calls.some(([s]) => s.records.some(r => r.id === "created") && s.steps[0].status === "running")).toBe(true);
    expect(config.onUpdate.mock.calls[0][0].cleanup.status).toBe("pending");
  });
  it("wertet übersprungene Prüfungen nicht als bestandene Geschäftsprozesse", async () => {
    const next = vi.fn(ok.run);
    const result = await runScenario(scenario([
      { id: "skip", label: "Ohne Prüfdaten", run: async () => ({ ok: true, skipped: "Keine Daten vorhanden", message: "übersprungen" }) },
      { ...ok, id: "next", run: next },
    ]), options());
    expect(result.steps[0].status).toBe("skipped");
    expect(result.steps[1].status).toBe("skipped");
    expect(result.status).toBe("blocked");
    expect(result.message).toContain("nicht als vollständig bestanden");
    expect(next).not.toHaveBeenCalled();
  });
  it("blockiert den Gesamtstatus auch bei einem übersprungenen nichtkritischen Schritt", async () => {
    const next = vi.fn(ok.run);
    const result = await runScenario(scenario([
      { id: "skip", label: "Optional", critical: false, run: async () => ({ ok: true, skipped: "Keine Daten", message: "" }) },
      { ...ok, id: "next", run: next },
    ]), options());
    expect(result.steps[0].status).toBe("skipped");
    expect(result.steps[1].status).toBe("ok");
    expect(next).toHaveBeenCalled();
    expect(result.status).toBe("blocked");
  });
  it("ignoriert den fehlgeschlagenen nichtkritischen Schritt nicht im Gesamtergebnis", async () => {
    const next = vi.fn(ok.run);
    const result = await runScenario(scenario([{ ...ok, id: "fail", critical: false, run: async () => ({ ok: false, message: "Fehler" }) }, { ...ok, run: next }]), options());
    expect(next).toHaveBeenCalled(); expect(result.status).toBe("failed");
  });
  it("wartet den laufenden Schreibschritt vor Abbruch und Cleanup ab", async () => {
    const controller = new AbortController();
    const next = vi.fn(ok.run);
    const result = await runScenario(scenario([{ ...ok, run: async ctx => {
      controller.abort(); await Promise.resolve(); mock.rows.add("late"); ctx.trackRecord({ table: "tasks", id: "late" }); return { ok: true, message: "Gespeichert" };
    } }, { ...ok, id: "next", run: next }]), { ...options(), signal: controller.signal, keepData: true });
    expect(result.status).toBe("cancelled"); expect(next).not.toHaveBeenCalled(); expect(mock.rows.size).toBe(0); expect(result.cleanup.status).toBe("ok");
  });
  it("meldet einen durch RLS wirkungslosen DELETE als Cleanup-Fehler und nennt den Datensatz", async () => {
    mock.rows.add("protected"); mock.denyDelete = true;
    const result = await cleanupCreated([{ table: "tasks", id: "protected" }]);
    expect(result.ok).toBe(false); expect(result.remaining).toHaveLength(1);
    expect(result.errors.some(message => message.startsWith("tasks/protected: "))).toBe(true);
  });
  it("hält Fehlercode und Prüfpunkt eines geworfenen Fehlers für Bericht und Verlauf fest", async () => {
    const result = await runScenario(scenario([{ id: "archive", label: "Archivierung", run: async () => {
      throw Object.assign(new Error("new row violates row-level security policy"), { code: "42501", details: "policy letters_insert", hint: "Büro prüfen" });
    } }]), options());
    expect(result.steps[0].message).toContain("Code 42501");
    expect(result.steps[0].details).toMatchObject({ step: { id: "archive", label: "Archivierung" }, error: { code: "42501", details: "policy letters_insert", hint: "Büro prüfen" } });
  });
  it("löscht Antworten nicht direkt, sondern verlässt sich auf die Kaskade der Entscheidung", async () => {
    // Antworten haben im Client kein DELETE-Recht; ein DELETE würde mit 42501
    // scheitern, auch wenn die Zeile längst mit der Entscheidung verschwunden ist.
    const cleaned = await cleanupCreated([
      { table: "task_decision_responses", id: "r" },
      { table: "task_decision_participants", id: "p" },
      { table: "task_decisions", id: "d" },
    ]);
    expect(mock.deletes).toEqual(["task_decisions/d", "task_decision_participants/p"]);
    expect(cleaned.ok).toBe(true);

    // Bleibt eine Antwort liegen, wird sie gemeldet statt stillschweigend übergangen.
    mock.rows.add("stuck");
    const stuck = await cleanupCreated([{ table: "task_decision_responses", id: "stuck" }]);
    expect(stuck.ok).toBe(false);
    expect(stuck.errors.some(message => message.includes("nach DELETE noch vorhanden"))).toBe(true);

    const result = await cleanupCreated([{ table: "user_roles", id: "unrelated" }]);
    expect(result.ok).toBe(false); expect(mock.deletes).not.toContain("user_roles/unrelated");
  });
  it("entfernt Notizen über den Papierkorb, weil DELETE im Client gesperrt ist", async () => {
    // Notizen haben bewusst kein DELETE-Recht; endgültig entfernt nur die RPC.
    mock.rows.add("note"); mock.denyDelete = true;
    const result = await cleanupCreated([{ table: "quick_notes", id: "note" }]);
    expect(result.ok).toBe(true);
    expect(mock.purges).toEqual(["note"]);
    expect(mock.deletes).not.toContain("quick_notes/note");
    expect(mock.rows.has("note")).toBe(false);
  });
  it("räumt Testdateien in Dokumenten- und Akten-Bucket auf", async () => {
    const result = await cleanupCreated([], [
      { bucket: "documents", path: "user-1/letter-1/anlage.txt" },
      { bucket: "case-file-documents", path: "case-files/tenant-1/user-1/case-1/anlage.txt" },
    ]);
    expect(result.ok).toBe(true);
    expect(mock.storageDeletes).toEqual([
      "documents/user-1/letter-1/anlage.txt",
      "case-file-documents/case-files/tenant-1/user-1/case-1/anlage.txt",
    ]);
  });
  it("löscht eine Datei nicht, wenn Bucket und Pfad nicht zusammenpassen", async () => {
    const result = await cleanupCreated([], [{ bucket: "documents", path: "case-files/tenant-1/case-1/anlage.txt" }]);
    expect(result.ok).toBe(false); expect(result.storageRemaining).toHaveLength(1);
    expect(mock.storageDeletes).toEqual([]);
    expect(result.errors.some(message => message.includes("Unbekanntes Testdatei-Ziel"))).toBe(true);
  });
  it("berücksichtigt fehlgeschlagenes Datei-Cleanup", async () => {
    mock.storageError = true;
    const result = await cleanupCreated([], [{ bucket: "documents", path: "test/file.txt" }]);
    expect(result.ok).toBe(false); expect(result.storageRemaining).toHaveLength(1);
    expect(result.errors.some(message => message.startsWith("documents/test/file.txt: "))).toBe(true);
  });
  it("führt unabhängige Szenarien trotz eines Fehlers weiter aus", async () => {
    const results = await runSuite([scenario([{ ...ok, run: async () => { throw new Error("defekt"); } }]), scenario([ok], { id: "second" })], options());
    expect(results.map(r => r.status)).toEqual(["failed", "ok"]);
    expect(results[0].runId).not.toBe(results[1].runId);
  });
  it("behält Demo-Daten nur bei vollständig erfolgreichem Lauf", async () => {
    const write: TestStep = { ...ok, run: async ctx => { mock.rows.add("demo"); ctx.trackRecord({ table: "tasks", id: "demo" }); return { ok: true, message: "OK" }; } };
    const result = await runScenario(scenario([write]), { ...options(), keepData: true });
    expect(result.cleanup.status).toBe("skipped"); expect(mock.rows.has("demo")).toBe(true);
    const failed = await runScenario(scenario([write, { ...ok, id: "fail", run: async () => ({ ok: false, message: "Fehler" }) }]), { ...options(), keepData: true });
    expect(failed.cleanup.status).toBe("ok"); expect(mock.rows.size).toBe(0);
  });
  it("kennt für jeden in Szenarien aufgezeichneten Storage-Bucket ein Cleanup-Ziel", () => {
    // Ein neuer Bucket soll hier scheitern, nicht erst beim Aufräumen eines Laufs.
    const constants: Record<string, string> = { CASE_DOCUMENT_BUCKET };
    const buckets = new Map<string, string[]>();
    for (const [file, source] of Object.entries(scenarioSources).filter(([file]) => !file.includes(".test."))) {
      for (const match of source.matchAll(/trackStorage\(\{[\s\S]{0,200}?bucket:\s*([^,}\n]+)/g)) {
        const token = match[1].trim();
        const bucket = constants[token] ?? /^["'](.+)["']$/.exec(token)?.[1]
          ?? `unbekannter Ausdruck \`${token}\``;
        buckets.set(bucket, [...(buckets.get(bucket) ?? []), file.split("/").pop() ?? file]);
      }
    }
    expect([...buckets.keys()]).toEqual(expect.arrayContaining(["documents", CASE_DOCUMENT_BUCKET]));
    const unsupported = [...buckets]
      .filter(([bucket]) => !CLEANABLE_STORAGE_BUCKETS.has(bucket))
      .map(([bucket, files]) => `${bucket} (${files.join(", ")}) – in CLEANABLE_STORAGE_BUCKETS und documentBucket ergänzen`);
    expect(unsupported).toEqual([]);
  });
  it("kennt für jede aufgezeichnete Tabelle der Szenarien einen Aufräumeintrag", () => {
    const tracked = new Map<string, string[]>();
    for (const [file, source] of Object.entries(scenarioSources).filter(([file]) => !file.includes(".test."))) {
      for (const match of source.matchAll(/trackRecord\(\{[\s\S]{0,120}?table:\s*["']([a-z_]+)["']/g)) {
        tracked.set(match[1], [...(tracked.get(match[1]) ?? []), file.split("/").pop() ?? file]);
      }
    }
    expect([...tracked.keys()]).toEqual(expect.arrayContaining(["annual_tasks", "annual_task_completions", "tasks"]));
    const unknown = [...tracked].filter(([table]) => !(CLEANUP_ORDER as readonly string[]).includes(table));
    expect(unknown.map(([table, files]) => `${table} (${files.join(", ")})`)).toEqual([]);
  });
  it("löscht eine Entscheidung vor ihren Kindern, damit Fristen und Stimmen kaskadieren", () => {
    // Antworten sind im Client nicht löschbar und Wähler nicht entfernbar; nur
    // das Löschen der Entscheidung räumt beides über ON DELETE CASCADE ab.
    const decision = CLEANUP_ORDER.indexOf("task_decisions");
    expect(decision).toBeGreaterThanOrEqual(0);
    for (const child of ["task_decision_responses", "task_decision_participants", "task_decision_comments",
      "task_decision_attachments", "task_decision_comment_reactions"] as const) {
      expect(CLEANUP_ORDER.indexOf(child), `${child} muss nach task_decisions stehen`).toBeGreaterThan(decision);
    }
  });
});
