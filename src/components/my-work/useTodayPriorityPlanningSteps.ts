import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { STALE_TIME } from "@/lib/query-cache";
import {
  openPlanningSteps,
  type OpenPlanningStep,
  type PlanningStepPlanning,
} from "@/features/event-planning/todaySteps";

const PLANNING_STEP_SELECT = `
  id,
  title,
  user_id,
  confirmed_date,
  is_archived,
  is_completed,
  event_planning_checklist_items (id, title, is_completed, type, relative_due_days)
`;

type CollaborationRow = {
  event_planning_id: string;
  event_plannings?: PlanningStepPlanning | PlanningStepPlanning[] | null;
};

const first = <T,>(value: T | T[] | null | undefined): T | null => {
  if (!value) return null;
  return Array.isArray(value) ? value[0] ?? null : value;
};

/**
 * Offene Checklistenpunkte, für die die Person tatsächlich verantwortlich ist: Leitung der
 * Planung oder eine offene Unteraufgabe genau dieses Punktes. Allgemeines Bearbeitungsrecht
 * an einer Planung reicht nicht, sonst bekämen alle Mitwirkenden sämtliche offenen Punkte
 * empfohlen; sie sehen die Planung weiterhin, aber ohne persönliche Empfehlung. Offene
 * Unteraufgaben anderer Personen an einem Punkt zeigen zusätzlich, dass sie auf dessen
 * Erledigung warten.
 */
export function useTodayPriorityPlanningSteps(userId?: string, tenantId?: string) {
  const query = useQuery({
    queryKey: ["today-priority-planning-steps", userId, tenantId],
    enabled: !!userId && !!tenantId,
    staleTime: STALE_TIME.LIST_WITH_REALTIME,
    queryFn: async (): Promise<OpenPlanningStep[]> => {
      const [own, collaborations] = await Promise.all([
        supabase.from("event_plannings")
          .select(PLANNING_STEP_SELECT)
          .eq("tenant_id", tenantId!)
          .eq("user_id", userId!)
          .or("is_archived.is.null,is_archived.eq.false"),
        supabase.from("event_planning_collaborators")
          .select(`event_planning_id, can_edit, event_plannings!inner (${PLANNING_STEP_SELECT})`)
          .eq("user_id", userId!)
          .eq("can_edit", true)
          .eq("event_plannings.tenant_id", tenantId!),
      ]);
      if (own.error) throw own.error;
      if (collaborations.error) throw collaborations.error;

      const plannings: PlanningStepPlanning[] = [];
      for (const planning of (own.data ?? []) as unknown as PlanningStepPlanning[]) {
        if (!planning) continue;
        plannings.push(planning);
      }
      for (const row of (collaborations.data ?? []) as unknown as CollaborationRow[]) {
        const planning = first(row.event_plannings);
        if (!planning) continue;
        plannings.push(planning);
      }
      const itemIds = [...new Set(plannings.flatMap(planning =>
        (planning.event_planning_checklist_items ?? []).map(item => item.id)))];
      let responsibleItemIds = new Set<string>();
      let waitingItemIds = new Set<string>();
      if (itemIds.length > 0) {
        const [assigned, others] = await Promise.all([
          supabase.from("planning_item_subtasks")
            .select("planning_item_id")
            .eq("assigned_to", userId!)
            .eq("is_completed", false)
            .in("planning_item_id", itemIds),
          supabase.from("planning_item_subtasks")
            .select("planning_item_id")
            .not("assigned_to", "is", null)
            .neq("assigned_to", userId!)
            .eq("is_completed", false)
            .in("planning_item_id", itemIds),
        ]);
        if (assigned.error) throw assigned.error;
        if (others.error) throw others.error;
        responsibleItemIds = new Set((assigned.data ?? []).map(row => row.planning_item_id));
        waitingItemIds = new Set((others.data ?? []).map(row => row.planning_item_id));
      }
      return openPlanningSteps(plannings, userId!, responsibleItemIds, waitingItemIds);
    },
  });

  return {
    steps: query.data ?? [],
    isLoading: query.isLoading,
    error: query.error,
    refetch: () => { void query.refetch(); },
  };
}
