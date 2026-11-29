import { afterEach, describe, expect, it } from "vitest";
import {
  lastSessionEndCleanup,
  noteSessionEndCleanup,
  planSessionEndCleanup,
  resetSessionEndCleanupRegistry,
  runSessionEndCleanup,
  SESSION_END_DEDUPE_MS,
} from "./sessionEndCleanup";

const USER = "8a1c6f6e-5b2d-4f1e-9a3c-7d4b2e1f0c3a";
const NOW = 1_800_000_000_000;

describe("Regeln für ein Sitzungsende ohne Abmeldung", () => {
  it("räumt nur auf, wenn wirklich eine Sitzung endet", () => {
    expect(planSessionEndCleanup({ userId: null, deliberate: false, now: NOW })).toEqual({ run: false, reason: "no-session" });
    expect(planSessionEndCleanup({ userId: USER, deliberate: true, now: NOW })).toEqual({ run: false, reason: "deliberate" });
  });

  it("unterscheidet abgelaufene und anderweitig beendete Sitzungen", () => {
    // Ablaufzeit in Sekunden, wie Supabase sie liefert.
    expect(planSessionEndCleanup({ userId: USER, deliberate: false, expiresAtSeconds: NOW / 1000 - 1, now: NOW }))
      .toEqual({ run: true, reason: "expired" });
    expect(planSessionEndCleanup({ userId: USER, deliberate: false, expiresAtSeconds: NOW / 1000 + 3600, now: NOW }))
      .toEqual({ run: true, reason: "ended-elsewhere" });
    expect(planSessionEndCleanup({ userId: USER, deliberate: false, expiresAtSeconds: null, now: NOW }))
      .toEqual({ run: true, reason: "ended-elsewhere" });
  });

  it("räumt dasselbe Sitzungsende nicht doppelt auf", () => {
    expect(planSessionEndCleanup({ userId: USER, deliberate: false, now: NOW, handledAt: NOW - 1000 }))
      .toEqual({ run: false, reason: "already-cleaned" });
    expect(planSessionEndCleanup({ userId: USER, deliberate: false, now: NOW, handledAt: NOW - SESSION_END_DEDUPE_MS - 1 }))
      .toEqual({ run: true, reason: "ended-elsewhere" });
    // Ein Zeitstempel aus der Zukunft darf das Aufräumen nicht blockieren.
    expect(planSessionEndCleanup({ userId: USER, deliberate: false, now: NOW, handledAt: NOW + 5000 }))
      .toEqual({ run: true, reason: "ended-elsewhere" });
  });
});

describe("Abgelaufenes Sitzungsende räumen", () => {
  afterEach(() => resetSessionEndCleanupRegistry());

  it("merkt sich das Aufräumen pro Konto", () => {
    expect(lastSessionEndCleanup(USER)).toBeNull();
    noteSessionEndCleanup(USER, NOW);
    expect(lastSessionEndCleanup(USER)).toBe(NOW);
    noteSessionEndCleanup("");
    expect(lastSessionEndCleanup("")).toBeNull();
    resetSessionEndCleanupRegistry();
    expect(lastSessionEndCleanup(USER)).toBeNull();
  });

  it("setzt Merker und Sperre vor jedem await, dann Matrix, Löschen, Prüfen", async () => {
    const calls: string[] = [];
    const result = await runSessionEndCleanup({
      userId: USER,
      before: ["global-search-recent", "theme"],
      markSignOut: () => { calls.push("mark"); },
      lockWrites: () => { calls.push("lock"); },
      disconnectMatrix: async () => { calls.push("matrix"); },
      purge: async () => { calls.push("purge"); return { matrixStores: 0 }; },
      after: () => { calls.push("after"); return ["theme"]; },
    });
    expect(calls).toEqual(["mark", "lock", "matrix", "purge", "after"]);
    expect(result).toMatchObject({ marked: true, locked: true, matrixDisconnected: true, problems: [] });
    expect(result.matrixError).toBeUndefined();
  });

  it("meldet Reste und Matrixfehler, räumt aber trotzdem weiter", async () => {
    const calls: string[] = [];
    const result = await runSessionEndCleanup({
      userId: USER,
      before: ["global-search-recent"],
      markSignOut: () => { calls.push("mark"); },
      lockWrites: () => { calls.push("lock"); },
      disconnectMatrix: async () => { calls.push("matrix"); throw new Error("kein Netz"); },
      purge: async () => { calls.push("purge"); return { matrixStores: 0 }; },
      after: () => { calls.push("after"); return ["global-search-recent"]; },
    });
    expect(calls).toEqual(["mark", "lock", "matrix", "purge", "after"]);
    expect(result.matrixError).toBe("kein Netz");
    expect(result.problems).toHaveLength(1);
    expect(result.problems[0]).toContain("blieben nach der Abmeldung liegen");
  });

  it("sammelt Fehler von Merker, Sperre und Löschen, statt abzubrechen", async () => {
    const result = await runSessionEndCleanup({
      userId: USER,
      before: ["theme"],
      markSignOut: () => { throw new Error("Speicher voll"); },
      lockWrites: () => { throw new Error("kein sessionStorage"); },
      disconnectMatrix: async () => undefined,
      purge: async () => { throw new Error("IndexedDB blockiert"); },
    });
    expect(result.marked).toBe(false);
    expect(result.locked).toBe(false);
    expect(result.cleanup).toBeUndefined();
    expect(result.problems).toHaveLength(3);
    expect(result.problems.join(" ")).toContain("Merker");
    expect(result.problems.join(" ")).toContain("gesperrt");
    expect(result.problems.join(" ")).toContain("IndexedDB blockiert");
  });

  it("zählt ungesendete Änderungen vor dem Löschen und gibt sie als Verlust zurück", async () => {
    const calls: string[] = [];
    const result = await runSessionEndCleanup({
      userId: USER,
      before: ["global-search-recent"],
      reason: "expired",
      markSignOut: () => { calls.push("mark"); },
      lockWrites: () => { calls.push("lock"); },
      countPending: async () => {
        calls.push("count");
        return { noteWrites: 1, daySlipDays: 0, daySlipSettings: false, drafts: 2, recoveryKeyUnconfirmed: false };
      },
      disconnectMatrix: async () => { calls.push("matrix"); },
      purge: async () => { calls.push("purge"); return { matrixStores: 0 }; },
      after: () => { calls.push("after"); return ["theme"]; },
    });
    // Gezählt wird nach der Sperre und vor dem Löschen – sonst wäre die Meldung leer.
    expect(calls).toEqual(["mark", "lock", "count", "matrix", "purge", "after"]);
    expect(result.loss?.reason).toBe("expired");
    expect(result.loss?.discard.total).toBe(3);
    expect(result.loss?.uploadAttempted).toBe(false);
    expect(result.problems).toEqual([]);
  });

  it("räumt auch weiter, wenn die Zählung scheitert, und meldet nur das Problem", async () => {
    const calls: string[] = [];
    const result = await runSessionEndCleanup({
      userId: USER,
      before: ["global-search-recent"],
      markSignOut: () => { calls.push("mark"); },
      lockWrites: () => { calls.push("lock"); },
      countPending: async () => { throw new Error("Ausgangskorb nicht lesbar"); },
      disconnectMatrix: async () => { calls.push("matrix"); },
      purge: async () => { calls.push("purge"); return { matrixStores: 0 }; },
      after: () => { calls.push("after"); return ["theme"]; },
    });
    expect(calls).toEqual(["mark", "lock", "matrix", "purge", "after"]);
    expect(result.loss).toBeUndefined();
    expect(result.cleanup).toBeDefined();
    expect(result.problems.join(" ")).toContain("Ausgangskorb nicht lesbar");
  });
});
