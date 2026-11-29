import { afterEach, describe, expect, it } from "vitest";
import {
  createHandshake,
  knownPeerIds,
  prunePeers,
  runSignOutAnnouncement,
  shouldAdoptSignOut,
  shouldReleaseLocalWritesAfterSignOut,
  signOutAckMessage,
  signOutBeginMessage,
  signOutHelloMessage,
  signOutMessage,
  type SignOutMessage,
} from "./signOutCoordination";
import { clearLocalSignOutMarker, localSignOutMarker, markLocalSignOut } from "./localData";
import {
  localWritesAllowed,
  lockLocalWrites,
  restoreLocalWriteLock,
  unlockLocalWrites,
} from "./localWriteLock";

const USER = "8a1c6f6e-5b2d-4f1e-9a3c-7d4b2e1f0c3a";

describe("Meldungen der Mehr-Tab-Abmeldung", () => {
  it("akzeptiert nur vollständige Meldungen", () => {
    expect(signOutMessage(signOutHelloMessage("tab-a", 1000))).toEqual({ type: "signout-hello", tabId: "tab-a", at: 1000 });
    expect(signOutMessage(signOutBeginMessage(USER, "tab-a", 1000))).toMatchObject({ type: "signout-begin", userId: USER });
    expect(signOutMessage(signOutAckMessage(USER, "tab-b", 1200))).toMatchObject({ type: "signout-ack", tabId: "tab-b" });
    expect(signOutMessage(null)).toBeNull();
    expect(signOutMessage("signout-begin")).toBeNull();
    expect(signOutMessage({ type: "signout-begin", tabId: "tab-a", at: 1000 })).toBeNull();
    expect(signOutMessage({ type: "signout-begin", tabId: "", userId: USER, at: 1000 })).toBeNull();
    expect(signOutMessage({ type: "signout-begin", tabId: "tab-a", userId: USER, at: "jetzt" })).toBeNull();
    expect(signOutMessage({ type: "unbekannt", tabId: "tab-a", userId: USER, at: 1000 })).toBeNull();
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
    expect(posted[0]).toMatchObject({ type: "signout-begin", userId: USER });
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
      peers: ["tab-b", "tab-c"],
      timeoutMs: 500,
      stepMs: 10,
      post: () => {},
      subscribe: listener => { handler = listener; return () => { handler = null; }; },
      sleep: async ms => {
        clock += ms;
        if (clock === 10) handler?.(signOutAckMessage(USER, "tab-b", 10));
        if (clock === 20) handler?.(signOutAckMessage(USER, "tab-c", 20));
      },
      now: () => clock,
    });
    expect(announcement.acknowledged).toEqual(["tab-b", "tab-c"]);
    expect(announcement.timedOut).toEqual([]);
    expect(handler).toBeNull(); // Zuhörer werden wieder abgemeldet
  });
});

describe("verpasste Abmeldung nachholen", () => {
  it("erkennt nur Abmeldungen aus der laufenden Sitzung", () => {
    expect(shouldAdoptSignOut({ markerAt: 5000, sessionStartedAt: 1000, now: 6000 })).toBe(true);
    expect(shouldAdoptSignOut({ markerAt: 900, sessionStartedAt: 1000, now: 6000 })).toBe(false);
    expect(shouldAdoptSignOut({ markerAt: null, sessionStartedAt: 1000, now: 6000 })).toBe(false);
    expect(shouldAdoptSignOut({ markerAt: 5000, sessionStartedAt: 1000, now: 5000 + 25 * 60 * 60 * 1000 })).toBe(false);
  });

  it("schreibt und liest den Merker", () => {
    expect(localSignOutMarker(USER)).toBeNull();
    expect(markLocalSignOut(USER, 1234)).toBe(true);
    expect(localSignOutMarker(USER)).toBe(1234);
    localStorage.removeItem(`local_data_signout:${USER}`);
  });
});

describe("Sperrflag für lokale Schreiber", () => {
  afterEach(() => unlockLocalWrites());

  it("blockiert Schreiben bis zur ausdrücklichen Aufhebung", () => {
    expect(localWritesAllowed()).toBe(true);
    lockLocalWrites(USER, "Abmeldung läuft");
    expect(localWritesAllowed()).toBe(false);
    expect(restoreLocalWriteLock(USER)).toMatchObject({ userId: USER, reason: "Abmeldung läuft" });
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
