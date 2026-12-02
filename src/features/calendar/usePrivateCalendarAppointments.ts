import { useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { useAuth } from "@/hooks/useAuth";
import { useTenant } from "@/hooks/useTenant";
import { supabase } from "@/integrations/supabase/client";
import { getDateRange } from "@/components/calendar/hooks/useCalendarData";
import type { CalendarSource } from "@/components/calendar/CalendarSidebarSources";
import { privateAppointmentFrequencies, type CalendarEvent } from "@/components/calendar/types";

export const PRIVATE_APPOINTMENT_LABEL = "Privater Termin";

const privateDetailsSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string(),
  location: z.string(),
  startsAt: z.string(),
  endsAt: z.string(),
  allDay: z.boolean(),
  frequency: z.enum(privateAppointmentFrequencies),
  repeatUntil: z.string().nullable(),
});

export function usePrivateCalendarAppointments(currentDate: Date, view: string) {
  const { user } = useAuth();
  const { currentTenant, memberships } = useTenant();
  const tenantId = currentTenant?.id;
  const userId = user?.id;
  const canEdit = !!tenantId && !!userId && memberships.some(m =>
    m.tenant_id === tenantId && m.user_id === userId && m.is_active && m.role === "abgeordneter",
  );
  const queryClient = useQueryClient();
  const [start, end] = getDateRange(currentDate, view);
  if (view === "agenda") end.setDate(end.getDate() + 30);
  const scope = ["private-calendar-appointments", userId, tenantId, canEdit];
  const sourceKey = ["private-calendar-source", userId, tenantId];
  const { data: sourceEnabled } = useQuery({
    queryKey: sourceKey,
    enabled: !!tenantId && !!userId,
    refetchInterval: 30_000,
    queryFn: async () => {
      if (!tenantId) return false;
      const { data, error } = await supabase.rpc("has_private_calendar_source", { p_tenant_id: tenantId });
      if (error) throw error;
      return data;
    },
  });
  const sourceId = `private-appointments:${tenantId}`;
  const query = useQuery({
    queryKey: [...scope, start.toISOString(), end.toISOString()],
    enabled: !!tenantId && !!userId && view !== "polls",
    refetchInterval: 30_000,
    queryFn: async (): Promise<CalendarEvent[]> => {
      if (!tenantId) return [];
      const { data, error } = await supabase.rpc("list_private_calendar_appointments", {
        p_tenant_id: tenantId, p_from: start.toISOString(), p_to: end.toISOString(),
      });
      if (error) throw error;
      return (data ?? []).map((row, index) => {
        const parsed = privateDetailsSchema.safeParse(row.owner_details);
        const details = canEdit && parsed.success ? parsed.data : undefined;
        return {
          id: `private-${row.start_time}-${details?.id ?? index}`,
          title: details ? `${details.title} (privat)` : PRIVATE_APPOINTMENT_LABEL,
          description: details?.description || undefined,
          location: details?.location || undefined,
          date: new Date(row.start_time),
          endTime: new Date(row.end_time),
          time: "",
          duration: "",
          type: "blocked",
          priority: "low",
          is_all_day: row.all_day,
          sourceScope: "system",
          sourceId,
          privateAppointment: true,
          privateDetails: details,
        };
      });
    },
  });
  const source: CalendarSource | undefined = tenantId && (sourceEnabled || query.data?.length) ? {
    id: sourceId,
    scope: "system",
    name: "Private Termine",
    subtitle: "Interner Kalender",
    color: "hsl(var(--muted-foreground))",
  } : undefined;
  return {
    ...query, canEdit, tenantId, source, sourceId, scopeKey: scope.join(":"),
    refresh: (createdOrUpdated = false) => {
      if (createdOrUpdated) queryClient.setQueryData(sourceKey, true);
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: scope }),
        queryClient.invalidateQueries({ queryKey: sourceKey }),
      ]);
    },
  };
}
