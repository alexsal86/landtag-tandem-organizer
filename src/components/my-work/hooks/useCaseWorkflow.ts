import { caseTaskEvents } from "@/features/cases/items/taskEvents";
import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useTenant } from "@/hooks/useTenant";
import { caseSourceHref } from "@/features/cases/items/appointmentLink";
import { workflowEvents } from "@/features/cases/items/workflow";

type MeetingRow = {
  id: string;
  title: string;
  meeting_date: string;
  status: string;
  updated_at: string;
};

async function fetchMeetings(tenantId: string, ids: string[]): Promise<MeetingRow[]> {
  if (ids.length === 0) return [];
  const { data, error } = await supabase
    .from("meetings")
    .select("id, title, meeting_date, status, updated_at")
    .eq("tenant_id", tenantId)
    .in("id", ids);
  if (error) throw error;
  return data ?? [];
}

export function useCaseWorkflow(itemId: string | null) {
  const { currentTenant } = useTenant();
  const tenantId = currentTenant?.id;
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ["case-workflow", tenantId, itemId],
    enabled: !!tenantId && !!itemId,
    // Realtime hält die Daten aktuell; kein Dauer-Polling mehr (Egress).
    staleTime: 60_000,
    queryFn: async () => {
      const [caseResult, requestResult, decisionResult, historyResult, taskJournalResult, taskResult] = await Promise.all([
        supabase.from("case_items").select("meeting_id, pending_for_jour_fixe").eq("tenant_id", tenantId!).eq("id", itemId!).single(),
        supabase.from("appointment_requests").select("id, status, requested_date, created_at, decided_at, appointment_id, notes").eq("tenant_id", tenantId!).ilike("notes", `%caseItemId=${itemId}%`).order("created_at", { ascending: false }),
        supabase.from("task_decisions").select("id, title, status, created_at, updated_at, task_decision_participants(id, task_decision_responses(id, response_type, comment, created_at, updated_at))").eq("tenant_id", tenantId!).eq("case_item_id", itemId!).order("created_at", { ascending: false }),
        supabase.from("meeting_agenda_items").select("id, meeting_id, result_text, updated_at").eq("system_type", "case_items").ilike("result_text", `%${itemId}%`),
        supabase.from("case_item_interactions").select("id, subject, details, interaction_at, source_id, payload").eq("tenant_id", tenantId!).eq("case_item_id", itemId!).eq("source_type", "tasks").contains("payload", { origin: "case_step_task" }).order("interaction_at"),
        supabase.from("tasks").select("id, title, status").eq("tenant_id", tenantId!).eq("source_type", "case_step").eq("source_id", itemId!),
      ]);
      if (caseResult.error) throw caseResult.error;
      if (requestResult.error) throw requestResult.error;
      if (decisionResult.error) throw decisionResult.error;
      if (historyResult.error) throw historyResult.error;
      if (taskJournalResult.error) throw taskJournalResult.error;
      if (taskResult.error) throw taskResult.error;
      const linked = caseResult.data;
      const requests = (requestResult.data ?? []).filter((request) => caseSourceHref(request.notes) === `/mywork?tab=cases&caseItemId=${itemId}`);
      const decisions = decisionResult.data ?? [];
      const agenda = historyResult.data ?? [];
      const meetingIds = [...new Set([linked.meeting_id, ...agenda.map((row) => row.meeting_id)].filter((id): id is string => !!id))];
      const rows = await fetchMeetings(tenantId!, meetingIds);
      // Ignore agenda rows whose parent meeting is not visible in this tenant.
      const visibleAgenda = agenda.filter((row) => rows.some((meeting) => meeting.id === row.meeting_id));
      const tasks = taskResult.data ?? [];
      return { requests, decisions, tasks, meetings: rows, agenda: visibleAgenda, meetingId: linked.meeting_id, pendingMeeting: linked.pending_for_jour_fixe,
        events: [...workflowEvents(itemId!, requests, decisions, rows, visibleAgenda), ...caseTaskEvents(taskJournalResult.data ?? [], tasks.map((task) => task.id))] };
    },
  });
  useEffect(() => {
    if (!itemId || !tenantId) return;
    const refresh = () => { void client.invalidateQueries({ queryKey: ["case-workflow", tenantId, itemId] }); };
    let channel = supabase.channel(`case-workflow-${tenantId}-${itemId}`);
    for (const table of ["appointment_requests", "task_decisions", "meetings", "case_items", "tasks", "case_item_interactions"]) {
      channel = channel.on("postgres_changes", { event: "*", schema: "public", table, filter: `tenant_id=eq.${tenantId}` }, refresh);
    }
    // Kindtabellen ohne eigene tenant_id werden nicht ungefiltert abonniert.
    // Änderungen an Antworten und Teilnehmenden aktualisieren die Entscheidung
    // über Trigger und kommen über task_decisions mit Tenant-Filter an.
    channel.subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [client, itemId, tenantId]);
  return query;
}
