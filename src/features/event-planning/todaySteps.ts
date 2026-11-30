import { isPersonalEventDeadline } from "@/utils/deadlineFormatting";

/** Checklistenpunkt, reduziert auf die Angaben, die „Heute zuerst“ braucht. */
export interface PlanningStepItem {
  id: string;
  title: string;
  is_completed?: boolean | null;
  /** `phase_start` markiert nur einen Abschnitt und ist keine Handlung. */
  type?: string | null;
}

export interface PlanningStepPlanning {
  id: string;
  title: string;
  user_id: string;
  confirmed_date?: string | null;
  is_archived?: boolean | null;
  is_completed?: boolean | null;
  event_planning_checklist_items?: PlanningStepItem[] | null;
}

export interface OpenPlanningStep {
  id: string;
  planningId: string;
  planningTitle: string;
  title: string;
  /** Bestätigter Veranstaltungstermin als Bezug; null, solange keiner feststeht. */
  eventDate: string | null;
}

/**
 * Offene Checklistenpunkte der aktiven Planungen, für die diese Person verantwortlich ist:
 * Leitung der Planung oder Mitwirkung mit Bearbeitungsrecht – dieselbe Regel wie bei den
 * Veranstaltungsfristen. Punkte anderer Zuständigkeiten, erledigte Einträge, Abschnittsmarker
 * und archivierte oder abgeschlossene Planungen bleiben draußen. Doppelte Planungen
 * (Leitung und Mitwirkung zugleich) ergeben genau einen Eintrag je Checklistenpunkt.
 */
export function openPlanningSteps(
  plannings: PlanningStepPlanning[],
  editablePlanningIds: ReadonlySet<string>,
  userId: string,
): OpenPlanningStep[] {
  const steps = new Map<string, OpenPlanningStep>();
  for (const planning of plannings) {
    if (planning.is_archived || planning.is_completed) continue;
    if (!isPersonalEventDeadline(planning, editablePlanningIds, userId)) continue;
    for (const item of planning.event_planning_checklist_items ?? []) {
      if (item.is_completed || item.type === "phase_start") continue;
      const title = item.title?.trim();
      if (!title) continue;
      steps.set(item.id, {
        id: item.id,
        planningId: planning.id,
        planningTitle: planning.title.trim(),
        title,
        eventDate: planning.confirmed_date ?? null,
      });
    }
  }
  return [...steps.values()];
}
