/**
 * Unterbrechungsarme Zustellung: entscheidet, ob eine eingehende Meldung als
 * Toast erscheint oder still in der Benachrichtigungszentrale bleibt.
 *
 * Die Meldung selbst wird immer gespeichert (Datenbank und Liste); diese Regeln
 * betreffen ausschließlich den Hinweis. Dringende Meldungen brechen jede Ruhe
 * durch, damit nichts Wichtiges verloren geht.
 */

export type ToastPriority = "low" | "medium" | "high" | "urgent";

export type ToastDeliveryReason =
  | "normal"
  | "scope-important"
  | "focus-mode"
  | "quiet-hours"
  | "app-hidden"
  | "inbox-open";

export interface ToastDeliveryPreferences {
  /** Alle Meldungen als Toast oder nur wichtige (hoch und dringend). */
  toastScope: "all" | "important";
  focusMode: boolean;
  quietHoursEnabled: boolean;
  /** "HH:MM", auch über Mitternacht (z. B. 22:00 bis 06:00). */
  quietHoursStart: string;
  quietHoursEnd: string;
}

export interface ToastDeliveryInput {
  priority: ToastPriority | null | undefined;
  preferences: ToastDeliveryPreferences;
  now?: Date;
  /** Fenster/Tab sichtbar; sonst unterbricht ein Toast niemanden. */
  appVisible?: boolean;
  /** Die Person liest gerade die Zentrale; der Eintrag ist dort schon sichtbar. */
  inboxVisible?: boolean;
}

export interface ToastDeliveryDecision {
  show: boolean;
  reason: ToastDeliveryReason;
}

export interface ToastSituation {
  appVisible: boolean;
  inboxVisible: boolean;
}

let openInboxSurfaces = 0;
let situation: ToastSituation = { appVisible: true, inboxVisible: false };

export const getToastSituation = (): ToastSituation => situation;

export const setToastAppVisible = (appVisible: boolean): void => {
  situation = { ...situation, appVisible };
};

/**
 * Meldet eine sichtbare Benachrichtigungszentrale an. Die zurückgegebene
 * Funktion meldet sie wieder ab; mehrere gleichzeitig offene Flächen (Glocke und
 * Seite) bleiben korrekt gezählt.
 */
export const registerInboxSurface = (): (() => void) => {
  openInboxSurfaces += 1;
  situation = { ...situation, inboxVisible: true };
  let active = true;

  return () => {
    if (!active) return;
    active = false;
    openInboxSurfaces = Math.max(0, openInboxSurfaces - 1);
    situation = { ...situation, inboxVisible: openInboxSurfaces > 0 };
  };
};

const minutesOfDay = (value: string): number | null => {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;

  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;

  return hours * 60 + minutes;
};

/**
 * Liegt der Zeitpunkt in der Ruhezeit? Bereiche über Mitternacht sind erlaubt;
 * gleiche Start- und Endzeit sowie ungültige Angaben gelten als „keine Ruhezeit“.
 */
export const isWithinQuietHours = (now: Date, start: string, end: string): boolean => {
  const from = minutesOfDay(start);
  const to = minutesOfDay(end);
  if (from === null || to === null || from === to) return false;

  const current = now.getHours() * 60 + now.getMinutes();
  return from < to ? current >= from && current < to : current >= from || current < to;
};

const isUrgent = (priority: ToastPriority | null | undefined): boolean => priority === "urgent";

/** Wichtige Meldungen: dringend und hohe Priorität. */
export const isImportantPriority = (priority: ToastPriority | null | undefined): boolean =>
  priority === "urgent" || priority === "high";

/**
 * Entscheidung in fester Reihenfolge:
 * 1. Dringendes erscheint immer.
 * 2. „Nur wichtige Meldungen“ lässt mittlere und niedrige Prioritäten still.
 * 3. Fokusmodus, Ruhezeit, unsichtbares Fenster und eine bereits offene
 *    Zentrale halten alles außer Dringendem zurück.
 */
export const resolveNotificationDelivery = ({
  priority,
  preferences,
  now = new Date(),
  appVisible = situation.appVisible,
  inboxVisible = situation.inboxVisible,
}: ToastDeliveryInput): ToastDeliveryDecision => {
  if (isUrgent(priority)) return { show: true, reason: "normal" };

  if (preferences.toastScope === "important" && !isImportantPriority(priority)) {
    return { show: false, reason: "scope-important" };
  }

  if (preferences.focusMode) return { show: false, reason: "focus-mode" };

  if (preferences.quietHoursEnabled && isWithinQuietHours(now, preferences.quietHoursStart, preferences.quietHoursEnd)) {
    return { show: false, reason: "quiet-hours" };
  }

  if (!appVisible) return { show: false, reason: "app-hidden" };

  // Liegt die Meldung ohnehin sichtbar in der Zentrale, braucht es keinen Toast.
  if (inboxVisible) return { show: false, reason: "inbox-open" };

  return { show: true, reason: "normal" };
};
