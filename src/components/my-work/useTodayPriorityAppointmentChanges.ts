import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { STALE_TIME } from "@/lib/query-cache";
import {
  preparationChanges,
  type ChangeAlertLike,
  type ChangedAppointment,
  type PreparationChange,
} from "@/features/appointments/change-alerts/preparationChanges";

const LOOKBACK_DAYS = 14;

type ChangeAlertRow = ChangeAlertLike;

/**
 * Terminänderungen der letzten zwei Wochen, die eine persönliche Vorbereitungshandlung
 * auslösen: Zeit- oder Ortsänderung bei einem bevorstehenden Termin, für den diese Person
 * die Zuarbeit/Briefing verantwortet. Die fachliche Prüfung übernimmt
 * `preparationChanges`; die Abfrage bleibt bewusst weit und wird nur in der Büroansicht
 * geladen.
 */
export function useTodayPriorityAppointmentChanges(userId?: string, tenantId?: string) {
  const query = useQuery({
    queryKey: ["today-priority-appointment-changes", tenantId ?? null, userId ?? null],
    enabled: !!userId && !!tenantId,
    staleTime: STALE_TIME.LIST_WITH_REALTIME,
    queryFn: async (): Promise<PreparationChange[]> => {
      const since = new Date(Date.now() - LOOKBACK_DAYS * 86_400_000).toISOString();
      const { data, error } = await supabase.from("appointment_change_alerts")
        .select("id, appointment_id, kind, created_at")
        .eq("tenant_id", tenantId!)
        .in("kind", ["time", "location"])
        .gte("created_at", since)
        .not("appointment_id", "is", null)
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      const alerts = (data ?? []) as ChangeAlertRow[];
      const appointmentIds = [...new Set(alerts.map(alert => alert.appointment_id).filter((id): id is string => !!id))];
      if (appointmentIds.length === 0) return [];

      const { data: appointments, error: appointmentError } = await supabase.from("appointments")
        .select("id, title, start_time, status, briefing_status, briefing_assignee_id")
        .eq("tenant_id", tenantId!)
        .in("id", appointmentIds);
      if (appointmentError) throw appointmentError;
      return preparationChanges(alerts, (appointments ?? []) as ChangedAppointment[], userId!);
    },
  });

  return {
    items: query.data ?? [],
    isLoading: query.isLoading,
    error: query.error,
    refetch: () => { void query.refetch(); },
  };
}
