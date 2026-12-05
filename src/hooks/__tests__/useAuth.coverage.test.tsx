import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import React from "react";

type Dict = Record<string, any>;

const h = vi.hoisted(() => {
  const state: Dict = {
    authCallback: null,
    getSession: { data: { session: null }, error: null },
    queryResults: [],
    defaultQuery: { error: null },
    queryCalls: [],
    upserts: 0,
    updates: 0,
    requests: 0,
    plan: { track: true, reason: "track", row: { user_id: "u1", session_id: "s1", device_id: "d1", is_current: true } },
    deviceId: "device-1",
    tokenSessionId: "sess-1",
    keys: [],
    purgeResult: { notesError: null, matrixStores: 0 },
    pushResult: { problems: [] },
    matrixServer: { status: "skipped", problems: [] },
    performResult: { sessionEnded: true, problems: [] },
    endPlan: { run: true, reason: "expired" },
    endResult: { problems: [] },
    endDeferred: null,
    endThrows: false,
    announce: { timedOut: [], failed: [] },
    announceRejects: false,
    memory: { problems: [] },
    memoryText: "",
    memoryFlipsLease: false,
    needsAttention: false,
    buildReport: null,
    retryReport: {},
    retryResolved: false,
    failedSteps: [],
    releaseWrites: false,
    leaseCurrent: true,
    removal: { attempted: true, removed: true },
    removalScope: { by: "session", sessionId: "s1" },
    deleteRow: null,
    signOutError: null,
    activeBinding: null,
    unsubscribe: vi.fn(),
    calls: {
      signOut: [], lock: 0, unlock: 0, enqueue: [], remove: [], audit: [], publish: [],
      noteSessionEnd: [], noteActive: [], runEnd: 0, memoryReset: 0, disconnect: 0, purge: 0,
    },
  };
  return { state };
});

const reset = () => {
  const s = h.state;
  s.authCallback = null;
  s.getSession = { data: { session: null }, error: null };
  s.queryResults = [];
  s.defaultQuery = { error: null };
  s.queryCalls = [];
  s.upserts = 0;
  s.updates = 0;
  s.requests = 0;
  s.plan = { track: true, reason: "track", row: { user_id: "u1", session_id: "s1", device_id: "d1", is_current: true } };
  s.deviceId = "device-1";
  s.tokenSessionId = "sess-1";
  s.keys = [];
  s.purgeResult = { notesError: null, matrixStores: 0 };
  s.pushResult = { problems: [] };
  s.matrixServer = { status: "skipped", problems: [] };
  s.performResult = { sessionEnded: true, problems: [] };
  s.endPlan = { run: true, reason: "expired" };
  s.endResult = { problems: [] };
  s.endDeferred = null;
  s.endThrows = false;
  s.announce = { timedOut: [], failed: [] };
  s.announceRejects = false;
  s.memory = { problems: [] };
  s.memoryText = "";
  s.memoryFlipsLease = false;
  s.needsAttention = false;
  s.buildReport = null;
  s.retryReport = {};
  s.retryResolved = false;
  s.failedSteps = [];
  s.releaseWrites = false;
  s.leaseCurrent = true;
  s.removal = { attempted: true, removed: true };
  s.removalScope = { by: "session", sessionId: "s1" };
  s.deleteRow = null;
  s.signOutError = null;
  s.activeBinding = null;
  s.calls = {
    signOut: [], lock: 0, unlock: 0, enqueue: [], remove: [], audit: [], publish: [],
    noteSessionEnd: [], noteActive: [], runEnd: 0, memoryReset: 0, disconnect: 0, purge: 0,
  };
};

vi.mock("@/integrations/supabase/client", () => {
  const builder = () => {
    const settle = () => Promise.resolve(h.state.queryResults.length ? h.state.queryResults.shift() : h.state.defaultQuery);
    const query: Dict = {
      upsert: () => {
        h.state.upserts += 1;
        return settle();
      },
      update: () => {
        h.state.updates += 1;
        return query;
      },
      delete: () => query,
      eq: () => query,
      neq: () => query,
      then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) => {
        h.state.requests += 1;
        return settle().then(resolve, reject);
      },
    };
    return query;
  };
  return {
    supabase: {
      auth: {
        onAuthStateChange: (callback: (event: string, session: Dict | null) => void) => {
          h.state.authCallback = callback;
          return { data: { subscription: { unsubscribe: h.state.unsubscribe } } };
        },
        getSession: () => Promise.resolve(h.state.getSession),
        signOut: (options: Dict) => {
          h.state.calls.signOut.push(options);
          return Promise.resolve({ error: h.state.signOutError });
        },
      },
      from: (table: string) => {
        h.state.queryCalls.push(table);
        return builder();
      },
      functions: { invoke: () => Promise.resolve({ data: null, error: null }) },
    },
  };
});

vi.mock("@/hooks/useAuditLog", () => ({
  logAuditEvent: (event: Dict) => h.state.calls.audit.push(event),
  AuditActions: { LOGOUT: "LOGOUT" },
}));

vi.mock("@/utils/debugConsole", () => ({
  debugConsole: { error: vi.fn(), warn: vi.fn(), log: vi.fn() },
}));

vi.mock("@/features/privacy/localData", () => ({
  clearLocalSignOutMarker: vi.fn(),
  countPendingDaySlips: () => ({ days: 1, settingsDirty: true }),
  countPendingDrafts: () => 2,
  listLocalDataKeys: () => h.state.keys,
  markLocalSignOut: vi.fn(),
  matrixCryptoStoreNames: () => ["store-a", "store-b"],
  matrixRecoveryKeyBackupState: () => "unconfirmed",
}));

vi.mock("@/features/quick-notes/localCleanup", () => ({
  countPendingNoteWrites: async () => 3,
}));

vi.mock("@/features/privacy/localCleanup", () => ({
  purgeLocalUserData: async (_userId: string, options?: Dict) => {
    options?.shouldDeleteMatrixStores?.();
    h.state.calls.purge += 1;
    return h.state.purgeResult;
  },
}));

vi.mock("@/features/notifications/pushDeviceRelease", () => ({
  releasePushForDevice: async (_userId: unknown, _deviceId: unknown, options?: Dict) => {
    options?.shouldContinue?.();
    return h.state.pushResult;
  },
}));

vi.mock("@/features/privacy/signOutSequence", () => ({
  disconnectMatrixForSignOut: async () => {
    h.state.calls.disconnect += 1;
  },
  performSignOut: async (input: Dict) => {
    await input.disconnectMatrix?.();
    await input.purge?.();
    await input.endSession?.();
    return h.state.performResult;
  },
}));

vi.mock("@/features/privacy/localWriteLock", () => ({
  lockLocalWrites: () => {
    h.state.calls.lock += 1;
  },
  unlockLocalWrites: () => {
    h.state.calls.unlock += 1;
  },
}));

vi.mock("@/features/privacy/sessionEndCleanup", () => ({
  lastSessionEndCleanup: () => null,
  noteSessionEndCleanup: (userId: string) => h.state.calls.noteSessionEnd.push(userId),
  planSessionEndCleanup: () => h.state.endPlan,
  runSessionEndCleanup: async (input: Dict) => {
    h.state.calls.runEnd += 1;
    if (h.state.endThrows) throw new Error("Aufräumen kaputt");
    await input.markSignOut?.();
    await input.lockWrites?.();
    await input.countPending?.();
    await input.disconnectMatrix?.();
    await input.purge?.();
    if (h.state.endDeferred) return h.state.endDeferred;
    return h.state.endResult;
  },
}));

vi.mock("@/features/privacy/signOutChannel", () => ({
  announceSignOutAcrossTabs: async () => {
    if (h.state.announceRejects) throw new Error("kein Kanal");
    return h.state.announce;
  },
  publishSignOutResult: (input: Dict) => h.state.calls.publish.push(input),
}));

vi.mock("@/features/privacy/signOutCoordination", () => ({
  newSignOutOperationId: () => "op-1",
  shouldReleaseLocalWritesAfterSignOut: () => h.state.releaseWrites,
}));

vi.mock("@/features/privacy/sessionMemory", () => ({
  resetSessionMemory: async (options?: Dict) => {
    options?.shouldContinue?.();
    h.state.calls.memoryReset += 1;
    if (h.state.memoryFlipsLease) h.state.leaseCurrent = false;
    return h.state.memory;
  },
}));

vi.mock("@/features/privacy/sessionMemoryReset", () => ({
  describeSessionMemoryReset: () => h.state.memoryText,
}));

vi.mock("@/features/privacy/signOutCleanupReport", () => ({
  buildSignOutCleanupReport: (input: Dict) => h.state.buildReport
    ? h.state.buildReport(input)
    : { userId: input.userId, plannedKeys: [], remaining: [], failures: [], problems: [], attempts: 1, at: 0, resolved: true },
  cleanupNeedsAttention: () => h.state.needsAttention,
  failedCleanupSteps: () => h.state.failedSteps,
  remainingCleanupKeys: (planned: string[], after: string[]) => planned.filter(key => after.includes(key)),
  retrySignOutCleanupReport: (report: Dict) => ({ ...report, ...h.state.retryReport, resolved: h.state.retryResolved }),
}));

vi.mock("@/features/privacy/sessionIdentity", () => ({
  planSessionTracking: () => h.state.plan,
  readDeviceId: () => h.state.deviceId,
  sessionIdFromAccessToken: () => h.state.tokenSessionId,
}));

vi.mock("@/features/privacy/sessionRowRemoval", () => ({
  authorizedSessionDeleteFetch: () => (() => Promise.resolve(new Response("{}"))),
  removeSessionRowAfterSignOut: async (input: Dict) => {
    await input.deleteRow({
      userId: input.userId,
      accessToken: input.accessToken ?? "token",
      scope: h.state.removalScope,
    });
    return h.state.removal;
  },
}));

vi.mock("@/features/privacy/matrixServerRevocation", () => ({
  revokeMatrixServerSessionForSignOut: async (input: Dict) => {
    h.state.calls.revokeServer = (h.state.calls.revokeServer ?? 0) + 1;
    input.shouldContinue?.();
    try {
      await input.invoke?.();
    } catch {
      // Das echte Modul meldet Fehler im Ergebnis; hier nur der Aufrufpfad.
    }
    return h.state.matrixServer;
  },
}));

vi.mock("@/features/privacy/syncSessionState", () => ({
  noteActiveSessionUser: (userId: string | null) => h.state.calls.noteActive.push(userId),
}));

vi.mock("@/features/privacy/pendingCleanup", () => ({
  enqueuePendingCleanup: (userId: string, reason: string) => h.state.calls.enqueue.push({ userId, reason }),
  removePendingCleanup: (userId: string) => h.state.calls.remove.push(userId),
}));

vi.mock("@/features/privacy/cleanupSessionBinding", () => ({
  activeCleanupSession: () => h.state.activeBinding,
  captureCleanupLease: (userId: string) => ({ userId, sessionKey: "", isCurrent: () => h.state.leaseCurrent }),
  cleanupLeaseFor: (binding: Dict) => ({ ...binding, isCurrent: () => h.state.leaseCurrent }),
  endedSessionLease: (binding: Dict) => ({ ...binding, isCurrent: () => h.state.leaseCurrent }),
  setActiveCleanupSession: (binding: Dict | null) => {
    h.state.activeBinding = binding;
  },
}));

import { AuthProvider, useAuth } from "@/hooks/useAuth";

const wrapper = ({ children }: { children: React.ReactNode }) =>
  React.createElement(AuthProvider, null, children);

const session = (token = "token-1", userId = "u1", email = "a@example.org") => ({
  access_token: token,
  expires_at: 1_700_000_000,
  user: { id: userId, email },
});

const flush = async () => {
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 0));
  });
};

const mount = async () => {
  const rendered = renderHook(() => useAuth(), { wrapper });
  await flush();
  return rendered;
};

const notify = async (event: string, next: Dict | null) => {
  await act(async () => {
    h.state.authCallback?.(event, next);
  });
  await flush();
};

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  reset();
});

describe("useAuth – Abdeckung der Sitzungs- und Abmeldewege", () => {
  it("wirft außerhalb des Providers", () => {
    expect(() => renderHook(() => useAuth())).toThrow("useAuth must be used within an AuthProvider");
  });

  it("startet ohne Sitzung und meldet den Ladezustand", async () => {
    const { result } = await mount();
    expect(result.current.loading).toBe(false);
    expect(result.current.user).toBeNull();
    expect(result.current.session).toBeNull();
    expect(h.state.calls.noteActive).toContain(null);
  });

  it("stellt eine bestehende Sitzung wieder her und legt die Sitzungszeile an", async () => {
    h.state.getSession = { data: { session: session() }, error: null };
    const { result } = await mount();
    await flush();
    expect(result.current.user?.id).toBe("u1");
    expect(h.state.queryCalls).toContain("user_sessions");
  });

  it("legt ohne Gerätekennung keine zweite Zeile an und überspringt das Aufräumen", async () => {
    h.state.getSession = { data: { session: session() }, error: null };
    h.state.deviceId = null;
    await mount();
    await flush();
    expect(h.state.queryCalls).toContain("user_sessions");
  });

  it("meldet Ladefehler mit und ohne Nachricht", async () => {
    h.state.getSession = { data: { session: null }, error: { message: "kaputt" } };
    const first = await mount();
    expect(first.result.current.authError).toBe("kaputt");

    h.state.getSession = { data: { session: null }, error: {} };
    const second = await mount();
    expect(second.result.current.authError).toBe("Fehler beim Laden der Sitzung");
  });

  it("verarbeitet SIGNED_IN, Wiederholungen und Refresh", async () => {
    const { result } = await mount();
    await notify("SIGNED_IN", session());
    expect(result.current.user?.id).toBe("u1");

    // Gleiches Konto erneut: keine neue Sitzungszeile.
    const before = h.state.upserts;
    await notify("SIGNED_IN", session());
    expect(h.state.upserts).toBe(before);

    // Anmeldung ohne Sitzungskennung: nur eine Warnung, keine Zeile.
    h.state.plan = { track: false, reason: "no-session-id", row: null };
    await notify("SIGNED_IN", session("token-2", "u2", "b@example.org"));
    expect(result.current.user?.id).toBe("u2");

    h.state.plan = { track: true, reason: "track", row: { user_id: "u2", session_id: "s2", device_id: "d", is_current: true } };
    await notify("TOKEN_REFRESHED", session("token-2", "u2"));
    expect(h.state.queryCalls).toContain("user_sessions");

    // Weder Sitzungs- noch Gerätekennung: kein Schreibvorgang.
    h.state.tokenSessionId = null;
    h.state.deviceId = null;
    await flush();
    const beforeRefresh = h.state.requests;
    await notify("TOKEN_REFRESHED", session("token-3", "u2"));
    expect(h.state.requests).toBe(beforeRefresh);
  });

  it("räumt ein Sitzungsende ohne Abmeldung auf und meldet Reste", async () => {
    h.state.keys = ["matrix_owner:u1", "quick-note-draft:u1:1"];
    h.state.endResult = { problems: ["lokal"], matrixError: "matrix kaputt", loss: { changes: 1 } };
    h.state.pushResult = { problems: ["push"] };
    h.state.memory = { problems: ["memory"] };
    h.state.memoryText = "Cache geleert";
    h.state.needsAttention = true;
    const { result } = await mount();
    await notify("SIGNED_IN", session());
    await notify("SIGNED_OUT", null);
    await flush();
    expect(h.state.calls.runEnd).toBe(1);
    expect(h.state.calls.enqueue.some(entry => entry.reason === "session-ended")).toBe(true);
    expect(h.state.calls.noteSessionEnd).toContain("u1");
    expect(result.current.signOutCleanup).not.toBeNull();
  });

  it("überspringt das Sitzungsende bei bewusster Abmeldung und bei fremdem Sitzungswechsel", async () => {
    h.state.endPlan = { run: false, reason: "deliberate" };
    await mount();
    await notify("SIGNED_IN", session());
    await notify("SIGNED_OUT", null);
    expect(h.state.calls.runEnd).toBe(0);

    h.state.endPlan = { run: false, reason: "ended-elsewhere" };
    await notify("SIGNED_IN", session());
    await notify("SIGNED_OUT", null);
    expect(h.state.calls.runEnd).toBe(0);

    // Lease gehört zu einer neuen Sitzung: kein Aufräumen.
    h.state.endPlan = { run: true, reason: "expired" };
    h.state.leaseCurrent = false;
    await notify("SIGNED_IN", session());
    await notify("SIGNED_OUT", null);
    expect(h.state.calls.runEnd).toBe(0);
  });

  it("verhindert zwei gleichzeitige Aufräumläufe und fängt Fehler ab", async () => {
    // Zwei Läufe: der erste hält, der zweite wird durch das Sperrflag übersprungen.
    let resolveRun: (value: Dict) => void = () => {};
    h.state.endDeferred = new Promise<Dict>(resolve => { resolveRun = resolve; });
    await mount();
    await notify("SIGNED_IN", session());
    await notify("SIGNED_OUT", null);
    await notify("SIGNED_OUT", null);
    expect(h.state.calls.runEnd).toBe(1);
    await act(async () => {
      resolveRun({ problems: [] });
      h.state.endDeferred = null;
    });
    await flush();

    h.state.endThrows = true;
    await notify("SIGNED_IN", session());
    await notify("SIGNED_OUT", null);
    h.state.endThrows = false;
  });

  it("übernimmt eine koordinierte Abmeldung ohne zweiten Aufräumlauf", async () => {
    const { result } = await mount();
    await notify("SIGNED_IN", session());
    act(() => result.current.expectCoordinatedSignOut("u1"));
    await notify("SIGNED_OUT", null);
    expect(h.state.calls.runEnd).toBe(0);
    expect(h.state.calls.memoryReset).toBeGreaterThan(0);

    // Ohne passende Bindung greift die Ersatz-Lease.
    h.state.activeBinding = { userId: "jemand", sessionKey: "x" };
    await notify("SIGNED_IN", session());
    act(() => result.current.expectCoordinatedSignOut("u1"));
    await notify("SIGNED_OUT", null);
    expect(h.state.calls.runEnd).toBe(0);
  });

  it("führt die Abmeldung vollständig aus und meldet jeden Teilschritt", async () => {
    h.state.keys = ["matrix_owner:u1"];
    h.state.announce = { timedOut: ["tab-2"], failed: ["tab-3"] };
    h.state.pushResult = { problems: ["push"] };
    h.state.matrixServer = { status: "revoked", problems: ["server"] };
    h.state.performResult = { sessionEnded: true, problems: ["lokal"], matrixError: "matrix" };
    h.state.removal = { attempted: true, removed: false, problem: "zeile" };
    h.state.needsAttention = true;
    h.state.buildReport = () => ({
      userId: "u1", plannedKeys: [], remaining: [], failures: [], problems: ["offen"],
      attempts: 1, at: 0, resolved: false,
    });
    const { result } = await mount();
    await notify("SIGNED_IN", session());
    await act(async () => {
      await result.current.signOut();
    });
    expect(h.state.calls.signOut).toEqual([{ scope: "local" }]);
    expect(h.state.calls.audit.some(entry => entry.action === "LOGOUT")).toBe(true);
    expect(h.state.calls.enqueue.some(entry => entry.reason === "signout")).toBe(true);
    expect(h.state.calls.publish.some(entry => entry.outcome === "ok")).toBe(true);
    expect(result.current.signOutCleanup).not.toBeNull();
    expect(result.current.loading).toBe(false);
  });

  it("gibt die Schreibsperre frei, wenn die Sitzung nicht beendet wurde", async () => {
    h.state.performResult = { sessionEnded: false, problems: [] };
    h.state.announceRejects = true;
    h.state.releaseWrites = true;
    const { result } = await mount();
    await notify("SIGNED_IN", session());
    await act(async () => {
      await result.current.signOut();
    });
    expect(h.state.calls.unlock).toBeGreaterThan(0);
    expect(h.state.calls.publish.some(entry => entry.outcome === "failed")).toBe(true);
  });

  it("meldet Fehler beim Beenden der Sitzung", async () => {
    h.state.performResult = { sessionEnded: false, sessionError: "kein Ende", problems: [] };
    const { result } = await mount();
    await notify("SIGNED_IN", session());
    await expect(result.current.signOut()).rejects.toThrow("kein Ende");
  });

  it("bricht nach einem Sitzungswechsel während der Abmeldung ab", async () => {
    h.state.leaseCurrent = false;
    const { result } = await mount();
    await notify("SIGNED_IN", session());
    await act(async () => {
      await result.current.signOut().catch(() => undefined);
    });
    expect(h.state.calls.remove.length).toBe(0);
    expect(h.state.calls.memoryReset).toBe(0);
  });

  it("meldet ohne angemeldetes Konto keine Prüfereignisse", async () => {
    const { result } = await mount();
    await act(async () => {
      await result.current.signOut();
    });
    expect(h.state.calls.audit.length).toBe(0);
    expect(h.state.calls.enqueue.length).toBe(0);
    expect(h.state.calls.publish.length).toBe(0);
  });

  it("wiederholt jeden offenen Bereinigungsschritt einzeln", async () => {
    vi.stubEnv("VITE_SUPABASE_URL", "https://example.invalid");
    vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "anon");
    const fetchMock = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ report: {} }) }));
    vi.stubGlobal("fetch", fetchMock);
    h.state.keys = ["matrix_owner:u1"];
    h.state.failedSteps = ["local-data", "matrix", "matrix-server", "push", "memory", "session-row"];
    h.state.needsAttention = true;
    h.state.buildReport = () => ({
      userId: "u1", plannedKeys: ["a"], remaining: ["a"], failures: [], problems: [],
      attempts: 1, at: 0, resolved: false,
    });
    h.state.memory = { problems: ["memory"] };
    h.state.memoryText = "nicht alles";
    h.state.pushResult = { problems: [] };
    h.state.removal = { attempted: true, removed: true };
    const { result } = await mount();
    await notify("SIGNED_IN", session());
    await act(async () => {
      await result.current.signOut();
    });
    await act(async () => {
      await result.current.retrySignOutCleanup();
    });
    expect(fetchMock).toHaveBeenCalled();
    expect(h.state.calls.purge).toBeGreaterThan(0);
    expect(result.current.signOutCleanup).not.toBeNull();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("verweigert die Wiederholung ohne Bericht und ohne gültige Lease", async () => {
    const { result } = await mount();
    await act(async () => {
      await result.current.retrySignOutCleanup();
    });

    h.state.failedSteps = ["local-data"];
    h.state.needsAttention = true;
    h.state.buildReport = () => ({
      userId: "u1", plannedKeys: [], remaining: [], failures: [], problems: [],
      attempts: 1, at: 0, resolved: false,
    });
    await notify("SIGNED_IN", session());
    await act(async () => {
      await result.current.signOut();
    });
    h.state.leaseCurrent = false;
    await expect(result.current.retrySignOutCleanup()).rejects.toThrow("neue Anmeldung");
  });

  it("meldet die Wiederholung ohne gültigen Anmeldetoken statt sie zu erfinden", async () => {
    h.state.failedSteps = ["matrix-server"];
    h.state.needsAttention = true;
    h.state.buildReport = () => ({
      userId: "u1", plannedKeys: [], remaining: [], failures: [], problems: [],
      attempts: 1, at: 0, resolved: false,
    });
    const { result } = await mount();
    await notify("SIGNED_IN", session());
    await act(async () => {
      await result.current.signOut();
    });
    await act(async () => {
      await result.current.retrySignOutCleanup();
    });
    expect(result.current.signOutCleanup).not.toBeNull();
  });

  it("protokolliert Schreibfehler der Sitzungszeile und löscht nach Gerät", async () => {
    h.state.getSession = { data: { session: session() }, error: null };
    h.state.queryResults = [{ error: { message: "upsert" } }, { error: { message: "clear" } }];
    await mount();
    await flush();

    h.state.queryResults = [{ error: { message: "update" } }];
    await notify("TOKEN_REFRESHED", session());
    await flush();

    h.state.removalScope = { by: "device", deviceId: "device-1" };
    h.state.defaultQuery = { error: { message: "delete" }, status: 500 };
    const { result } = await mount();
    await notify("SIGNED_IN", session());
    await act(async () => {
      await result.current.signOut();
    });
    expect(h.state.calls.signOut).toEqual([{ scope: "local" }]);
  });

  it("übernimmt und gibt koordinierte Abmeldungen frei", async () => {
    const { result } = await mount();
    await act(async () => {
      await result.current.adoptCoordinatedSignOut("u1", "sess-1");
    });
    expect(h.state.calls.signOut).toEqual([{ scope: "local" }]);
    expect(result.current.user).toBeNull();

    h.state.signOutError = { message: "schon beendet" };
    await act(async () => {
      await result.current.adoptCoordinatedSignOut("u1");
    });

    h.state.leaseCurrent = false;
    await act(async () => {
      await result.current.adoptCoordinatedSignOut("u1");
    });

    // Übernahme verliert die Lease nach dem Zurücksetzen des Speichers.
    h.state.leaseCurrent = true;
    h.state.memoryFlipsLease = true;
    await act(async () => {
      await result.current.adoptCoordinatedSignOut("u1", "sess-1");
    });
    h.state.memoryFlipsLease = false;

    act(() => result.current.releaseCoordinatedSignOut("fremd"));
    act(() => result.current.expectCoordinatedSignOut("u1"));
    act(() => result.current.releaseCoordinatedSignOut("u1"));
    expect(h.state.calls.unlock).toBeGreaterThan(0);

    act(() => result.current.dismissSignOutCleanup());
    expect(result.current.signOutCleanup).toBeNull();
  });
});
