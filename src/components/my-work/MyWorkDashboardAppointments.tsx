import { DashboardBirthdays } from "./DashboardBirthdays";
import { AppointmentChangeMenu, useAlerts as useChangeAlerts } from "@/features/appointments/change-alerts/AppointmentChangeAlerts";
import { applyReportedStart, pickAppointmentChanges, shiftEndWithStart, summarizeReportedChanges } from "@/features/appointments/change-alerts/changeModel";
import { useWorkspaceView } from "@/contexts/WorkspaceViewContext";
import { nextAppointmentLabel } from "@/utils/dashboard/occasions";
import { appointmentCountdown, appointmentProgress, dashboardTimelineState, hasAppointmentEnded, showTimelineNowMarker, timelineNowIndex } from "@/utils/dashboard/daySummary";
import { useQuery } from "@tanstack/react-query";
import { useResolvedUserRole } from "@/hooks/useResolvedUserRole";
import { dashboardBriefingState } from "@/features/appointments/briefing";
import { AppointmentBriefingStatusCard } from "@/features/appointments/briefing/AppointmentBriefingStatusCard";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { addDays, format, isSameDay } from "date-fns";
import { de } from "date-fns/locale";
import { useNavigate } from "react-router-dom";
import { X, Download, MapPin, Check, CircleAlert, Video, Users, Clock, PencilLine, MessageSquare } from "lucide-react";
import { AvatarStack } from "@/components/ui/AvatarStack";
import { getLucideIcon } from "@/utils/iconUtils";
import { Separator } from "@/components/ui/separator";
import { AppointmentBriefingView } from "@/components/appointment-preparations/AppointmentBriefingView";
import { generateBriefingPdf } from "@/components/appointment-preparations/briefingPdfGenerator";
import type { AppointmentPreparation } from "@/hooks/useAppointmentPreparation";
import { getSpecialDayHint } from "@/utils/dashboard/specialDays";
import { type DashboardData } from "@/hooks/useDashboardData";
import { sanitizeRichHtml } from "@/utils/htmlSanitizer";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { useTenant } from "@/hooks/useTenant";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { STALE_TIME } from "@/lib/query-cache";
import {
  APPOINTMENT_REQUEST_APPOINTMENT_MARKER,
  APPOINTMENT_REQUEST_LOCATION_MARKER,
  APPOINTMENT_REQUEST_REQUESTER_MARKER,
  APPOINTMENT_REQUEST_START_MARKER,
  APPOINTMENT_REQUEST_TITLE_MARKER,
} from "@/features/appointments/requestMarkers";

interface Props {
  data: DashboardData;
}

interface ParticipantItem {
  user_id: string;
  display_name: string | null;
  avatar_url: string | null;
  badge_color: string | null;
}

interface AppointmentRequestItem {
  decisionId: string;
  decisionDescription: string | null;
  appointmentId: string | null;
  appointmentTitle: string;
  appointmentStart: string | null;
  appointmentLocation: string | null;
  requester: string | null;
  responseType: "yes" | "no" | "question" | null;
  myParticipantId: string | null;
  myHasResponded: boolean;
}

const SPECIAL_DAY_DISMISSALS_STORAGE_KEY = "mywork-dashboard-special-day-dismissals";

interface StoredSpecialDayDismissal {
  hiddenUntilDate: string;
}

const getSpecialDayDismissals = (): Record<string, StoredSpecialDayDismissal> => {
  if (typeof window === "undefined") return {};

  try {
    const rawValue = window.localStorage.getItem(SPECIAL_DAY_DISMISSALS_STORAGE_KEY);
    if (!rawValue) return {};

    const parsed = JSON.parse(rawValue);
    if (!parsed || typeof parsed !== "object") return {};

    return Object.entries(parsed).reduce<Record<string, StoredSpecialDayDismissal>>((acc, [key, value]) => {
      if (
        value &&
        typeof value === "object" &&
        typeof (value as StoredSpecialDayDismissal).hiddenUntilDate === "string"
      ) {
        acc[key] = { hiddenUntilDate: (value as StoredSpecialDayDismissal).hiddenUntilDate };
      }
      return acc;
    }, {});
  } catch {
    return {};
  }
};

const setSpecialDayDismissals = (dismissals: Record<string, StoredSpecialDayDismissal>) => {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(SPECIAL_DAY_DISMISSALS_STORAGE_KEY, JSON.stringify(dismissals));
};

const buildSpecialDayDismissalKey = (name: string, targetDate: string) => `${name}::${targetDate}`;

const extractMarkerValue = (description: string | null | undefined, marker: string): string | null => {
  if (!description) return null;
  const line = description.split("\n").find((l) => l.startsWith(marker));
  return line ? line.slice(marker.length).trim() || null : null;
};

const getAppointmentIdFromDescription = (description: string | null | undefined): string | null =>
  extractMarkerValue(description, APPOINTMENT_REQUEST_APPOINTMENT_MARKER);

const getRequestedStartFromDescription = (description: string | null | undefined): string | null =>
  extractMarkerValue(description, APPOINTMENT_REQUEST_START_MARKER);

const getRequestedTitleFromDescription = (description: string | null | undefined): string | null =>
  extractMarkerValue(description, APPOINTMENT_REQUEST_TITLE_MARKER);

const getRequestedLocationFromDescription = (description: string | null | undefined): string | null =>
  extractMarkerValue(description, APPOINTMENT_REQUEST_LOCATION_MARKER);

const getRequesterFromDescription = (description: string | null | undefined): string | null =>
  extractMarkerValue(description, APPOINTMENT_REQUEST_REQUESTER_MARKER);

export const DashboardAppointments = ({ data }: Props) => {
  const navigate = useNavigate();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    // Countdown, Restminuten und Uhrzeit zeigen nur Minuten – 30 s halten die Anzeige
    // aktuell, ohne das Panel jede Sekunde neu zu rendern.
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const { currentTenant } = useTenant();
  const { data: changeAlerts = [] } = useChangeAlerts();
  const { isDeputyView, isEmployeeView } = useWorkspaceView();
  const { isAdmin: canDecideBriefing } = useResolvedUserRole();
  const [briefingDecision, setBriefingDecision] = useState<{ id: string; title: string; start_time: string } | null>(null);
  const { appointments, isShowingTomorrow, tomorrowAppointments, specialDays, isLoading } = data;

  const [preparations, setPreparations] = useState<Map<string, AppointmentPreparation>>(new Map());
  const [preparationsError, setPreparationsError] = useState(false);
  const [preparationsLoaded, setPreparationsLoaded] = useState(false);
  const [expandedBriefingId, setExpandedBriefingId] = useState<string | null>(null);
  const [openedBriefings, setOpenedBriefings] = useState<Set<string>>(() => new Set());
  const [participants, setParticipants] = useState<Map<string, ParticipantItem[]>>(new Map());
  const allAppointments = useMemo(
    () => [...appointments, ...tomorrowAppointments],
    [appointments, tomorrowAppointments],
  );

  // Status, Countdown und Fortschritt folgen der gemeldeten Zeit des Büros –
  // in der Abgeordneten- wie in der Mitarbeiteransicht.
  const effectiveAppointments = useMemo(() => {
    if (!changeAlerts.length) return allAppointments;
    return allAppointments.map((appointment) => {
      const summary = summarizeReportedChanges(changeAlerts, appointment.id);
      return summary.newStartTime ? applyReportedStart(appointment, summary.newStartTime) : appointment;
    });
  }, [allAppointments, changeAlerts]);
  const effectiveAppointmentById = useMemo(
    () => new Map(effectiveAppointments.map((appointment) => [appointment.id, appointment])),
    [effectiveAppointments],
  );

  const timeline = dashboardTimelineState(effectiveAppointments, now);
  const nextId = timeline.nextId;
  const appointmentIds = useMemo(() => allAppointments.map(appointment => appointment.id), [allAppointments]);
  const briefingAssignments = useQuery<Map<string, string>>({
    queryKey: ["appointment-briefing", "dashboard-status", currentTenant?.id, appointmentIds],
    enabled: !!currentTenant?.id && appointmentIds.length > 0,
    staleTime: STALE_TIME.LIST_WITH_REALTIME,
    // Kein Polling: useDashboardAppointmentsData im selben Tab hält die geteilte
    // Realtime-Subscription offen, die "appointment-briefing" bei appointments-Änderungen invalidiert.
    queryFn: async () => {
      const { data, error } = await supabase.from("appointments").select("id,briefing_status")
        .eq("tenant_id", currentTenant!.id).in("id", appointmentIds);
      if (error) throw error;
      return new Map<string, string>((data ?? []).map(appointment => [appointment.id, appointment.briefing_status]));
    },
  });

  const briefingStatusKey = [...(briefingAssignments.data?.entries() ?? [])]
    .map(([id, status]) => id + ":" + status).sort().join("|");

  // Fetch linked contacts as participants (only internal appointments have entries)
  useEffect(() => {
    let cancelled = false;
    const ids = allAppointments.map((a) => a.id);
    if (ids.length === 0) {
      setParticipants(new Map());
      return;
    }
    (async () => {
      const { data: rows, error } = await supabase
        .from("appointment_contacts")
        .select("appointment_id, contact_id, contacts(name, avatar_url)")
        .in("appointment_id", ids);
      if (cancelled || error) return;
      const map = new Map<string, ParticipantItem[]>();
      for (const r of rows ?? []) {
        const c = r.contacts as { name: string | null; avatar_url: string | null } | null;
        const list = map.get(r.appointment_id) ?? [];
        list.push({
          user_id: r.contact_id,
          display_name: c?.name ?? null,
          avatar_url: c?.avatar_url ?? null,
          badge_color: null,
        });
        map.set(r.appointment_id, list);
      }
      setParticipants(map);
    })();
    return () => {
      cancelled = true;
    };
  }, [allAppointments]);

  // Fetch preparations for today's appointments
  useEffect(() => {
    let cancelled = false;
    setPreparations(new Map());
    setPreparationsLoaded(false);
    setPreparationsError(false);
    const fetchPreparations = async () => {
      if (!currentTenant?.id || allAppointments.length === 0) return;
      const aptIds = allAppointments.map((a) => a.id);
      try {
        const { data: preps, error } = await supabase
          .from("appointment_preparations")
          .select("*")
          .in("appointment_id", aptIds)
          .eq("is_archived", false)
          .eq("tenant_id", currentTenant.id);
        if (error) throw error;
        if (cancelled) return;
        if (preps && preps.length > 0) {
          const prepMap = new Map<string, AppointmentPreparation>();
          for (const p of preps) {
            prepMap.set(p.appointment_id, {
              id: p.id,
              title: p.title,
              status: p.status,
              notes: p.notes,
              appointment_id: p.appointment_id,
              template_id: p.template_id,
              tenant_id: p.tenant_id,
              created_by: p.created_by,
              created_at: p.created_at,
              updated_at: p.updated_at,
              is_archived: p.is_archived,
              archived_at: p.archived_at,
              preparation_data: (p.preparation_data ?? {}) as AppointmentPreparation["preparation_data"],
              checklist_items: (p.checklist_items ?? []) as AppointmentPreparation["checklist_items"],
            });
          }
          setPreparations(prepMap);
        }
        setPreparationsLoaded(true);
      } catch {
        if (!cancelled) setPreparationsError(true);
      }
    };
    fetchPreparations();
    return () => {
      cancelled = true;
    };
  }, [currentTenant?.id, allAppointments, briefingStatusKey]);

  const specialDayHint = useMemo(() => getSpecialDayHint(new Date(), specialDays), [specialDays]);
  const [isSpecialDayHintVisible, setIsSpecialDayHintVisible] = useState(true);

  useEffect(() => {
    if (!specialDayHint) {
      setIsSpecialDayHintVisible(false);
      return;
    }

    const dismissalKey = buildSpecialDayDismissalKey(specialDayHint.name, specialDayHint.targetDate);
    const dismissals = getSpecialDayDismissals();
    const dismissal = dismissals[dismissalKey];

    if (!dismissal) {
      setIsSpecialDayHintVisible(true);
      return;
    }

    if (specialDayHint.isToday || dismissal.hiddenUntilDate < specialDayHint.targetDate) {
      delete dismissals[dismissalKey];
      setSpecialDayDismissals(dismissals);
      setIsSpecialDayHintVisible(true);
      return;
    }

    setIsSpecialDayHintVisible(false);
  }, [specialDayHint]);

  const dismissSpecialDayHint = useCallback(() => {
    if (!specialDayHint) return;

    const dismissalKey = buildSpecialDayDismissalKey(specialDayHint.name, specialDayHint.targetDate);
    const dismissals = getSpecialDayDismissals();
    dismissals[dismissalKey] = { hiddenUntilDate: specialDayHint.targetDate };
    setSpecialDayDismissals(dismissals);
    setIsSpecialDayHintVisible(false);
  }, [specialDayHint]);

  const renderAppointment = (apt: DashboardData["appointments"][number], isTodayGroup: boolean) => {
    const aptDate = format(new Date(apt.start_time), "yyyy-MM-dd");
    const effectiveApt = effectiveAppointmentById.get(apt.id) ?? apt;
    const active = isTodayGroup && timeline.runningIds.has(apt.id);
    const ended = hasAppointmentEnded(effectiveApt, now);
    const isNext = apt.id === nextId;
    const highlighted = active || (isNext && timeline.highlightNext);
    const progress = active ? appointmentProgress(effectiveApt, now) : null;
    const hasPrep = preparations.has(apt.id);
    const prep = preparations.get(apt.id);
    const isBriefingExpanded = expandedBriefingId === apt.id;
    const start = new Date(apt.start_time);
    const end = apt.end_time ? new Date(apt.end_time) : null;
    const changes = pickAppointmentChanges(changeAlerts, apt.id);
    const changedStartDate = changes?.time?.new_start_time ? new Date(changes.time.new_start_time) : null;
    const changedStart = changedStartDate && !Number.isNaN(changedStartDate.getTime()) ? changedStartDate : null;
    const changedEndIso = changedStart ? shiftEndWithStart(apt.start_time, apt.end_time, changedStart.toISOString()) : null;
    const changedEndDate = changedEndIso ? new Date(changedEndIso) : null;
    const changedEnd = changedEndDate && !Number.isNaN(changedEndDate.getTime()) ? changedEndDate : null;
    const displayStart = changedStart ?? start;
    const displayEnd = changedEnd ?? end;
    const changedLocation = changes?.location?.new_location?.trim() || null;
    const effectiveLocation = changedLocation ?? apt.location;
    let meetingUrl: string | null = null;
    try {
      const locationUrl = new URL(apt.location?.trim() ?? "");
      if (
        locationUrl.protocol === "https:" &&
        /(^|\.)(meet\.google\.com|zoom\.us|teams\.microsoft\.com|teams\.live\.com|webex\.com|meet\.jit\.si)$/.test(
          locationUrl.hostname,
        )
      ) {
        meetingUrl = locationUrl.href;
      }
    } catch {
      /* Location is a place rather than a meeting URL. */
    }
    const showLocation = !ended && !!effectiveLocation && !meetingUrl;
    const participantList = participants.get(apt.id) ?? [];
    const briefingStatus = briefingAssignments.data?.get(apt.id);
    const briefingState = dashboardBriefingState(briefingStatus, hasPrep, { hideNotRequested: isDeputyView });
    const statusError = preparationsError || briefingAssignments.isError;
    const statusLoading = !preparationsLoaded || briefingAssignments.isPending;
    const badgeLabel = statusError ? "Briefing-Status nicht verfügbar"
      : statusLoading ? "Briefing wird geprüft" : briefingState?.label;
    const badgeClass = statusError || statusLoading ? "bg-muted text-muted-foreground"
      : briefingState?.kind === "missing" ? "bg-destructive/10 text-destructive"
      : briefingState?.kind === "ready" ? "bg-palette-green/15 text-palette-green"
      : briefingState?.kind === "pending" ? "bg-palette-amber/15 text-palette-amber"
      : "bg-muted text-muted-foreground";
    const BadgeIcon = statusError || briefingState?.kind === "missing" ? CircleAlert
      : briefingState?.kind === "ready" ? Check : briefingState?.kind === "pending" ? Clock : PencilLine;
    const canOpenBriefing = !statusError && !statusLoading && briefingState?.canOpen;
    const canChooseBriefing = canDecideBriefing && !statusError && !statusLoading
      && (briefingStatus === "undecided" || briefingStatus === "none");
    const row = (
      <div className={cn("relative", ended && "opacity-55")}
        title={isEmployeeView ? "Rechtsklick: Terminänderung melden" : undefined}>
        <span aria-hidden="true" className={cn(
          "absolute -left-5 z-10 h-3 w-3 rounded-full border-2",
          ended ? "top-3" : "top-[18px]",
          ended ? "border-muted-foreground bg-muted-foreground"
            : highlighted ? "border-[#397d16] bg-[#397d16]"
            : "border-border bg-card",
        )}>
          {highlighted && <span className="absolute -inset-0.5 rounded-full bg-[#55ad21] blur-[1px] animate-ring motion-reduce:hidden" />}
        </span>
        <div
          className={`relative grid grid-cols-[3.25rem_minmax(0,1fr)] @min-[32rem]:grid-cols-[3.25rem_minmax(0,1fr)_auto] gap-x-3 rounded-lg px-3 ${ended ? "gap-y-1 py-1.5" : "gap-y-2 py-3"} transition-colors hover:bg-muted/40 focus-within:bg-muted/40 ${highlighted ? "bg-[#eaf5df]" : ""}`}
        >
          <button
            type="button"
            className="absolute inset-0 rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
            aria-label={`Termindetails öffnen: ${apt.title}`}
            onClick={() => navigate(`/calendar?date=${aptDate}&event=${apt.id}`)}
          />
          <div className="pointer-events-none relative tabular-nums">
            <p
              className={cn(
                apt.is_all_day ? "text-body font-medium" : highlighted ? "text-body-lg font-semibold text-[#397d16]" : "text-body-lg font-normal text-foreground",
                ended && "text-muted-foreground",
              )}
            >
              {apt.is_all_day ? "Ganztägig" : changedStart ? (
                <span className="inline-flex flex-wrap items-baseline gap-1">
                  <span className="text-muted-foreground line-through decoration-destructive/70 decoration-2">{format(start, "HH:mm")}</span>
                  <span className="font-semibold text-destructive">{format(changedStart, "HH:mm")}</span>
                </span>
              ) : format(start, "HH:mm")}
            </p>
            {changedStart && !isSameDay(changedStart, start) && (
              <p className="text-caption text-destructive/90">
                {format(changedStart, "d. MMM.", { locale: de })}
              </p>
            )}
            {!ended && !apt.is_all_day && displayEnd && displayEnd > displayStart && (
              <p className={cn("text-caption", changedEnd ? "text-destructive/90" : "text-muted-foreground/80")}>
                {isSameDay(displayStart, displayEnd) ? "" : format(displayEnd, "d. MMM. ", { locale: de })}
                {format(displayEnd, "HH:mm")}
              </p>
            )}
          </div>
          <div className="pointer-events-none relative min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <p className={cn(
                "break-words text-foreground",
                highlighted ? "text-card-title font-semibold" : "text-body-lg font-medium",
                ended && "line-through",
              )}>{apt.title}</p>
              {changeAlerts.some((a) => a.appointment_id === apt.id) && (
                <span className="rounded-pill bg-destructive/10 px-2 text-caption font-medium text-destructive">Kurzfristig geändert</span>
              )}
            </div>
            {!!changes?.notes.length && (
              <div className="mt-1 flex flex-wrap gap-1.5">
                {changes.notes.map((note) => (
                  <span key={note.id} className="inline-flex max-w-full items-center gap-1 rounded-pill bg-palette-amber/15 px-2 py-0.5 text-caption text-palette-amber">
                    <MessageSquare className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span className="truncate">{note.message.trim()}</span>
                  </span>
                ))}
              </div>
            )}
            {(active || isNext || showLocation || participantList.length > 0) && (
              <div className="mt-0.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-caption text-muted-foreground">
                {(active || isNext || showLocation) && <span className="flex flex-wrap items-baseline gap-1">
                  {(active || isNext) && <span className="font-semibold text-[#397d16]">{active ? 'Läuft gerade' : 'Als Nächstes'}</span>}
                  {(active || isNext) && showLocation && <span className="text-black" aria-hidden="true">·</span>}
                  {showLocation && <span className="inline-flex items-start gap-1.5">{!active && !isNext && <MapPin className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />}<span className="break-words">{changedLocation ? <>{apt.location && <span className="text-muted-foreground line-through decoration-destructive/70">{apt.location}</span>}{apt.location ? " " : null}<span className="font-medium text-destructive">{changedLocation}</span></> : apt.location}</span></span>}
                  {progress && <><span className="text-black" aria-hidden="true">·</span><span>noch {progress.remainingMinutes} {progress.remainingMinutes === 1 ? 'Minute' : 'Minuten'}</span></>}
                </span>}
                {participantList.length > 0 && (
                  <span className="flex items-center gap-2">
                    <Users className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span>{participantList.length} Teilnehmende</span>
                    <span className="pointer-events-auto">
                      <AvatarStack participants={participantList} maxVisible={4} size="sm" />
                    </span>
                  </span>
                )}
              </div>
            )}
          </div>
          <div className="relative z-10 col-start-2 flex w-full flex-col items-end gap-2 @min-[32rem]:col-start-3 @min-[32rem]:row-start-1 @min-[32rem]:w-auto @min-[32rem]:max-w-[19rem] @min-[32rem]:self-start">
            <div className="flex w-full flex-wrap items-center justify-end gap-2">
              {!ended && badgeLabel && <span className="relative z-10 inline-flex">
                {canChooseBriefing ? (
                  <button type="button" className={`pointer-events-auto inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-caption hover:underline focus-visible:outline focus-visible:outline-2 ${badgeClass}`}
                    onClick={() => setBriefingDecision(apt)} aria-label={`${badgeLabel}: ${apt.title} – Briefing anfordern oder ablehnen`}>
                    <BadgeIcon className="h-3 w-3" aria-hidden="true" />{badgeLabel}
                  </button>
                ) : (
                  <span className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-caption ${badgeClass}`}>
                    <BadgeIcon className="h-3 w-3" aria-hidden="true" />{badgeLabel}
                  </span>
                )}
              </span>}
              {(ended || active || isNext) && <span className="inline-flex shrink-0">
                {ended && <span className="rounded-full bg-[#eaf5df] px-2 py-0.5 text-caption text-[#55ad21]">Erledigt</span>}
                {active && <span className="rounded-full bg-[#397d16] px-2 py-0.5 text-caption text-white">läuft</span>}
                {isNext && <span className="rounded-full bg-[#397d16] px-2 py-0.5 text-caption text-white">{appointmentCountdown(effectiveApt.start_time, now)}</span>}
              </span>}
            </div>
            {(meetingUrl || canOpenBriefing) && <div className="flex flex-wrap items-center justify-end gap-2">
              {meetingUrl && (
                <a
                  href={meetingUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded px-2 py-2 text-caption text-primary hover:underline focus-visible:outline-primary"
                >
                  <Video className="h-3 w-3" aria-hidden="true" />
                  Meeting beitreten
                </a>
              )}
              {canOpenBriefing && (
                <>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-8 rounded-lg border border-border bg-transparent px-3 text-sm font-normal hover:bg-transparent hover:border-foreground/30"
                    aria-expanded={isBriefingExpanded}
                    aria-controls={`dashboard-briefing-${apt.id}`}
                    onClick={() => {
                      setOpenedBriefings(previous => new Set(previous).add(apt.id));
                      setExpandedBriefingId(previous => previous === apt.id ? null : apt.id);
                    }}
                  >
                    {isBriefingExpanded ? "Briefing schließen" : "Briefing öffnen"}
                  </Button>
                  <TooltipProvider delayDuration={200}>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 rounded-lg border border-border bg-transparent hover:bg-transparent hover:border-foreground/30"
                          aria-label="Briefing als PDF herunterladen"
                          onClick={() => {
                            if (prep)
                              generateBriefingPdf({
                                preparation: prep,
                                appointmentTitle: apt.title,
                                appointmentStartTime: apt.start_time,
                                appointmentEndTime: apt.end_time || apt.start_time,
                                appointmentLocation: apt.location || undefined,
                              }).catch(console.error);
                          }}
                        >
                          <Download className="h-3 w-3" aria-hidden="true" />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>Briefing als PDF herunterladen</TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                </>
              )}
            </div>}
          </div>
          {progress && <div className="pointer-events-none relative col-start-2 col-end-[-1] my-2 h-1.5 rounded-full bg-border"
            role="progressbar" aria-label={`Fortschritt: ${apt.title}`} aria-valuemin={0} aria-valuemax={100}
            aria-valuenow={Math.round(progress.fraction * 100)} aria-valuetext={`Noch ${progress.remainingMinutes} Minuten`}>
            <span className="absolute inset-0 origin-left rounded-full bg-[#397d16]" style={{ transform: `scaleX(${progress.fraction})` }} />
            <span className="absolute inset-0" style={{ transform: `translateX(${progress.fraction * 100}%)` }}>
              <span className="absolute left-0 top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#ec4899] ring-4 ring-white" />
            </span>
          </div>}
        </div>
        {canOpenBriefing && prep && (
          <div className="dashboard-expand grid grid-rows-[0fr] data-[open=true]:grid-rows-[1fr]" data-open={isBriefingExpanded}
            aria-hidden={!isBriefingExpanded} inert={!isBriefingExpanded}>
            <div className="min-h-0 overflow-hidden">
              {openedBriefings.has(apt.id) && (
                <div id={`dashboard-briefing-${apt.id}`} className="animate-fade-up mt-1 ml-4">
                  <AppointmentBriefingView
                    preparation={prep}
                    appointmentInfo={{
                      title: apt.title,
                      start_time: apt.start_time,
                      end_time: apt.end_time || apt.start_time,
                      location: apt.location || undefined,
                    }}
                  />
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    );
    return isEmployeeView
      ? <AppointmentChangeMenu key={apt.id} appointment={{ id: apt.id, title: apt.title, start_time: apt.start_time, end_time: apt.end_time, location: apt.location }}>{row}</AppointmentChangeMenu>
      : <Fragment key={apt.id}>{row}</Fragment>;
  };

  const renderNowMarker = () => (
    <div className="relative flex items-center gap-2 py-2 pl-3 text-label font-semibold uppercase text-[#ec4899]" role="status">
      <span className="absolute -left-5 top-2.5 z-10 h-3 w-3 rounded-full border-2 border-[#ec4899] bg-card" aria-hidden="true" />
      <time dateTime={now.toISOString()} className="shrink-0">
        {new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit" }).format(now)} · Jetzt
      </time>
      <span className="h-px flex-1 bg-[#ec4899]" aria-hidden="true" />
    </div>
  );

  const renderTimedAppointments = (items: DashboardData["appointments"], today: boolean) => {
    const entries: Array<{ key: string; appointment: DashboardData["appointments"][number] | null }> =
      items.map(appointment => ({ key: appointment.id, appointment }));
    const effectiveItems = items.map(item => effectiveAppointmentById.get(item.id) ?? item);
    if (today && showTimelineNowMarker(effectiveItems, now)) {
      entries.splice(timelineNowIndex(effectiveItems, now), 0, { key: "current-time", appointment: null });
    }
    return (
      <div className="pl-5">
        {entries.map((entry, index) => (
          <div key={entry.key} className="group/day-entry relative animate-rise" style={{ animationDelay: `${Math.min(index, 3) * 40}ms` }}>
            <span aria-hidden="true" className={cn(
              "pointer-events-none absolute -left-[15px] top-0 w-0.5 bg-border group-first/day-entry:hidden",
              entry.appointment ? (hasAppointmentEnded(effectiveAppointmentById.get(entry.appointment.id) ?? entry.appointment, now) ? "h-2" : "h-[14px]") : "h-1.5",
            )} />
            <span aria-hidden="true" className={cn(
              "pointer-events-none absolute -left-[15px] bottom-0 w-0.5 bg-border group-last/day-entry:hidden",
              entry.appointment ? (hasAppointmentEnded(effectiveAppointmentById.get(entry.appointment.id) ?? entry.appointment, now) ? "top-[28px]" : "top-[34px]") : "top-[26px]",
            )} />
            {entry.appointment ? renderAppointment(entry.appointment, today) : renderNowMarker()}
          </div>
        ))}
      </div>
    );
  };

  if (isLoading) return <div className="animate-pulse h-32 bg-muted rounded-lg" />;

  const HintIcon = specialDayHint?.icon ? getLucideIcon(specialDayHint.icon) : null;

  const renderDayAppointments = (items: DashboardData["appointments"], today: boolean) => <>
    {items.some(item => !item.is_all_day) && renderTimedAppointments(items.filter(item => !item.is_all_day), today)}
  </>;

  return (
    <div className="@container space-y-4">
      <div>
        <DashboardBirthdays allDayAppointments={isShowingTomorrow ? [] : appointments.filter(item => item.is_all_day)} />
        {(isShowingTomorrow || appointments.length === 0) ? <div className="space-y-2">
          <p className="text-sm text-muted-foreground">{appointments.length === 0 && tomorrowAppointments.length === 0
            ? "Heute und morgen stehen keine weiteren Termine an." : "Heute stehen keine weiteren Termine an."}</p>
          {data.nextAppointment && <p className="border-t border-border pt-3 text-sm font-semibold">{nextAppointmentLabel(data.nextAppointment)}</p>}
        </div> : <>
          <DayDivider label="Heute" date={new Date()} first />
          {renderDayAppointments(appointments, true)}
          {tomorrowAppointments.length > 0 && <div className="mt-5 space-y-1.5">
            <DashboardBirthdays allDayAppointments={tomorrowAppointments.filter(item => item.is_all_day)} includeBirthdays={false} />
            <DayDivider label="Morgen" date={addDays(new Date(), 1)} />
            {renderDayAppointments(tomorrowAppointments, false)}
          </div>}
        </>}
      </div>

      {specialDayHint && isSpecialDayHintVisible && <Separator className="my-2" />}

      {specialDayHint && isSpecialDayHintVisible && (
        <div className="group relative bg-palette-amber/10 border-l-2 border-palette-amber/60 px-3 py-1.5 pr-9 rounded text-sm text-foreground flex items-start gap-2">
          {HintIcon && <HintIcon className="h-3 w-3 mt-0.5 shrink-0 text-palette-amber" />}
          <span
            dangerouslySetInnerHTML={{
              __html: sanitizeRichHtml(
                specialDayHint.text.replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>").replace(/\n/g, "<br/>"),
              ),
            }}
          />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="absolute right-1.5 top-1.5 h-6 w-6 rounded-full text-palette-amber opacity-0 transition-opacity hover:bg-palette-amber/20 hover:text-palette-amber focus-visible:opacity-100 group-hover:opacity-100"
            onClick={dismissSpecialDayHint}
            aria-label="Hinweis ausblenden"
          >
            <X className="h-3 w-3" />
          </Button>
        </div>
      )}

      <Dialog open={!!briefingDecision} onOpenChange={open => { if (!open) setBriefingDecision(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>{briefingDecision?.title} – Briefing</DialogTitle></DialogHeader>
          {briefingDecision && <AppointmentBriefingStatusCard appointmentId={briefingDecision.id}
            title={briefingDecision.title} startTime={briefingDecision.start_time} isDecider={canDecideBriefing} />}
        </DialogContent>
      </Dialog>

      {/* Terminanfrage und Feedback-Reminder sind jetzt in der Navigation (Kalender-Panel) */}
    </div>
  );
};

/** Day heading keeps the date visible without a trailing divider. */
function DayDivider({ label, date, first = false }: { label: string; date: Date; first?: boolean }) {
  return (
    <div className="mb-1 flex items-center gap-2" role="heading" aria-level={3}>
      {!first && <span className="h-px w-3 bg-border" aria-hidden="true" />}
      <span className="section-label inline-flex items-center gap-1.5 text-muted-foreground">
        <span className={cn("h-1.5 w-1.5 rounded-full", first ? "bg-primary" : "bg-muted-foreground/50")} aria-hidden="true" />
        {label}
        <span className="font-normal normal-case tracking-normal opacity-70">{format(date, "EEEE, d. MMMM", { locale: de })}</span>
      </span>
    </div>
  );
}
