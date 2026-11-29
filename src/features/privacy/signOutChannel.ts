/**
 * Brücke für die Mehr-Tab-Abmeldung.
 *
 * Ein Tab, der sich abmeldet, schreibt zuerst den bleibenden Merker, sperrt
 * seine eigenen Schreiber und ruft dann über den eigenen Kanal
 * `landtagsos:signout` die anderen Tabs. Diese prüfen, ob die Abmeldung ihr
 * eigenes Konto betrifft, sperren ihre Schreiber, trennen Matrix, räumen ihre
 * Reste und beenden ihre Sitzung; erst danach bestätigen sie mit dem Ergebnis.
 * Der abmeldende Tab wartet begrenzt darauf (Standard 700 ms) und löscht
 * danach. Antwortet ein Tab nicht, läuft die Abmeldung trotzdem weiter – der
 * Merker holt ihn beim nächsten Sichtbarwerden nach.
 *
 * Ohne BroadcastChannel (ältere Browser, eingebettete Ansichten) trägt der
 * Merker die Abmeldung: Der abmeldende Tab setzt ihn **und** seine eigene
 * Schreibsperre, und jeder andere Tab hört auf das `storage`-Ereignis dieses
 * Merkers. Damit gilt dieselbe Sperre, dieselbe Kontoprüfung und dieselbe
 * Sitzungsbeendigung wie mit Kanal – nur ohne Bestätigung und ohne Warten.
 * Dasselbe `storage`-Ereignis sichert auch Tabs mit Kanal zusätzlich ab, falls
 * eine Kanalnachricht verloren geht.
 */

import { LOCAL_SIGN_OUT_MARKER_PREFIX, clearStaleLocalSignOutMarker, markLocalSignOut } from "./localData";
import { lockLocalWrites } from "./localWriteLock";
import {
  SIGN_OUT_ACK_TIMEOUT_MS,
  SIGN_OUT_CHANNEL_NAME,
  SIGN_OUT_PEER_TTL_MS,
  knownPeerIds,
  newSignOutOperationId,
  prunePeers,
  runSignOutAnnouncement,
  signOutAckMessage,
  signOutHelloMessage,
  signOutMessage,
  type ForeignSignOutOutcome,
  type SignOutAckOutcome,
  type SignOutAnnouncement,
  type SignOutBegin,
  type SignOutMessage,
} from "./signOutCoordination";

export type SignOutChannelController = {
  tabId: string;
  /** Meldet die Abmeldung und wartet begrenzt auf Bestätigungen. */
  announce: (
    userId: string,
    options?: { timeoutMs?: number; sessionId?: string | null },
  ) => Promise<SignOutAnnouncement>;
  /** Aktuell anwesende andere Tabs. */
  peers: () => string[];
  stop: () => void;
};

/** Vorgangskennung, die aus einem Abmelde-Merker abgeleitet wird. */
export function signOutMarkerOperationId(userId: string, at: number): string {
  return `marker:${userId}:${at}`;
}

type Handlers = {
  /**
   * Konto prüfen, Sperren, Matrix trennen, räumen, Sitzung beenden – die
   * Bestätigung sendet der Kanal danach mit dem zurückgegebenen Ergebnis.
   */
  onForeignAnnounce: (
    message: SignOutBegin,
  ) => Promise<Partial<ForeignSignOutOutcome> | void> | Partial<ForeignSignOutOutcome> | void;
  /**
   * Ausdrückliche Kontoprüfung am empfangenden Rand. Fehlt sie, prüft erst
   * `runForeignSignOut`; ist sie gesetzt und `false`, wird der Ablauf gar nicht
   * erst aufgerufen und nur `skipped` bestätigt.
   */
  isOwnAccount?: (message: SignOutBegin) => boolean;
};

let controller: SignOutChannelController | null = null;

/** Der gerade laufende Kanal dieses Tabs, falls einer gestartet wurde. */
export function activeSignOutChannel(): SignOutChannelController | null {
  return controller;
}

function newTabId(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return `tab-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }
}

/** Ergebnis der fremden Abmeldung als Bestätigung – ohne Angabe gilt „ok“. */
function ackOutcome(value: unknown): SignOutAckOutcome {
  if (!value || typeof value !== "object") return "ok";
  const result = value as Partial<ForeignSignOutOutcome>;
  if (result.ack === "ok" || result.ack === "skipped" || result.ack === "failed") return result.ack;
  if (result.handled === false) return "skipped";
  if (Array.isArray(result.errors) && result.errors.length > 0) return "failed";
  return "ok";
}

/** Merker-Schlüssel in die Abmeldung übersetzen, die er beschreibt. */
export function signOutMarkerMessage(key: string | null, value: string | null): SignOutBegin | null {
  if (!key || !key.startsWith(LOCAL_SIGN_OUT_MARKER_PREFIX)) return null;
  const userId = key.slice(LOCAL_SIGN_OUT_MARKER_PREFIX.length);
  const at = value === null ? NaN : Number(value);
  if (!userId || !Number.isFinite(at) || at <= 0) return null;
  // Der Merker trägt keine eigene Sitzung; seine Vorgangskennung ist aus
  // Konto und Zeitpunkt abgeleitet und damit je Abmeldung stabil.
  return {
    type: "signout-begin",
    tabId: `storage-${userId.slice(0, 32)}`,
    userId,
    sessionId: null,
    operationId: signOutMarkerOperationId(userId, at),
    at,
  };
}

export function startSignOutChannel(handlers: Handlers): SignOutChannelController {
  controller?.stop();
  const tabId = newTabId();
  const listeners = new Set<(message: SignOutMessage) => void>();
  let peers: Record<string, number> = { [tabId]: Date.now() };
  const handled = new Set<string>();
  const channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(SIGN_OUT_CHANNEL_NAME);

  const post = (message: SignOutMessage): void => {
    try { channel?.postMessage(message); } catch { /* Kanal zu. */ }
  };

  /**
   * Führt eine fremde Abmeldung genau einmal aus und bestätigt danach mit dem
   * tatsächlichen Ergebnis. Ein Fehler im Ablauf wird als „failed“ bestätigt,
   * damit der abmeldende Tab es sieht, statt auf eine stumme Bestätigung zu
   * vertrauen.
   */
  const adopt = (message: SignOutBegin): void => {
    // Eine Vorgangskennung läuft genau einmal; Wiederholungen und verspätete
    // Kopien derselben Abmeldung lösen keine zweite Bereinigung aus.
    if (handled.has(message.operationId)) return;
    handled.add(message.operationId);
    // Kontozugehörigkeit vor jedem Nebeneffekt prüfen. Ein fremdes Konto -
    // oder eine andere Sitzung desselben Kontos - bleibt unangetastet.
    if (handlers.isOwnAccount && !handlers.isOwnAccount(message)) {
      post(signOutAckMessage(message.userId, tabId, Date.now(), "skipped", message.operationId));
      return;
    }
    void (async () => {
      let outcome: SignOutAckOutcome = "failed";
      try {
        outcome = ackOutcome(await handlers.onForeignAnnounce(message));
      } catch {
        outcome = "failed";
      }
      post(signOutAckMessage(message.userId, tabId, Date.now(), outcome, message.operationId));
    })();
  };

  let stopHeartbeat: (() => void) | null = null;
  if (channel) {
    const hello = () => {
      const at = Date.now();
      peers = prunePeers({ ...peers, [tabId]: at }, at);
      post(signOutHelloMessage(tabId, at));
    };

    channel.onmessage = (event: MessageEvent) => {
      const message = signOutMessage(event.data);
      if (!message || message.tabId === tabId) return;
      if (message.type === "signout-hello") {
        peers = prunePeers({ ...peers, [message.tabId]: message.at }, Date.now());
        return;
      }
      for (const listener of listeners) {
        try { listener(message); } catch { /* Ein Listener darf den Handshake nicht aufhalten. */ }
      }
      if (message.type !== "signout-begin") return;
      adopt(message);
    };

    hello();
    const heartbeat = setInterval(hello, Math.max(1000, Math.trunc(SIGN_OUT_PEER_TTL_MS / 2)));
    const onVisible = () => { if (document.visibilityState === "visible") hello(); };
    document.addEventListener("visibilitychange", onVisible);
    stopHeartbeat = () => {
      clearInterval(heartbeat);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }

  // Merker-Schreibvorgänge anderer Tabs: Ohne BroadcastChannel ist das der
  // einzige Weg, mit dem ein Tab von der Abmeldung erfährt; mit Kanal sichert
  // es verlorene Nachrichten ab. `storage` feuert nur in fremden Tabs.
  const onStorage = (event: StorageEvent) => {
    const message = signOutMarkerMessage(event.key, event.newValue);
    if (message) adopt(message);
  };
  window.addEventListener("storage", onStorage);

  const active: SignOutChannelController = {
    tabId,
    announce: async (userId, options) => {
      // Der Merker bleibt auch nach der Bereinigung liegen, damit schlafende
      // Tabs die Abmeldung nachholen können. Danach keine lokalen Schreiber mehr.
      markLocalSignOut(userId);
      clearStaleLocalSignOutMarker(userId);
      if (userId) lockLocalWrites(userId, "Abmeldung läuft");
      if (!channel) {
        // Ohne Kanal gibt es keine Bestätigungen; Merker und `storage`-Ereignis
        // tragen die Abmeldung in die anderen Tabs.
        return {
          peers: [], acknowledged: [], skipped: [], failed: [], timedOut: [],
          timeoutMs: options?.timeoutMs ?? SIGN_OUT_ACK_TIMEOUT_MS,
          supported: false, waitedMs: 0,
        };
      }
      const at = Date.now();
      peers = prunePeers({ ...peers, [tabId]: at }, at);
      return runSignOutAnnouncement({
        tabId,
        userId,
        sessionId: options?.sessionId ?? null,
        operationId: newSignOutOperationId(),
        peers: knownPeerIds(peers, tabId),
        timeoutMs: options?.timeoutMs,
        post,
        subscribe: handler => {
          listeners.add(handler);
          return () => { listeners.delete(handler); };
        },
        sleep: ms => new Promise<void>(resolve => { setTimeout(resolve, ms); }),
        now: () => Date.now(),
      });
    },
    peers: () => (channel ? knownPeerIds(prunePeers(peers, Date.now()), tabId) : []),
    stop: () => {
      stopHeartbeat?.();
      window.removeEventListener("storage", onStorage);
      listeners.clear();
      try { channel?.close(); } catch { /* Schon geschlossen. */ }
      if (controller === active) controller = null;
    },
  };
  controller = active;
  return active;
}

/**
 * Meldet die Abmeldung aus dem aktiven Kanal. Ohne gestarteten Kanal (z. B. in
 * Tests oder wenn der Koordinator nicht eingebunden ist) gibt es nichts zu
 * bestätigen – dann setzt dieser Tab selbst Merker und Schreibsperre, damit
 * kein weiterer lokaler Schreibpfad mehr greift.
 */
export async function announceSignOutAcrossTabs(
  userId: string,
  options: { timeoutMs?: number; sessionId?: string | null } = {},
): Promise<SignOutAnnouncement> {
  const active = controller;
  if (!active) {
    markLocalSignOut(userId);
    if (userId) lockLocalWrites(userId, "Abmeldung läuft");
    return {
      peers: [], acknowledged: [], skipped: [], failed: [], timedOut: [],
      timeoutMs: options.timeoutMs ?? SIGN_OUT_ACK_TIMEOUT_MS,
      supported: false, waitedMs: 0,
    };
  }
  return active.announce(userId, options);
}

/** Nur für Tests: Kanal zurücksetzen. */
export function resetSignOutChannel(): void {
  controller?.stop();
  controller = null;
}
