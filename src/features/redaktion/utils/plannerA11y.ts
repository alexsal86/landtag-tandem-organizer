/**
 * Bedienregeln für den Redaktionskalender ohne Hover.
 *
 * Touchgeräte kennen keinen Hover und Tastaturen keine Maus: Anlegen-Ziele sind
 * deshalb immer sichtbar, groß genug für den Finger und auch ohne Zeigegerät
 * über normale Buttons erreichbar. Karten im Kalender öffnen sich zusätzlich
 * mit Enter oder Leertaste.
 */

/** Mindesthöhe der Anlege-Ziele in Pixeln; deutlich größer als ein Mausziel. */
export const PLANNER_CREATE_TARGET_MIN_PX = 44;

/** Notizfarben im Anlegen-Dialog bleiben mit dem Finger treffbar. */
export const PLANNER_NOTE_COLOR_TARGET_PX = 32;

export interface PlannerCreateTarget {
  label: string;
  ariaLabel: string;
  /** Anlege-Ziele erscheinen nie erst beim Überfahren mit der Maus. */
  hiddenUntilHover: boolean;
  minTargetPx: number;
}

export const PLANNER_CREATE_TARGETS = {
  post: {
    label: "Post",
    ariaLabel: "Beitrag an diesem Tag anlegen",
    hiddenUntilHover: false,
    minTargetPx: PLANNER_CREATE_TARGET_MIN_PX,
  },
  note: {
    label: "Notiz",
    ariaLabel: "Notiz an diesem Tag anlegen",
    hiddenUntilHover: false,
    minTargetPx: PLANNER_CREATE_TARGET_MIN_PX,
  },
} as const satisfies Record<"post" | "note", PlannerCreateTarget>;

export type PlannerCreateActionKind = keyof typeof PLANNER_CREATE_TARGETS;

/** Enter und Leertaste lösen dieselbe Aktion aus wie ein Klick. */
export function isPlannerCardActivationKey(key: string): boolean {
  return key === "Enter" || key === " " || key === "Spacebar";
}
