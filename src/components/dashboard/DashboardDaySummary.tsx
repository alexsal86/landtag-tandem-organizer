import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSharedNow } from "@/lib/clock";
import { useAuth } from "@/hooks/useAuth";
import { useTenant } from "@/hooks/useTenant";
import { useMyWorkDecisionsData } from "@/hooks/useMyWorkDecisionsData";
import { useDashboardRealtime } from "@/hooks/useDashboardRealtime";
import { STALE_TIME } from "@/lib/query-cache";
import { supabase } from "@/integrations/supabase/client";
import { useNextJourFixeDate, useOpenAppointmentRequests } from "@/features/appointment-requests/useAppointmentRequests";
import { dayContextLine } from "@/utils/dashboard/dayContextLine";
import { useAlerts as useAppointmentChangeAlerts } from "@/features/appointments/change-alerts/AppointmentChangeAlerts";
import { useTodayBriefings } from "@/features/briefings/hooks/useTodayBriefings";
import { applyReportedStart, summarizeReportedChanges } from "@/features/appointments/change-alerts/changeModel";

export function DashboardDaySummary() {
  const { user } = useAuth();
  const { currentTenant } = useTenant();
  // Geteilter Ticker statt eigenem setInterval (30 s statt 60 s genügt für die Tageszeile).
  const now = useSharedNow();
  const briefings = useTodayBriefings();
  const decisions = useMyWorkDecisionsData(user?.id);
  const requests = useOpenAppointmentRequests();
  const nextJourFixe = useNextJourFixeDate();
  const alerts = useAppointmentChangeAlerts();
  const changeAlerts = alerts.data ?? [];
  useDashboardRealtime(user?.id, currentTenant?.id);
  const schedule = useQuery({
    queryKey: ["dashboard-day-summary", currentTenant?.id],
    enabled: !!currentTenant?.id,
    staleTime: STALE_TIME.LIST_WITH_REALTIME,
    // Kein Polling: useDashboardRealtime oben invalidiert diesen Key bei Änderungen an
    // appointments und external_events.
    queryFn: async () => {
      const since = new Date(Date.now() - 2 * 86400_000).toISOString();
      const [internal, external] = await Promise.all([
        supabase.from("appointments").select("id,title,start_time,end_time,is_all_day,briefing_status,status")
          .eq("tenant_id", currentTenant!.id).or("category.is.null,category.neq.birthday").gte("end_time", since).order("start_time"),
        supabase.from("external_events").select("id,title,start_time,end_time,all_day,external_calendars!inner(tenant_id)")
          .eq("external_calendars.tenant_id", currentTenant!.id).gte("end_time", since).order("start_time"),
      ]);
      if (internal.error) throw internal.error;
      if (external.error) throw external.error;
      return [
        ...(internal.data ?? []).filter(event => !["cancelled", "canceled"].includes(event.status ?? "")),
        ...(external.data ?? []).map(event => ({ ...event, is_all_day: event.all_day ?? false })),
      ];
    },
  });
  const scheduleEvents = useMemo(
    () => (schedule.data ?? []).map(event => {
      const reportedStart = summarizeReportedChanges(changeAlerts, event.id).newStartTime;
      return reportedStart ? applyReportedStart(event, reportedStart) : event;
    }),
    [schedule.data, changeAlerts],
  );
  if (!user || !currentTenant) return null;
  if (schedule.isPending || decisions.loading || briefings.isPending || alerts.isPending || requests.isPending || nextJourFixe.isPending) return null;
  if (briefings.data?.length) return null;
  const hasError = schedule.isError || Boolean(decisions.error) || briefings.isError || alerts.isError || requests.isError || nextJourFixe.isError;
  const retryAll = () => {
    void schedule.refetch();
    void decisions.refetch();
    void briefings.refetch();
    void alerts.refetch();
    void requests.refetch();
    void nextJourFixe.refetch();
  };
  const line = !hasError ? dayContextLine(scheduleEvents, changeAlerts, decisions.decisions, now, requests.data ?? [], nextJourFixe.data ?? null) : null;
  if (!line && !hasError) return null;
  return <div className="max-w-5xl text-xl/7 font-normal text-muted-foreground" aria-live="polite">
    {line && <p>{line}</p>}
    {hasError && <Button size="sm" variant="outline" onClick={retryAll}>
      <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />Erneut versuchen
    </Button>}
  </div>;
}
