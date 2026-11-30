import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { STALE_TIME } from "@/lib/query-cache";
import { getTaskAssigneeIds } from "@/lib/taskAssignees";
import type { ClarificationCase, ClarificationTask } from "./todayPriorities";

type ClarificationTaskRow = {
  id: string;
  title: string;
  created_at: string | null;
  ball_handed_at?: string | null;
  ball_owner: string | null;
  ball_assignee_id: string | null;
  assigned_to: string | null;
  task_assignees?: Array<{ user_id: string }> | null;
};

type ClarificationCaseRow = ClarificationCase;

/**
 * Handlungsbedarf ohne geklärte Zuständigkeit: offene Aufgaben und Vorgänge, für die
 * niemand verantwortlich ist. Die Abfrage wird nur für die Büroleitung ausgeführt – sie
 * darf Zuständigkeiten klären und Vorgänge übergeben (`handover_case_items`), sieht laut
 * RLS alle Vorgänge des Mandanten und bekommt damit genau einen Klärungseintrag je
 * Sachverhalt. Mitarbeitende und Praktikanten sehen diese Punkte nicht.
 */
export function useTodayPriorityClarifications(tenantId?: string) {
  const query = useQuery({
    queryKey: ["today-priority-clarifications", tenantId ?? null],
    enabled: !!tenantId,
    staleTime: STALE_TIME.LIST_WITH_REALTIME,
    queryFn: async (): Promise<{ tasks: ClarificationTask[]; cases: ClarificationCase[] }> => {
      const [tasks, cases] = await Promise.all([
        supabase.from("tasks")
          .select("id, title, created_at, ball_handed_at, ball_owner, ball_assignee_id, assigned_to, task_assignees!left(user_id)")
          .eq("tenant_id", tenantId!)
          .not("status", "in", "(completed,archived,cancelled,canceled)")
          .is("ball_assignee_id", null)
          .is("assigned_to", null)
          .limit(100),
        supabase.from("case_items")
          .select("id, subject, status, created_at, ball_since")
          .eq("tenant_id", tenantId!)
          .not("status", "in", "(erledigt,archiviert)")
          .is("owner_user_id", null)
          .is("next_action_assignee_id", null)
          .or("ball_owner.eq.office,ball_owner.is.null")
          .limit(100),
      ]);
      if (tasks.error) throw tasks.error;
      if (cases.error) throw cases.error;

      const unassigned = ((tasks.data ?? []) as unknown as ClarificationTaskRow[])
        .filter(row => getTaskAssigneeIds(row).length === 0 && (row.ball_owner ?? "office") !== "external")
        .map(row => ({ id: row.id, title: row.title, created_at: row.created_at,
          ball_handed_at: row.ball_handed_at ?? null }));
      return { tasks: unassigned, cases: (cases.data ?? []) as ClarificationCaseRow[] };
    },
  });

  return {
    tasks: query.data?.tasks ?? [],
    cases: query.data?.cases ?? [],
    isLoading: query.isLoading,
    error: query.error,
    refetch: () => { void query.refetch(); },
  };
}
