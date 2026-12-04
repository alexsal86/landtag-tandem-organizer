import { useQuery } from "@tanstack/react-query";
import { needsOwnDecision, type MyWorkDecision } from "./decisions/types";
import { useMyWorkDecisionsData } from "@/hooks/useMyWorkDecisionsData";
import { supabase } from "@/integrations/supabase/client";
import { STALE_TIME } from "@/lib/query-cache";

const latestRootResponse = (participant: NonNullable<MyWorkDecision["participants"]>[number]) =>
  [...participant.responses]
    .filter(response => !response.parent_response_id)
    .sort((a, b) => (b.updated_at ?? b.created_at).localeCompare(a.updated_at ?? a.created_at))[0];

/**
 * Ergebnis einer Entscheidung: Alle haben geantwortet und keine Rückfrage steht offen.
 * „Beschluss“ verlangt zusätzlich eine inhaltliche Antwort – reine Kenntnisnahme oder
 * Freitext löst keine Folgeaufgabe aus.
 */
export function decisionOutcomeState(decision: MyWorkDecision) {
  const latest = (decision.participants ?? []).map(latestRootResponse);
  const ready = latest.length > 0 && latest.every(response =>
    !!response && (response.response_type !== "question" || !!response.creator_response));
  const decisive = latest.some(response =>
    !!response && !["question", "acknowledged", "comment"].includes(response.response_type));
  return { ready, decisive };
}

const groupByTenant = <T extends { tenant_id?: string }>(items: T[], fallbackTenantId: string) => {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const tenantId = item.tenant_id || fallbackTenantId;
    const list = groups.get(tenantId) ?? [];
    list.push(item);
    groups.set(tenantId, list);
  }
  return groups;
};

export function useTodayPriorityDecisions(userId: string, tenantId: string) {
  const decisions = useMyWorkDecisionsData(userId);
  // Eigene Stimme ausstehend oder eigene Entscheidung: offene Antworten wie ein
  // feststehendes Ergebnis brauchen einen Eintrag, bevor die Folgeaufgabe existiert.
  // In Fraktionsverfahren zählt nur die persönliche Stimmberechtigung; Beratung
  // und Geschäftsführung sehen das Verfahren, aber keine Stimmpflicht.
  const pending = decisions.data.filter(decision =>
    (decision.isCreator || (decision.can_vote !== false && needsOwnDecision(decision))));
  const ids = pending.map(decision => decision.id).sort();
  const contextTenantIds = [...new Set([
    tenantId,
    ...pending.map(decision => decision.tenant_id || tenantId),
  ])].sort();
  const metadata = useQuery({
    queryKey: ["today-priority-decisions", ...contextTenantIds, userId, ids],
    enabled: ids.length > 0,
    staleTime: STALE_TIME.LIST_WITH_REALTIME,
    queryFn: async () => {
      const tenantGroups = groupByTenant(pending, tenantId);
      const results = await Promise.all([...tenantGroups.entries()].flatMap(([targetTenantId, group]) => {
        const groupIds = group.map(decision => decision.id);
        const batches = Array.from({ length: Math.ceil(groupIds.length / 100) }, (_, index) =>
          groupIds.slice(index * 100, index * 100 + 100));
        return batches.map(batch => supabase.from("task_decisions")
          .select("id,task_id,created_by,response_deadline,status")
          .eq("tenant_id", targetTenantId)
          .is("archived_at", null).in("status", ["active", "open"]).in("id", batch)
          .setHeader("x-tenant-id", targetTenantId));
      }));
      return results.flatMap(({ data, error }) => {
        if (error) throw error;
        return data ?? [];
      });
    },
  });
  // Die Folgeaufgabe entsteht über `create_decision_task`; existiert sie, ist sie der Schritt.
  const followUpDecisions = pending
    .filter(decision => decision.isCreator && (decision.pendingCount ?? 0) === 0);
  const followUpIds = followUpDecisions.map(decision => decision.id).sort();
  const followUps = useQuery({
    queryKey: ["today-priority-decision-followups", ...contextTenantIds, userId, followUpIds],
    enabled: followUpIds.length > 0,
    staleTime: STALE_TIME.LIST_WITH_REALTIME,
    queryFn: async () => {
      const tenantGroups = groupByTenant(followUpDecisions, tenantId);
      const results = await Promise.all([...tenantGroups.entries()].map(([targetTenantId, group]) =>
        supabase.from("tasks")
          .select("source_id").eq("tenant_id", targetTenantId)
          .eq("source_type", "decision").in("source_id", group.map(decision => decision.id))
          .setHeader("x-tenant-id", targetTenantId)));
      return results.flatMap(({ data, error }) => {
        if (error) throw error;
        return data ?? [];
      });
    },
  });
  const scope = new Map(metadata.data?.map(row => [row.id, row]));
  const followUpSet = new Set(followUps.data?.map(row => row.source_id));
  return {
    items: pending.flatMap(decision => {
      const row = scope.get(decision.id);
      if (!row) return [];
      const outcome = decisionOutcomeState(decision);
      return [{
        ...decision,
        ...row,
        outcomeReady: outcome.ready,
        decisive: outcome.decisive,
        hasFollowUpTask: followUpSet.has(decision.id),
      }];
    }),
    isLoading: decisions.isLoading || metadata.isLoading || followUps.isLoading,
    error: decisions.error || metadata.error || followUps.error,
    refetch: () => {
      void decisions.refetch();
      if (ids.length) void metadata.refetch();
      if (followUpIds.length) void followUps.refetch();
    },
  };
}
