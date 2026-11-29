/**
 * BroadcastChannel-Brücke für die Mehr-Tab-Abmeldung.
 *
 * Ein Tab, der sich abmeldet, schreibt zuerst den bleibenden Merker, sperrt
 * seine eigenen Schreiber und ruft dann über den eigenen Kanal
 * `landtagsos:signout` die anderen Tabs. Diese sperren ihre Schreiber, trennen
 * Matrix und bestätigen; der abmeldende Tab wartet begrenzt darauf (Standard
 * 700 ms) und löscht danach. Antwortet ein Tab nicht, läuft die Abmeldung
 * trotzdem weiter – der Merker holt ihn beim nächsten Sichtbarwerden nach.
 *
 * Ohne BroadcastChannel (ältere Browser, eingebettete Ansichten) gibt es keine
 * Bestätigungen; dann trägt allein der Merker die Nachbereinigung.
 */

import { clearStaleLocalSignOutMarker, markLocalSignOut } from "./localData";
import { lockLocalWrites } from "./localWriteLock";
import {
  SIGN_OUT_ACK_TIMEOUT_MS,
  SIGN_OUT_CHANNEL_NAME,
  SIGN_OUT_PEER_TTL_MS,
  knownPeerIds,
  prunePeers,
  runSignOutAnnouncement,
  signOutAckMessage,
  signOutHelloMessage,
  signOutMessage,
  type SignOutAnnouncement,
  type SignOutBegin,
  type SignOutMessage,
} from "./signOutCoordination";

export type SignOutChannelController = {
  tabId: string;
  /** Meldet die Abmeldung und wartet begrenzt auf Bestätigungen. */
  announce: (userId: string, options?: { timeoutMs?: number }) => Promise<SignOutAnnouncement>;
  /** Aktuell anwesende andere Tabs. */
  peers: () => string[];
  stop: () => void;
};

type Handlers = {
  /** Sperren, Matrix trennen – die Bestätigung sendet der Kanal danach selbst. */
  onForeignAnnounce: (message: SignOutBegin) => Promise<void> | void;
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

export function startSignOutChannel(handlers: Handlers): SignOutChannelController {
  controller?.stop();
  const tabId = newTabId();
  const listeners = new Set<(message: SignOutMessage) => void>();
  let peers: Record<string, number> = { [tabId]: Date.now() };
  const handledBegins = new Set<string>();

  if (typeof BroadcastChannel === "undefined") {
    const unsupported: SignOutChannelController = {
      tabId,
      announce: async (_userId, options) => ({
        peers: [], acknowledged: [], timedOut: [], timeoutMs: options?.timeoutMs ?? SIGN_OUT_ACK_TIMEOUT_MS,
        supported: false, waitedMs: 0,
      }),
      peers: () => [],
      stop: () => { controller = null; },
    };
    controller = unsupported;
    return unsupported;
  }

  const channel = new BroadcastChannel(SIGN_OUT_CHANNEL_NAME);
  const hello = () => {
    const at = Date.now();
    peers = prunePeers({ ...peers, [tabId]: at }, at);
    channel.postMessage(signOutHelloMessage(tabId, at));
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
    const key = `${message.tabId}:${message.at}`;
    if (handledBegins.has(key)) return;
    handledBegins.add(key);
    void (async () => {
      try {
        await handlers.onForeignAnnounce(message);
      } catch {
        /* Auch bei Fehlern bestätigen: die Abmeldung darf nicht hängen. */
      } finally {
        channel.postMessage(signOutAckMessage(message.userId, tabId));
      }
    })();
  };

  hello();
  const heartbeat = setInterval(hello, Math.max(1000, Math.trunc(SIGN_OUT_PEER_TTL_MS / 2)));
  const onVisible = () => { if (document.visibilityState === "visible") hello(); };
  document.addEventListener("visibilitychange", onVisible);

  const active: SignOutChannelController = {
    tabId,
    announce: async (userId, options) => {
      // Der Merker bleibt auch nach der Bereinigung liegen, damit schlafende
      // Tabs die Abmeldung nachholen können. Danach keine lokalen Schreiber mehr.
      markLocalSignOut(userId);
      clearStaleLocalSignOutMarker(userId);
      lockLocalWrites(userId, "Abmeldung läuft");
      const at = Date.now();
      peers = prunePeers({ ...peers, [tabId]: at }, at);
      return runSignOutAnnouncement({
        tabId,
        userId,
        peers: knownPeerIds(peers, tabId),
        timeoutMs: options?.timeoutMs,
        post: message => { try { channel.postMessage(message); } catch { /* Kanal zu. */ } },
        subscribe: handler => {
          listeners.add(handler);
          return () => { listeners.delete(handler); };
        },
        sleep: ms => new Promise<void>(resolve => { setTimeout(resolve, ms); }),
        now: () => Date.now(),
      });
    },
    peers: () => knownPeerIds(peers, Date.now()),
    stop: () => {
      clearInterval(heartbeat);
      document.removeEventListener("visibilitychange", onVisible);
      listeners.clear();
      try { channel.close(); } catch { /* Schon geschlossen. */ }
      if (controller === active) controller = null;
    },
  };
  controller = active;
  return active;
}

/**
 * Meldet die Abmeldung aus dem aktiven Kanal. Ohne gestarteten Kanal (z. B. in
 * Tests oder wenn der Koordinator nicht eingebunden ist) gibt es nichts zu
 * bestätigen – der Merker trägt dann die Nachbereinigung.
 */
export async function announceSignOutAcrossTabs(
  userId: string,
  options: { timeoutMs?: number } = {},
): Promise<SignOutAnnouncement> {
  const active = controller;
  if (!active) {
    markLocalSignOut(userId);
    return {
      peers: [], acknowledged: [], timedOut: [], timeoutMs: options.timeoutMs ?? SIGN_OUT_ACK_TIMEOUT_MS,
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
