import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  PENDING_CLEANUP_MAX_ENTRIES,
  PENDING_CLEANUP_STORAGE_KEY,
  enqueuePendingCleanup,
  listPendingCleanups,
  parsePendingCleanups,
  planPendingCleanups,
  recordPendingCleanupAttempt,
  removePendingCleanup,
  runPendingCleanupQueue,
  type PendingCleanup,
} from "./pendingCleanup";

const A = "8a1c6f6e-5b2d-4f1e-9a3c-7d4b2e1f0c3a";
const B = "02b1c4f2-1111-4a2a-8f5e-0b7a1c9d2e3f";

const entry = (userId: string, at: number): PendingCleanup => ({
  userId, at, reason: "signout", attempts: 0, lastAttemptAt: null, lastProblems: [],
});

beforeEach(() => localStorage.clear());
afterEach(() => localStorage.clear());

describe("Warteschlange ausstehender Nachbereinigungen", () => {
  it("liest nur vollständige Einträge und fasst doppelte Konten zusammen", () => {
    expect(parsePendingCleanups(null)).toEqual([]);
    expect(parsePendingCleanups("kein json")).toEqual([]);
    expect(parsePendingCleanups(JSON.stringify({ userId: A }))).toEqual([]);
    expect(parsePendingCleanups(JSON.stringify([
      entry(A, 1000),
      entry(A, 2000),
      { ...entry(B, 3000), reason: "fremd" },
      { ...entry(B, 0) },
    ]))).toEqual([entry(A, 1000)]);
  });

  it("trägt ein Konto genau einmal ein und behält den frühesten Zeitpunkt", () => {
    expect(enqueuePendingCleanup(A, "signout", 2000)).toBe(true);
    expect(enqueuePendingCleanup(A, "session-ended", 1000)).toBe(true);
    expect(listPendingCleanups()).toMatchObject([{ userId: A, at: 1000, reason: "session-ended", attempts: 0 }]);
    expect(localStorage.getItem(PENDING_CLEANUP_STORAGE_KEY)).toContain(A);
    expect(removePendingCleanup(A)).toBe(true);
    expect(listPendingCleanups()).toEqual([]);
    expect(localStorage.getItem(PENDING_CLEANUP_STORAGE_KEY)).toBeNull();
  });

  it("begrenzt die Liste und verliert dabei die ältesten Aufträge", () => {
    for (let index = 0; index < PENDING_CLEANUP_MAX_ENTRIES + 3; index += 1) {
      enqueuePendingCleanup(`user-${index}`, "signout", 1000 + index);
    }
    const stored = listPendingCleanups();
    expect(stored).toHaveLength(PENDING_CLEANUP_MAX_ENTRIES);
    expect(stored[0]?.userId).toBe("user-3");
  });

  it("hält fehlgeschlagene Versuche fest, ohne den Auftrag zu verlieren", () => {
    enqueuePendingCleanup(A, "signout", 1000);
    expect(recordPendingCleanupAttempt({ userId: A, problems: ["Speicher blockiert"], at: 5000 })).toBe(true);
    expect(listPendingCleanups()).toMatchObject([{
      userId: A, attempts: 1, lastAttemptAt: 5000, lastProblems: ["Speicher blockiert"],
    }]);
    // Ein neues Ereignis beginnt wieder bei null Versuchen.
    enqueuePendingCleanup(A, "signout", 6000);
    expect(listPendingCleanups()[0]).toMatchObject({ attempts: 0, lastAttemptAt: null, lastProblems: [] });
  });

  it("überspringt das angemeldete Konto und bereits versuchte Aufträge", () => {
    const entries = [entry(A, 1000), entry(B, 2000)];
    expect(planPendingCleanups({ entries, activeUserId: A, attempted: new Set() }).map(item => item.userId))
      .toEqual([B]);
    expect(planPendingCleanups({ entries, activeUserId: null, attempted: new Set([A]) }).map(item => item.userId))
      .toEqual([B]);
  });

  it("arbeitet ohne Anmeldung ab und entfernt nur saubere Aufträge", async () => {
    enqueuePendingCleanup(A, "signout", 1000);
    enqueuePendingCleanup(B, "session-ended", 2000);
    const calls: Array<{ userId: string; matrix: boolean }> = [];
    const result = await runPendingCleanupQueue({
      activeUserId: null,
      purge: async (userId, matrix) => {
        calls.push({ userId, matrix });
        return userId === A ? [] : ["Notizen blieben liegen"];
      },
    });
    expect(calls).toEqual([{ userId: A, matrix: true }, { userId: B, matrix: true }]);
    expect(result.ran).toMatchObject([
      { userId: A, removed: true },
      { userId: B, removed: false, problems: ["Notizen blieben liegen"] },
    ]);
    expect(listPendingCleanups()).toMatchObject([{ userId: B, attempts: 1 }]);
  });

  it("lässt den Matrix-Speicher in Ruhe, solange ein anderes Konto angemeldet ist", async () => {
    enqueuePendingCleanup(A, "signout", 1000);
    let matrix = true;
    await runPendingCleanupQueue({
      activeUserId: B,
      purge: async (_userId, includeMatrixStores) => { matrix = includeMatrixStores; return []; },
    });
    expect(matrix).toBe(false);
  });

  it("bricht ab, wenn inzwischen eine Anmeldung begonnen hat", async () => {
    enqueuePendingCleanup(A, "signout", 1000);
    enqueuePendingCleanup(B, "signout", 2000);
    let current = true;
    const seen: string[] = [];
    const result = await runPendingCleanupQueue({
      activeUserId: null,
      purge: async userId => {
        seen.push(userId);
        current = false;
        return [];
      },
      shouldContinue: () => current,
    });
    expect(seen).toEqual([A]);
    expect(result.ran).toEqual([]);
    expect(listPendingCleanups().map(item => item.userId)).toEqual([A, B]);
  });
});
