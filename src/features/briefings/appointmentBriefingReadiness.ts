// Terminübersicht im Tagesbriefing: Der Ausfüllstand kommt aus der
// Terminvorbereitung, nicht aus einem manuellen Häkchen. Fehlende Angaben
// werden in der Reihenfolge angezeigt, in der sie die Zuarbeit blockieren.

export type BriefingDepth = "compact" | "full";

export interface BriefingReadinessAppointment {
  id: string;
  title: string;
  start_time: string;
  location?: string | null;
  contact_id?: string | null;
  dashboard_contact_id?: string | null;
  /** Bereits aufgelöste verknüpfte Kontakte; verhindert falsche "Ansprechperson fehlt"-Hinweise. */
  has_contact?: boolean;
  briefing_status?: string | null;
  briefing_depth?: string | null;
  briefing_assignee_id?: string | null;
  briefing_due_at?: string | null;
}

export interface BriefingReadinessPreparation {
  id: string;
  preparation_data?: unknown;
  status?: string | null;
}

export type BriefingReadinessState = "filled" | "draft" | "open" | "none";

export interface BriefingReadiness {
  depth: BriefingDepth;
  state: BriefingReadinessState;
  filled: boolean;
  hasPreparation: boolean;
  missing: string[];
}

export const briefingMissingLabels = {
  undecided: "Briefing nicht beauftragt",
  unassigned: "Nicht zugewiesen",
  due: "Briefing-Frist fehlt",
  briefing: "Briefing fehlt",
  empty: "Briefing noch nicht ausgefüllt",
  location: "Ort fehlt",
  contact: "Ansprechperson fehlt",
} as const;

/** Echte Inhalte zählen; leere Entwürfe und reine Metadaten nicht. */
export function hasPreparationContent(value: unknown): boolean {
  if (typeof value === "string") return value.trim().length > 0;
  if (Array.isArray(value)) return value.some(hasPreparationContent);
  if (value && typeof value === "object") {
    return Object.entries(value as Record<string, unknown>)
      .filter(([key]) => !key.startsWith("__"))
      .some(([, entry]) => hasPreparationContent(entry));
  }
  return false;
}

export function appointmentBriefingReadiness(
  appointment: BriefingReadinessAppointment,
  preparation: BriefingReadinessPreparation | null | undefined,
): BriefingReadiness {
  const status = appointment.briefing_status ?? "undecided";
  const hasPreparation = !!preparation;
  const filled = hasPreparation && hasPreparationContent(preparation.preparation_data);
  const state: BriefingReadinessState = status === "none"
    ? "none"
    : filled ? "filled" : hasPreparation ? "draft" : "open";
  const missing: string[] = [];

  if (status === "undecided") missing.push(briefingMissingLabels.undecided);
  if (status === "assigned") {
    if (!appointment.briefing_assignee_id) missing.push(briefingMissingLabels.unassigned);
    if (!appointment.briefing_due_at) missing.push(briefingMissingLabels.due);
  }
  if (status !== "none" && !filled) {
    if (hasPreparation) missing.push(briefingMissingLabels.empty);
    else if (status !== "undecided") missing.push(briefingMissingLabels.briefing);
  }
  if (!appointment.location?.trim()) missing.push(briefingMissingLabels.location);
  const hasContact = appointment.has_contact
    ?? Boolean(appointment.contact_id || appointment.dashboard_contact_id);
  if (!hasContact) missing.push(briefingMissingLabels.contact);

  return {
    depth: appointment.briefing_depth === "full" ? "full" : "compact",
    state,
    filled,
    hasPreparation,
    missing,
  };
}

export interface BriefingReadinessSummary {
  appointments: number;
  open: number;
  filled: number;
  notRequested: number;
  missingDetails: number;
}

/** Zählt offene Briefings und die fehlenden Terminangaben für die Kopfzeile. */
export function summarizeBriefingReadiness(items: BriefingReadiness[]): BriefingReadinessSummary {
  return {
    appointments: items.length,
    open: items.filter(item => item.state === "open" || item.state === "draft").length,
    filled: items.filter(item => item.state === "filled").length,
    notRequested: items.filter(item => item.state === "none").length,
    missingDetails: items.reduce((total, item) => total + item.missing.filter(label =>
      label === briefingMissingLabels.location || label === briefingMissingLabels.contact).length, 0),
  };
}

/** Offene Briefings zuerst, dann viele fehlende Angaben, danach chronologisch. */
const stateRank: Record<BriefingReadinessState, number> = { open: 0, draft: 1, filled: 2, none: 3 };

export function sortByBriefingNeed<T extends { readiness: BriefingReadiness; start_time: string }>(rows: T[]): T[] {
  return [...rows].sort((a, b) =>
    stateRank[a.readiness.state] - stateRank[b.readiness.state]
    || b.readiness.missing.length - a.readiness.missing.length
    || Date.parse(a.start_time) - Date.parse(b.start_time));
}
