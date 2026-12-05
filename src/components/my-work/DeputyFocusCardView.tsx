// Darstellung der Karte „Als Nächstes“ – ohne Abfragen und ohne Schreibvorgänge.
// Das Dashboard reicht die geladenen Werte hinein, der Editor eine Vorschau aus
// den aktuellen Eingaben; beide zeigen dadurch dieselbe Karte.
//
// Hierarchie: Status und Beginn zuerst, dann Termin und Abfahrt, dann genau
// eine zeitabhängige Hauptaktion. Angaben erscheinen nur einmal: Beitrag und
// Fahrtzeit im Detailblock, Fahrtzeit in der Kompaktansicht in der Metazeile.
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ChevronRight, MapPin, Navigation, TriangleAlert } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { berlinClock, berlinDayKey, berlinWeekdayShortDate } from "@/utils/berlinDate";
import { stripHtml } from "@/utils/textDiff";
import { cn } from "@/lib/utils";
import type { FocusCardConflict } from "@/features/appointments/focusCardModel";
import { RunningAppointmentFeedback } from "./RunningAppointmentFeedback";

const action = "h-auto min-h-10 whitespace-normal rounded-xl px-3 py-2";
const green = "bg-[#38761c] text-white hover:bg-[#2b5e15]";
const amber = "bg-[#965806] text-white hover:bg-[#784604]";
const badge = "rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground";

export function clockWithDay(time: string, now: Date) {
  return berlinDayKey(time) === berlinDayKey(now) ? berlinClock(time)
    : `${berlinWeekdayShortDate(time)} · ${berlinClock(time)}`;
}

export interface DeputyFocusCardAfter {
  title: string;
  start_time: string;
  href: string;
  departure?: Date | null;
}

export interface DeputyFocusCardViewProps {
  appointment: { id: string; title: string; start_time: string; original?: string; category?: string | null };
  now: Date;
  running: boolean;
  status: string;
  mode: "detailed" | "compact" | "hint";
  ready: boolean;
  location?: string | null;
  contribution: string;
  departure?: { at: Date; travel: number } | null;
  due: number | null;
  imminent: boolean;
  overdueMinutes?: number | null;
  bufferMinutes?: number;
  countdown?: string | null;
  conflict?: FocusCardConflict | null;
  route?: string | null;
  points: string[];
  memory: Array<{ id: string; content?: string | null; question?: string | null; answer?: string | null }>;
  readingMinutes: number;
  briefingLabel?: string | null;
  description?: string | null;
  calendarPath?: string;
  briefingPath?: string | null;
  draftKey?: string;
  after?: DeputyFocusCardAfter | null;
  details?: ReactNode;
  /** Zusatzdaten (Briefing, Einstellungen) fehlen; Termindaten bleiben sichtbar. */
  dataIncomplete?: boolean;
}

export function DeputyFocusCardView({
  appointment, now, running, status, mode, ready, location, contribution, departure, due, imminent,
  overdueMinutes = null, bufferMinutes = 5, countdown = null, conflict = null, route, points, memory,
  readingMinutes, briefingLabel, description, calendarPath, briefingPath, draftKey, after, details, dataIncomplete = false,
}: DeputyFocusCardViewProps) {
  const startLabel = clockWithDay(appointment.start_time, now);
  const urgent = imminent || overdueMinutes !== null;
  const original = appointment.original ?? appointment.start_time;
  const runningDot = running && <span aria-hidden="true" className="relative size-2.5 shrink-0 rounded-full border border-[#397d16] bg-[#397d16]">
    <span className="absolute -inset-0.5 animate-ring rounded-full bg-[#55ad21] blur-[1px] motion-reduce:hidden" />
  </span>;
  const next = after && <div className={cn("min-w-0 text-right", mode === "hint"
    ? "basis-full @min-[30rem]:max-w-[40%] @min-[30rem]:basis-auto"
    : "col-span-full @min-[32rem]:col-span-1")}>
    <p className="text-xs text-muted-foreground">Danach</p>
    <Link to={after.href} className="break-words text-sm font-semibold hover:underline">
      {clockWithDay(after.start_time, now)} {after.title}
    </Link>
    {after.departure && <p className="text-xs text-muted-foreground">Losfahren {clockWithDay(after.departure.toISOString(), now)}</p>}
  </div>;
  const conflictNote = conflict && <p role="status" className="flex items-start gap-2 rounded-lg border-l-2 border-palette-amber/60 bg-palette-amber/10 px-2.5 py-1.5 text-xs">
    <TriangleAlert aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-palette-amber" />
    <span className="min-w-0 break-words">
      <span className="font-medium">Anschlusstermin:</span>{" "}
      {conflict.kind === "overlap"
        ? `überschneidet sich um ${conflict.minutes} Min.`
        : `Abfahrt liegt ${conflict.minutes} Min. vor dem eigenen Ende.`}
      {after && !running && <>{" "}<Link to={after.href} className="font-medium underline">{clockWithDay(after.start_time, now)} {after.title}</Link></>}
    </span>
  </p>;

  if (mode === "hint") {
    const hintTitle = <>
      <span className={cn("inline-flex items-center gap-1.5", urgent && "text-[#965806] dark:text-amber-300")}>{runningDot}{status}</span>
      {" · "}{startLabel} {appointment.title}
      {location && <span className="font-normal text-muted-foreground"> · {location}</span>}
    </>;
    return (
      <Card className={cn("rounded-dashboard-card py-0 shadow-dashboard-card", urgent && "border-l-4 border-l-[#965806]")}>
        <CardContent className="@container flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
          {dataIncomplete && <p role="status" className="basis-full rounded-lg bg-muted px-2.5 py-1 text-xs text-muted-foreground">
            Zusatzdaten konnten nicht geladen werden. Termin, Zeit und Ort bleiben sichtbar.
          </p>}
          {calendarPath
            ? <Link to={calendarPath} className="min-w-0 flex-1 basis-40 font-medium hover:underline">{hintTitle}</Link>
            : <div className="min-w-0 flex-1 basis-40 font-medium">{hintTitle}</div>}
          {appointment.category === "intern" && <span className={badge}>intern</span>}
          {!running && (overdueMinutes !== null
            ? <span className={cn(badge, "bg-[#f8e5c8] text-[#7a4705]")}>seit {overdueMinutes} Min.</span>
            : countdown && <span className={cn(badge, imminent && green)}>{imminent ? "Jetzt" : countdown}</span>)}
          {conflict && <span className={cn(badge, "inline-flex items-center gap-1 bg-palette-amber/10 text-palette-amber")}
            title={conflict.kind === "overlap"
              ? `Überschneidet sich um ${conflict.minutes} Min. mit dem Anschlusstermin`
              : `Abfahrt zum Anschlusstermin liegt ${conflict.minutes} Min. vor dem Ende`}>
            <TriangleAlert aria-hidden="true" className="size-3" />
            {conflict.kind === "overlap" ? "Überschneidung" : "Abfahrt"}
          </span>}
          {next}
          {running && draftKey && <div className="basis-full"><RunningAppointmentFeedback draftKey={draftKey} /></div>}
        </CardContent>
      </Card>
    );
  }

  const title = calendarPath
    ? <Link to={calendarPath} className="hover:underline">{appointment.title}</Link>
    : <span>{appointment.title}</span>;
  const shortDescription = description ? stripHtml(description).slice(0, 240) : "";

  // Genau eine Hauptaktion, abhängig von der Zeit: erst losfahren, dann
  // Briefing, sonst die jeweils andere sinnvolle Aktion.
  const leaveNow = overdueMinutes !== null || imminent || (due !== null && due <= 15);
  const primary = running ? (briefingPath ? "briefing" : route ? "route" : null)
    : route && leaveNow ? "route"
      : briefingPath && ready ? "briefing"
        : route ? "route" : briefingPath ? "briefing" : null;
  const secondary = primary === "route" && briefingPath ? "briefing"
    : primary === "briefing" && route ? "route" : null;
  const routeLabel = overdueMinutes !== null ? "Jetzt losfahren · Route starten"
    : imminent ? "Jetzt losfahren" : leaveNow ? "Route starten" : "Route ansehen";
  const briefingLabelText = running ? "Briefing" : `Briefing lesen · ${readingMinutes} Min.`;

  return (
    <Card className={cn("rounded-dashboard-card border-l-4 py-0 shadow-dashboard-card",
      overdueMinutes !== null ? "border-l-[#b3261e]" : urgent ? "border-l-[#965806]" : "border-l-[#38761c]")}>
      <CardContent className="@container space-y-3 px-4 py-4 sm:px-5 sm:py-5">
        {dataIncomplete && <p role="status" className="rounded-lg bg-muted px-2.5 py-1.5 text-xs text-muted-foreground">
          Zusatzdaten konnten nicht geladen werden. Termin, Zeit und Ort bleiben sichtbar.
        </p>}
        <div className={cn("items-start gap-x-4 gap-y-3", running
          ? cn("grid grid-cols-[auto_minmax(0,1fr)]", after && "@min-[32rem]:grid-cols-[auto_minmax(0,1.8fr)_minmax(0,1fr)]")
          : "flex flex-wrap")}>
          <div className="shrink-0">
            <p className={cn("flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide",
              overdueMinutes !== null ? "text-[#b3261e] dark:text-red-300"
                : urgent ? "text-[#965806] dark:text-amber-300" : "text-[#38761c] dark:text-green-300")}>{runningDot}{status}</p>
            <p className={cn("tabular-nums leading-tight", running ? "text-[2.875rem] font-medium" : mode === "detailed" ? "text-4xl font-semibold" : "text-2xl font-semibold")}>{berlinClock(appointment.start_time)}</p>
            {(berlinDayKey(appointment.start_time) !== berlinDayKey(now) || original !== appointment.start_time) && (
              <p className="text-xs text-muted-foreground">
                {[berlinDayKey(appointment.start_time) !== berlinDayKey(now) ? berlinWeekdayShortDate(appointment.start_time) : null,
                  original !== appointment.start_time ? `vorher ${berlinClock(original)}` : null].filter(Boolean).join(" · ")}
              </p>
            )}
          </div>
          <div className="min-w-0 flex-1 basis-40">
            <h3 className={cn("break-words leading-tight", running ? "text-[1.375rem] font-medium" : mode === "detailed" ? "text-xl font-semibold" : "text-lg font-semibold")}>
              {title}
            </h3>
            {location && <p className="mt-1 flex items-start gap-1.5 text-sm text-muted-foreground">
              <MapPin aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              <span className="min-w-0 break-words">
                {location}
                {mode === "compact" && departure && ` · ${departure.travel} Min. Fahrt`}
              </span>
            </p>}
            {!running && countdown && <p className="mt-1 text-xs text-muted-foreground">Beginn {countdown}</p>}
            {briefingLabel && <div className="mt-2 flex flex-wrap gap-1">
              <span className={cn(badge, ready && "bg-[#e7f3df] text-[#326a1c]")}>{briefingLabel}</span>
            </div>}
          </div>
          {running && next}
          {!running && departure && <div className={cn("min-w-24 rounded-xl border px-3 py-2 text-center",
            urgent ? "border-[#965806]/60 bg-[#965806]/10" : "border-border bg-muted/40")}>
            <p className="text-[11px] uppercase tracking-wide text-muted-foreground">{overdueMinutes !== null ? "Überfällig" : "Abfahrt"}</p>
            <p className={cn("text-lg font-semibold tabular-nums", overdueMinutes !== null && "text-[#b3261e] dark:text-red-300")}>
              {clockWithDay(departure.at.toISOString(), now)}
            </p>
            <p className="text-xs text-muted-foreground">
              {overdueMinutes !== null ? `seit ${overdueMinutes} Min.`
                : due !== null ? due === 0 ? "jetzt" : `in ${due} Min.`
                  : `inkl. ${bufferMinutes} Min. Puffer`}
            </p>
          </div>}
        </div>
        {conflictNote}
        <div className="flex flex-wrap gap-2 empty:hidden">
          {primary === "route" && route && <Button asChild variant="default" className={cn(action, urgent ? amber : green)}>
            <a href={route} target="_blank" rel="noreferrer"><Navigation aria-hidden="true" />{routeLabel}</a>
          </Button>}
          {primary === "briefing" && briefingPath && <Button asChild variant="default" className={cn(action, green)}>
            <Link to={briefingPath}>{briefingLabelText}</Link>
          </Button>}
          {secondary === "route" && route && <Button asChild variant="secondary" className={action}>
            <a href={route} target="_blank" rel="noreferrer"><Navigation aria-hidden="true" />Route ansehen</a>
          </Button>}
          {secondary === "briefing" && briefingPath && <Button asChild variant="secondary" className={action}>
            <Link to={briefingPath}>Briefing</Link>
          </Button>}
        </div>
        {mode === "detailed" && details}
        {mode === "detailed" && (points.length > 0 || memory.length > 0) && (
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,11rem),1fr))] gap-3 text-sm">
            {points.length > 0 && <div>
              <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Das Wichtigste</h4>
              <ul className="space-y-1">{points.map(point => <li key={point} className="flex gap-1.5 break-words"><ChevronRight aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-[#38761c]" /><span className="min-w-0">{point}</span></li>)}</ul>
            </div>}
            {memory.length > 0 && <div>
              <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Gedächtnis zur Person</h4>
              <ul className="space-y-1">{memory.map(item => <li key={item.id} className="break-words">{item.content || [item.question, item.answer].filter(Boolean).join(" · ")}</li>)}</ul>
            </div>}
          </div>
        )}
        {mode === "compact" && !ready && shortDescription && <p className="rounded-xl bg-muted p-2.5 text-sm text-muted-foreground">{shortDescription}</p>}
        {running && draftKey && <RunningAppointmentFeedback draftKey={draftKey} />}
      </CardContent>
    </Card>
  );
}
