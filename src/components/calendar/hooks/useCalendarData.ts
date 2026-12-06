import { useEffect, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { debugConsole } from '@/utils/debugConsole';
import { supabase } from "@/integrations/supabase/client";
import { useTenant } from "@/hooks/useTenant";
import { summarizeReportedChanges } from "@/features/appointments/change-alerts/changeModel";
import { appointmentTypeLabelsForDay, expandRecurringAppointment, type AppointmentCategoryLabel, type AppointmentTypeSource } from "../appointmentTypes";
import type { CalendarEvent } from "../types";
import type { ExternalCalendarSummary } from "@/components/meetings/types";

const APPOINTMENT_SELECT = `
  id, title, description, start_time, end_time, category, priority,
  location, status, is_all_day, meeting_id, contact_id, poll_id,
  reminder_minutes, recurrence_rule, recurrence_end_date,
  travel_minutes, departure_buffer_minutes, travel_mode
`;

interface AppointmentRow {
  id: string;
  title: string;
  description: string | null;
  start_time: string;
  end_time: string;
  category: string | null;
  priority: string | null;
  location: string | null;
  status: string | null;
  is_all_day: boolean | null;
  meeting_id: string | null;
  contact_id: string | null;
  poll_id: string | null;
  reminder_minutes: number | null;
  recurrence_rule: string | null;
  recurrence_end_date: string | null;
  travel_minutes: number | null;
  departure_buffer_minutes: number | null;
  travel_mode: string | null;
  _isRecurring?: boolean;
  _originalId?: string;
  _isBirthdayInstance?: boolean;
}

interface AppointmentCategoryRow {
  id: string;
  name: string;
  label: string | null;
  color: string;
}

interface AppointmentContactRow {
  appointment_id: string;
  role: string | null;
  contacts: { id: string; name: string } | { id: string; name: string }[] | null;
}

interface ExternalEventRow {
  id: string;
  title: string;
  description: string | null;
  start_time: string;
  end_time: string;
  location: string | null;
  all_day?: boolean | null;
  recurrence_rule?: string | null;
  category?: string | null;
  external_calendars: ExternalCalendarSummary | ExternalCalendarSummary[] | null;
  _isRecurring?: boolean;
  _originalId?: string;
}

interface EventPlanningRow {
  id: string;
  date_time: string;
  event_plannings: { title: string; user_id: string | null } | { title: string; user_id: string | null }[] | null;
}

interface LeaveRequestRow {
  id: string;
  user_id: string;
  start_date: string;
  end_date: string;
  status: string;
}

interface ContactBirthdayRow {
  id: string;
  birthday: string | null;
}

interface ExternalCalendarJoinRow {
  id: string;
  name: string;
  color: string | null;
  user_id: string | null;
  tenant_id: string;
}

const extractSingle = <T,>(value: T | T[] | null | undefined): T | null => {
  if (!value) return null;
  return Array.isArray(value) ? value[0] ?? null : value;
};

function getWeekStart(date: Date): Date {
  const d = new Date(date);
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1);
  return new Date(d.setDate(diff));
}

export function getDateRange(currentDate: Date, view: string): [Date, Date] {
  if (view === "month") {
    const start = new Date(currentDate.getFullYear(), currentDate.getMonth(), 1);
    start.setHours(0, 0, 0, 0);
    const end = new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 0);
    end.setHours(23, 59, 59, 999);
    return [start, end];
  }
  if (view === "week") {
    const start = getWeekStart(currentDate);
    const end = new Date(start);
    end.setDate(start.getDate() + 6);
    end.setHours(23, 59, 59, 999);
    return [start, end];
  }
  const start = new Date(currentDate);
  start.setHours(0, 0, 0, 0);
  const end = new Date(currentDate);
  end.setHours(23, 59, 59, 999);
  return [start, end];
}

function isExternalAllDayEvent(start: Date, end: Date): boolean {
  const sm = start.getHours() === 0 && start.getMinutes() === 0 && start.getSeconds() === 0;
  const em = end.getHours() === 0 && end.getMinutes() === 0 && end.getSeconds() === 0;
  const diff = (end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24);
  return sm && em && diff === 1;
}

function expandBirthdayEvents(
  event: AppointmentRow,
  startDate: Date,
  endDate: Date,
  birthdayByContactId: Map<string, string>,
): AppointmentRow[] {
  if (event.category !== "birthday" || !event.contact_id) return [event];

  const birthday = birthdayByContactId.get(event.contact_id);
  if (!birthday) return [event];

  const originalDate = new Date(event.start_time);
  const realBirthYear = new Date(birthday).getFullYear();
  const maxYear = realBirthYear + 99;
  const startYear = startDate.getFullYear();
  const endYear = Math.min(endDate.getFullYear(), maxYear);

  const instances: AppointmentRow[] = [];
  for (let year = startYear; year <= endYear; year++) {
    if (year === originalDate.getFullYear()) continue;
    const bd = new Date(originalDate); bd.setFullYear(year);
    const bdStart = new Date(bd); bdStart.setHours(0, 0, 0, 0);
    const bdEnd = new Date(bd); bdEnd.setHours(23, 59, 59, 999);
    const age = year - realBirthYear;
    instances.push({
      ...event, id: `${event.id}-birthday-${year}`,
      title: `${event.title} (${age}. Geburtstag)`,
      start_time: bdStart.toISOString(), end_time: bdEnd.toISOString(),
      is_all_day: true, _isBirthdayInstance: true, _originalId: event.id,
    });
  }

  return [event, ...instances];
}

const APPOINTMENT_TYPE_SELECT = "id, category, start_time, end_time, is_all_day, recurrence_rule";

/**
 * Nur die heutigen Terminarten für die Vorlagenwahl: Kategorien des Tages und
 * wiederkehrende Termine, die heute stattfinden – ohne Profile, Urlaube,
 * Teilnehmer oder externe Termine. Bereits geladene Kalenderdaten ersetzt das nicht.
 */
export async function fetchTodayAppointmentTypes(currentDate: Date, tenantId: string | undefined): Promise<string[]> {
  if (!tenantId) return [];
  const [startDate, endDate] = getDateRange(currentDate, "day");
  const dayStart = startDate.toISOString();
  const dayEnd = endDate.toISOString();
  const dayKey = currentDate.toISOString().split("T")[0];
  const [
    { data: regular, error: regularError },
    { data: recurring, error: recurringError },
    { data: categories },
  ] = await Promise.all([
    supabase.from("appointments")
      .select(APPOINTMENT_TYPE_SELECT)
      .eq("tenant_id", tenantId)
      .or(`and(start_time.lte.${dayEnd},end_time.gte.${dayStart}),and(start_time.gte.${dayStart},start_time.lte.${dayEnd})`)
      .is("recurrence_rule", null),
    supabase.from("appointments")
      .select(APPOINTMENT_TYPE_SELECT)
      .eq("tenant_id", tenantId)
      .lte("start_time", dayEnd)
      .or(`recurrence_end_date.is.null,recurrence_end_date.gte.${dayKey}`)
      .not("recurrence_rule", "is", null),
    supabase.from("appointment_categories").select("name, label").eq("tenant_id", tenantId),
  ]);
  if (regularError || recurringError) {
    debugConsole.error("Error fetching appointment types:", regularError || recurringError);
    return [];
  }
  return appointmentTypeLabelsForDay(
    [...(regular ?? []), ...(recurring ?? [])] as AppointmentTypeSource[],
    (categories ?? []) as AppointmentCategoryLabel[],
    startDate,
    endDate,
  );
}

export async function fetchCalendarData(currentDate: Date, view: string, tenantId: string | undefined): Promise<CalendarEvent[]> {
  if (!tenantId) return [];

  const [startDate, endDate] = getDateRange(currentDate, view);

  const [{ data: regular, error: e1 }, { data: recurring, error: e2 }] = await Promise.all([
    supabase
      .from("appointments")
      .select(APPOINTMENT_SELECT)
      .eq('tenant_id', tenantId)
      .or(`and(start_time.lte.${endDate.toISOString()},end_time.gte.${startDate.toISOString()}),and(start_time.gte.${startDate.toISOString()},start_time.lte.${endDate.toISOString()})`)
      .is("recurrence_rule", null)
      .order("start_time", { ascending: true }),
    supabase
      .from("appointments")
      .select(APPOINTMENT_SELECT)
      .eq('tenant_id', tenantId)
      .lte("start_time", endDate.toISOString())
      .or(`recurrence_end_date.is.null,recurrence_end_date.gte.${startDate.toISOString().split("T")[0]}`)
      .not("recurrence_rule", "is", null)
      .order("start_time", { ascending: true }),
  ]);

  if (e1 || e2) { debugConsole.error("Error fetching appointments:", e1 || e2); return []; }

  const regularAppointments: AppointmentRow[] = (regular as AppointmentRow[] | null) ?? [];
  const recurringAppointments: AppointmentRow[] = (recurring as AppointmentRow[] | null) ?? [];
  const appointmentsData: AppointmentRow[] = [...regularAppointments, ...recurringAppointments];

  // Process appointments
  const [
    { data: categoriesData },
    { data: userData },
    { data: teamProfiles, error: profileError },
  ] = await Promise.all([
    supabase.from("appointment_categories").select("id, name, label, color").eq('tenant_id', tenantId),
    supabase.auth.getUser(),
    supabase
      .from("profiles")
      .select("user_id, display_name")
      .eq('tenant_id', tenantId),
  ]);

  if (profileError) debugConsole.error('Error fetching calendar team profiles:', profileError);
  // leave_requests has no tenant_id or profiles FK: scope by the tenant's profile user IDs.
  const teamUserIds = (teamProfiles ?? []).map(profile => profile.user_id);
  const namesByUserId = new Map((teamProfiles ?? []).map(profile => [profile.user_id, profile.display_name]));
  const { data: leaveRequests, error: leaveError } = teamUserIds.length > 0
    ? await supabase.from('leave_requests')
        .select('id, user_id, start_date, end_date, status')
        .in('user_id', teamUserIds)
        .lte('start_date', endDate.toISOString().split('T')[0])
        .gte('end_date', startDate.toISOString().split('T')[0])
        // Eine beantragte Stornierung bleibt bis zur Entscheidung eine Abwesenheit.
        .in('status', ['approved', 'pending', 'cancel_requested'])
    : { data: [], error: null };
  if (leaveError) debugConsole.error('Error fetching calendar leave requests:', leaveError);

  const categoryMetadata = new Map<string, { id: string; color: string; label: string }>();
  (categoriesData as AppointmentCategoryRow[] | null)?.forEach((cat) => categoryMetadata.set(cat.name, { id: cat.id, color: cat.color, label: cat.label ?? cat.name }));

  const formattedEvents: CalendarEvent[] = [];

  const birthdayContactIds = Array.from(
    new Set(
      appointmentsData
        .filter((appointment) => appointment.category === "birthday" && appointment.contact_id)
        .map((appointment) => appointment.contact_id as string),
    ),
  );

  const { data: birthdayContacts } = birthdayContactIds.length > 0
    ? await supabase.from("contacts").select("id, birthday").in("id", birthdayContactIds)
    : { data: [] as ContactBirthdayRow[] };

  const birthdayByContactId = new Map<string, string>();
  for (const contact of (birthdayContacts as ContactBirthdayRow[] | null) ?? []) {
    if (contact.birthday) {
      birthdayByContactId.set(contact.id, contact.birthday);
    }
  }

  // Expand recurring & birthday events
  const expandedAppointments: AppointmentRow[] = [];
  for (const appointment of appointmentsData) {
    if (appointment.category === "birthday") {
      expandedAppointments.push(...expandBirthdayEvents(appointment, startDate, endDate, birthdayByContactId));
    } else {
      expandedAppointments.push(...expandRecurringAppointment(appointment, startDate, endDate));
    }
  }

  const sourceAppointmentIds = Array.from(new Set(expandedAppointments
    .map((a) => (a._originalId ?? a.id) as string).filter(Boolean)));

  const { data: contactsRows } = sourceAppointmentIds.length > 0
    ? await supabase.from("appointment_contacts").select("appointment_id, role, contacts (id, name)").in("appointment_id", sourceAppointmentIds)
    : { data: [] as AppointmentContactRow[] };

  const participantsByAppointmentId = new Map<string, Array<{ id: string; name: string; role: string }>>();
  for (const row of (contactsRows || []) as AppointmentContactRow[]) {
    const appointmentId = row.appointment_id;
    const existing = participantsByAppointmentId.get(appointmentId) || [];
    const contact = extractSingle(row.contacts);
    existing.push({ id: contact?.id || "", name: contact?.name || "Unknown", role: row.role || "participant" });
    participantsByAppointmentId.set(appointmentId, existing);
  }

  for (const appointment of expandedAppointments) {
    const startTime = new Date(appointment.start_time);
    const endTime = new Date(appointment.end_time);
    const durationHours = ((endTime.getTime() - startTime.getTime()) / (1000 * 60 * 60)).toFixed(1);
    const sourceId = appointment._originalId ?? appointment.id;
    const participants = participantsByAppointmentId.get(sourceId) || [];

    formattedEvents.push({
      id: appointment.id, title: appointment.title,
      description: appointment.description || undefined,
      time: appointment.is_all_day ? "Ganztägig" : startTime.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }),
      duration: appointment.is_all_day ? "Ganztägig" : `${durationHours}h`,
      date: startTime, endTime,
      location: appointment.location || undefined,
      type: (appointment.category as CalendarEvent["type"]) || "meeting",
      categoryLabel: appointment.category ? categoryMetadata.get(appointment.category)?.label : undefined,
      priority: (appointment.priority as CalendarEvent["priority"]) || "medium",
      participants, attendees: participants.length,
      _isRecurring: appointment._isRecurring, _originalId: appointment._originalId,
      category_color: appointment.category ? categoryMetadata.get(appointment.category)?.color : undefined,
      is_all_day: appointment.is_all_day || false,
      travel_minutes: appointment.travel_minutes ?? null,
      departure_buffer_minutes: appointment.departure_buffer_minutes ?? null,
      travel_mode: appointment.travel_mode ?? null,
      sourceScope: "internal",
      sourceId: appointment.category ? categoryMetadata.get(appointment.category)?.id : undefined,
    });
  }

  // External events
  const { data: externalEvents } = await supabase
    .from("external_events")
    .select(`id, title, description, start_time, end_time, location, all_day, recurrence_rule, external_calendars!inner (id, name, color, user_id, tenant_id)`)
    .or(`and(start_time.lte.${endDate.toISOString()},end_time.gte.${startDate.toISOString()}),and(start_time.gte.${startDate.toISOString()},start_time.lte.${endDate.toISOString()})`)
    .eq("external_calendars.tenant_id", tenantId)
    .order("start_time", { ascending: true });

  if (externalEvents) {
    const expandedExternal: ExternalEventRow[] = [];
    for (const ev of externalEvents as ExternalEventRow[]) expandedExternal.push(...expandRecurringAppointment(ev, startDate, endDate));

    for (const ext of expandedExternal) {
      const st = new Date(ext.start_time);
      let et = new Date(ext.end_time);
      const isAllDay = ext.all_day || isExternalAllDayEvent(st, et);
      if (isAllDay) { et = new Date(et); et.setDate(et.getDate() - 1); et.setHours(23, 59, 59, 999); }
      const dur = ((et.getTime() - st.getTime()) / (1000 * 60 * 60)).toFixed(1);
      const externalCalendar = extractSingle<ExternalCalendarJoinRow>(ext.external_calendars as ExternalCalendarJoinRow | ExternalCalendarJoinRow[] | null);
      formattedEvents.push({
        id: `external-${ext.id}`, title: `📅 ${ext.title}`,
        description: ext.description || undefined,
        time: isAllDay ? "Ganztägig" : st.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }),
        duration: isAllDay ? "Ganztägig" : `${dur}h`,
        date: st, endTime: et, location: ext.location || undefined,
        type: "appointment", priority: "medium", participants: [], attendees: 0,
        category_color: externalCalendar?.color || "#6b7280",
        is_all_day: isAllDay, _isExternal: true,
        sourceScope: "external",
        sourceId: externalCalendar?.id,
      });
    }
  }

  // Event planning blocked times
  const currentUserId = userData.user?.id;
  const { data: eventPlanningData } = await supabase
    .from("event_planning_dates")
    .select(`*, event_plannings (title, user_id)`)
    .gte("date_time", startDate.toISOString())
    .lte("date_time", endDate.toISOString())
    .eq("event_plannings.user_id", currentUserId ?? '');

  if (eventPlanningData) {
    for (const eventDate of eventPlanningData as EventPlanningRow[]) {
      const eventPlanning = extractSingle(eventDate.event_plannings);
      if (eventPlanning) {
        const st = new Date(eventDate.date_time);
        const et = new Date(st.getTime() + 2 * 60 * 60 * 1000);
        formattedEvents.push({
          id: `blocked-${eventDate.id}`, title: `🔒 ${eventPlanning.title}`,
          time: st.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }),
          duration: "2h", date: st, endTime: et, type: "blocked", priority: "medium",
          participants: [], attendees: 0, sourceScope: "system", sourceId: "event-planning",
        });
      }
    }
  }

  if (leaveRequests) {
    for (const leave of leaveRequests as LeaveRequestRow[]) {
      const ls = new Date(leave.start_date + "T00:00:00");
      const le = new Date(leave.end_date + "T23:59:59");
      const name = namesByUserId.get(leave.user_id) || "Mitarbeiter";
      const isAbsent = leave.status === "approved" || leave.status === "cancel_requested";
      const title = leave.status === "cancel_requested"
        ? `🏖️ ${name} - Urlaub (Stornierung beantragt)`
        : isAbsent ? `🏖️ ${name} - Urlaub` : `⏳ ${name} - Urlaubsantrag`;
      formattedEvents.push({
        id: `leave-${leave.id}`,
        title,
        time: "Ganztägig", duration: "Ganztägig", date: ls, endTime: le,
        type: isAbsent ? "vacation" : "vacation_request", priority: "low",
        is_all_day: true, participants: [], attendees: 0, sourceScope: "system", sourceId: "leave-requests",
      });
    }
  }

  return formattedEvents;
}

export function useCalendarData(currentDate: Date, view: string) {
  const { currentTenant } = useTenant();
  const queryClient = useQueryClient();

  // Stable query key based on date range, not exact date object
  const queryKey = useMemo(() => {
    const [start, end] = getDateRange(currentDate, view);
    return ["calendar-data", start.toISOString(), end.toISOString(), currentTenant?.id];
  }, [currentDate, view, currentTenant?.id]);

  const { data: baseAppointments = [], isLoading: loading, isError, refetch } = useQuery({
    queryKey,
    queryFn: () => fetchCalendarData(currentDate, view, currentTenant?.id),
    enabled: view !== "polls" && !!currentTenant,
    placeholderData: (previousData: CalendarEvent[] | undefined) => previousData,
    staleTime: 5 * 60 * 1000, // 5 minutes
    gcTime: 10 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  // Vom Büro gemeldete Änderungen gelten für alle Ansichten und die Detailansicht.
  const { data: changeAlerts = [] } = useQuery({
    queryKey: ["calendar-reported-changes", currentTenant?.id],
    enabled: !!currentTenant?.id,
    staleTime: 60_000,
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("appointment_change_alerts")
        .select("appointment_id, kind, new_start_time, new_location, message, created_at")
        .eq("tenant_id", currentTenant!.id)
        .gte("created_at", new Date(Date.now() - 30 * 86400000).toISOString())
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return data ?? [];
    },
  });

  const appointments = useMemo(() => {
    if (!changeAlerts.length) return baseAppointments;
    return baseAppointments.map((event) => {
      if (event.id.startsWith("external-") || event.id.startsWith("blocked-") || event.id.startsWith("leave-")) return event;
      const summary = summarizeReportedChanges(changeAlerts, event._originalId ?? event.id);
      if (!summary.newStartTime && !summary.newLocation && !summary.notes.length) return event;
      return {
        ...event,
        reportedChange: {
          newStartTime: summary.newStartTime ?? undefined,
          newLocation: summary.newLocation ?? undefined,
          notes: summary.notes,
        },
      };
    });
  }, [baseAppointments, changeAlerts]);

  useEffect(() => {
    if (view === "polls" || !currentTenant?.id) return;

    const prefetchOffset = view === "month" ? 30 : view === "week" ? 7 : 1;
    const prefetchDates = [
      new Date(currentDate.getTime() + prefetchOffset * 24 * 60 * 60 * 1000),
      new Date(currentDate.getTime() - prefetchOffset * 24 * 60 * 60 * 1000),
    ];

    for (const date of prefetchDates) {
      const [start, end] = getDateRange(date, view);
      queryClient.prefetchQuery({
        queryKey: ["calendar-data", start.toISOString(), end.toISOString(), currentTenant.id],
        queryFn: () => fetchCalendarData(date, view, currentTenant.id),
        staleTime: 5 * 60 * 1000,
      });
    }
  }, [currentDate, currentTenant?.id, queryClient, view]);

  const refreshAppointments = () => {
    refetch();
    queryClient.invalidateQueries({ queryKey: ["calendar-reported-changes"] });
  };

  return { appointments, loading, isError, refreshAppointments };
}
