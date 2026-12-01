/**
 * Persönliche Toast-Regeln je Fachbereich und Priorität.
 *
 * Die Einstellungen sind bewusst reine Daten: Diese Funktionen werden von der
 * Zustellung, der Dauerberechnung, dem Ton und dem Selbsttest gemeinsam genutzt.
 * Dringende Meldungen lassen sich nicht abschalten – sie brechen jede Regel,
 * damit nichts Wichtiges verloren geht.
 */

export type ToastPriority = "low" | "medium" | "high" | "urgent";

/** Ab welcher Priorität ein Hinweis stehen bleibt, bis er geschlossen wird. */
export type ToastPersistentFromPriority = "off" | "high" | "urgent";

export const TOAST_PRIORITIES: readonly ToastPriority[] = ["low", "medium", "high", "urgent"];

/** Wichtige Meldungen: dringend und hohe Priorität. */
export const isImportantPriority = (priority: ToastPriority | null | undefined): boolean =>
  priority === "urgent" || priority === "high";

export const TOAST_PRIORITY_LABELS: Record<ToastPriority, string> = {
  low: "Niedrig",
  medium: "Mittel",
  high: "Hoch",
  urgent: "Dringend",
};

export interface ToastCategoryRulePreferences {
  /** Kategorien, deren Meldungen nur in der Zentrale erscheinen. */
  disabledToastCategories?: readonly string[];
  /** Prioritäten ohne Toast; „dringend“ bleibt immer aktiv. */
  disabledToastPriorities?: readonly ToastPriority[];
}

/** Ist für diesen Fachbereich ein Toast erlaubt? */
export const isCategoryToastEnabled = (
  preferences: ToastCategoryRulePreferences,
  category: string | null | undefined,
): boolean => {
  if (!category) return true;
  return !(preferences.disabledToastCategories ?? []).includes(category);
};

/** Ist für diese Priorität ein Toast erlaubt? Dringendes immer. */
export const isPriorityToastEnabled = (
  preferences: ToastCategoryRulePreferences,
  priority: ToastPriority | null | undefined,
): boolean => {
  if (!priority) return true;
  if (priority === "urgent") return true;
  return !(preferences.disabledToastPriorities ?? []).includes(priority);
};

/** Ton der Kategorie, sonst der persönliche Standardton. */
export const resolveCategorySound = <TSound extends string>(
  preferences: { categorySounds?: Record<string, TSound>; soundName: TSound },
  category: string | null | undefined,
): TSound => {
  if (!category) return preferences.soundName;
  return preferences.categorySounds?.[category] ?? preferences.soundName;
};

/**
 * Bleibt der Hinweis stehen? „high“ umfasst hohe und dringende Meldungen,
 * „urgent“ nur dringende; „off“ schließt weiterhin automatisch.
 */
export const shouldPersistForPriority = (
  priority: ToastPriority | null | undefined,
  persistentFromPriority: ToastPersistentFromPriority = "off",
): boolean => {
  if (!priority || persistentFromPriority === "off") return false;
  if (persistentFromPriority === "urgent") return priority === "urgent";
  return priority === "urgent" || priority === "high";
};
