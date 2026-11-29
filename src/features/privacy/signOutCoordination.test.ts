import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createHandshake,
  foreignSignOutDecision,
  knownPeerIds,
  prepareForeignSignOut,
  prunePeers,
  runSignOutAnnouncement,
  shouldAdoptSignOut,
  shouldReleaseLocalWritesAfterSignOut,
  signOutAckMessage,
  signOutBeginMessage,
  signOutHelloMessage,
  signOutMessage,
  signOutResultAction,
  signOutResultMessage,
  type SignOutMessage,
} from "./signOutCoordination";
import { clearLocalSignOutMarker, localSignOutMarker, markLocalSignOut } from "./localData";
import { announceSignOutAcrossTabs, resetSignOutChannel, signOutMarkerMessage, startSignOutChannel } from "./signOutChannel";
import {
  localWriteLockState,
  localWritesAllowed,
  lockLocalWrites,
  restoreLocalWriteLock,
  unlockLocalWrites,
} from "./localWriteLock";

const USER = "8a1c6f6e-5b2d-4f1e-9a3c-7d4b2e1f0c3a";

describe("Meldungen der Mehr-Tab-Abmeldung", () => {
  it("akzeptiert nur vollständige Meldungen", () => {
    expect(signOutMessage(signOutHelloMessage("tab-a", 1000))).toEqual({ type: "signout-hello", tabId: "tab-a", at: 1000 });
    expect(signOutMessage(signOutBeginMessage(USER, "tab-a", 1000))).toMatchObject({
      type: "signout-begin", userId: USER, sessionId: null, operationId: expect.any(String),
    });
    expect(signOutMessage(signOutAckMessage(USER, "tab-b", 1200))).toMatchObject({
      type: "signout-ack", tabId: "tab-b", operationId: "selftest-operation",
    });
    const begin = { type: "signout-begin", tabId: "tab-a", userId: USER, sessionId: "s", operationId: "op", at: 1000 };
    expect(signOutMessage(begin)).toEqual(begin);
    expect(signOutMessage(null)).toBeNull();
    expect(signOutMessage("signout-begin")).toBeNull();
    expect(signOutMessage({ type: "signout-begin", tabId: "tab-a", at: 1000 })).toBeNull();
    expect(signOutMessage({ type: "signout-begin", tabId: "", userId: USER, at: 1000 })).toBeNull();
    expect(signOutMessage({ type: "signout-begin", tabId: "tab-a", userId: USER, at: "jetzt" })).toBeNull();
    expect(signOutMessage({ type: "unbekannt", tabId: "tab-a", userId: USER, at: 1000 })).toBeNull();
    // Ohne Vorgangskennung oder ohne Sitzungsfeld ist die Abmeldung ungültig.
    expect(signOutMessage({ ...begin, operationId: undefined })).toBeNull();
    expect(signOutMessage({ ...begin, operationId: "" })).toBeNull();
    expect(signOutMessage({ ...begin, sessionId: undefined })).toBeNull();
    expect(signOutMessage({ ...begin, sessionId: 42 })).toBeNull();
    expect(signOutMessage({ type: "signout-ack", tabId: "tab-b", userId: USER, at: 1000 })).toBeNull();
    const result = signOutResultMessage(USER, "tab-a", "op", true);
    expect(signOutMessage(result)).toEqual(result);
    expect(signOutMessage({ ...result, sessionEnded: "ja" })).toBeNull();
    expect(signOutMessage({ ...result, outcome: "locked" })).toBeNull();
  });

  it("vergisst Tabs, die sich zu lange nicht gemeldet haben", () => {
    const peers = { "tab-a": 1000, "tab-b": 9000, "tab-c": 0 };
    expect(prunePeers(peers, 10_000, 5_000)).toEqual({ "tab-b": 9000 });
    expect(knownPeerIds({ "tab-a": 1, "tab-b": 1 }, "tab-a")).toEqual(["tab-b"]);
  });
});

describe("Handshake", () => {
  it("wartet auf alle bekannten Tabs und ignoriert eigene oder fremde Antworten", () => {
    const handshake = createHandshake({ tabId: "tab-a", peers: ["tab-b", "tab-c", "tab-a"], timeoutMs: 100, startedAt: 0 });
    expect(handshake.ack("tab-a")).toBe(false); // eigener Tab
    expect(handshake.ack("tab-x")).toBe(false); // unbekannt
    expect(handshake.complete()).toBe(false);
    expect(handshake.ack("tab-b", 10)).toBe(true);
    expect(handshake.missing()).toEqual(["tab-c"]);
    expect(handshake.timedOut(99)).toBe(false);
    expect(handshake.timedOut(100)).toBe(true);
    expect(handshake.ack("tab-c", 120)).toBe(true);
    expect(handshake.complete()).toBe(true);
  });

  it("fährt nach dem Zeitlimit fort, wenn ein Tab stumm bleibt", async () => {
    let clock = 0;
    const posted: SignOutMessage[] = [];
    const announcement = await runSignOutAnnouncement({
      tabId: "tab-a",
      userId: USER,
      peers: ["tab-b"],
      timeoutMs: 60,
      stepMs: 20,
      post: message => { posted.push(message); },
      subscribe: () => () => {},
      sleep: async ms => { clock += ms; },
      now: () => clock,
    });
    expect(posted[0]).toMatchObject({ type: "signout-begin", userId: USER, sessionId: null });
    expect(posted[0]?.type === "signout-begin" && posted[0].operationId.length > 0).toBe(true);
    expect(announcement.timedOut).toEqual(["tab-b"]);
    expect(announcement.waitedMs).toBeGreaterThanOrEqual(60);
    expect(announcement.supported).toBe(true);
  });

  it("endet sofort, wenn alle Tabs bestätigen", async () => {
    let clock = 0;
    let handler: ((message: SignOutMessage) => void) | null = null;
    const announcement = await runSignOutAnnouncement({
      tabId: "tab-a",
      userId: USER,
      sessionId: "sitzung-a",
      operationId: "vorgang-1",
      peers: ["tab-b", "tab-c"],
      timeoutMs: 500,
      stepMs: 10,
      post: () => {},
      subscribe: listener => { handler = listener; return () => { handler = null; }; },
      sleep: async ms => {
        clock += ms;
        if (clock === 10) handler?.(signOutAckMessage(USER, "tab-b", 10, "ok", "vorgang-1"));
        if (clock === 20) handler?.(signOutAckMessage(USER, "tab-c", 20, "ok", "vorgang-1"));
      },
      now: () => clock,
    });
    expect(announcement.acknowledged).toEqual(["tab-b", "tab-c"]);
    expect(announcement.timedOut).toEqual([]);
    expect(handler).toBeNull(); // Zuhörer werden wieder abgemeldet
  });

  it("zählt nur Bestätigungen zu genau diesem Vorgang", async () => {
    let clock = 0;
    const announcement = await runSignOutAnnouncement({
      tabId: "tab-a",
      userId: USER,
      operationId: "vorgang-1",
      peers: ["tab-b"],
      timeoutMs: 20,
      stepMs: 10,
      post: () => {},
      subscribe: listener => {
        listener(signOutAckMessage(USER, "tab-b", 1, "ok", "vorgang-2"));
        listener(signOutAckMessage("02b1c4f2-1111-4a2a-8f5e-0b7a1c9d2e3f", "tab-b", 2, "ok", "vorgang-1"));
        return () => {};
      },
      sleep: async ms => { clock += ms; },
      now: () => clock,
    });
    expect(announcement.acknowledged).toEqual([]);
    expect(announcement.timedOut).toEqual(["tab-b"]);
  });

  it("unterscheidet übersprungene und fehlgeschlagene Bestätigungen", () => {
    const handshake = createHandshake({ tabId: "tab-a", peers: ["tab-b", "tab-c"], timeoutMs: 100, startedAt: 0 });
    handshake.ack("tab-b", 10, "skipped");
    handshake.ack("tab-c", 20, "failed");
    const result = handshake.result(50);
    expect(result.acknowledged).toEqual([]);
    expect(result.skipped).toEqual(["tab-b"]);
    expect(result.failed).toEqual(["tab-c"]);
    expect(result.timedOut).toEqual([]);
    expect(handshake.complete()).toBe(true); // geantwortet, nur nicht erfolgreich
  });
});

describe("fremde Abmeldung im eigenen Tab", () => {
  const cases: Array<[string, string | null, boolean, string]> = [
    ["gleiches Konto", USER, true, "own-account"],
    ["anderes Konto", "02b1c4f2-1111-4a2a-8f5e-0b7a1c9d2e3f", false, "different-account"],
    ["niemand angemeldet", null, false, "no-session"],
  ];

  it("übernimmt nur die Abmeldung des eigenen Kontos", () => {
    for (const [name, ownUserId, handle, reason] of cases) {
      const decision = foreignSignOutDecision({ messageUserId: USER, ownUserId });
      expect({ name, handle: decision.handle, reason: decision.reason }).toEqual({ name, handle, reason });
    }
  });

  it("bindet die Abmeldung an die eigene Sitzung", () => {
    const same = foreignSignOutDecision({
      messageUserId: USER, ownUserId: USER, messageSessionId: "sitzung-a", ownSessionId: "sitzung-a",
    });
    expect(same).toEqual({ handle: true, reason: "own-account" });
    const other = foreignSignOutDecision({
      messageUserId: USER, ownUserId: USER, messageSessionId: "sitzung-a", ownSessionId: "sitzung-b",
    });
    expect(other).toEqual({ handle: false, reason: "different-session" });
    // Unbekannte Sitzungen (ältere Token, Merker) blockieren nicht.
    expect(foreignSignOutDecision({
      messageUserId: USER, ownUserId: USER, messageSessionId: null, ownSessionId: "sitzung-b",
    }).handle).toBe(true);
    expect(foreignSignOutDecision({
      messageUserId: USER, ownUserId: USER, messageSessionId: "sitzung-a", ownSessionId: null,
    }).handle).toBe(true);
  });

  it("lässt ein fremdes Konto unangetastet", () => {
    const calls: string[] = [];
    const outcome = prepareForeignSignOut({
      messageUserId: USER,
      ownUserId: "02b1c4f2-1111-4a2a-8f5e-0b7a1c9d2e3f",
      lockWrites: () => { calls.push("lock"); },
    });
    expect(calls).toEqual([]);
    expect(outcome).toMatchObject({ handled: false, reason: "different-account", ack: "skipped" });
  });

  it("sperrt im eigenen Konto nur und wartet auf das Ergebnis des Leiters", () => {
    const calls: string[] = [];
    const outcome = prepareForeignSignOut({
      messageUserId: USER,
      ownUserId: USER,
      lockWrites: id => { calls.push(`lock:${id}`); },
    });
    // Keine weiteren Schritte: kein Matrix-Trennen, kein Löschen, kein
    // Sitzungsende in diesem Tab – nur die synchrone Sperre.
    expect(calls).toEqual([`lock:${USER}`]);
    expect(outcome).toMatchObject({
      handled: true, reason: "own-account", locked: true, ack: "locked",
    });
  });

  it("lässt eine Abmeldung aus einer anderen Sitzung unangetastet", () => {
    const calls: string[] = [];
    const outcome = prepareForeignSignOut({
      messageUserId: USER,
      ownUserId: USER,
      messageSessionId: "sitzung-a",
      ownSessionId: "sitzung-b",
      lockWrites: () => { calls.push("lock"); },
    });
    expect(calls).toEqual([]);
    expect(outcome).toMatchObject({ handled: false, reason: "different-session", ack: "skipped" });
  });

  it("übernimmt nur ein bestätigtes Sitzungsende, sonst gibt er die Sperre frei", () => {
    expect(signOutResultAction(signOutResultMessage(USER, "tab-a", "op", true))).toBe("adopt");
    const failed = signOutResultMessage(USER, "tab-a", "op", false, "failed");
    expect(signOutResultAction(failed)).toBe("release");
  });

  it("bestätigt eine fehlgeschlagene Sperre als failed", () => {
    const outcome = prepareForeignSignOut({
      messageUserId: USER,
      ownUserId: USER,
      lockWrites: () => { throw new Error("Speicher blockiert"); },
    });
    expect(outcome).toMatchObject({ handled: true, locked: false, ack: "failed" });
    expect(outcome.error).toContain("Speicher blockiert");
  });
});

describe("verpasste Abmeldung nachholen", () => {
  it("erkennt nur Abmeldungen aus der laufenden Sitzung", () => {
    expect(shouldAdoptSignOut({ markerAt: 5000, sessionStartedAt: 1000 })).toBe(true);
    expect(shouldAdoptSignOut({ markerAt: 900, sessionStartedAt: 1000 })).toBe(false);
    expect(shouldAdoptSignOut({ markerAt: null, sessionStartedAt: 1000 })).toBe(false);
    // Keine Zeitgrenze: ein lange schlafender Tab holt die Abmeldung nach.
    expect(shouldAdoptSignOut({ markerAt: 5000, sessionStartedAt: 1000 })).toBe(true);
  });

  it("schreibt und liest den Merker", () => {
    expect(localSignOutMarker(USER)).toBeNull();
    expect(markLocalSignOut(USER, 1234)).toBe(true);
    expect(localSignOutMarker(USER)).toBe(1234);
    localStorage.removeItem(`local_data_signout:${USER}`);
  });
});

describe("Ersatzlösung ohne BroadcastChannel", () => {
  afterEach(() => {
    resetSignOutChannel();
    unlockLocalWrites();
    clearLocalSignOutMarker(USER);
    vi.unstubAllGlobals();
  });

  it("liest nur echte Abmelde-Merker", () => {
    expect(signOutMarkerMessage(`local_data_signout:${USER}`, "1700000000000")).toMatchObject({
      userId: USER, at: 1_700_000_000_000, sessionId: null, operationId: `marker:${USER}:1700000000000`,
    });
    expect(signOutMarkerMessage("theme", "1700000000000")).toBeNull();
    expect(signOutMarkerMessage("local_data_signout:", "1700000000000")).toBeNull();
    expect(signOutMarkerMessage(`local_data_signout:${USER}`, "nie")).toBeNull();
    expect(signOutMarkerMessage(`local_data_signout:${USER}`, null)).toBeNull();
  });

  it("setzt Merker und dieselbe Schreibsperre auch ohne Kanal", async () => {
    vi.stubGlobal("BroadcastChannel", undefined);
    resetSignOutChannel();
    const announcement = await announceSignOutAcrossTabs(USER);
    expect(announcement.supported).toBe(false);
    expect(localSignOutMarker(USER)).not.toBeNull();
    expect(localWritesAllowed()).toBe(false);
  });

  it("prüft die Kontozugehörigkeit am Kanal, bevor der Ablauf startet", async () => {
    vi.stubGlobal("BroadcastChannel", undefined);
    resetSignOutChannel();
    const handled: string[] = [];
    startSignOutChannel({
      isOwnAccount: message => message.userId === USER,
      onForeignAnnounce: message => { handled.push(message.userId); return "locked"; },
    });
    window.dispatchEvent(new StorageEvent("storage", {
      key: `local_data_signout:02b1c4f2-1111-4a2a-8f5e-0b7a1c9d2e3f`,
      newValue: "1700000000000",
      storageArea: window.localStorage,
    }));
    await new Promise<void>(resolve => { setTimeout(resolve, 0); });
    expect(handled).toEqual([]);
  });

  it("führt jede Vorgangskennung nur einmal aus", async () => {
    vi.stubGlobal("BroadcastChannel", undefined);
    resetSignOutChannel();
    const handled: number[] = [];
    startSignOutChannel({
      onForeignAnnounce: message => { handled.push(message.at); return "locked"; },
    });
    const dispatch = (at: number) => {
      window.dispatchEvent(new StorageEvent("storage", {
        key: `local_data_signout:${USER}`,
        newValue: String(at),
        storageArea: window.localStorage,
      }));
    };
    dispatch(1_700_000_000_000);
    dispatch(1_700_000_000_000);
    await new Promise<void>(resolve => { setTimeout(resolve, 0); });
    expect(handled).toEqual([1_700_000_000_000]);
    // Eine spätere, echte Abmeldung ist ein neuer Vorgang.
    dispatch(1_700_000_000_001);
    await new Promise<void>(resolve => { setTimeout(resolve, 0); });
    expect(handled).toEqual([1_700_000_000_000, 1_700_000_000_001]);
  });

  it("übernimmt die Abmeldung aus dem Merker-Schreibvorgang eines anderen Tabs", async () => {
    vi.stubGlobal("BroadcastChannel", undefined);
    resetSignOutChannel();
    const handled: string[] = [];
    startSignOutChannel({
      onForeignAnnounce: message => { handled.push(message.userId); return "locked"; },
    });
    const dispatch = (key: string, newValue: string) => {
      window.dispatchEvent(new StorageEvent("storage", { key, newValue, storageArea: window.localStorage }));
    };
    const marker = String(Date.now());
    dispatch(`local_data_signout:${USER}`, marker);
    await new Promise<void>(resolve => { setTimeout(resolve, 0); });
    expect(handled).toEqual([USER]);
    // Fremde Schlüssel und derselbe Merker noch einmal lösen nichts aus.
    dispatch("theme", "dark");
    dispatch(`local_data_signout:${USER}`, marker);
    await new Promise<void>(resolve => { setTimeout(resolve, 0); });
    expect(handled).toEqual([USER]);
  });
});

describe("Sperrflag für lokale Schreiber", () => {
  afterEach(() => unlockLocalWrites());

  it("blockiert Schreiben bis zur ausdrücklichen Aufhebung", () => {
    expect(localWritesAllowed()).toBe(true);
    lockLocalWrites(USER, "Abmeldung läuft");
    expect(localWritesAllowed()).toBe(false);
    expect(restoreLocalWriteLock(USER)).toMatchObject({ userId: USER, reason: "Abmeldung läuft" });

    // Ein Kontowechsel übernimmt die Sperre des vorherigen Kontos nicht.
    expect(localWriteLockState()?.userId).toBe(USER);
    expect(restoreLocalWriteLock("02b1c4f2-1111-4a2a-8f5e-0b7a1c9d2e3f")).toBeNull();
    expect(localWritesAllowed()).toBe(true);

    unlockLocalWrites();
    expect(localWritesAllowed()).toBe(true);
    expect(restoreLocalWriteLock(USER)).toBeNull();
  });
});

describe("gescheiterte Abmeldung", () => {
  afterEach(() => {
    unlockLocalWrites();
    clearLocalSignOutMarker(USER);
  });

  it("gibt Sperre und Merker frei, solange die Sitzung weiterlebt", () => {
    // Eine beendete Sitzung behält die Sperre bis zur nächsten Anmeldung.
    expect(shouldReleaseLocalWritesAfterSignOut({ sessionEnded: true, signOutFailed: false })).toBe(false);
    // Unbekannter Ausgang bleibt gesperrt: es könnte bereits gelöscht sein.
    expect(shouldReleaseLocalWritesAfterSignOut({ sessionEnded: false, signOutFailed: false })).toBe(false);

    lockLocalWrites(USER, "Abmeldung läuft");
    markLocalSignOut(USER, 4711);
    const release = shouldReleaseLocalWritesAfterSignOut({ sessionEnded: false, signOutFailed: true });
    expect(release).toBe(true);
    if (release) {
      clearLocalSignOutMarker(USER);
      unlockLocalWrites();
    }
    expect(localWritesAllowed()).toBe(true);
    expect(localSignOutMarker(USER)).toBeNull();
    expect(restoreLocalWriteLock(USER)).toBeNull();
  });
});
