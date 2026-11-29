/**
 * Reine Regeln für die Mehr-Tab-Abmeldung.
 *
 * Ein eigener BroadcastChannel (`landtagsos:signout`) verbindet die Tabs eines
 * Browserprofils. Der abmeldende Tab meldet „Abmeldung beginnt“, die anderen
 * prüfen zuerst, ob die Abmeldung ihr eigenes Konto betrifft, sperren dann ihre
 * lokalen Schreiber, trennen Matrix, räumen ihre Reste und beenden ihre
 * Sitzung; erst danach bestätigen sie. Antwortet ein Tab nicht, läuft die
 * Abmeldung nach einem festen Zeitlimit weiter – ein hängender Tab darf sie
 * nicht blockieren.
 *
 * Tabs, die das Ereignis verpasst haben (Suspended, bfcache, älterer Tab),
 * erkennen die Abmeldung am bleibenden Merker in `localStorage` und holen die
 * Bereinigung beim nächsten Sichtbarwerden nach.
 *
 * Hier stehen nur Meldungsformat, Peer-Verwaltung, Handshake-Zustand, die
 * Kontozuordnung und die Reihenfolge im fremden Tab – ohne Browser, damit der
 * Selbsttest sie prüfen kann.
 */

/** Eigener Kanal; bewusst nicht der Notiz-Kanal. */
export const SIGN_OUT_CHANNEL_NAME = "landtagsos:signout";
/** Ein Tab gilt so lange als anwesend, wie er sich gemeldet hat. */
export const SIGN_OUT_PEER_TTL_MS = 12_000;
/** Wartezeit auf Bestätigungen, bevor die Abmeldung fortfährt. */
export const SIGN_OUT_ACK_TIMEOUT_MS = 700;
/** So lange gilt ein Abmelde-Merker für Nachzügler-Tabs. */

/**
 * `ok`: Der Tab hat gesperrt, getrennt, geräumt und seine Sitzung beendet.
 * `skipped`: Die Abmeldung betraf ein anderes Konto (oder hier ist niemand
 * angemeldet) – bewusst nichts getan, aber gesehen.
 * `failed`: Der Tab hat es versucht und ist nicht vollständig durchgekommen.
 */
export type SignOutAckOutcome = "ok" | "skipped" | "failed";

export type SignOutHello = { type: "signout-hello"; tabId: string; at: number };
/**
 * Eine Abmeldung ist an Konto, Sitzung und **einen** Vorgang gebunden.
 *
 * `sessionId` ist die Supabase-Sitzung, aus der die Abmeldung stammt (oder
 * `null`, wenn sie sich nicht ermitteln ließ). `operationId` ist eindeutig je
 * Abmeldeprozess und verhindert, dass eine wiederholte oder verspätete Meldung
 * eine zweite Bereinigung auslöst. Beide Felder sind Pflicht; Meldungen ohne
 * sie werden verworfen.
 */
export type SignOutBegin = {
  type: "signout-begin";
  tabId: string;
  userId: string;
  sessionId: string | null;
  operationId: string;
  at: number;
};
export type SignOutAck = {
  type: "signout-ack";
  tabId: string;
  userId: string;
  /** Antwort auf genau diesen Vorgang, nicht auf irgendeine Abmeldung. */
  operationId: string;
  at: number;
  outcome: SignOutAckOutcome;
};
export type SignOutMessage = SignOutHello | SignOutBegin | SignOutAck;

const isTabId = (value: unknown): value is string => typeof value === "string" && value.length > 0 && value.length <= 64;
const isTimestamp = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value > 0;
const isOutcome = (value: unknown): value is SignOutAckOutcome =>
  value === "ok" || value === "skipped" || value === "failed";
const isOperationId = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && value.length <= 96;
const isSessionId = (value: unknown): value is string | null =>
  value === null || (typeof value === "string" && value.length > 0 && value.length <= 256);

/** Eindeutige Vorgangskennung je Abmeldeprozess (Fallback ohne `randomUUID`). */
export function newSignOutOperationId(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return `op-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }
}

/**
 * Validiert eine fremde Meldung; alles Unbekannte wird verworfen. Eine
 * Abmeldung ohne Konto, Sitzungsfeld oder Vorgangskennung gilt als ungültig –
 * so kann weder eine unvollständige noch eine wiederholte Nachricht eine
 * Bereinigung auslösen.
 */
export function signOutMessage(raw: unknown): SignOutMessage | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Record<string, unknown>;
  if (!isTabId(value.tabId) || !isTimestamp(value.at)) return null;
  if (value.type === "signout-hello") return { type: "signout-hello", tabId: value.tabId, at: value.at };
  if (!isTabId(value.userId)) return null;
  if (!isOperationId(value.operationId)) return null;
  if (value.type === "signout-begin") {
    if (!("sessionId" in value) || !isSessionId(value.sessionId)) return null;
    return {
      type: "signout-begin", tabId: value.tabId, userId: value.userId,
      sessionId: value.sessionId, operationId: value.operationId, at: value.at,
    };
  }
  if (value.type === "signout-ack") {
    // Ältere Tabs ohne Ergebnis gelten als bestätigt; fremde Werte fliegen raus.
    const outcome = value.outcome === undefined ? "ok" : value.outcome;
    if (!isOutcome(outcome)) return null;
    return {
      type: "signout-ack", tabId: value.tabId, userId: value.userId,
      operationId: value.operationId, at: value.at, outcome,
    };
  }
  return null;
}

export function signOutHelloMessage(tabId: string, at = Date.now()): SignOutHello {
  return { type: "signout-hello", tabId, at };
}

export function signOutBeginMessage(
  userId: string,
  tabId: string,
  at = Date.now(),
  operationId = newSignOutOperationId(),
  sessionId: string | null = null,
): SignOutBegin {
  return { type: "signout-begin", tabId, userId, sessionId, operationId, at };
}

export function signOutAckMessage(
  userId: string,
  tabId: string,
  at = Date.now(),
  outcome: SignOutAckOutcome = "ok",
  operationId = "selftest-operation",
): SignOutAck {
  return { type: "signout-ack", tabId, userId, operationId, at, outcome };
}

/** Entfernt Tabs, die sich zu lange nicht gemeldet haben. */
export function prunePeers(peers: Record<string, number>, now: number, ttlMs = SIGN_OUT_PEER_TTL_MS): Record<string, number> {
  const alive: Record<string, number> = {};
  for (const [tabId, seenAt] of Object.entries(peers)) {
    if (isTimestamp(seenAt) && now - seenAt <= ttlMs) alive[tabId] = seenAt;
  }
  return alive;
}

/** Anwesende Tabs ohne den eigenen. */
export function knownPeerIds(peers: Record<string, number>, tabId: string): string[] {
  return Object.keys(peers).filter(peer => peer !== tabId).sort();
}

export type HandshakeResult = {
  peers: string[];
  acknowledged: string[];
  /** Tabs, die die Abmeldung gesehen, aber bewusst nicht übernommen haben. */
  skipped: string[];
  /** Tabs, die es versucht haben und nicht vollständig durchkamen. */
  failed: string[];
  timedOut: string[];
  timeoutMs: number;
};

export type Handshake = {
  ack: (tabId: string, at?: number, outcome?: SignOutAckOutcome) => boolean;
  missing: () => string[];
  complete: () => boolean;
  timedOut: (now: number) => boolean;
  result: (now: number) => HandshakeResult;
};

/**
 * Handshake-Zustand: erwartet eine Antwort aller bekannten Tabs, ignoriert
 * den eigenen und unbekannte Tabs. Jede Antwort – auch „übersprungen“ oder
 * „fehlgeschlagen“ – beendet das Warten auf diesen Tab; nur stumme Tabs
 * laufen ins Zeitlimit. Nach `timeoutMs` gilt die Wartezeit als abgelaufen,
 * auch wenn nicht alle geantwortet haben.
 */
export function createHandshake(input: {
  tabId: string;
  peers: readonly string[];
  timeoutMs?: number;
  startedAt?: number;
}): Handshake {
  const timeoutMs = Math.max(0, Math.trunc(input.timeoutMs ?? SIGN_OUT_ACK_TIMEOUT_MS));
  const startedAt = input.startedAt ?? Date.now();
  const peers = [...new Set(input.peers.filter(peer => peer !== input.tabId))].sort();
  const outcomes = new Map<string, SignOutAckOutcome>();
  const withOutcome = (outcome: SignOutAckOutcome): string[] =>
    peers.filter(peer => outcomes.get(peer) === outcome);
  return {
    ack: (tabId, at = Date.now(), outcome = "ok") => {
      if (tabId === input.tabId || !peers.includes(tabId)) return false;
      if (at < startedAt) return false;
      outcomes.set(tabId, outcome);
      return true;
    },
    missing: () => peers.filter(peer => !outcomes.has(peer)),
    complete: () => peers.every(peer => outcomes.has(peer)),
    timedOut: now => now - startedAt >= timeoutMs,
    result: now => {
      return {
        peers,
        acknowledged: withOutcome("ok"),
        skipped: withOutcome("skipped"),
        failed: withOutcome("failed"),
        timedOut: now - startedAt >= timeoutMs ? peers.filter(peer => !outcomes.has(peer)) : [],
        timeoutMs,
      };
    },
  };
}

/**
 * Soll dieser Tab eine Abmeldung nachholen? Ja, wenn der Merker seit dem Start
 * dieser Sitzung gesetzt wurde.
 *
 * Eine Zeitgrenze gibt es bewusst nicht mehr: Ein Tab kann Tage im
 * Hintergrund schlafen. Der Merker bleibt für ihn gültig, und die dauerhafte
 * Warteschlange (`pendingCleanup.ts`) sorgt dafür, dass die Bereinigung auch
 * ohne offenen Tab beim nächsten Anwendungsstart nachgeholt wird. Ein späterer
 * Sitzungsstart setzt `sessionStartedAt` nach vorn; ein alter Merker wird dann
 * nicht mehr übernommen.
 */
export function shouldAdoptSignOut(input: {
  markerAt: number | null;
  sessionStartedAt: number;
}): boolean {
  if (input.markerAt === null || !Number.isFinite(input.markerAt)) return false;
  return input.markerAt >= input.sessionStartedAt;
}

/**
 * Darf die Schreibsperre nach der Abmeldung fallen?
 *
 * Scheitert die Abmeldung nach der Bestätigung – etwa weil das Beenden der
 * Sitzung nicht durchgeht –, lebt die Sitzung weiter. Dann muss die Sperre
 * dieses Tabs samt Merker wieder frei werden, sonst speichert der Tab still
 * keine Entwürfe und Tageszettel mehr, obwohl der Nutzer angemeldet bleibt.
 * Eine wirklich beendete Sitzung behält die Sperre bis zur nächsten echten
 * Anmeldung. Unbekannter Ausgang (kein Fehler, aber keine beendete Sitzung)
 * behält sie ebenfalls: Es könnte bereits gelöscht worden sein.
 */
export function shouldReleaseLocalWritesAfterSignOut(input: {
  sessionEnded: boolean;
  signOutFailed: boolean;
}): boolean {
  if (input.sessionEnded) return false;
  return input.signOutFailed;
}

export type ForeignSignOutReason = "own-account" | "different-account" | "different-session" | "no-session";

export type ForeignSignOutDecision = {
  /** `true` nur, wenn die Abmeldung genau das hier angemeldete Konto betrifft. */
  handle: boolean;
  reason: ForeignSignOutReason;
};

/**
 * Betrifft eine fremde Abmeldung dieses Konto?
 *
 * Ohne diese Prüfung würde ein Tab, in dem ein anderes Konto angemeldet ist,
 * dessen Schreiber sperren und dessen Matrix-Verbindung trennen – die
 * Abmeldung des einen Kontos hätte ein fremdes Konto lahmgelegt. Ist hier
 * niemand angemeldet, gibt es ebenfalls nichts zu tun.
 *
 * Zusätzlich bindet die Sitzung das Ereignis: Sind die Sitzung des Absenders
 * und die eigene bekannt und verschieden, gehört die Abmeldung zu einer
 * anderen Anmeldung desselben Kontos und wird nicht übernommen. Unbekannte
 * Sitzungen blockieren nicht (ältere Token ohne Sitzungskennung).
 */
export function foreignSignOutDecision(input: {
  messageUserId: string;
  ownUserId: string | null;
  messageSessionId?: string | null;
  ownSessionId?: string | null;
}): ForeignSignOutDecision {
  if (!input.ownUserId) return { handle: false, reason: "no-session" };
  if (input.messageUserId !== input.ownUserId) return { handle: false, reason: "different-account" };
  if (input.messageSessionId && input.ownSessionId && input.messageSessionId !== input.ownSessionId) {
    return { handle: false, reason: "different-session" };
  }
  return { handle: true, reason: "own-account" };
}

export type ForeignSignOutOutcome = {
  handled: boolean;
  reason: ForeignSignOutReason;
  locked: boolean;
  /** Push-Ziele dieses Geräts deaktiviert (Abo, mobiler Token). */
  pushReleased: boolean;
  matrixDisconnected: boolean;
  purged: boolean;
  sessionEnded: boolean;
  errors: string[];
  ack: SignOutAckOutcome;
};

const reasonText = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/**
 * Was ein Tab bei einer fremden Abmeldung tut – in verbindlicher Reihenfolge:
 *
 * 1. Konto prüfen. Betrifft es ein anderes Konto oder ist niemand angemeldet,
 *    passiert **nichts** (keine Sperre, kein Trennen, keine Sitzungsbeendigung).
 * 2. Schreibsperre setzen – synchron und vor jedem `await`, damit zwischen
 *    Meldung und Sperre kein Tipp-Event mehr schreiben kann.
 * 3. Push-Zustellung dieses Geräts freigeben, Matrix trennen, optional eigene
 *    Reste räumen.
 * 4. Eigene Sitzung beenden – sonst bliebe der Tab angemeldet, obwohl das
 *    Konto überall abgemeldet wurde.
 *
 * Fehler werden gesammelt statt geworfen: Ein einzelner Fehlschlag darf die
 * restlichen Schritte und die Bestätigung nicht verhindern.
 */
export async function runForeignSignOut(input: {
  messageUserId: string;
  ownUserId: string | null;
  /** Sitzung des Absenders und eigene Sitzung; binden das Ereignis. */
  messageSessionId?: string | null;
  ownSessionId?: string | null;
  lockWrites: (userId: string) => void;
  /** Deaktiviert Push-Abos und mobile Tokens dieses Geräts. */
  releasePush?: () => Promise<void>;
  disconnectMatrix: () => Promise<void>;
  purgeLocal?: () => Promise<void>;
  endSession: () => Promise<void>;
}): Promise<ForeignSignOutOutcome> {
  const decision = foreignSignOutDecision({
    messageUserId: input.messageUserId,
    ownUserId: input.ownUserId,
    messageSessionId: input.messageSessionId,
    ownSessionId: input.ownSessionId,
  });
  if (!decision.handle) {
    return {
      handled: false,
      reason: decision.reason,
      locked: false,
      pushReleased: false,
      matrixDisconnected: false,
      purged: false,
      sessionEnded: false,
      errors: [],
      ack: "skipped",
    };
  }

  const errors: string[] = [];
  let locked = false;
  try {
    input.lockWrites(input.messageUserId);
    locked = true;
  } catch (error) {
    errors.push(`Lokale Schreiber nicht gesperrt: ${reasonText(error)}`);
  }

  let pushReleased = false;
  if (input.releasePush) {
    try {
      await input.releasePush();
      pushReleased = true;
    } catch (error) {
      errors.push(`Push-Zustellung nicht freigegeben: ${reasonText(error)}`);
    }
  }

  let matrixDisconnected = false;
  try {
    await input.disconnectMatrix();
    matrixDisconnected = true;
  } catch (error) {
    errors.push(`Matrix nicht getrennt: ${reasonText(error)}`);
  }

  let purged = false;
  if (input.purgeLocal) {
    try {
      await input.purgeLocal();
      purged = true;
    } catch (error) {
      errors.push(`Lokale Reste nicht geräumt: ${reasonText(error)}`);
    }
  }

  let sessionEnded = false;
  try {
    await input.endSession();
    sessionEnded = true;
  } catch (error) {
    errors.push(`Sitzung nicht beendet: ${reasonText(error)}`);
  }

  return {
    handled: true,
    reason: "own-account",
    locked,
    pushReleased,
    matrixDisconnected,
    purged,
    sessionEnded,
    errors,
    ack: errors.length === 0 ? "ok" : "failed",
  };
}

export type SignOutAnnouncement = HandshakeResult & {
  /** `false`, wenn der Browser keinen BroadcastChannel hat. */
  supported: boolean;
  /** Länge des tatsächlichen Wartens in ms. */
  waitedMs: number;
};

/**
 * Meldet die Abmeldung an die anderen Tabs und wartet begrenzt auf deren
 * Bestätigung. Transport, Uhr und Warten sind injiziert, damit die Regel ohne
 * Browser prüfbar bleibt.
 */
export async function runSignOutAnnouncement(input: {
  tabId: string;
  userId: string;
  /** Supabase-Sitzung der Abmeldung (oder `null`, wenn unbekannt). */
  sessionId?: string | null;
  /** Eindeutige Kennung dieses Abmeldeprozesses. */
  operationId?: string;
  peers: readonly string[];
  timeoutMs?: number;
  post: (message: SignOutMessage) => void;
  subscribe: (handler: (message: SignOutMessage) => void) => () => void;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
  stepMs?: number;
}): Promise<SignOutAnnouncement> {
  const timeoutMs = Math.max(0, Math.trunc(input.timeoutMs ?? SIGN_OUT_ACK_TIMEOUT_MS));
  const startedAt = input.now();
  const operationId = input.operationId ?? newSignOutOperationId();
  const handshake = createHandshake({ tabId: input.tabId, peers: input.peers, timeoutMs, startedAt });
  const unsubscribe = input.subscribe(message => {
    // Nur Bestätigungen genau dieses Vorgangs und Kontos zählen; eine Antwort
    // auf eine andere Abmeldung darf diesen Handshake nicht abschließen.
    if (
      message.type === "signout-ack"
      && message.userId === input.userId
      && message.operationId === operationId
    ) {
      handshake.ack(message.tabId, message.at, message.outcome);
    }
  });
  const step = Math.max(1, Math.trunc(input.stepMs ?? 25));
  try {
    input.post(signOutBeginMessage(input.userId, input.tabId, startedAt, operationId, input.sessionId ?? null));
    while (!handshake.complete() && !handshake.timedOut(input.now())) {
      await input.sleep(step);
    }
    const result = handshake.result(input.now());
    return { ...result, supported: true, waitedMs: input.now() - startedAt };
  } finally {
    unsubscribe();
  }
}
