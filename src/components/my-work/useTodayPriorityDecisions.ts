import { useQuery } from "@tanstack/react-query";
import { needsOwnDecision } from "./decisions/types";
import { useMyWorkDecisionsData } from "@/hooks/useMyWorkDecisionsData";
import { supabase } from "@/integrations/supabase/client";
import { STALE_TIME } from "@/lib/query-cache";

export function useTodayPriorityDecisions(userId: string, tenantId: string) {
  const decisions = useMyWorkDecisionsData(userId);
  const pending = decisions.data.filter(decision => needsOwnDecision(decision));
  const ids = pending.map(decision => decision.id).sort();
  const metadata = useQuery({
    queryKey: ["today-priority-decisions", tenantId, userId, ids],
    enabled: ids.length > 0,
    staleTime: STALE_TIME.LIST_WITH_REALTIME,
    queryFn: async () => {
      const batches = Array.from({ length: Math.ceil(ids.length / 100) }, (_, index) => ids.slice(index * 100, index * 100 + 100));
      const results = await Promise.all(batches.map(batch => supabase.from("task_decisions")
        .select("id,task_id,created_by,response_deadline,status").eq("tenant_id", tenantId)
        .is("archived_at", null).in("status", ["active", "open"]).in("id", batch)));
      return results.flatMap(({ data, error }) => {
        if (error) throw error;
        return data ?? [];
      });
    },
  });
  const scope = new Map(metadata.data?.map(row => [row.id, row]));
  return {
    items: pending.flatMap(decision => {
      const row = scope.get(decision.id);
      return row ? [{ ...decision, ...row }] : [];
    }),
    isLoading: decisions.isLoading || metadata.isLoading,
    error: decisions.error || metadata.error,
    refetch: () => { void decisions.refetch(); if (ids.length) void metadata.refetch(); },
  };
}
