import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { STALE_TIME } from "@/lib/query-cache";
import { mentionQuestions, type DecisionCommentLike, type DecisionQuestion, type QuestionDecisionLike } from "@/features/decisions/todayQuestions";

/**
 * Offene Erwähnungen mit ausdrücklicher Frage in Diskussionskommentaren. Gescannt werden
 * alle für mich sichtbaren, nicht archivierten Entscheidungen – auch bereits beantwortete,
 * denn eine neue Frage in der Diskussion bleibt eine offene Handlung. Reine Erwähnungen
 * ohne Frage, eigene Kommentare und bereits von mir beantwortete Fragen erzeugen keinen
 * Eintrag; je Entscheidung bleibt es ein Eintrag.
 */
export function useTodayPriorityQuestionMentions(
  userId?: string,
  tenantId?: string,
) {
  const query = useQuery({
    queryKey: ["today-priority-question-mentions", tenantId ?? null, userId ?? null],
    enabled: !!userId && !!tenantId,
    staleTime: STALE_TIME.LIST_WITH_REALTIME,
    queryFn: async (): Promise<DecisionQuestion[]> => {
      // Sichtbarkeit regelt die Datenbankpolitik; hier bewusst nicht auf offene eigene
      // oder Ersteller-Entscheidungen einschränken, sonst fehlten Erwähnungen in
      // bereits beantworteten Entscheidungen.
      const { data: decisions, error: decisionError } = await supabase.from("task_decisions")
        .select("id,title,status,created_by")
        .eq("tenant_id", tenantId!)
        .is("archived_at", null);
      if (decisionError) throw decisionError;

      const rows: QuestionDecisionLike[] = (decisions ?? []).map(decision => ({
        id: decision.id,
        title: decision.title,
        status: decision.status,
        isCreator: decision.created_by === userId,
      }));
      if (rows.length === 0) return [];

      const ids = rows.map(row => row.id).sort();
      const batches = Array.from({ length: Math.ceil(ids.length / 100) }, (_, index) => ids.slice(index * 100, index * 100 + 100));
      const results = await Promise.all(batches.map(batch => supabase.from("task_decision_comments")
        .select("id, decision_id, user_id, content, created_at")
        .in("decision_id", batch)
        .order("created_at", { ascending: false })
        .limit(300)));
      const comments = results.flatMap(({ data, error }) => {
        if (error) throw error;
        return data ?? [];
      });

      const authorIds = [...new Set(comments.map(comment => comment.user_id as string))];
      const { data: profiles, error: profileError } = await supabase.from("profiles")
        .select("user_id, display_name")
        .in("user_id", [...new Set([...authorIds, userId!])]);
      if (profileError) throw profileError;

      const names = new Map<string, string | null>((profiles ?? []).map(profile => [profile.user_id as string, profile.display_name as string | null]));
      const mapped: DecisionCommentLike[] = comments.map(comment => ({
        id: comment.id,
        decisionId: comment.decision_id,
        userId: comment.user_id,
        authorName: names.get(comment.user_id)?.trim() || null,
        content: comment.content,
        createdAt: comment.created_at,
      }));
      return mentionQuestions(rows, mapped, names.get(userId!) ?? null, userId!);
    },
  });

  return {
    items: query.data ?? [],
    isLoading: query.isLoading,
    error: query.error,
    refetch: () => { void query.refetch(); },
  };
}
