import { useQuery } from "@tanstack/react-query";
import { eachDayOfInterval, format, parseISO } from "date-fns";
import { supabase } from "@/integrations/supabase/client";
import { STALE_TIME } from "@/lib/query-cache";
import { berlinDayKey, shiftBerlinDay } from "@/utils/berlinDate";
import { timeTrackingIssues, type TimeEntryLike, type TimeIssue } from "@/features/timetracking/todayTimeIssues";

const LOOKBACK_DAYS = 14;

/**
 * Eigene, tatsächlich klärungsbedürftige oder unvollständige Arbeitszeiten der letzten
 * zwei Wochen: offene Einträge, fehlende Ruhepausen, unklare Zeiten und – zusammengefasst –
 * fehlende Arbeitstage. Heute laufende Einträge, Wochenenden, Feiertage und genehmigte
 * Abwesenheiten erzeugen keinen Hinweis; damit entsteht keine tägliche Einzel-Erinnerung.
 */
export function useTodayPriorityTimeIssues(userId?: string, tenantId?: string) {
  const query = useQuery({
    queryKey: ["today-priority-time-issues", tenantId ?? null, userId ?? null],
    enabled: !!userId && !!tenantId,
    staleTime: STALE_TIME.LIST_WITH_REALTIME,
    queryFn: async (): Promise<TimeIssue[]> => {
      const today = new Date();
      const todayKey = berlinDayKey(today);
      const since = shiftBerlinDay(todayKey, -LOOKBACK_DAYS);

      const [settings, entries, holidays, leaves] = await Promise.all([
        supabase.from("employee_settings")
          .select("workdays, employment_start_date")
          .eq("user_id", userId!)
          .maybeSingle(),
        supabase.from("time_entries")
          .select("id, work_date, minutes, started_at, ended_at, pause_minutes")
          .eq("user_id", userId!)
          .gte("work_date", since)
          .lt("work_date", todayKey)
          .order("work_date"),
        supabase.from("public_holidays")
          .select("holiday_date")
          .gte("holiday_date", since)
          .lte("holiday_date", todayKey),
        supabase.from("leave_requests")
          .select("start_date, end_date")
          .eq("user_id", userId!)
          .eq("status", "approved")
          .in("type", ["vacation", "sick", "medical", "overtime_reduction"])
          .gte("end_date", since)
          .lte("start_date", todayKey),
      ]);
      if (settings.error) throw settings.error;
      if (entries.error) throw entries.error;
      if (holidays.error) throw holidays.error;
      if (leaves.error) throw leaves.error;

      const absences = new Set<string>();
      for (const leave of leaves.data ?? []) {
        try {
          eachDayOfInterval({ start: parseISO(leave.start_date), end: parseISO(leave.end_date) })
            .forEach(day => absences.add(format(day, "yyyy-MM-dd")));
        } catch {
          // Unlesbare Zeiträume erzeugen keinen erfundenen Klärungsfall.
        }
      }

      return timeTrackingIssues((entries.data ?? []) as TimeEntryLike[], {
        today,
        holidays: new Set((holidays.data ?? []).map(row => row.holiday_date as string)),
        absences,
        workdays: (settings.data?.workdays as boolean[] | null) ?? undefined,
        employmentStartDate: (settings.data?.employment_start_date as string | null) ?? null,
        lookbackDays: LOOKBACK_DAYS,
      });
    },
  });

  return {
    items: query.data ?? [],
    isLoading: query.isLoading,
    error: query.error,
    refetch: () => { void query.refetch(); },
  };
}
