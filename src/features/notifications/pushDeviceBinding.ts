/**
 * Push-Zustellung an Gerät und Sitzung binden.
 *
 * Ein Web-Push-Abo und ein mobiler Token gehören nicht nur einem Konto, sondern
 * einem **Gerät**. Bisher blieben beide Zeilen beim Abmelden aktiv: Auf einem
 * gemeinsam genutzten Rechner konnte die nächste Person weiterhin Push-Meldungen
 * der abgemeldeten Person sehen, und ein Mobilgerät klingelte nach dem Abmelden
 * weiter.
 *
 * Deshalb gilt:
 *
 * - **Jede Registrierung trägt die Gerätekennung.** Sie kommt aus
 *   `readDeviceId()` (dieselbe zufällige Kennung wie in `user_sessions`), damit
 *   Abo, Sitzungszeile und Abmeldung dasselbe Gerät bezeichnen.
 * - **Abmelden deaktiviert die Ziele dieses Geräts** – nicht die des Kontos auf
 *   anderen Geräten. Offene Zustellzeilen dieses Geräts werden als übersprungen
 *   markiert, damit eine bereits eingestellte Meldung nicht nachgeliefert wird.
 * - **Angezeigte Meldungen verschwinden** mit dem Abo: Das Browser-Abo wird
 *   abgemeldet und die bereits gezeigten Benachrichtigungen geschlossen.
 * - **Erneutes Anmelden aktiviert die Zustellung wieder**, weil die Anmeldung
 *   dasselbe Gerät erneut bindet (`is_active: true`, gleiche `device_id`).
 *
 * Hier stehen die reinen Regeln und der Ablauf mit injizierten Abhängigkeiten,
 * damit der Selbsttest ihn ohne Browser und ohne Datenbank prüfen kann; die
 * Adapter (Supabase, Service Worker) liegen in `pushDeviceRelease.ts`.
 */

export type PushDeviceReleaseReason = "no-user" | "no-device" | "bound" | "aborted";

export type PushDeviceReleasePlan = {
  /** `true` nur mit Konto **und** Gerätekennung. */
  release: boolean;
  reason: PushDeviceReleaseReason;
};

/**
 * Ohne Konto gibt es nichts zu deaktivieren, ohne Gerätekennung wäre die
 * Deaktivierung nicht zuzuordnen – dann würde sie fremde Geräte treffen.
 */
export function planPushDeviceRelease(input: {
  userId: string | null;
  deviceId: string | null;
}): PushDeviceReleasePlan {
  if (!input.userId) return { release: false, reason: "no-user" };
  if (!input.deviceId || !input.deviceId.trim()) return { release: false, reason: "no-device" };
  return { release: true, reason: "bound" };
}

/** Zeile, wie sie in `push_subscriptions` liegt – gebunden an Gerät und Konto. */
export type PushSubscriptionRow = {
  user_id: string;
  device_id: string | null;
  endpoint: string;
  p256dh_key: string;
  auth_key: string;
  user_agent: string | null;
  is_active: true;
};

/** Basis64 (Standard, wie die Spalten es erwarten) aus den Schlüsselbytes. */
export function base64FromBytes(bytes: Uint8Array): string {
  let binary = "";
  for (let index = 0; index < bytes.length; index += 1) {
    binary += String.fromCharCode(bytes[index]);
  }
  return btoa(binary);
}

/**
 * Baut die Zeile für `push_subscriptions`. Fehlen die Schlüssel, gibt es keine
 * gültige Zeile (`null`) – dann darf auch nichts gespeichert werden.
 */
export function pushSubscriptionRow(input: {
  userId: string;
  deviceId: string | null;
  endpoint: string;
  p256dh: ArrayBuffer | Uint8Array | null;
  auth: ArrayBuffer | Uint8Array | null;
  userAgent: string | null;
}): PushSubscriptionRow | null {
  if (!input.userId || !input.endpoint) return null;
  const toBytes = (value: ArrayBuffer | Uint8Array): Uint8Array =>
    value instanceof Uint8Array ? value : new Uint8Array(value);
  if (!input.p256dh || !input.auth) return null;
  const p256dh = toBytes(input.p256dh);
  const auth = toBytes(input.auth);
  if (p256dh.length === 0 || auth.length === 0) return null;
  return {
    user_id: input.userId,
    // Bewusst auch `null`: Altzustände bleiben sichtbar, die Bindung entsteht
    // beim nächsten Speichern.
    device_id: input.deviceId?.trim() ? input.deviceId.trim() : null,
    endpoint: input.endpoint,
    p256dh_key: base64FromBytes(p256dh),
    auth_key: base64FromBytes(auth),
    user_agent: input.userAgent,
    is_active: true,
  };
}

/** Was die Datenbank beim Deaktivieren gezählt hat. */
export type PushTargetDeactivation = {
  subscriptions: number;
  tokens: number;
  deliveriesSkipped: number;
};

export type PushDeviceReleaseResult = {
  /** `false`, wenn es nichts zu tun gab (kein Konto oder keine Gerätekennung). */
  released: boolean;
  reason: PushDeviceReleaseReason;
  deactivated?: PushTargetDeactivation;
  /** Browser-Abo wurde abgemeldet (keine neuen Pushs an dieses Gerät). */
  unsubscribed: boolean;
  /** Anzahl geschlossener, bereits angezeigter Benachrichtigungen. */
  notificationsClosed: number;
  problems: string[];
  /** Eine neue Sitzung wurde aktiv; der Lauf hat vor dem nächsten Schritt gestoppt. */
  aborted?: boolean;
};

const reasonText = (error: unknown): string => (error instanceof Error ? error.message : String(error));

const normalizeCount = (value: unknown): number => {
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) && number > 0 ? Math.trunc(number) : 0;
};

/**
 * Führt die Freigabe in fester Reihenfolge aus:
 *
 * 1. Ziele des Geräts in der Datenbank deaktivieren (Abo, mobiler Token, offene
 *    Zustellzeilen),
 * 2. das Browser-Abo abmelden,
 * 3. bereits angezeigte Benachrichtigungen schließen.
 *
 * Jeder Schritt läuft auch dann weiter, wenn ein vorheriger scheitert – ein
 * fehlgeschlagener Datenbankaufruf darf das lokale Abmelden nicht verhindern.
 * Ein zweiter Lauf ist folgenlos: bereits deaktivierte Ziele zählen als 0, ein
 * fehlendes Abo als „nicht abgemeldet“.
 */
export async function runPushDeviceRelease(input: {
  userId: string | null;
  deviceId: string | null;
  deactivate: (deviceId: string) => Promise<PushTargetDeactivation>;
  unsubscribe?: () => Promise<boolean>;
  closeNotifications?: () => Promise<number>;
  /** Bricht vor dem nächsten Schritt ab, wenn die Sitzung nicht mehr passt. */
  shouldContinue?: () => boolean;
}): Promise<PushDeviceReleaseResult> {
  const plan = planPushDeviceRelease({ userId: input.userId, deviceId: input.deviceId });
  if (!plan.release) {
    return { released: false, reason: plan.reason, unsubscribed: false, notificationsClosed: 0, problems: [] };
  }
  const mayContinue = (): boolean => input.shouldContinue?.() ?? true;
  if (!mayContinue()) {
    return { released: false, reason: "aborted", unsubscribed: false, notificationsClosed: 0, problems: [], aborted: true };
  }

  const deviceId = input.deviceId as string;
  const problems: string[] = [];
  let deactivated: PushTargetDeactivation | undefined;
  try {
    const result = await input.deactivate(deviceId);
    deactivated = {
      subscriptions: normalizeCount(result?.subscriptions),
      tokens: normalizeCount(result?.tokens),
      deliveriesSkipped: normalizeCount(result?.deliveriesSkipped),
    };
  } catch (error) {
    problems.push(`Push-Ziele dieses Geräts konnten nicht deaktiviert werden: ${reasonText(error)}`);
  }

  if (!mayContinue()) {
    return { released: false, reason: "aborted", deactivated, unsubscribed: false, notificationsClosed: 0, problems, aborted: true };
  }

  let unsubscribed = false;
  if (input.unsubscribe) {
    try {
      unsubscribed = (await input.unsubscribe()) === true;
    } catch (error) {
      problems.push(`Browser-Push-Abo konnte nicht abgemeldet werden: ${reasonText(error)}`);
    }
  }

  if (!mayContinue()) {
    return { released: false, reason: "aborted", deactivated, unsubscribed, notificationsClosed: 0, problems, aborted: true };
  }

  let notificationsClosed = 0;
  if (input.closeNotifications) {
    try {
      notificationsClosed = normalizeCount(await input.closeNotifications());
    } catch (error) {
      problems.push(`Angezeigte Benachrichtigungen konnten nicht entfernt werden: ${reasonText(error)}`);
    }
  }

  return { released: true, reason: "bound", deactivated, unsubscribed, notificationsClosed, problems };
}

/** Kurzzeile für Log und Meldung; leer, wenn nichts zu berichten ist. */
export function describePushDeviceRelease(result: PushDeviceReleaseResult): string {
  if (!result.released) return "";
  const parts: string[] = [];
  if (result.deactivated) {
    const targets = result.deactivated.subscriptions + result.deactivated.tokens;
    if (targets > 0) parts.push(`${targets} Push-Ziel${targets === 1 ? "" : "e"} dieses Geräts deaktiviert`);
    if (result.deactivated.deliveriesSkipped > 0) {
      parts.push(`${result.deactivated.deliveriesSkipped} offene Zustellung${result.deactivated.deliveriesSkipped === 1 ? "" : "en"} übersprungen`);
    }
  }
  if (result.unsubscribed) parts.push("Browser-Abo abgemeldet");
  if (result.notificationsClosed > 0) {
    parts.push(`${result.notificationsClosed} angezeigte Benachrichtigung${result.notificationsClosed === 1 ? "" : "en"} entfernt`);
  }
  return parts.join(", ");
}
