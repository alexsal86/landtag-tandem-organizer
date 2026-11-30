/** Checklistenpunkt, reduziert auf die Angaben, die „Heute zuerst“ braucht. */
export interface PlanningStepItem {
  id: string;
  title: string;
  is_completed?: boolean | null;
  /** `phase_start` markiert nur einen Abschnitt und ist keine Handlung. */
  type?: string | null;
  /** Fachlich geplante Vorlaufzeit: negativ = Tage vor dem Veranstaltungstermin. */
  relative_due_days?: number | null;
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
  /** Vorlaufzeit des Punktes in Tagen vor dem Termin; null ohne fachlichen Bezug. */
  relativeDueDays?: number | null;
  /** Andere Personen haben offene Unteraufgaben genau dieses Punktes und warten darauf. */
  othersWaiting?: boolean;
}

/**
 * Tatsächliche Verantwortung für einen Checklistenpunkt: Leitung der Planung oder eine
 * offene, dieser Person zugewiesene Unteraufgabe des Punktes. Allgemeines Bearbeitungsrecht
 * an der Planung allein begründet keine Verantwortung für jeden offenen Punkt.
 */
export function isResponsiblePlanningItem(
  planning: { user_id?: string | null } | null | undefined,
  itemId: string | null | undefined,
  userId: string,
  responsibleItemIds: ReadonlySet<string>,
): boolean {
  if (!planning || !itemId) return false;
  return planning.user_id === userId || responsibleItemIds.has(itemId);
}

/**
 * Offene Checklistenpunkte der aktiven Planungen, für die diese Person tatsächlich
 * verantwortlich ist: Leitung der Planung oder eine offene Unteraufgabe genau dieses
 * Punktes bei dieser Person (`responsibleItemIds`). Allgemeines Bearbeitungsrecht an einer
 * Planung reicht nicht, damit nicht alle Mitwirkenden sämtliche offenen Punkte empfohlen
 * bekommen. Erledigte Einträge, Abschnittsmarker und inaktive Planungen bleiben draußen.
 * Doppelte Planungen (Leitung und Mitwirkung zugleich) ergeben genau einen Eintrag je
 * Checklistenpunkt.
 */
export function openPlanningSteps(
  plannings: PlanningStepPlanning[],
  userId: string,
  responsibleItemIds: ReadonlySet<string> = new Set(),
  /** Punkte, auf die andere Personen mit offenen Unteraufgaben warten. */
  othersWaitingItemIds: ReadonlySet<string> = new Set(),
): OpenPlanningStep[] {
  const steps = new Map<string, OpenPlanningStep>();
  for (const planning of plannings) {
    if (planning.is_archived || planning.is_completed) continue;
    for (const item of planning.event_planning_checklist_items ?? []) {
      if (item.is_completed || item.type === "phase_start") continue;
      if (!isResponsiblePlanningItem(planning, item.id, userId, responsibleItemIds)) continue;
      const title = item.title?.trim();
      if (!title) continue;
      steps.set(item.id, {
        id: item.id,
        planningId: planning.id,
        planningTitle: planning.title.trim(),
        title,
        eventDate: planning.confirmed_date ?? null,
        relativeDueDays: typeof item.relative_due_days === "number" ? item.relative_due_days : null,
        othersWaiting: othersWaitingItemIds.has(item.id),
      });
    }
  }
  return [...steps.values()];
}
