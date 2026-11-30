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
  event_planning_checklist_items (id, title, is_completed, type)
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
 * Offene Checklistenpunkte der eigenen und der bearbeitbaren Veranstaltungsplanungen.
 * Die Abfrage bleibt auf Leitung und Mitwirkung mit Bearbeitungsrecht beschränkt, weil
 * nur diese Personen die Punkte tatsächlich verantworten.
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

      const editablePlanningIds = new Set<string>();
      const plannings: PlanningStepPlanning[] = [];
      for (const planning of (own.data ?? []) as unknown as PlanningStepPlanning[]) {
        if (!planning) continue;
        editablePlanningIds.add(planning.id);
        plannings.push(planning);
      }
      for (const row of (collaborations.data ?? []) as unknown as CollaborationRow[]) {
        const planning = first(row.event_plannings);
        if (!planning) continue;
        editablePlanningIds.add(planning.id);
        plannings.push(planning);
      }
      return openPlanningSteps(plannings, editablePlanningIds, userId!);
    },
  });

  return {
    steps: query.data ?? [],
    isLoading: query.isLoading,
    error: query.error,
    refetch: () => { void query.refetch(); },
  };
}
