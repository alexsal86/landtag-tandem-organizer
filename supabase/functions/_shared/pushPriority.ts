/**
 * Interne Meldungsprioritäten in die Werte der Push-Kanäle übersetzen.
 *
 * `notifications.priority` kennt `low`, `medium`, `high` und `urgent`. Keiner
 * dieser Werte ist ein gültiger Kanalwert:
 *
 * - Expo akzeptiert nur `default` (Alias `normal`) und `high`; `medium` oder
 *   `urgent` lehnt der Dienst als ungültiges Feld ab.
 * - Web Push (RFC 8030) kennt nur `very-low`, `low`, `normal` und `high`.
 *   Unverändert durchgereicht bleibt die Dringlichkeit deshalb auf dem
 *   Standard `normal` stehen.
 *
 * Unbekannte, leere oder fehlende Angaben werden bewusst auf `medium`
 * abgebildet statt durchgereicht: Eine Meldung darf nicht daran scheitern, dass
 * ein Aufrufer einen Wert erfindet.
 */

export type PushPriority = "low" | "medium" | "high" | "urgent";

/** Expo: nur `high` hebt eine Meldung aus der regulären Zustellung heraus. */
export type ExpoPriority = "default" | "high";

export type WebPushUrgency = "very-low" | "low" | "normal" | "high";

const INTERNAL_PRIORITIES: readonly string[] = ["low", "medium", "high", "urgent"];

/** Interner Wert; alles Unbekannte gilt als `medium` (Datenbank-Standard). */
export function toPushPriority(value: unknown): PushPriority {
  const normalized = typeof value === "string" ? value.trim().toLowerCase() : "";
  return INTERNAL_PRIORITIES.includes(normalized) ? (normalized as PushPriority) : "medium";
}

/** Expo-Priorität: `urgent`/`high` → `high`, alles andere → `default`. */
export function toExpoPriority(value: unknown): ExpoPriority {
  const priority = toPushPriority(value);
  return priority === "urgent" || priority === "high" ? "high" : "default";
}

/** Web-Push-Urgency: `urgent`/`high` → `high`, `low` → `low`, sonst `normal`. */
export function toWebPushUrgency(value: unknown): WebPushUrgency {
  switch (toPushPriority(value)) {
    case "urgent":
    case "high":
      return "high";
    case "low":
      return "low";
    default:
      return "normal";
  }
}
