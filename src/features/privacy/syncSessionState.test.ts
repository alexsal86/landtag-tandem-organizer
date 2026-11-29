import { afterEach, describe, expect, it } from "vitest";
import {
  abortActiveLocalSync,
  activeSessionUserId,
  assertSyncWriteAllowed,
  noteActiveSessionUser,
  resetSyncSessionStateForTests,
  syncWriteAllowed,
  syncWriteAllowedNow,
  SyncSessionEndedError,
  trackLocalSync,
} from "./syncSessionState";
import { lockLocalWrites, unlockLocalWrites } from "./localWriteLock";

const USER = "8a1c6f6e-sync-gate";
const OTHER = "02b1c4f2-sync-gate-other";

afterEach(() => {
  unlockLocalWrites();
  resetSyncSessionStateForTests();
});

describe("syncWriteAllowed", () => {
  it("erlaubt Schreiben für dasselbe Konto, solange nichts abgebrochen oder gesperrt ist", () => {
    expect(syncWriteAllowed({ aborted: false, writesLocked: false, sessionUserId: USER, expectedUserId: USER })).toBe(true);
    expect(syncWriteAllowed({ aborted: false, writesLocked: false, sessionUserId: null, expectedUserId: USER })).toBe(true);
  });

  it("blockiert nach Abbruch, Schreibsperre, Kontowechsel und ohne erwartetes Konto", () => {
    expect(syncWriteAllowed({ aborted: true, writesLocked: false, sessionUserId: USER, expectedUserId: USER })).toBe(false);
    expect(syncWriteAllowed({ aborted: false, writesLocked: true, sessionUserId: USER, expectedUserId: USER })).toBe(false);
    expect(syncWriteAllowed({ aborted: false, writesLocked: false, sessionUserId: OTHER, expectedUserId: USER })).toBe(false);
    expect(syncWriteAllowed({ aborted: false, writesLocked: false, sessionUserId: null, expectedUserId: "" })).toBe(false);
  });
});

describe("Sitzungszustand und laufende Aufträge", () => {
  it("meldet die beobachtete Sitzung und prüft sie vor dem Schreiben", () => {
    noteActiveSessionUser(USER);
    expect(activeSessionUserId()).toBe(USER);
    expect(syncWriteAllowedNow(USER)).toBe(true);
    expect(syncWriteAllowedNow(OTHER)).toBe(false);

    lockLocalWrites(USER, "Selbsttest");
    expect(syncWriteAllowedNow(USER)).toBe(false);
    unlockLocalWrites();
    expect(syncWriteAllowedNow(USER)).toBe(true);
  });

  it("bricht beim Sitzungsende alle laufenden Aufträge ab", () => {
    noteActiveSessionUser(USER);
    const first = new AbortController();
    const second = new AbortController();
    const untrackFirst = trackLocalSync(first);
    trackLocalSync(second);
    let reason: unknown;
    first.signal.addEventListener("abort", () => { reason = first.signal.reason; }, { once: true });

    noteActiveSessionUser(null);

    expect(first.signal.aborted).toBe(true);
    expect(second.signal.aborted).toBe(true);
    expect(reason).toBeInstanceOf(SyncSessionEndedError);
    expect(reason instanceof Error ? reason.message : "").toContain("Sitzung beendet");
    expect(syncWriteAllowedNow(USER, first.signal)).toBe(false);
    expect(abortActiveLocalSync("noch einmal")).toBe(0);
    untrackFirst();
  });

  it("wirft beim erzwungenen Schreiben statt still zu überspringen", () => {
    noteActiveSessionUser(USER);
    expect(() => assertSyncWriteAllowed(USER)).not.toThrow();

    const controller = new AbortController();
    controller.abort("Zeitlimit");
    expect(() => assertSyncWriteAllowed(USER, controller.signal)).toThrow(SyncSessionEndedError);
  });
});
