/**
 * Farben der verknüpften Workflows (Aufgabe, Notiz, Vorgang, Entscheidung).
 * Die Auswahl liegt plattformweit in `app_settings` und wird von der
 * Tageszettel-Quellvorschau und der Superadmin-Seite gemeinsam genutzt.
 */
export const WORKFLOW_TYPES = ["task", "note", "case", "decision"] as const;
export type WorkflowType = typeof WORKFLOW_TYPES[number];

export const WORKFLOW_TYPE_LABELS: Record<WorkflowType, string> = {
  task: "Aufgabe",
  note: "Notiz",
  case: "Vorgang",
  decision: "Entscheidung",
};

/** Nur diese Palette-Token sind erlaubt; die Chip-Styles liegen in index.css. */
export const WORKFLOW_COLORS = ["blue", "purple", "teal", "green", "amber", "orange", "red", "rose", "yellow", "lime", "gray"] as const;
export type WorkflowColor = typeof WORKFLOW_COLORS[number];

export const WORKFLOW_COLOR_LABELS: Record<WorkflowColor, string> = {
  blue: "Blau",
  purple: "Violett",
  teal: "Petrol",
  green: "Grün",
  amber: "Bernstein",
  orange: "Orange",
  red: "Rot",
  rose: "Rosé",
  yellow: "Gelb",
  lime: "Limette",
  gray: "Grau",
};

export const WORKFLOW_COLORS_SETTING_KEY = "workflow_colors";

export const DEFAULT_WORKFLOW_COLORS: Record<WorkflowType, WorkflowColor> = {
  task: "blue",
  note: "amber",
  case: "teal",
  decision: "purple",
};

export function isWorkflowColor(value: unknown): value is WorkflowColor {
  return typeof value === "string" && (WORKFLOW_COLORS as readonly string[]).includes(value);
}

/** Liest die gespeicherte Auswahl und füllt fehlende oder ungültige Typen mit dem Standard. */
export function parseWorkflowColors(value: string | null | undefined): Record<WorkflowType, WorkflowColor> {
  const colors = { ...DEFAULT_WORKFLOW_COLORS };
  if (!value) return colors;
  try {
    const parsed = JSON.parse(value) as Record<string, unknown> | null;
    for (const type of WORKFLOW_TYPES) {
      if (isWorkflowColor(parsed?.[type])) colors[type] = parsed[type] as WorkflowColor;
    }
  } catch {
    // Eine beschädigte Einstellung fällt auf die Standardfarben zurück.
  }
  return colors;
}
