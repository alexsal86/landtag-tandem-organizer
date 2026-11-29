/**
 * Identität einer Anmeldung: Supabase-Sitzung und Browser.
 *
 * Die Sitzungstabelle `user_sessions` führte bisher nur den User-Agent als
 * Gerätekennung. Zwei Rechner mit derselben Browser- und Systemversion haben
 * denselben User-Agent: Ihre Sitzungen wurden zu einer Zeile zusammengefasst,
 * und beim Abmelden löschte `.eq("device_info", navigator.userAgent)` auch die
 * Einträge des anderen Rechners.
 *
 * Deshalb ist die **Supabase-Sitzungskennung** (`session_id` im
 * Zugriffstoken, je Anmeldung eindeutig) der Schlüssel einer Zeile; sie
 * unterscheidet auch zwei Anmeldungen desselben Browsers. Der **Geräte-
 * Identifier** (`device_id`, zufällig je Browserprofil, bleibt beim Abmelden
 * erhalten) dient nur der Wiedererkennung dieses Browsers – etwa um beim
 * Anmelden nur die eigenen alten Zeilen auf „nicht aktuell“ zu setzen und beim
 * Abmelden ohne Sitzungskennung gezielt diesen Browser zu treffen.
 *
 * Hier stehen die reinen Regeln und der Zugriff auf die Gerätekennung; die
 * Datenbankaufrufe liegen in `useAuth`.
 */

/** Schlüssel der Gerätekennung im Browserprofil (kein Geheimnis). */
export const DEVICE_ID_KEY = "device_id";
/** Längengrenze für übernommene Kennungen aus fremden Quellen. */
export const SESSION_ID_MAX_LENGTH = 128;
const DEVICE_ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;

export type SessionIdentity = {
  userId: string;
  /** Supabase-Sitzungskennung; `null`, wenn das Token keine trägt. */
  sessionId: string | null;
  /** Kennung dieses Browsers; `null`, wenn der Speicher blockiert ist. */
  deviceId: string | null;
};

function base64UrlDecode(value: string): string {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

/**
 * Liest die Sitzungskennung aus dem Zugriffstoken (JWT-Claim `session_id`,
 * bei neueren Token zusätzlich `sid`). Alles Unbekannte ergibt `null`: Lieber
 * keine Zeile als eine falsch zugeordnete.
 */
export function sessionIdFromAccessToken(token: string | null | undefined): string | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length < 2 || !parts[1]) return null;
  try {
    const payload = JSON.parse(base64UrlDecode(parts[1])) as { session_id?: unknown; sid?: unknown };
    const claim = payload.session_id ?? payload.sid;
    if (typeof claim !== "string") return null;
    const trimmed = claim.trim();
    if (!trimmed || trimmed.length > SESSION_ID_MAX_LENGTH) return null;
    return trimmed;
  } catch {
    return null;
  }
}

function newDeviceId(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }
}

export type DeviceIdStorage = {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
};

function defaultStorage(): DeviceIdStorage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

/**
 * Liest die Gerätekennung dieses Browsers oder legt sie einmalig an. Sie
 * überlebt die Abmeldung (das Register führt sie als `keep`), damit derselbe
 * Browser wiedererkannt wird; sie enthält keine personenbezogenen Daten.
 */
export function readDeviceId(storage?: DeviceIdStorage | null): string | null {
  const target = storage === undefined ? defaultStorage() : storage;
  if (!target) return null;
  try {
    const existing = target.getItem(DEVICE_ID_KEY);
    if (existing && DEVICE_ID_PATTERN.test(existing)) return existing;
    const created = newDeviceId();
    target.setItem(DEVICE_ID_KEY, created);
    return created;
  } catch {
    return null;
  }
}

export type SessionTrackPlan = {
  track: boolean;
  reason: "track" | "no-user" | "no-session-id";
  /** Zeile für den Upsert; nur gesetzt, wenn `track` gilt. */
  row: { user_id: string; session_id: string; device_id: string | null; is_current: true } | null;
};

/**
 * Darf diese Anmeldung eine Sitzungszeile schreiben? Nur mit Benutzer **und**
 * Sitzungskennung. Ohne Sitzungskennung (altes Token) wird nichts angelegt:
 * Eine Zeile ohne sie ließe sich beim Abmelden nicht mehr gezielt treffen und
 * würde wieder über den User-Agent zusammengefasst.
 */
export function planSessionTracking(identity: SessionIdentity): SessionTrackPlan {
  if (!identity.userId) return { track: false, reason: "no-user", row: null };
  if (!identity.sessionId) return { track: false, reason: "no-session-id", row: null };
  return {
    track: true,
    reason: "track",
    row: {
      user_id: identity.userId,
      session_id: identity.sessionId,
      device_id: identity.deviceId,
      is_current: true,
    },
  };
}

export type SessionRemovalScope =
  | { by: "session"; sessionId: string }
  | { by: "device"; deviceId: string }
  | { by: "none" };

/**
 * Welche Zeile darf das Ende dieser Anmeldung löschen? Mit Sitzungskennung
 * genau diese eine Zeile – nie die eines anderen Rechners, auch nicht bei
 * gleichem User-Agent. Ohne Sitzungskennung bleibt nur dieser Browser
 * (`device_id`), und ohne beides wird nichts gelöscht.
 */
export function planSessionRemoval(identity: SessionIdentity): SessionRemovalScope {
  if (!identity.userId) return { by: "none" };
  if (identity.sessionId) return { by: "session", sessionId: identity.sessionId };
  if (identity.deviceId) return { by: "device", deviceId: identity.deviceId };
  return { by: "none" };
}

/**
 * Darf diese Zeile als „aktuell“ gelten? Nur die Zeile, deren Sitzung gerade
 * läuft. Eine neue Anmeldung setzt deshalb **nicht** alle Sitzungen des Kontos
 * auf `is_current = false` – andere Geräte bleiben angemeldet und aktuell.
 */
export function isCurrentSessionRow(
  row: { session_id?: string | null },
  identity: Pick<SessionIdentity, "sessionId">,
): boolean {
  if (!identity.sessionId) return false;
  return row.session_id === identity.sessionId;
}
