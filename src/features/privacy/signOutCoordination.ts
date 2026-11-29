/**
 * Reine Regeln für die Mehr-Tab-Abmeldung.
 *
 * Ein eigener BroadcastChannel (`landtagsos:signout`) verbindet die Tabs eines
 * Browserprofils. Der abmeldende Tab meldet „Abmeldung beginnt“, die anderen
 * sperren ihre lokalen Schreiber, trennen Matrix und bestätigen; danach wird
 * gelöscht. Antwortet ein Tab nicht, läuft die Abmeldung nach einem festen
 * Zeitlimit weiter – ein hängender Tab darf sie nicht blockieren.
 *
 * Tabs, die das Ereignis verpasst haben (Suspended, bfcache, älterer Tab),
 * erkennen die Abmeldung am bleibenden Merker in `localStorage` und holen die
 * Bereinigung beim nächsten Sichtbarwerden nach.
 *
 * Hier stehen nur Meldungsformat, Peer-Verwaltung, Handshake-Zustand und die
 * Nachholregel – ohne Browser, damit der Selbsttest sie prüfen kann.
 */

/** Eigener Kanal; bewusst nicht der Notiz-Kanal. */
export const SIGN_OUT_CHANNEL_NAME = "landtagsos:signout";
/** Ein Tab gilt so lange als anwesend, wie er sich gemeldet hat. */
export const SIGN_OUT_PEER_TTL_MS = 12_000;
/** Wartezeit auf Bestätigungen, bevor die Abmeldung fortfährt. */
export const SIGN_OUT_ACK_TIMEOUT_MS = 700;
/** So lange gilt ein Abmelde-Merker für Nachzügler-Tabs. */
export const SIGN_OUT_MARKER_TTL_MS = 24 * 60 * 60 * 1000;

export type SignOutHello = { type: "signout-hello"; tabId: string; at: number };
export type SignOutBegin = { type: "signout-begin"; tabId: string; userId: string; at: number };
export type SignOutAck = { type: "signout-ack"; tabId: string; userId: string; at: number };
export type SignOutMessage = SignOutHello | SignOutBegin | SignOutAck;

const isTabId = (value: unknown): value is string => typeof value === "string" && value.length > 0 && value.length <= 64;
const isTimestamp = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value > 0;

/** Validiert eine fremde Meldung; alles Unbekannte wird verworfen. */
export function signOutMessage(raw: unknown): SignOutMessage | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Record<string, unknown>;
  if (!isTabId(value.tabId) || !isTimestamp(value.at)) return null;
  if (value.type === "signout-hello") return { type: "signout-hello", tabId: value.tabId, at: value.at };
  if (!isTabId(value.userId)) return null;
  if (value.type === "signout-begin") {
    return { type: "signout-begin", tabId: value.tabId, userId: value.userId, at: value.at };
  }
  if (value.type === "signout-ack") {
    return { type: "signout-ack", tabId: value.tabId, userId: value.userId, at: value.at };
  }
  return null;
}

export function signOutHelloMessage(tabId: string, at = Date.now()): SignOutHello {
  return { type: "signout-hello", tabId, at };
}

export function signOutBeginMessage(userId: string, tabId: string, at = Date.now()): SignOutBegin {
  return { type: "signout-begin", tabId, userId, at };
}

export function signOutAckMessage(userId: string, tabId: string, at = Date.now()): SignOutAck {
  return { type: "signout-ack", tabId, userId, at };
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
  timedOut: string[];
  timeoutMs: number;
};

export type Handshake = {
  ack: (tabId: string, at?: number) => boolean;
  missing: () => string[];
  complete: () => boolean;
  timedOut: (now: number) => boolean;
  result: (now: number) => HandshakeResult;
};

/**
 * Handshake-Zustand: erwartet Bestätigungen aller bekannten Tabs, ignoriert
 * den eigenen und unbekannte Tabs. Nach `timeoutMs` gilt die Wartezeit als
 * abgelaufen, auch wenn nicht alle geantwortet haben.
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
  const acknowledged = new Set<string>();
  return {
    ack: (tabId, at = Date.now()) => {
      if (tabId === input.tabId || !peers.includes(tabId)) return false;
      if (at < startedAt) return false;
      acknowledged.add(tabId);
      return true;
    },
    missing: () => peers.filter(peer => !acknowledged.has(peer)),
    complete: () => peers.every(peer => acknowledged.has(peer)),
    timedOut: now => now - startedAt >= timeoutMs,
    result: now => {
      const missing = peers.filter(peer => !acknowledged.has(peer));
      return {
        peers,
        acknowledged: peers.filter(peer => acknowledged.has(peer)),
        timedOut: now - startedAt >= timeoutMs ? missing : [],
        timeoutMs,
      };
    },
  };
}

/**
 * Soll dieser Tab eine Abmeldung nachholen? Ja, wenn der Merker aus einer
 * früheren Sitzung dieses Tabs stammt (nicht älter als die TTL) und seit dem
 * Start dieser Sitzung gesetzt wurde.
 */
export function shouldAdoptSignOut(input: {
  markerAt: number | null;
  sessionStartedAt: number;
  now: number;
  markerTtlMs?: number;
}): boolean {
  if (input.markerAt === null || !Number.isFinite(input.markerAt)) return false;
  const ttl = input.markerTtlMs ?? SIGN_OUT_MARKER_TTL_MS;
  if (input.now - input.markerAt > ttl) return false;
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
  const handshake = createHandshake({ tabId: input.tabId, peers: input.peers, timeoutMs, startedAt });
  const unsubscribe = input.subscribe(message => {
    if (message.type === "signout-ack" && message.userId === input.userId) handshake.ack(message.tabId, message.at);
  });
  const step = Math.max(1, Math.trunc(input.stepMs ?? 25));
  try {
    input.post(signOutBeginMessage(input.userId, input.tabId, startedAt));
    while (!handshake.complete() && !handshake.timedOut(input.now())) {
      await input.sleep(step);
    }
    const result = handshake.result(input.now());
    return { ...result, supported: true, waitedMs: input.now() - startedAt };
  } finally {
    unsubscribe();
  }
}
