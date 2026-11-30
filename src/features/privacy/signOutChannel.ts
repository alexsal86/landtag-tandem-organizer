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
  SIGN_OUT_RESULT_TIMEOUT_MS,
  knownPeerIds,
  newSignOutOperationId,
  prunePeers,
  runSignOutAnnouncement,
  signOutAckMessage,
  signOutHelloMessage,
  signOutMessage,
  signOutResultMessage,
  type SignOutAckOutcome,
  type SignOutAnnouncement,
  type SignOutBegin,
  type SignOutMessage,
  type SignOutResult,
  type SignOutResultOutcome,
} from "./signOutCoordination";

export type SignOutChannelController = {
  tabId: string;
  /** Meldet die Abmeldung und wartet begrenzt auf Bestätigungen. */
  announce: (
    userId: string,
    options?: { timeoutMs?: number; sessionId?: string | null; operationId?: string },
  ) => Promise<SignOutAnnouncement>;
  /** Meldet das Ergebnis des verantwortlichen Tabs an die gesperrten Tabs. */
  publishResult: (input: {
    userId: string;
    operationId: string;
    sessionEnded: boolean;
    outcome: SignOutResultOutcome;
    sessionId?: string | null;
  }) => void;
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
   * Konto prüfen und **synchron** sperren; der Kanal bestätigt `locked` und
   * wartet auf das Ergebnis des verantwortlichen Tabs. Kein Matrix-Trennen,
   * kein Löschen, kein Sitzungsende in diesem Tab.
   */
  onForeignAnnounce: (message: SignOutBegin) => SignOutAckOutcome;
  /** Ergebnis des Leiters übernehmen bzw. die Sperre freigeben. */
  onForeignResult?: (message: SignOutResult) => Promise<void> | void;
  /** Der Leiter meldet sich nicht: Sperre freigeben, Sitzung nicht beenden. */
  onForeignResultTimeout?: (message: SignOutBegin) => Promise<void> | void;
  /**
   * Ausdrückliche Kontoprüfung am empfangenden Rand. Fehlt sie, prüft erst
   * `prepareForeignSignOut`; ist sie gesetzt und `false`, wird der Ablauf gar
   * nicht erst aufgerufen und nur `skipped` bestätigt.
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
  /** Gesperrte Vorgänge, die auf das Ergebnis des Leiters warten. */
  const pending = new Map<string, { userId: string; timer: number }>();
  const clearPending = (): void => {
    for (const entry of pending.values()) window.clearTimeout(entry.timer);
    pending.clear();
  };
  const channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(SIGN_OUT_CHANNEL_NAME);

  const post = (message: SignOutMessage): void => {
    try { channel?.postMessage(message); } catch { /* Kanal zu. */ }
  };

  /**
   * Sperrt eine fremde Abmeldung genau einmal und bestätigt **sofort**. Die
   * Bereinigung und das Sitzungsende bleiben allein beim verantwortlichen Tab;
   * dieser Tab wartet begrenzt auf dessen Ergebnis.
   */
  const adopt = (message: SignOutBegin): void => {
    // Eine Vorgangskennung läuft genau einmal; Wiederholungen und verspätete
    // Kopien derselben Abmeldung lösen keine zweite Sperre aus.
    if (handled.has(message.operationId)) return;
    handled.add(message.operationId);
    // Kontozugehörigkeit vor jedem Nebeneffekt prüfen. Ein fremdes Konto -
    // oder eine andere Sitzung desselben Kontos - bleibt unangetastet.
    if (handlers.isOwnAccount && !handlers.isOwnAccount(message)) {
      post(signOutAckMessage(message.userId, tabId, Date.now(), "skipped", message.operationId));
      return;
    }
    let outcome: SignOutAckOutcome = "failed";
    try {
      outcome = handlers.onForeignAnnounce(message) ?? "locked";
    } catch {
      outcome = "failed";
    }
    post(signOutAckMessage(message.userId, tabId, Date.now(), outcome, message.operationId));
    if (outcome !== "locked") return;
    const timer = window.setTimeout(() => {
      pending.delete(message.operationId);
      try { void handlers.onForeignResultTimeout?.(message); } catch { /* Kein Ergebnis. */ }
    }, SIGN_OUT_RESULT_TIMEOUT_MS);
    pending.set(message.operationId, { userId: message.userId, timer });
  };

  /** Ergebnis des Leiters genau an den gesperrten Vorgang weitergeben. */
  const receiveResult = (message: SignOutResult): void => {
    const entry = pending.get(message.operationId);
    if (!entry || entry.userId !== message.userId) return;
    window.clearTimeout(entry.timer);
    pending.delete(message.operationId);
    try { void handlers.onForeignResult?.(message); } catch { /* Sperre bleibt bis zum Timeout. */ }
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
      if (message.type === "signout-result") {
        receiveResult(message);
        return;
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
    // Mit Kanal trägt `signout-begin` dieselbe Abmeldung; der Merker würde sie
    // ein zweites Mal (mit anderer Vorgangskennung) sperren. Ohne Kanal ist er
    // der einzige Weg zu den anderen Tabs.
    if (channel) return;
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
          peers: [], acknowledged: [], locked: [], skipped: [], failed: [], timedOut: [],
          timeoutMs: options?.timeoutMs ?? SIGN_OUT_ACK_TIMEOUT_MS,
          operationId: options?.operationId ?? newSignOutOperationId(), supported: false, waitedMs: 0,
        };
      }
      const at = Date.now();
      peers = prunePeers({ ...peers, [tabId]: at }, at);
      return runSignOutAnnouncement({
        tabId,
        userId,
        sessionId: options?.sessionId ?? null,
        operationId: options?.operationId ?? newSignOutOperationId(),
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
    publishResult: input => {
      post(signOutResultMessage(
        input.userId, tabId, input.operationId, input.sessionEnded, input.outcome, Date.now(), input.sessionId ?? null,
      ));
    },
    peers: () => (channel ? knownPeerIds(prunePeers(peers, Date.now()), tabId) : []),
    stop: () => {
      stopHeartbeat?.();
      window.removeEventListener("storage", onStorage);
      listeners.clear();
      clearPending();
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
  options: { timeoutMs?: number; sessionId?: string | null; operationId?: string } = {},
): Promise<SignOutAnnouncement> {
  const active = controller;
  if (!active) {
    markLocalSignOut(userId);
    if (userId) lockLocalWrites(userId, "Abmeldung läuft");
    return {
      peers: [], acknowledged: [], locked: [], skipped: [], failed: [], timedOut: [],
      timeoutMs: options.timeoutMs ?? SIGN_OUT_ACK_TIMEOUT_MS,
      operationId: options?.operationId ?? newSignOutOperationId(), supported: false, waitedMs: 0,
    };
  }
  return active.announce(userId, options);
}

/** Meldet das Ergebnis der eigenen Abmeldung an die gesperrten Tabs. */
export function publishSignOutResult(input: {
  userId: string;
  operationId: string;
  sessionEnded: boolean;
  outcome: SignOutResultOutcome;
  sessionId?: string | null;
}): void {
  if (controller) {
    controller.publishResult(input);
    return;
  }
  // Das eigene `SIGNED_OUT` kann den Koordinator dieses Tabs bereits beendet
  // haben. Die gesperrten Tabs brauchen das Ergebnis trotzdem; ein kurzer
  // eigener Kanal überträgt es ohne Zustand.
  if (typeof BroadcastChannel === "undefined") return;
  try {
    const channel = new BroadcastChannel(SIGN_OUT_CHANNEL_NAME);
    channel.postMessage(signOutResultMessage(
      input.userId, "signout-leader", input.operationId, input.sessionEnded, input.outcome, Date.now(), input.sessionId ?? null,
    ));
    window.setTimeout(() => { try { channel.close(); } catch { /* bereits zu. */ } }, 0);
  } catch { /* Kein Kanal verfügbar. */ }
}

/** Nur für Tests: Kanal zurücksetzen. */
export function resetSignOutChannel(): void {
  controller?.stop();
  controller = null;
}
