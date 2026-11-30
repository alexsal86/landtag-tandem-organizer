import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { STALE_TIME } from "@/lib/query-cache";
import { berlinDayKey } from "@/utils/berlinDate";
import {
  pendingJourFixePreparations,
  type JourFixeAgendaItem,
  type JourFixePreparation,
} from "@/features/meetings/todayPreparation";

/**
 * Offene, persönlich verantwortete Vorbereitungspunkte des nächsten Jour fixe. Geladen
 * werden der nächste geplante Termin und seine Tagesordnung; die fachliche Auswahl
 * (Zuweisung, Erledigung, Systempunkte) übernimmt `pendingJourFixePreparations`.
 */
export function useTodayPriorityJourFixePreparation(userId?: string, tenantId?: string) {
  const query = useQuery({
    queryKey: ["today-priority-jour-fixe-preparation", tenantId ?? null, userId ?? null],
    enabled: !!userId && !!tenantId,
    staleTime: STALE_TIME.LIST_WITH_REALTIME,
    queryFn: async (): Promise<JourFixePreparation[]> => {
      const today = berlinDayKey(new Date());
      const { data: meeting, error: meetingError } = await supabase.from("meetings")
        .select("id, meeting_date")
        .eq("tenant_id", tenantId!)
        .gte("meeting_date", today)
        .neq("status", "archived")
        .neq("status", "cancelled")
        .neq("status", "completed")
        .order("meeting_date", { ascending: true })
        .limit(1)
        .maybeSingle();
      if (meetingError) throw meetingError;
      if (!meeting) return [];

      const { data: items, error: itemError } = await supabase.from("meeting_agenda_items")
        .select("id, meeting_id, title, assigned_to, is_completed, task_id, system_type, is_visible, created_at")
        .eq("meeting_id", meeting.id)
        .order("order_index");
      if (itemError) throw itemError;
      return pendingJourFixePreparations((items ?? []) as JourFixeAgendaItem[],
        meeting as { id: string; meeting_date: string }, userId!);
    },
  });

  return {
    items: query.data ?? [],
    isLoading: query.isLoading,
    error: query.error,
    refetch: () => { void query.refetch(); },
  };
}
