// Reine Regeln für mandantenbezogene Terminvorlagen.
//
// Eine Vorlage speichert nur die Angaben, die sie setzt. Übernommen wird ein
// Patch, den der Editor in den Entwurf schreibt – die Werte bleiben bis zum
// Speichern der Ansicht änderbar, und nicht gesetzte Felder werden nicht
// überschrieben.
import {
  dressCodeOptions, focusModes, maxDashboardKeyPointLength, normalizeDressCode,
  type FocusMode,
} from "./dashboardFocus";

export interface FocusTemplateRow {
  id: string;
  name: string;
  dashboard_contribution: string | null;
  dashboard_contribution_minutes: number | null;
  dashboard_dress_code: string | null;
  dashboard_focus: string | null;
  departure_buffer_minutes: number | null;
}

/** Werte, die eine Vorlage in den Editor übernimmt (nur gesetzte Felder). */
export interface FocusTemplateValues {
  dashboard_contribution?: string | null;
  dashboard_contribution_minutes?: number | null;
  dashboard_dress_code?: typeof dressCodeOptions[number] | null;
  dashboard_focus?: FocusMode | null;
  departure_buffer_minutes?: number | null;
}

/** Die Eingaben, aus denen eine Vorlage gespeichert werden kann. */
export interface FocusTemplateSource {
  dashboard_contribution?: unknown;
  dashboard_contribution_minutes?: unknown;
  dashboard_dress_code?: unknown;
  dashboard_focus?: unknown;
  departure_buffer_minutes?: unknown;
}

export const focusTemplateNameMaxLength = 80;

export function focusTemplateNameError(name: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return "Name ist erforderlich.";
  if (trimmed.length > focusTemplateNameMaxLength) {
    return `Name darf höchstens ${focusTemplateNameMaxLength} Zeichen haben.`;
  }
  return null;
}

/**
 * Ein Name je Mandant, unabhängig von Groß-/Kleinschreibung. Beim Bearbeiten
 * bleibt die eigene Vorlage ausgenommen, damit reine Werteänderungen den Namen
 * nicht mit sich selbst kollidieren lassen.
 */
export function focusTemplateNameConflict(
  name: string,
  templates: ReadonlyArray<Pick<FocusTemplateRow, "id" | "name">>,
  ignoreId?: string,
): string | null {
  const normalized = name.trim().toLocaleLowerCase("de");
  if (!normalized) return null;
  return templates.some(template => template.id !== ignoreId
    && template.name.trim().toLocaleLowerCase("de") === normalized)
    ? "Eine Vorlage mit diesem Namen existiert bereits." : null;
}

function contributionMinutes(value: unknown): number | null {
  const minutes = typeof value === "number" ? value
    : typeof value === "string" && value.trim() ? Number(value) : Number.NaN;
  return Number.isInteger(minutes) && minutes >= 1 && minutes <= 1440 ? minutes : null;
}

function bufferMinutes(value: unknown): number | null {
  const minutes = typeof value === "number" ? value
    : typeof value === "string" && value.trim() ? Number(value) : Number.NaN;
  return Number.isInteger(minutes) && minutes >= 0 && minutes <= 60 ? minutes : null;
}

function focusMode(value: unknown): FocusMode | null {
  return typeof value === "string" && value !== "auto"
    && (focusModes as readonly string[]).includes(value) ? value as FocusMode : null;
}

/**
 * Vorlagenwerte aus Editor-Eingaben. Leere oder ungültige Angaben werden nicht
 * gespeichert; Redezeit nur zusammen mit einem Beitrag.
 */
export function focusTemplateValues(source: FocusTemplateSource): FocusTemplateValues {
  const contribution = typeof source.dashboard_contribution === "string"
    ? source.dashboard_contribution.trim().slice(0, 200) : "";
  const values: FocusTemplateValues = {};
  if (contribution) {
    values.dashboard_contribution = contribution;
    const minutes = contributionMinutes(source.dashboard_contribution_minutes);
    if (minutes) values.dashboard_contribution_minutes = minutes;
  }
  // Nur kanonische Kalenderwerte: Der gemeinsame Editor kennt keine Freitext-Dresscodes.
  const dressCode = dressCodeOptions.find(option => option === normalizeDressCode(source.dashboard_dress_code));
  if (dressCode) values.dashboard_dress_code = dressCode;
  const mode = focusMode(source.dashboard_focus);
  if (mode) values.dashboard_focus = mode;
  const buffer = bufferMinutes(source.departure_buffer_minutes);
  if (buffer != null) values.departure_buffer_minutes = buffer;
  return values;
}

/** Übernehmbarer Patch einer gespeicherten Vorlage; `null`-Spalten werden ignoriert. */
export function focusTemplatePatch(template: FocusTemplateRow): FocusTemplateValues {
  return focusTemplateValues({
    dashboard_contribution: template.dashboard_contribution,
    dashboard_contribution_minutes: template.dashboard_contribution_minutes,
    dashboard_dress_code: template.dashboard_dress_code,
    dashboard_focus: template.dashboard_focus,
    departure_buffer_minutes: template.departure_buffer_minutes,
  });
}

export function hasFocusTemplateValues(values: FocusTemplateValues): boolean {
  return Object.keys(values).length > 0;
}

/**
 * Vollständige Spalten für ein Update: Anders als beim Anlegen müssen nicht
 * gesetzte Felder ausdrücklich null werden, damit Bearbeiten Werte auch leeren
 * kann. Die Werte selbst kommen ausschließlich aus focusTemplateValues.
 */
export function focusTemplateStoredValues(values: FocusTemplateValues) {
  return {
    dashboard_contribution: values.dashboard_contribution ?? null,
    dashboard_contribution_minutes: values.dashboard_contribution_minutes ?? null,
    dashboard_dress_code: values.dashboard_dress_code ?? null,
    dashboard_focus: values.dashboard_focus ?? null,
    departure_buffer_minutes: values.departure_buffer_minutes ?? null,
  };
}

/** Anzeigename des übernommenen Umfangs, z. B. „Beitrag · Dresscode“. */
export function focusTemplateSummary(values: FocusTemplateValues): string {
  const parts: string[] = [];
  if (values.dashboard_contribution) parts.push("Beitrag");
  if (values.dashboard_dress_code) parts.push("Dresscode");
  if (values.dashboard_focus) parts.push("Darstellung");
  if (values.departure_buffer_minutes != null) parts.push("Puffer");
  return parts.join(" · ") || "keine Angaben";
}
