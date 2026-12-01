import type { ToastSeverity } from "./toastSeverity";
import {
  shouldPersistForPriority,
  type ToastPersistentFromPriority,
  type ToastPriority,
} from "./toastPreferences";

/**
 * Anzeigedauer einer Meldung: kurze Bestätigungen verschwinden schnell,
 * informationsreiche und wichtige Meldungen bleiben länger, dringende und
 * fortbestehende Probleme bleiben bis zum Schließen stehen.
 */

export interface ToastDurationPreferences {
  /** Grundeinstellung der Nutzerin bzw. des Nutzers in Millisekunden. */
  duration: number;
  /** Meldungen bleiben grundsätzlich stehen, bis sie geschlossen werden. */
  persist: boolean;
  /** Zusätzlich: ab dieser Priorität stehen lassen („off“ = automatisch schließen). */
  persistentFromPriority?: ToastPersistentFromPriority;
}

export const DEFAULT_TOAST_DURATION_PREFERENCES: ToastDurationPreferences = {
  duration: 5000,
  persist: false,
  persistentFromPriority: "off",
};

/** Grunddauer je Bedeutungsebene bei der Standardeinstellung (5 Sekunden). */
export const TOAST_BASE_DURATION_MS: Record<ToastSeverity, number> = {
  success: 3000,
  info: 5000,
  warning: 7000,
  error: 8000,
  urgent: 10000,
};

export const TOAST_DURATION_LIMITS = {
  min: 2500,
  max: 20000,
  /** Zuschlag je Textzeichen (Titel und Beschreibung). */
  msPerCharacter: 40,
  maxReadingBonus: 6000,
  /** Zuschlag, wenn der Toast eine Handlung anbietet. */
  actionBonus: 4000,
} as const;

/** Dauer für Meldungen, die stehen bleiben, bis sie geschlossen werden. */
export const PERSISTENT_TOAST_DURATION = Number.POSITIVE_INFINITY;

/** Radix kennt kein Infinity; 24 Stunden wirken innerhalb einer Sitzung dauerhaft. */
export const PERSISTENT_TOAST_MS = 24 * 60 * 60 * 1000;

let activePreferences: ToastDurationPreferences = DEFAULT_TOAST_DURATION_PREFERENCES;

/** Wird vom Toaster gesetzt, sobald die Anzeigeeinstellungen geladen sind. */
export const setToastDurationPreferences = (next: Partial<ToastDurationPreferences>): void => {
  activePreferences = {
    duration: Number.isFinite(next.duration) ? Math.max(1000, Number(next.duration)) : activePreferences.duration,
    persist: next.persist ?? activePreferences.persist,
    persistentFromPriority: next.persistentFromPriority ?? activePreferences.persistentFromPriority,
  };
};

export const getToastDurationPreferences = (): ToastDurationPreferences => activePreferences;

const textLength = (value: unknown): number => (typeof value === "string" ? value.trim().length : 0);

export interface ToastDurationInput {
  severity: ToastSeverity | null;
  message?: unknown;
  description?: unknown;
  hasAction?: boolean;
  /** Fortbestehendes Problem: bleibt bis zum Schließen sichtbar. */
  persistent?: boolean;
  /** Priorität der Meldung; steuert die Einstellung „ab Priorität stehen lassen“. */
  priority?: ToastPriority | null;
  preferences?: ToastDurationPreferences;
}

/**
 * Berechnet die Anzeigedauer aus Bedeutung, Textmenge und Handlung und passt sie
 * an die persönliche Grundeinstellung an (Faktor 0,6 bis 2,0).
 */
export const resolveToastDuration = ({
  severity,
  message,
  description,
  hasAction = false,
  persistent = false,
  priority = null,
  preferences = activePreferences,
}: ToastDurationInput): number => {
  if (persistent || preferences.persist) return PERSISTENT_TOAST_DURATION;
  if (shouldPersistForPriority(priority, preferences.persistentFromPriority)) {
    return PERSISTENT_TOAST_DURATION;
  }

  const base = severity ? TOAST_BASE_DURATION_MS[severity] : DEFAULT_TOAST_DURATION_PREFERENCES.duration;
  const characters = textLength(message) + textLength(description);
  const readingBonus = Math.min(
    TOAST_DURATION_LIMITS.maxReadingBonus,
    Math.ceil(characters * TOAST_DURATION_LIMITS.msPerCharacter),
  );

  const raw = base + readingBonus + (hasAction ? TOAST_DURATION_LIMITS.actionBonus : 0);

  const scale = Math.min(2, Math.max(0.6, preferences.duration / DEFAULT_TOAST_DURATION_PREFERENCES.duration));
  const scaled = Math.round(raw * scale);

  return Math.min(TOAST_DURATION_LIMITS.max, Math.max(TOAST_DURATION_LIMITS.min, scaled));
};
