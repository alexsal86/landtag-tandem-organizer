/**
 * Einmalige Anzeige je fachlicher Meldung.
 *
 * Dieselbe Meldung kann auf mehreren Wegen eintreffen: in mehreren offenen
 * Tabs gleichzeitig, als Push und als erneut zugestelltes Realtime-Ereignis
 * nach einer wiederhergestellten Verbindung. Ein kurzer, geteilter Anspruch
 * (localStorage, pro Büro und Nutzer) entscheidet, welcher Tab den Hinweis
 * zeigt; alle anderen aktualisieren nur die Zentrale.
 */

/** Wie lange ein Anspruch gilt, bevor dieselbe Meldung erneut erscheinen darf. */
export const TOAST_CLAIM_TTL_MS = 20_000;

/** Nach dieser Zeit ist eine verspätet zugestellte Meldung keine Neuigkeit mehr. */
export const TOAST_MAX_AGE_MS = 5 * 60_000;

export interface ToastClaimStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface ToastClaimInput {
  storage: ToastClaimStorage;
  /** Nutzer und Büro; trennt Ansprüche verschiedener Konten. */
  scope: string;
  notificationId: string;
  now?: number;
  ttlMs?: number;
}

type ClaimMap = Record<string, number>;

export const toastClaimStorageKey = (scope: string): string => `toast-claims:${scope}`;

const readClaims = (storage: ToastClaimStorage, key: string): ClaimMap => {
  try {
    const raw = storage.getItem(key);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return parsed as ClaimMap;
  } catch {
    return {};
  }
};

const writeClaims = (storage: ToastClaimStorage, key: string, claims: ClaimMap): void => {
  try {
    storage.setItem(key, JSON.stringify(claims));
  } catch {
    // Speicher voll oder gesperrt: lieber anzeigen als die Meldung verlieren.
  }
};

/**
 * Prüft und setzt den Anspruch in einem Schritt. Nur der erste Aufruf innerhalb
 * der Gültigkeit erhält `true`; abgelaufene Ansprüche werden dabei aufgeräumt.
 * Ohne funktionierenden Speicher bleibt die Anzeige erlaubt.
 */
export const claimNotificationDisplay = ({
  storage,
  scope,
  notificationId,
  now = Date.now(),
  ttlMs = TOAST_CLAIM_TTL_MS,
}: ToastClaimInput): boolean => {
  const key = toastClaimStorageKey(scope);
  const claims = readClaims(storage, key);

  const active: ClaimMap = {};
  for (const [id, claimedAt] of Object.entries(claims)) {
    if (typeof claimedAt === "number" && Number.isFinite(claimedAt) && now - claimedAt < ttlMs && claimedAt <= now) {
      active[id] = claimedAt;
    }
  }

  const alreadyClaimed = Object.prototype.hasOwnProperty.call(active, notificationId);
  if (!alreadyClaimed) active[notificationId] = now;
  writeClaims(storage, key, active);

  return !alreadyClaimed;
};

/**
 * Wie `claimNotificationDisplay`, aber pro Nutzer/Büro serialisiert, damit zwei
 * Tabs nicht gleichzeitig denselben Anspruch erhalten.
 */
export const claimNotificationToastDisplay = async (input: ToastClaimInput): Promise<boolean> => {
  const locks = typeof navigator !== "undefined" ? navigator.locks : undefined;
  if (!locks?.request) return claimNotificationDisplay(input);

  try {
    return await locks.request(`toast-claims:${input.scope}`, () => claimNotificationDisplay(input));
  } catch {
    return claimNotificationDisplay(input);
  }
};

export interface ToastFreshnessInput {
  isRead: boolean;
  createdAt: string;
  now?: number;
  maxAgeMs?: number;
}

/**
 * Nur ungelesene, frische Meldungen erhalten einen Hinweis. Nach einem
 * Verbindungsabbruch nachgelieferte oder inzwischen gelesene Meldungen bleiben
 * in der Zentrale, statt als veralteter Toast aufzupoppen.
 */
export const shouldOfferToast = ({
  isRead,
  createdAt,
  now = Date.now(),
  maxAgeMs = TOAST_MAX_AGE_MS,
}: ToastFreshnessInput): boolean => {
  if (isRead) return false;
  const created = Date.parse(createdAt);
  if (!Number.isFinite(created)) return true;
  return now - created <= maxAgeMs;
};
