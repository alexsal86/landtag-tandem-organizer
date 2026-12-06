import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { STALE_TIME } from "@/lib/query-cache";
import { useAuth } from "@/hooks/useAuth";
import { useTenant } from "@/hooks/useTenant";
import { useResolvedUserRole } from "@/hooks/useResolvedUserRole";
import type { AppointmentPreparation } from "@/hooks/useAppointmentPreparation";
import type { AppointmentData, DashboardData } from "@/hooks/useDashboardAppointmentsData";
import type { Tables } from "@/integrations/supabase/types";
import { supabase } from "@/integrations/supabase/client";
import { dashboardBriefingState } from "@/features/appointments/briefing";
import { DeputyAppointmentDetails } from "./DeputyAppointmentDetails";
import { DeputyFocusCardView } from "./DeputyFocusCardView";
import { officeFeedbackDraftKey } from "@/features/appointments/briefing/officeFeedbackDraft";
import { mergeLegacy } from "@/features/appointments/briefing/briefingModel";
import { resolveBriefingKeyPoint } from "@/features/appointments/briefingKeyPoints";
import { applyReportedStart, summarizeReportedChanges, type MinimalChangeAlert } from "@/features/appointments/change-alerts/changeModel";
import {
  departureFrom, focusCardState, focusSettingsColumns, isWithinFocusWindow, pickFocusAppointment, resolveFocusTravel,
} from "@/features/appointments/dashboardFocus";
import { buildFocusCardModel } from "@/features/appointments/focusCardModel";
import { useDepartureBuffer } from "@/features/appointments/departureBuffer";
import { berlinDayKey } from "@/utils/berlinDate";
import { stripHtml } from "@/utils/textDiff";
import { useTravelEstimate } from "@/features/appointments/components/useTravelEstimate";
import { useTransitConnection } from "@/features/appointments/transit/useTransitConnection";

type PreparationData = AppointmentPreparation["preparation_data"];
const text = (value?: string | null) => typeof value === "string" ? stripHtml(value) : "";

type CalendarInfo = Pick<Tables<"appointments">, "id" | "category" | "status" | "briefing_status" | "description" | "contact_id" | "location" | "user_id">;
type Candidate = AppointmentData & { original: string; category?: string | null; status?: string | null };

export function DeputyAppointmentFocus({ data, now, alerts }: {
  data: DashboardData; now: Date; alerts: MinimalChangeAlert[];
}) {
  const { currentTenant } = useTenant();
  const { user } = useAuth();
  const { isAbgeordneter } = useResolvedUserRole();
  const tenant = currentTenant?.id;
  const candidates = [...(data.nextTimedAppointments ?? []), ...data.appointments, ...data.tomorrowAppointments];
  const ids = [...new Set(candidates.filter(appointment => !appointment.is_all_day).map(appointment => appointment.id))].sort();
  const metadata = useQuery({
    queryKey: ["appointment-briefing", "dashboard-focus-status", tenant, user?.id, ids],
    enabled: !!tenant && ids.length > 0,
    // Kein eigenes Polling: "appointment-briefing" wird bereits über
    // useDashboardRealtime invalidiert; der gemeinsame Ticker (useSharedNow)
    // sorgt im Fokus-Widget für die zeitgesteuerte Neuberechnung.
    staleTime: STALE_TIME.LIST_WITH_REALTIME,
    queryFn: async () => {
      const { data, error } = await supabase.from("appointments").select("id,category,status,briefing_status,description,contact_id,location,user_id")
        .eq("tenant_id", tenant!).in("id", ids);
      if (error) throw error;
      return data;
    },
  });
  const byId = new Map<string, CalendarInfo>();
  for (const row of metadata.data ?? []) byId.set(row.id, row);
  const effective: Candidate[] = candidates.map(row => {
    const info = byId.get(row.id);
    const changes = summarizeReportedChanges(alerts, row.id);
    return {
      ...applyReportedStart(row, changes.newStartTime),
      original: row.start_time,
      location: changes.newLocation || row.location || info?.location || undefined,
      category: info?.category ?? row.category, status: info?.status ?? row.status,
    };
  });
  const focus = pickFocusAppointment(effective, now);
  const internal = focus.appointment ? byId.get(focus.appointment.id) : undefined;
  const externalId = !internal ? focus.appointment?.id.replace(/^external-/, "") : undefined;
  const externalOwner = useQuery({
    queryKey: ["dashboard-focus-external-owner", tenant, user?.id, externalId],
    enabled: focus.running && !!externalId && !!tenant && !!user?.id && isAbgeordneter && metadata.isSuccess,
    queryFn: async () => {
      const { data, error } = await supabase.from("external_events").select("id,external_calendars!inner(user_id,tenant_id)")
        .eq("id", externalId!).eq("external_calendars.tenant_id", tenant!).eq("external_calendars.user_id", user!.id).maybeSingle();
      if (error) throw error;
      return !!data;
    },
  });
  if (!focus.appointment || !tenant || !isWithinFocusWindow(focus.appointment.start_time, now)) return null;
  const cardState = focusCardState({
    hasAppointment: true, hasTenant: true, pending: metadata.isPending, error: metadata.isError,
  });
  if (cardState === "loading") return null;
  const afterInfo = focus.after ? byId.get(focus.after.id) : undefined;
  const draftKey = isAbgeordneter && user && (internal ? internal.user_id === user.id : externalOwner.data)
    ? officeFeedbackDraftKey(tenant, user.id, `${internal ? "appointment" : "external_event"}:${focus.appointment.id.replace(/^external-/, "")}`)
    : undefined;
  return <FocusCard key={`${tenant}:${user?.id}:${focus.appointment.id}`} appointment={focus.appointment} now={now}
    running={focus.running} after={focus.after} tenant={tenant} briefingStatus={internal?.briefing_status}
    internal={!!internal} description={internal?.description} contactId={internal?.contact_id} draftKey={draftKey}
    afterStatus={afterInfo?.briefing_status} afterInternal={!!afterInfo} dataIncomplete={cardState === "reduced"} />;
}

function FocusCard({ appointment, now, running, after, tenant, briefingStatus, internal, description, contactId, draftKey, afterStatus, afterInternal, dataIncomplete }: {
  appointment: Candidate; now: Date; running: boolean; after?: Candidate; tenant: string;
  briefingStatus?: string; internal: boolean; description?: string | null; contactId?: string | null; draftKey?: string; afterStatus?: string; afterInternal: boolean; dataIncomplete?: boolean;
}) {
  const id = appointment.id;
  const bufferMinutes = useDepartureBuffer();
  // „🚆 Bahn“ fragt erst auf Klick zwischen Büro und Terminort ab.
  const [showTransit, setShowTransit] = useState(false);
  const approved = briefingStatus === "approved" || briefingStatus === "completed";
  const details = useQuery({
    queryKey: ["appointment-briefing", "dashboard-focus", tenant, id, approved],
    enabled: internal,
    staleTime: 20_000,
    queryFn: async () => {
      const [settings, planning, prep, linked] = await Promise.all([
        supabase.from("appointments").select(focusSettingsColumns).eq("tenant_id", tenant).eq("id", id).maybeSingle(),
        supabase.from("event_planning_dates").select("event_plannings!inner(id,tenant_id,location)")
          .eq("appointment_id", id).eq("is_confirmed", true).eq("event_plannings.tenant_id", tenant).limit(1).maybeSingle(),
        approved ? supabase.from("appointment_preparations").select("id,preparation_data,notes")
          .eq("tenant_id", tenant).eq("appointment_id", id).eq("is_archived", false)
          .order("updated_at", { ascending: false }).limit(1).maybeSingle() : null,
        supabase.from("appointment_contacts").select("contacts!inner(id,tenant_id)")
          .eq("appointment_id", id).eq("contacts.tenant_id", tenant).order("contact_id").limit(1).maybeSingle(),
      ]);
      return { settings: settings.data, planning: planning.data?.event_plannings, prep: prep?.data, linked: linked.data?.contacts };
    },
  });
  const info = details.data;
  const pd = (info?.prep?.preparation_data ?? {}) as PreparationData;
  const primaryId = pd.contact_id || pd.conversation_partners?.[0]?.contact_id || contactId || info?.linked?.id;
  const person = useQuery({
    queryKey: ["appointment-focus-contact", tenant, id, primaryId],
    enabled: internal && !!primaryId,
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("contact_briefing_memory").select("id,content,question,answer")
        .eq("tenant_id", tenant).eq("contact_id", primaryId!).order("updated_at", { ascending: false }).limit(2);
      if (error) throw error;
      return data;
    },
  });

  const ready = approved && !!info?.prep;
  const compact = ready ? mergeLegacy(pd) : undefined;
  const briefingPoints = [...new Set([compact?.compact_goal, compact?.compact_positions, compact?.compact_facts]
    .flatMap(value => text(value).split("\n")).map(value => value.replace(/^[-•*]\s*/, "").trim()).filter(Boolean))].slice(0, 3);
  const afterTravel = useQuery({
    queryKey: ["appointment-briefing", "dashboard-focus-travel", tenant, after?.id, afterStatus],
    enabled: !!after && afterInternal,
    queryFn: async () => {
      const [settings, prep] = await Promise.all([
        supabase.from("appointments").select("travel_minutes").eq("tenant_id", tenant).eq("id", after!.id).maybeSingle(),
        ["approved", "completed"].includes(afterStatus ?? "")
          ? supabase.from("appointment_preparations").select("preparation_data").eq("tenant_id", tenant).eq("appointment_id", after!.id)
            .eq("is_archived", false).order("updated_at", { ascending: false }).limit(1).maybeSingle()
          : null,
      ]);
      return { calendar: settings.data, briefing: prep?.data?.preparation_data as PreparationData | null };
    },
  });
  const model = buildFocusCardModel({
    appointment, now, running, ready, briefingPoints, bufferMinutes,
    settings: info?.settings,
    preparation: info?.prep?.preparation_data as PreparationData | null | undefined,
    resolveRef: ref => resolveBriefingKeyPoint(ref, pd),
    next: after ? {
      start_time: after.start_time,
      end_time: after.end_time,
      travel_minutes: afterTravel.data?.calendar?.travel_minutes ?? null,
      bufferMinutes,
    } : null,
  });
  const briefing = dashboardBriefingState(briefingStatus, !!info?.prep, { hideNotRequested: true });
  const calendar = `/calendar?date=${berlinDayKey(appointment.start_time)}&highlight=${encodeURIComponent(internal ? id : `external-${id.replace(/^external-/, "")}`)}`;
  const location = appointment.location || info?.planning?.location;
  const destination = location?.trim() && !/^(digital|online|telefon|virtuell)\b|:\/\//i.test(location.trim()) ? location.trim() : null;
  const address = useQuery({
    queryKey: ["appointment-focus-address", tenant, destination],
    enabled: !!destination && (model.mode === "detailed" || model.mode !== "hint" && !running),
    staleTime: 60_000,
    queryFn: async () => {
      const { data } = await supabase.from("appointment_locations").select("address").eq("tenant_id", tenant)
        .eq("name", destination!).eq("is_active", true).limit(1).maybeSingle();
      return data?.address?.trim() || destination;
    },
  });
  const route = destination ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address.data || destination)}` : null;
  // Büro (Wahlkreis-/Landtagsadresse) und Terminort aus derselben Quelle wie die
  // Fahrtzeit-Schätzung; die Abfrage startet erst mit dem Klick auf „Bahn“.
  const travelEstimate = useTravelEstimate(destination, { enabled: showTransit });
  const transit = useTransitConnection({
    from: travelEstimate.originAddress,
    to: travelEstimate.destinationAddress,
    departure: new Date(appointment.start_time),
    enabled: showTransit,
  });
  const afterDeparture = running && after && afterTravel.data
    ? departureFrom(after.start_time, resolveFocusTravel(afterTravel.data.calendar?.travel_minutes, afterTravel.data.briefing))
    : null;
  const wordCount = compact ? Object.entries(compact).filter(([key]) => key !== "compact_debrief")
    .flatMap(([, value]) => text(value).split(/\s+/)).filter(Boolean).length + text(info?.prep?.notes).split(/\s+/).filter(Boolean).length : 0;
  const reading = Math.max(1, Math.ceil(wordCount / 200));
  const briefingPath = info?.prep ? `/appointment-preparation/${info.prep.id}?view=briefing` : null;
  const memory = person.data ?? [];
  const contribution = text(model.contribution);
  const briefingLabel = briefingStatus !== "undecided" && briefing
    ? ready ? "Briefing liegt bereit" : briefing.label
    : null;

  return <DeputyFocusCardView
    appointment={appointment}
    now={now}
    running={running}
    status={model.status}
    mode={model.mode}
    ready={model.ready}
    location={location}
    contribution={contribution}
    departure={model.departure}
    due={model.due}
    imminent={model.imminent}
    overdueMinutes={model.overdueMinutes}
    bufferMinutes={model.bufferMinutes}
    countdown={model.countdown}
    conflict={model.conflict}
    route={route}
    points={model.points}
    memory={memory}
    readingMinutes={reading}
    briefingLabel={briefingLabel}
    description={description}
    calendarPath={calendar}
    briefingPath={briefingPath}
    draftKey={draftKey}
    after={after ? {
      title: after.title,
      start_time: after.start_time,
      href: `/calendar?date=${berlinDayKey(after.start_time)}&highlight=${encodeURIComponent(afterInternal ? after.id : `external-${after.id.replace(/^external-/, "")}`)}`,
      departure: afterDeparture?.at ?? null,
    } : null}
    details={<DeputyAppointmentDetails tenant={tenant}
      contactId={info?.settings?.dashboard_contact_id} contribution={contribution}
      dressCode={model.dressCode ?? undefined} travel={model.travel.value ?? undefined} route={route}
      weatherLocation={address.data || destination} addressPending={!!destination && address.isPending}
      appointmentStart={appointment.start_time}
      transit={{
        active: showTransit,
        loading: transit.loading,
        connection: transit.connection,
        onToggle: () => setShowTransit(value => !value),
      }} />}
    dataIncomplete={dataIncomplete}
  />;
}
