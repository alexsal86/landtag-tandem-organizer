import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useTenant } from "@/hooks/useTenant";
import type { BriefingReadinessAppointment, BriefingReadinessPreparation } from "../appointmentBriefingReadiness";
import { isOfficePreparationRelevant, officePreparationWindow } from "../officePreparation";

export interface OfficePreparationAppointment extends BriefingReadinessAppointment {
  end_time: string;
  is_all_day: boolean;
}

export interface OfficePreparationRow {
  appointment: OfficePreparationAppointment;
  preparation: BriefingReadinessPreparation | null;
  start_time: string;
}

export const officePreparationQueryKey = (tenantId?: string) =>
  ["office-preparation-list", tenantId ?? null] as const;

/** Termine der nächsten sieben Tage mit Briefingbedarf und ihrer Vorbereitung. */
export function useOfficePreparationList() {
  const { currentTenant } = useTenant();
  const tenantId = currentTenant?.id;

  return useQuery({
    queryKey: officePreparationQueryKey(tenantId),
    enabled: Boolean(tenantId),
    staleTime: 60_000,
    queryFn: async (): Promise<OfficePreparationRow[]> => {
      if (!tenantId) return [];
      const now = new Date();
      const { from, to } = officePreparationWindow(now);
      const { data, error } = await supabase.from("appointments")
        .select("id,title,start_time,end_time,is_all_day,location,contact_id,dashboard_contact_id,briefing_status,briefing_depth,briefing_assignee_id,briefing_due_at")
        .eq("tenant_id", tenantId)
        .neq("briefing_status", "none")
        .gt("end_time", from)
        .lt("start_time", to)
        .order("start_time", { ascending: true });
      if (error) throw error;

      const appointments = ((data ?? []) as OfficePreparationAppointment[])
        .filter(appointment => isOfficePreparationRelevant(appointment, now));
      if (!appointments.length) return [];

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
