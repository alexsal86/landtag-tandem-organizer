import { CollisionRadar } from "@/components/calendar/CollisionRadar";
import { overlaps } from "@/components/calendar/collisions";
import { useState, useEffect, useRef, startTransition, useMemo } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { Calendar, CalendarClock, LockKeyhole, ChevronLeft, ChevronRight, SlidersHorizontal, X } from "lucide-react";
import { Sheet, SheetClose, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useIsMobile } from "@/hooks/use-mobile";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useOpenAppointmentRequests } from "@/features/appointment-requests/useAppointmentRequests";
import { REQUEST_EVENT_PREFIX, requestEnd, requestStart } from "@/features/appointment-requests/logic";
import { openAppointmentRequestCreate, openAppointmentRequestDetail } from "@/features/appointment-requests/events";
import { getISOWeek } from "date-fns";
import { de } from "date-fns/locale";
import { format } from "date-fns";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ProperReactBigCalendar } from "@/components/calendar/ProperReactBigCalendar";
import { AppointmentDetailsSidebar } from "@/components/calendar/AppointmentDetailsSidebar";
import AppointmentPreparationSidebar from "@/features/appointments/components/AppointmentPreparationSidebar";
import { PollListView } from "@/components/poll/PollListView";
import { CalendarHeader } from "@/components/calendar/CalendarHeader";
import { useCalendarData } from "@/components/calendar/hooks/useCalendarData";
import { useCalendarOperations } from "@/components/calendar/hooks/useCalendarOperations";
import type { CalendarEvent } from "@/components/calendar/types";
import { usePrivateCalendarAppointments, PRIVATE_APPOINTMENT_LABEL } from "../usePrivateCalendarAppointments";
import { PrivateAppointmentDialog } from "./PrivateAppointmentDialog";
import { usePersistentState } from "@/hooks/usePersistentState";
import type { CalendarSource } from "@/components/calendar/CalendarSidebarSources";

export type { CalendarEvent } from "@/components/calendar/types";

type CalendarViewType = "day" | "week" | "month" | "agenda" | "polls";
type HighlightEventRow = {
  id: string;
  title: string | null;
  start_time: string | null;
  end_time: string | null;
  location: string | null;
  all_day?: boolean | null;
  is_all_day?: boolean | null;
};

export function CalendarView() {
  const isMobile = useIsMobile();
  const [mobileSourcesOpen, setMobileSourcesOpen] = useState(false);
  const navigate = useNavigate();
  const { key: locationKey } = useLocation();
  const [searchParams] = useSearchParams();
  const [currentDate, setCurrentDate] = useState(new Date());
  const [view, setView] = useState<CalendarViewType>(() => window.matchMedia("(max-width: 767px)").matches ? "day" : "week");
  const [selectedAppointment, setSelectedAppointment] = useState<CalendarEvent | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [preparationSidebarOpen, setPreparationSidebarOpen] = useState(false);
  const [selectedAppointmentForPreparation, setSelectedAppointmentForPreparation] = useState<CalendarEvent | null>(null);
  const handledHighlightRef = useRef<string | null>(null);
  const [hiddenSourceKeys, setHiddenSourceKeys] = usePersistentState<string[]>("calendar.hidden-source-keys", []);

  const { appointments: sharedAppointments, loading, refreshAppointments } = useCalendarData(currentDate, view);
  const privateCalendar = usePrivateCalendarAppointments(currentDate, view);
  const [privateSlot, setPrivateSlot] = useState<{ start: Date; end: Date; event?: CalendarEvent; scope: string } | null>(null);
  const [savedPrivateAppointment, setSavedPrivateAppointment] = useState<{ id: string; scope: string; calendarDate: Date } | null>(null);
  const [privateBlock, setPrivateBlock] = useState<{ event: CalendarEvent; scope: string } | null>(null);
  const appointments = useMemo(() => [...sharedAppointments, ...(privateCalendar.data ?? [])], [sharedAppointments, privateCalendar.data]);
  const { handleEventDrop, handleEventResize } = useCalendarOperations(refreshAppointments);
  const visibleAppointments = useMemo(
    () => appointments.filter((appointment) => !appointment.sourceScope || !appointment.sourceId || !hiddenSourceKeys.includes(`${appointment.sourceScope}:${appointment.sourceId}`)),
    [appointments, hiddenSourceKeys],
  );

  const [showRequests, setShowRequests] = usePersistentState<boolean>("calendar.show-requests", true);
  const [slotChoice, setSlotChoice] = useState<{ start: Date; end: Date } | null>(null);
  const { data: openRequests = [] } = useOpenAppointmentRequests();
  const requestEvents = useMemo<CalendarEvent[]>(() => {
    if (!showRequests) return [];
    return openRequests.map((r) => {
      const start = requestStart(r);
      return {
        id: `${REQUEST_EVENT_PREFIX}${r.id}`,
        title: `⏳ ${r.title}`,
        description: r.requester ? `Anfrage von ${r.requester}` : undefined,
        time: r.requested_time ? format(start, "HH:mm") : "Ganztägig",
        duration: `${(r.duration_minutes / 60).toFixed(1)}h`,
        date: start,
        endTime: requestEnd(r),
        location: r.location ?? undefined,
        type: "blocked",
        priority: "low",
        participants: [],
        attendees: 0,
        is_all_day: !r.requested_time,
        sourceScope: "system",
        sourceId: "appointment-requests",
      };
    });
  }, [openRequests, showRequests]);

  const radarAppointments = useMemo(() => [...visibleAppointments, ...requestEvents].map(event => ({ ...event, hasCollision: appointments.some(other => overlaps(event, other)) })), [visibleAppointments, appointments]);
  const currentAppointment = appointments.find(event => event.id === selectedAppointment?.id) ?? selectedAppointment;

  const savedPrivate = savedPrivateAppointment?.scope === privateCalendar.scopeKey && savedPrivateAppointment.calendarDate === currentDate
    ? savedPrivateAppointment : null;
  const savedPrivateEvent = privateCalendar.data?.find(event => event.privateDetails?.id === savedPrivate?.id);
  const handlePrivateAppointmentSaved = (saved?: { id: string; startsAt: string }) => {
    void privateCalendar.refresh(!!saved);
    if (!saved) {
      setSavedPrivateAppointment(null);
      return;
    }
    const sourceKey = `system:${privateCalendar.sourceId}`;
    setHiddenSourceKeys(keys => keys.includes(sourceKey) ? keys.filter(key => key !== sourceKey) : keys);
    const calendarDate = new Date(`${saved.startsAt.slice(0, 10)}T12:00:00`);
    setSavedPrivateAppointment({ id: saved.id, scope: privateCalendar.scopeKey, calendarDate });
    setCurrentDate(calendarDate);
    setView("day");
  };

  const handleToggleSourceVisibility = (source: CalendarSource) => {
    const key = `${source.scope}:${source.id}`;
    setHiddenSourceKeys((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key],
    );
  };

  // Deep-link support
  useEffect(() => {
    const dateParam = searchParams.get("date");

    if (dateParam) {
      const parsed = new Date(dateParam);
      if (!Number.isNaN(parsed.getTime())) setCurrentDate(parsed);
    }

  }, [searchParams]);

  useEffect(() => {
    const highlightId = searchParams.get("highlight") || searchParams.get("event");
    if (!highlightId || highlightId.startsWith("private-") || handledHighlightRef.current === locationKey) return;

    const match = appointments.find((a) => a.id === highlightId);
    if (match) {
      handledHighlightRef.current = locationKey;
      setCurrentDate(new Date(match.date));
      setSelectedAppointment(match);
      setSidebarOpen(true);
      if (view === "polls") setView("day");
      return;
    }

    let active = true;
    (async () => {
      const isExt = highlightId.startsWith("external-");
      const id = isExt ? highlightId.replace(/^external-/, "") : highlightId;
      let data: HighlightEventRow | null;
      let error: unknown;

      if (isExt) {
        const res = await supabase.from("external_events").select("id, title, start_time, end_time, location, all_day").eq("id", id).maybeSingle();
        data = res.data as HighlightEventRow | null;
        error = res.error;
      } else {
        const res = await supabase.from("appointments").select("id, title, start_time, end_time, location, is_all_day").eq("id", id).maybeSingle();
        data = res.data as HighlightEventRow | null;
        error = res.error;
      }

      if (!active) return;
      if (error || !data) { handledHighlightRef.current = locationKey; return; }

      const startDate = new Date(data.start_time as string);
      const endDate = data.end_time ? new Date(data.end_time as string) : startDate;
      const allDay = data.all_day || data.is_all_day || false;

      handledHighlightRef.current = locationKey;
      setCurrentDate(startDate);
      setSelectedAppointment({
        id: isExt ? `external-${data.id}` : data.id,
        title: isExt ? `📅 ${data.title}` : (data.title as string),
        time: allDay ? "Ganztägig" : startDate.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }),
        duration: "",
        date: startDate,
        endTime: endDate,
        location: data.location || undefined,
        priority: "medium",
        type: "appointment",
        is_all_day: allDay,
        _isExternal: isExt,
      });
      setSidebarOpen(true);
      if (view === "polls") setView("day");
    })();

    return () => { active = false; };
  }, [appointments, locationKey, searchParams, view]);

  const isCalendarView = (v: string): v is "day" | "week" | "month" | "agenda" =>
    ["day", "week", "month", "agenda"].includes(v);

  const navigateDate = (direction: "prev" | "next") => {
    const d = new Date(currentDate);
    if (view === "month") d.setMonth(d.getMonth() + (direction === "next" ? 1 : -1));
    else if (view === "week") d.setDate(d.getDate() + (direction === "next" ? 7 : -7));
    else d.setDate(d.getDate() + (direction === "next" ? 1 : -1));
    startTransition(() => setCurrentDate(d));
  };

  const dateLabel = format(currentDate, view === "day" ? "EEE, d. MMM yyyy" : "MMMM yyyy", { locale: de });
  const kwLabel = `KW ${getISOWeek(currentDate)}`;

  const calendarHeader = (
    <CalendarHeader
      privateSource={privateCalendar.source}
      collapsed={!isMobile && sidebarOpen}
      onCreateAppointment={() => setMobileSourcesOpen(false)}
      selectedDate={currentDate}
      onSelectDate={(date) => {
        setCurrentDate(date);
        if (view === "polls") setView(isMobile ? "day" : "week");
      }}
      onShowPolls={() => { setView("polls"); setMobileSourcesOpen(false); }}
      hiddenSourceKeys={hiddenSourceKeys}
      onToggleSourceVisibility={handleToggleSourceVisibility}
    />
  );

  const closeDetails = () => { setSidebarOpen(false); setSelectedAppointment(null); };
  const appointmentDetails = (
    <>
      {currentAppointment && <CollisionRadar event={currentAppointment} events={appointments} onMove={handleEventDrop} />}
      <div className="min-h-0 flex-1">
        <AppointmentDetailsSidebar
          appointment={currentAppointment}
          open={sidebarOpen}
          onClose={closeDetails}
          onUpdate={refreshAppointments}
        />
      </div>
    </>
  );

  return (
    <div className="h-full overflow-hidden bg-gradient-subtle">
      <div className="flex h-full min-h-0 transition-all duration-300">
        {/* Sidebar */}
        <div className={`hidden md:block ${sidebarOpen ? "w-[60px]" : "w-[260px]"} shrink-0 min-h-0 transition-all duration-300`}>
          {!isMobile && calendarHeader}
        </div>

        {/* Main calendar area */}
        <div className="flex-1 min-w-0 min-h-0 flex flex-col transition-all duration-300 overflow-hidden px-2 pt-3 pb-1 md:pl-5 md:pt-4 md:pr-0">
          {/* Google-style toolbar */}
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 pb-3 md:pr-4">
            <div className="flex min-w-0 flex-wrap items-center gap-2 md:gap-3">
              <Button
                variant="outline"
                size="sm"
                className="h-9 px-4 text-sm font-medium"
                onClick={() => setCurrentDate(new Date())}
              >
                Heute
              </Button>
              <div className="flex items-center gap-0.5">
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-9 w-9"
                  aria-label="Vorheriger Zeitraum"
                  onClick={() => navigateDate("prev")}
                >
                  <ChevronLeft className="h-5 w-5" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-9 w-9"
                  aria-label="Nächster Zeitraum"
                  onClick={() => navigateDate("next")}
                >
                  <ChevronRight className="h-5 w-5" />
                </Button>
              </div>
              <h1 className="text-base font-semibold text-foreground capitalize md:text-xl">
                {dateLabel}
              </h1>
              <span className="text-sm text-muted-foreground font-medium">
                {kwLabel}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
            {privateCalendar.canEdit && <Button variant="outline" size="sm" onClick={() => {
              const start = new Date(currentDate);
              start.setHours(9, 0, 0, 0);
              setPrivateSlot({ start, end: new Date(start.getTime() + 60 * 60_000), scope: privateCalendar.scopeKey });
            }}><LockKeyhole className="mr-2 size-4" />Privater Termin</Button>}
            {isMobile && (
              <Sheet open={mobileSourcesOpen} onOpenChange={setMobileSourcesOpen}>
                <SheetTrigger asChild>
                  <Button variant="outline" size="sm" className="h-9 gap-2"><SlidersHorizontal className="h-4 w-4" />Kalender & Filter</Button>
                </SheetTrigger>
                <SheetContent side="top" aria-describedby={undefined} className="flex h-app w-full max-w-none flex-col gap-0 overflow-hidden border-0 p-0 pt-safe-top pb-safe-bottom px-safe">
                  <div className="flex h-14 shrink-0 items-center justify-between border-b px-4">
                    <SheetTitle>Kalender & Filter</SheetTitle>
                    <SheetClose asChild>
                      <Button variant="ghost" size="icon" aria-label="Kalender und Filter schließen"><X className="h-5 w-5" /></Button>
                    </SheetClose>
                  </div>
                  <div className="min-h-0 flex-1">{calendarHeader}</div>
                </SheetContent>
              </Sheet>
            )}
            <Button
              variant={showRequests ? "secondary" : "ghost"}
              size="sm"
              className="h-9"
              onClick={() => setShowRequests(!showRequests)}
              aria-pressed={showRequests}
              title="Vorgemerkte Terminanfragen im Kalender ein- oder ausblenden"
            >
              <CalendarClock className="mr-1.5 h-4 w-4" />
              Anfragen{openRequests.length > 0 ? ` (${openRequests.length})` : ""}
            </Button>
            <Select
              value={view === "polls" ? "polls" : view}
              onValueChange={(v) => setView(v as CalendarViewType)}
            >
              <SelectTrigger className="w-[120px] h-9">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="day">Tag</SelectItem>
                <SelectItem value="week">Woche</SelectItem>
                <SelectItem value="month">Monat</SelectItem>
                <SelectItem value="agenda">Agenda</SelectItem>
              </SelectContent>
            </Select>
            </div>
          </div>

          {/* Calendar card */}
          <Card className="bg-card shadow-card border-0 flex-1 min-h-0 flex flex-col">
            {view === "polls" && (
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Calendar className="h-5 w-5 text-primary" />
                  Terminabstimmungen
                </CardTitle>
              </CardHeader>
            )}
            <CardContent className="p-0 flex-1 min-h-0 overflow-hidden">
              {view === "polls" ? (
                <PollListView />
              ) : loading || privateCalendar.isLoading ? (
                <div className="text-center py-8 text-muted-foreground">Termine werden geladen...</div>
              ) : isCalendarView(view) ? (
                <div className="flex h-full min-h-0 flex-col">
                  {savedPrivate && !savedPrivateEvent && privateCalendar.isSuccess && !privateCalendar.isFetching && (
                    <p role="status" className="shrink-0 px-3 py-1 text-sm text-muted-foreground">Der Termin wurde gespeichert, konnte aber in dieser Tagesansicht noch nicht gefunden werden. <button type="button" className="underline" onClick={() => void privateCalendar.refetch()}>Erneut laden</button></p>
                  )}
                  {privateCalendar.isError && <p role="status" className="px-3 py-1 text-sm text-muted-foreground">Private Zeitblöcke konnten nicht geladen werden. <button className="underline" onClick={() => void privateCalendar.refetch()}>Erneut versuchen</button></p>}
                  <ProperReactBigCalendar
                    events={radarAppointments}
                    focusEventId={savedPrivateEvent?.id}
                    view={view}
                    date={currentDate}
                    onNavigate={setCurrentDate}
                    onView={(v) => setView(v as CalendarViewType)}
                    onEventSelect={(a) => {
                      if (a.privateAppointment) {
                        if (a.privateDetails && privateCalendar.canEdit) {
                          setPrivateSlot({ start: a.date, end: a.endTime ?? a.date, event: a, scope: privateCalendar.scopeKey });
                        } else {
                          setPrivateBlock({ event: a, scope: privateCalendar.scopeKey });
                        }
                        return;
                      }
                      if (a.id.startsWith(REQUEST_EVENT_PREFIX)) { openAppointmentRequestDetail(a.id.slice(REQUEST_EVENT_PREFIX.length)); return; }
                      setSelectedAppointment(a); setSidebarOpen(true);
                    }}
                    onEventDrop={handleEventDrop}
                    onEventResize={handleEventResize}
                    onSelectSlot={(slot) => setSlotChoice({ start: slot.start, end: slot.end })}
                  />
                </div>
              ) : null}
            </CardContent>
          </Card>
        </div>
        {/* Detail sidebar */}
        {sidebarOpen && selectedAppointment && !isMobile && (
          <div className="w-[420px] shrink-0 min-h-0 border-x border-border overflow-hidden flex flex-col">
            {appointmentDetails}
          </div>
        )}
      </div>

      {isMobile && (
        <Sheet open={sidebarOpen && !!selectedAppointment} onOpenChange={(open) => { if (!open) closeDetails(); }}>
          <SheetContent side="top" aria-describedby={undefined} className="flex h-app w-full max-w-none flex-col gap-0 overflow-hidden border-0 p-0 pt-safe-top pb-safe-bottom px-safe">
            <SheetTitle className="sr-only">Termindetails</SheetTitle>
            {appointmentDetails}
          </SheetContent>
        </Sheet>
      )}

      <Dialog open={!!slotChoice} onOpenChange={(o) => !o && setSlotChoice(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Was möchtest du eintragen?</DialogTitle>
            {slotChoice && (
              <DialogDescription>
                {format(slotChoice.start, "EEEE, d. MMMM, HH:mm 'Uhr'", { locale: de })}
              </DialogDescription>
            )}
          </DialogHeader>
          <div className="grid gap-2">
            <Button
              onClick={() => {
                if (!slotChoice) return;
                navigate(`/calendar?action=create-appointment&start=${slotChoice.start.toISOString()}&end=${slotChoice.end.toISOString()}`);
                setSlotChoice(null);
              }}
            >
              <Calendar className="mr-2 h-4 w-4" /> Fester Termin
            </Button>
            {privateCalendar.canEdit && <Button variant="outline" onClick={() => {
              if (!slotChoice) return;
              setPrivateSlot({ ...slotChoice, scope: privateCalendar.scopeKey });
              setSlotChoice(null);
            }}><LockKeyhole className="mr-2 size-4" />Privater Termin</Button>}
            <Button
              variant="outline"
              onClick={() => {
                if (!slotChoice) return;
                const isMidnight = slotChoice.start.getHours() === 0 && slotChoice.start.getMinutes() === 0;
                openAppointmentRequestCreate({
                  date: format(slotChoice.start, "yyyy-MM-dd"),
                  time: isMidnight ? undefined : format(slotChoice.start, "HH:mm"),
                });
                setSlotChoice(null);
              }}
            >
              <CalendarClock className="mr-2 h-4 w-4" /> Als Anfrage vormerken
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {privateSlot?.scope === privateCalendar.scopeKey && privateCalendar.canEdit && privateCalendar.tenantId && (
        <PrivateAppointmentDialog
          tenantId={privateCalendar.tenantId}
          start={privateSlot.start}
          end={privateSlot.end}
          appointment={privateSlot.event?.privateDetails}
          onClose={() => setPrivateSlot(null)}
          onSaved={handlePrivateAppointmentSaved}
        />
      )}
      {privateBlock?.scope === privateCalendar.scopeKey && (
        <Dialog open onOpenChange={open => { if (!open) setPrivateBlock(null); }}>
          <DialogContent className="sm:max-w-sm">
            <DialogHeader>
              <DialogTitle>{PRIVATE_APPOINTMENT_LABEL}</DialogTitle>
              <DialogDescription>
                {format(privateBlock.event.date, "dd.MM.yyyy, HH:mm", { locale: de })}
                {" – "}
                {format(privateBlock.event.endTime ?? privateBlock.event.date, "dd.MM.yyyy, HH:mm", { locale: de })}
              </DialogDescription>
            </DialogHeader>
          </DialogContent>
        </Dialog>
      )}

      <AppointmentPreparationSidebar
        appointmentId={selectedAppointmentForPreparation?.id || null}
        appointmentTitle={selectedAppointmentForPreparation?.title}
        appointmentDate={selectedAppointmentForPreparation?.date.toISOString()}
        isOpen={preparationSidebarOpen}
        onClose={() => { setPreparationSidebarOpen(false); setSelectedAppointmentForPreparation(null); }}
      />
    </div>
  );
}
