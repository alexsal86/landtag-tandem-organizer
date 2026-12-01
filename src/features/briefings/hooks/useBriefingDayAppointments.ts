import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useTenant } from "@/hooks/useTenant";
import { berlinDay } from "@/utils/dashboard/daySummary";
import type { BriefingReadinessAppointment, BriefingReadinessPreparation } from "../appointmentBriefingReadiness";

export interface BriefingDayAppointment extends BriefingReadinessAppointment {
  end_time: string;
  is_all_day: boolean;
}

export interface BriefingDayRow {
  appointment: BriefingDayAppointment;
  preparation: BriefingReadinessPreparation | null;
  start_time: string;
}

const KEY = "briefing-day-appointments";
const APPOINTMENT_COLS = "id,title,start_time,end_time,is_all_day,location,contact_id,dashboard_contact_id,briefing_status,briefing_depth,briefing_assignee_id,briefing_due_at";

export const briefingDayQueryKey = (tenantId?: string, date?: string) =>
  [KEY, tenantId ?? null, date ?? null] as const;

export function useBriefingDayAppointments(date: string) {
  const { currentTenant } = useTenant();
  const tenantId = currentTenant?.id;

  return useQuery({
    queryKey: briefingDayQueryKey(tenantId, date),
    enabled: Boolean(tenantId && /^\d{4}-\d{2}-\d{2}$/.test(date)),
    staleTime: 30_000,
    queryFn: async (): Promise<BriefingDayRow[]> => {
      if (!tenantId) return [];
      // UTC-Fenster um den Berliner Tag; die genaue Tagesgrenze setzt berlinDay,
      // damit Sommer- und Winterzeit keine Termine verschlucken.
      const dayStart = Date.parse(`${date}T00:00:00Z`);
      const from = new Date(dayStart - 86_400_000).toISOString();
      const to = new Date(dayStart + 2 * 86_400_000).toISOString();
      const { data, error } = await supabase.from("appointments")
        .select(APPOINTMENT_COLS)
        .eq("tenant_id", tenantId)
        .lt("start_time", to)
        .gt("end_time", from)
        .order("start_time", { ascending: true });
      if (error) throw error;
      // Mehrtägige und ganztägige Termine gehören zu jedem Tag, den sie berühren.
      const appointments = ((data ?? []) as BriefingDayAppointment[])
        .filter(appointment => berlinDay(new Date(appointment.start_time)) <= date
          && berlinDay(new Date(Date.parse(appointment.end_time) - 1)) >= date);
      if (!appointments.length) return [];

      // Ansprechpersonen können am Termin oder als verknüpfte Kontakte hängen.
      const { data: contactLinks, error: contactError } = await supabase.from("appointment_contacts")
        .select("appointment_id")
        .in("appointment_id", appointments.map(appointment => appointment.id));
      const linkedContacts = new Set((contactLinks ?? []).map(link => link.appointment_id));
      const withContacts = appointments.map(appointment => ({
        ...appointment,
        has_contact: contactError ? true : linkedContacts.has(appointment.id)
          || Boolean(appointment.contact_id || appointment.dashboard_contact_id),
      }));

      const { data: preparations, error: preparationError } = await supabase.from("appointment_preparations")
        .select("id,appointment_id,preparation_data,status")
        .eq("tenant_id", tenantId)
        .in("appointment_id", withContacts.map(appointment => appointment.id))
        .eq("is_archived", false)
        .order("created_at", { ascending: false });
      if (preparationError) throw preparationError;

      const latest = new Map<string, BriefingReadinessPreparation>();
      for (const preparation of preparations ?? []) {
        if (!latest.has(preparation.appointment_id)) {
          latest.set(preparation.appointment_id, {
            id: preparation.id,
            preparation_data: preparation.preparation_data,
            status: preparation.status,
          });
        }
      }
      return withContacts.map(appointment => ({
        appointment,
        preparation: latest.get(appointment.id) ?? null,
        start_time: appointment.start_time,
      }));
    },
  });
}

export function useSetBriefingDepth() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { appointmentId: string; depth: "compact" | "full" }) => {
      const { error } = await supabase.rpc("set_appointment_briefing_depth", {
        _appointment_id: input.appointmentId,
        _depth: input.depth,
      });
      if (error) throw error;
    },
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: [KEY] }),
        qc.invalidateQueries({ queryKey: ["appointment-briefing"] }),
      ]);
    },
  });
}
