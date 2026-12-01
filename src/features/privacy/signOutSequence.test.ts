import { afterEach, describe, expect, it, vi } from "vitest";
import { flushLocalChanges, registerLocalFlush, resetLocalFlushes, type LocalFlushStatus, type LocalSyncSummary } from "./localSync";
import { assessSignOutRisk, prepareSignOut, performSignOut, verifyLocalCleanup } from "./signOutSequence";
import { noteActiveSessionUser, resetSyncSessionStateForTests } from "./syncSessionState";
import { matrixOwnerKey } from "./localData";

const USER = "8a1c6f6e-5b2d-4f1e-9a3c-7d4b2e1f0c3a";
const MATRIX_ID = "@anna:matrix.org";
const OWNER = matrixOwnerKey(MATRIX_ID, USER);

const summary = (statuses: { id: string; status: LocalFlushStatus }[]): LocalSyncSummary => ({
  budgetMs: 50,
  outcomes: statuses.map(({ id, status }) => ({ id, label: id, status })),
  note: "",
});

describe("begrenzte Übertragung vor der Abmeldung", () => {
  afterEach(() => {
    resetLocalFlushes();
    resetSyncSessionStateForTests();
  });

  it("meldet Erfolg, Fehler und Zeitlimit getrennt", async () => {
    registerLocalFlush({ id: "ok", label: "Notizen", flush: async () => undefined });
    registerLocalFlush({ id: "kaputt", label: "Tageszettel", flush: async () => { throw new Error("offline"); } });
    registerLocalFlush({ id: "haengt", label: "Hänger", flush: () => new Promise<void>(() => {}) });
    const started = Date.now();
    const result = await flushLocalChanges({ budgetMs: 40 });
    const elapsed = Date.now() - started;
    expect(result.outcomes.map(outcome => [outcome.id, outcome.status])).toEqual([
      ["ok", "synced"], ["kaputt", "failed"], ["haengt", "timeout"],
    ]);
    // Das Budget wird eingehalten; ein hängender Flush blockiert die Abmeldung nicht.
    expect(elapsed).toBeLessThan(1500);
    expect(result.note).toContain("Zeitlimit");
  });

  it("wertet einen Flush, der false zurückgibt, als nicht übertragen", async () => {
    // Der Tageszettel-Flush meldet `false`, wenn er seinen Stand nicht bestätigt bekam.
    registerLocalFlush({ id: "day-slip:user:tenant", label: "Tageszettel", flush: async () => false });

    const result = await flushLocalChanges({ budgetMs: 200 });

    expect(result.outcomes).toEqual([
      { id: "day-slip:user:tenant", label: "Tageszettel", status: "failed", error: "Der lokale Stand wurde nicht übertragen." },
    ]);
    expect(result.note).toContain("nicht vollständig übertragen");
    expect(result.note).toContain("Tageszettel");
    expect(result.note).not.toContain("wurden vor der Abmeldung übertragen");
  });

  it("warnt auch dann, wenn nur der Tageszettel false meldet und lokal nichts mehr offen scheint", async () => {
    registerLocalFlush({ id: "day-slip:user:tenant", label: "Tageszettel", flush: async () => false });
    registerLocalFlush({ id: "quick-notes:user:tenant", label: "Notizen", flush: async () => undefined });
    const sync = await flushLocalChanges({ budgetMs: 200 });
    resetLocalFlushes();

    const preparation = await prepareSignOut({
      userId: USER,
      sync: async () => sync,
      countPendingWrites: async () => 0,
      keys: () => [],
    });

    // Der unbestätigte Tageszettel ist selbst der Warnfall – kein stiller Erfolg.
    expect(preparation.warning.required).toBe(true);
    expect(preparation.warning.syncIncomplete).toBe(true);
    expect(preparation.warning.syncTargets).toEqual(["Tageszettel"]);
    expect(preparation.warning.title).toContain("nicht bestätigt");
    expect(preparation.warning.description).toContain("Tageszettel");
    expect(preparation.warning.description).toContain("nicht bestätigt");
    expect(sync.note).not.toContain("wurden vor der Abmeldung übertragen");
  });

  it("hält einen bestätigten Sync ohne offene Bestände weiterhin ohne Warnung", async () => {
    const preparation = await prepareSignOut({
      userId: USER,
      sync: async () => summary([{ id: "day-slip", status: "synced" }, { id: "notes", status: "synced" }]),
      countPendingWrites: async () => 0,
      keys: () => [],
    });

    expect(preparation.warning.required).toBe(false);
    expect(preparation.warning.syncIncomplete).toBe(false);
    expect(preparation.warning.syncTargets).toEqual([]);
  });

  it("meldet einen false-Lauf nach dem Zeitlimit als Zeitlimit, nicht als Erfolg", async () => {
    registerLocalFlush({
      id: "day-slip:user:tenant",
      label: "Tageszettel",
      flush: signal => new Promise(resolve => {
        signal.addEventListener("abort", () => resolve(false), { once: true });
      }),
    });

    const result = await flushLocalChanges({ budgetMs: 30 });

    expect(result.outcomes[0].status).toBe("timeout");
    expect(result.note).toContain("Zeitlimit");
  });

  it("warnt nach einem nicht übertragenen Tageszettel weiter", async () => {
    const cacheKey = `day-slip-v2:${USER}:8f0c1a2b`;
    localStorage.setItem(cacheKey, JSON.stringify({ store: { "2026-11-04": { html: "", plainText: "" } }, settings: {}, dirtyDays: ["2026-11-04"], settingsDirty: false }));
    try {
      const preparation = await prepareSignOut({
        userId: USER,
        sync: async () => summary([{ id: cacheKey, status: "failed" }]),
        countPendingWrites: async () => 0,
        keys: () => [cacheKey],
      });
      expect(preparation.pendingDaySlips.days).toBe(1);
      expect(preparation.warning.required).toBe(true);
      expect(preparation.warning.pendingDaySlipDays).toBe(1);
    } finally {
      localStorage.removeItem(cacheKey);
    }
  });

  it("bricht beim Zeitlimit den laufenden Flush selbst ab, nicht nur das Warten", async () => {
    const seenSignals: AbortSignal[] = [];
    let stopped = false;
    registerLocalFlush({
      id: "zaehlt",
      label: "Notizen",
      flush: signal => new Promise(resolve => {
        seenSignals.push(signal);
        signal.addEventListener("abort", () => { stopped = true; resolve(undefined); }, { once: true });
      }),
    });

    const result = await flushLocalChanges({ budgetMs: 30 });

    expect(seenSignals[0]?.aborted).toBe(true);
    expect(stopped).toBe(true);
    expect(result.outcomes[0].status).toBe("timeout");
  });

  it("meldet einen Abbruch durch das Sitzungsende getrennt vom Zeitlimit", async () => {
    noteActiveSessionUser(USER);
    registerLocalFlush({
      id: "notizen",
      label: "Notizen",
      flush: signal => new Promise<void>((_, reject) => {
        signal.addEventListener("abort", () => reject(signal.reason), { once: true });
      }),
    });

    const running = flushLocalChanges({ budgetMs: 5000 });
    noteActiveSessionUser(null);
    const result = await running;

    expect(result.outcomes[0].status).toBe("aborted");
    expect(result.note).toContain("Sitzung endet");
  });

  it("zählt den Verlust erst nach dem Sync und schließt Entwürfe ein", async () => {
    const keys = [OWNER, `matrix_recovery_key:${MATRIX_ID}`, `quick-note-draft:${USER}:t1:capture`];
    const preparation = await prepareSignOut({
      userId: USER,
      sync: async () => summary([{ id: "quick-notes", status: "synced" }]),
      countPendingWrites: async () => 0,
      keys: () => keys,
    });
    expect(preparation.pendingWrites).toBe(0);
    expect(preparation.pendingDrafts).toBe(1);
    expect(preparation.warning.required).toBe(true);
    expect(preparation.warning.description).toContain("Entwurf");
  });

  it("macht aus einer gescheiterten Zählung eine eigene Warnung statt null offener Notizen", async () => {
    const assessment = await assessSignOutRisk({
      userId: USER,
      countPendingWrites: async () => { throw new Error("IndexedDB gesperrt"); },
      keys: () => [OWNER],
    });

    expect(assessment.pendingWrites).toBeNull();
    expect(assessment.warning.pendingWrites).toBeNull();
    expect(assessment.warning.pendingWritesUnknown).toBe(true);
    expect(assessment.warning.required).toBe(true);
    expect(assessment.warning.title).toContain("unklar");
    expect(assessment.warning.description).toContain("nicht geprüft");
    expect(assessment.warning.description).toContain("Notizkopie gelöscht");
  });

  it("zählt den gefährdeten Bestand erneut, ohne noch einmal zu synchronisieren", async () => {
    const assessment = await assessSignOutRisk({
      userId: USER,
      countPendingWrites: async () => 2,
      keys: () => [OWNER, `quick-note-draft:${USER}:t1:capture`],
    });

    expect(assessment.pendingWrites).toBe(2);
    expect(assessment.pendingDrafts).toBe(1);
    expect(assessment.warning.required).toBe(true);
    expect(assessment.warning.pendingWrites).toBe(2);
    expect(assessment.warning.pendingDrafts).toBe(1);
  });

  it("fragt nicht nach, wenn der Sync alles übertragen hat und nichts offen ist", async () => {
    const preparation = await prepareSignOut({
      userId: USER,
      sync: async () => summary([{ id: "quick-notes", status: "synced" }]),
      countPendingWrites: async () => 0,
      keys: () => [OWNER],
    });
    expect(preparation.warning.required).toBe(false);
    expect(preparation.pendingDrafts).toBe(0);
  });
});

describe("Abmeldereihenfolge", () => {
  it("trennt Matrix, löscht, prüft und beendet die Sitzung in dieser Reihenfolge", async () => {
    const calls: string[] = [];
    const result = await performSignOut({
      userId: USER,
      before: [`matrix_recovery_key:${MATRIX_ID}`, OWNER],
      disconnectMatrix: async () => { calls.push("matrix"); },
      purge: async () => { calls.push("purge"); return { matrixStores: 2 }; },
      after: () => [],
      expectedMatrixStores: 2,
      endSession: async () => { calls.push("session"); },
    });
    expect(calls).toEqual(["matrix", "purge", "session"]);
    expect(result.problems).toEqual([]);
    expect(result.sessionEnded).toBe(true);
  });

  it("beendet die Sitzung auch, wenn Löschen fehlschlägt", async () => {
    const endSession = vi.fn(async () => undefined);
    const result = await performSignOut({
      userId: USER,
      before: [],
      disconnectMatrix: async () => { throw new Error("Matrix tot"); },
      purge: async () => { throw new Error("Speicher blockiert"); },
      endSession,
    });
    expect(endSession).toHaveBeenCalledTimes(1);
    expect(result.sessionEnded).toBe(true);
    expect(result.matrixError).toContain("Matrix tot");
    expect(result.problems.join(" ")).toContain("Speicher blockiert");
  });

  it("meldet liegengebliebene Bestände und einen belegten Schlüsselspeicher", async () => {
    const problems = verifyLocalCleanup({
      before: [`matrix_recovery_key:${MATRIX_ID}`, OWNER, `quick-note-draft:${USER}:t1:capture`],
      after: [`quick-note-draft:${USER}:t1:capture`],
      userId: USER,
      cleanup: { matrixStores: 1 },
      expectedMatrixStores: 2,
    });
    expect(problems.join(" ")).toContain("blieben nach der Abmeldung liegen");
    expect(problems.join(" ")).toContain("Schlüsselspeicher blieb belegt");
  });

  it("meldet einen Sitzungsfehler, ohne den Ablauf zu verschlucken", async () => {
    const result = await performSignOut({
      userId: USER,
      before: [],
      disconnectMatrix: async () => undefined,
      purge: async () => ({ matrixStores: 0 }),
      endSession: async () => { throw new Error("Netz weg"); },
    });
    expect(result.sessionEnded).toBe(false);
    expect(result.sessionError).toContain("Netz weg");
  });
});
