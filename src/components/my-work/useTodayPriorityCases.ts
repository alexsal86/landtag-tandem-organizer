import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { STALE_TIME } from "@/lib/query-cache";
import type { TodayPriorityCase } from "./todayPriorities";

/**
 * Offene Vorgänge mit persönlicher Zuständigkeit – am Zug oder wartend auf eine
 * Antwort von außen. Die fachliche Prüfung übernehmen `isPersonalCaseAction` und
 * `isWaitingCaseFollowUp` in `buildTodayPriorities`; wartende Vorgänge werden mit
 * erreichtem Nachfass-Termin oder nach der üblichen Antwortzeit empfohlen. Dafür
 * wird `ball_since` als Beginn der aktuellen Zuständigkeit mitgeladen; es wechselt
 * nur mit der Zuständigkeit, nie bei einer bloßen Sachbearbeitung.
 */
export function useTodayPriorityCases(userId?: string, tenantId?: string) {
  const query = useQuery({
    queryKey: ["today-priority-cases", userId, tenantId],
    enabled: !!userId && !!tenantId,
    staleTime: STALE_TIME.LIST_WITH_REALTIME,
    queryFn: async (): Promise<TodayPriorityCase[]> => {
      const { data, error } = await supabase.from("case_items")
        .select("id, subject, status, ball_owner, owner_user_id, next_action_label, next_action_due_at, next_action_assignee_id, priority, due_at, ball_since, created_at")
        .eq("tenant_id", tenantId!)
        .not("status", "in", "(erledigt,archiviert)")
        .or(`next_action_assignee_id.eq.${userId},and(next_action_assignee_id.is.null,owner_user_id.eq.${userId})`);
      if (error) throw error;
      return data ?? [];
    },
  });

  return {
    items: query.data ?? [],
    isLoading: query.isLoading,
    error: query.error,
    refetch: () => { void query.refetch(); },
  };
}
