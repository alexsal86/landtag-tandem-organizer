import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { STALE_TIME } from "@/lib/query-cache";
import type { EditorialItem } from "@/features/redaktion/todaySteps";

type TopicRelation = { topic: string | null } | { topic: string | null }[] | null;

const firstTopic = (value: TopicRelation): string | null => {
  if (!value) return null;
  const row = Array.isArray(value) ? value[0] : value;
  return row?.topic ?? null;
};

/**
 * Beiträge der Redaktion, die persönlich betreffen können: eigene Zuständigkeit
 * (verantwortliche Person, ohne Zuordnung die anlegende Person) und offene
 * Freigaben des Büros. Die fachliche Prüfung übernimmt `editorialStepKind` in
 * `buildTodayPriorities`; so bleibt die Abfrage weit und die Regel an einer Stelle.
 */
export function useTodayPriorityEditorial(
  profileId: string | null | undefined,
  tenantId?: string,
  enabled = true,
) {
  const query = useQuery({
    queryKey: ["today-priority-editorial", profileId ?? null, tenantId ?? null],
    enabled: enabled && !!profileId && !!tenantId,
    staleTime: STALE_TIME.LIST_WITH_REALTIME,
    queryFn: async (): Promise<EditorialItem[]> => {
      const { data, error } = await supabase.from("social_content_items")
        .select("id, workflow_status, approval_state, scheduled_for, published_at, responsible_user_id, created_by, topic_backlog(topic)")
        .eq("tenant_id", tenantId!)
        .is("published_at", null)
        .neq("workflow_status", "published")
        .or(`responsible_user_id.eq.${profileId},and(responsible_user_id.is.null,created_by.eq.${profileId}),approval_state.eq.pending_approval`);
      if (error) throw error;
      return (data ?? []).map((row) => ({
        id: row.id,
        topic: firstTopic(row.topic_backlog as TopicRelation),
        workflow_status: row.workflow_status,
        approval_state: row.approval_state,
        scheduled_for: row.scheduled_for,
        published_at: row.published_at,
        responsible_user_id: row.responsible_user_id,
        created_by: row.created_by,
      }));
    },
  });

  return {
    items: query.data ?? [],
    isLoading: query.isLoading,
    error: query.error,
    refetch: () => { void query.refetch(); },
  };
}
