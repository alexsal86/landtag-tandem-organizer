import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { STALE_TIME } from "@/lib/query-cache";
import type { PublicationItem } from "@/features/publishing/todaySteps";

/** Zustände, in denen ein Dokument auf eine Person wartet: Rückgabe und offene Freigabe. */
export const OPEN_PUBLICATION_STATES: string[] = ["pending_approval", "revision_requested"];
/** Pressemitteilungen warten nach der Freigabe zusätzlich auf ihre Veröffentlichung. */
export const OPEN_PRESS_STATES: string[] = [...OPEN_PUBLICATION_STATES, "approved"];

/**
 * Offene Briefe und Pressemitteilungen des aktiven Teams. Die Abfrage bleibt bewusst weit;
 * wer tatsächlich zuständig ist, entscheidet `publicationStepKind` in `buildTodayPriorities`
 * anhand von Anlegerschaft, Prüferzuordnung und Entscheidungsrecht.
 */
export function useTodayPriorityPublications(userId?: string, tenantId?: string) {
  const query = useQuery({
    queryKey: ["today-priority-publications", userId, tenantId],
    enabled: !!userId && !!tenantId,
    staleTime: STALE_TIME.LIST_WITH_REALTIME,
    queryFn: async (): Promise<PublicationItem[]> => {
      const [press, letters] = await Promise.all([
        supabase.from("press_releases")
          .select("id, title, status, created_by, published_at")
          .eq("tenant_id", tenantId!)
          .in("status", OPEN_PRESS_STATES)
          .limit(200),
        supabase.from("letters")
          .select("id, title, subject, status, created_by, submitted_to_user")
          .eq("tenant_id", tenantId!)
          .in("status", OPEN_PUBLICATION_STATES)
          .limit(200),
      ]);
      if (press.error) throw press.error;
      if (letters.error) throw letters.error;
      return [
        ...(press.data ?? []).map((row): PublicationItem => ({
          id: row.id, kind: "press", title: row.title, status: row.status, created_by: row.created_by,
          published_at: row.published_at,
        })),
        ...(letters.data ?? []).map((row): PublicationItem => ({
          id: row.id, kind: "letter", title: row.subject || row.title, status: row.status,
          created_by: row.created_by, submitted_to_user: row.submitted_to_user,
        })),
      ];
    },
  });

  return {
    items: query.data ?? [],
    isLoading: query.isLoading,
    error: query.error,
    refetch: () => { void query.refetch(); },
  };
}
