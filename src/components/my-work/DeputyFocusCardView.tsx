// Darstellung der Karte „Als Nächstes“ – ohne Abfragen und ohne Schreibvorgänge.
// Das Dashboard reicht die geladenen Werte hinein, der Editor eine Vorschau aus
// den aktuellen Eingaben; beide zeigen dadurch dieselbe Karte.
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ChevronRight, MapPin, Navigation } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { berlinClock, berlinDayKey, berlinWeekdayShortDate } from "@/utils/berlinDate";
import { stripHtml } from "@/utils/textDiff";
import { cn } from "@/lib/utils";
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
  minutesUntilStart: number | null;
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
}

export function DeputyFocusCardView({
  appointment, now, running, status, mode, ready, location, contribution, departure, due, imminent,
  minutesUntilStart, route, points, memory, readingMinutes, briefingLabel, description, calendarPath,
  briefingPath, draftKey, after, details,
}: DeputyFocusCardViewProps) {
  const startLabel = clockWithDay(appointment.start_time, now);
  const routeFirst = imminent || !ready || (due !== null && due <= 15);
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

  if (mode === "hint") {
    const hintTitle = <>
      <span className="inline-flex items-center gap-1.5">{runningDot}{status}</span> · {startLabel} {appointment.title}
      {location && <span className="font-normal text-muted-foreground"> · {location}</span>}
    </>;
    return (
      <Card className="rounded-dashboard-card py-0 shadow-dashboard-card">
        <CardContent className="@container flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
          {calendarPath
            ? <Link to={calendarPath} className="min-w-0 flex-1 basis-40 font-medium hover:underline">{hintTitle}</Link>
            : <div className="min-w-0 flex-1 basis-40 font-medium">{hintTitle}</div>}
          {appointment.category === "intern" && <span className={badge}>intern</span>}
          {!running && minutesUntilStart !== null && <span className={cn(badge, green)}>{minutesUntilStart === 0 ? "Jetzt" : `in ${minutesUntilStart} Min.`}</span>}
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

  return (
    <Card className={cn("rounded-dashboard-card border-l-4 py-0 shadow-dashboard-card", imminent ? "border-l-[#965806]" : "border-l-[#38761c]")}>
      <CardContent className="@container space-y-4 px-4 py-4 sm:px-5 sm:py-5">
        <div className={cn("items-start gap-x-4 gap-y-3", running
          ? cn("grid grid-cols-[auto_minmax(0,1fr)]", after && "@min-[32rem]:grid-cols-[auto_minmax(0,1.8fr)_minmax(0,1fr)]")
          : "flex flex-wrap")}>
          <div className="shrink-0">
            <p className={cn("flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide", imminent ? "text-[#965806] dark:text-amber-300" : "text-[#38761c] dark:text-green-300")}>{runningDot}{status}</p>
            <p className={cn("tabular-nums leading-tight", running ? "text-[2.875rem] font-medium" : mode === "detailed" ? "text-4xl font-semibold" : "text-2xl font-semibold")}>{berlinClock(appointment.start_time)}</p>
            {(berlinDayKey(appointment.start_time) !== berlinDayKey(now) || original !== appointment.start_time) && (
              <p className="text-xs text-muted-foreground">
                {[berlinDayKey(appointment.start_time) !== berlinDayKey(now) ? berlinWeekdayShortDate(appointment.start_time) : null,
                  original !== appointment.start_time ? `vorher ${berlinClock(original)}` : null].filter(Boolean).join(" · ")}
              </p>
            )}
          </div>
          <div className="min-w-0 flex-1 basis-32">
            <h3 className={cn("break-words leading-tight", running ? "text-[1.375rem] font-medium" : mode === "detailed" ? "text-xl font-semibold" : "text-lg font-semibold")}>
              {title}
            </h3>
            {(location || mode === "detailed" && contribution) && <p className="mt-1 flex items-start gap-1.5 text-sm text-muted-foreground">
              {location && <MapPin aria-hidden="true" className="mt-0.5 size-4 shrink-0" />}
              <span className="min-w-0 break-words">
                {location}
                {mode === "compact" && departure && ` · ${departure.travel} Min. Fahrt`}
                {mode === "detailed" && contribution && <>{location && " · "}<span className="font-medium text-foreground">{contribution}</span></>}
              </span>
            </p>}
            <div className="mt-2 flex flex-wrap gap-1">
              {briefingLabel && <span className={cn(badge, ready && "bg-[#e7f3df] text-[#326a1c]")}>{briefingLabel}</span>}
              {ready && readingMinutes > 0 && <span className={badge}>{readingMinutes} Min. Lesezeit</span>}
            </div>
          </div>
          {running && next}
          {!running && departure && <div className="min-w-16 text-center">
            {due !== null && <div className="mx-auto grid size-14 place-items-center rounded-full p-1"
              style={{ background: imminent ? "#965806" : `conic-gradient(#38761c ${Math.min(100, due / 120 * 100)}%, hsl(var(--muted)) 0)` }}>
              <span className="grid size-full place-content-center rounded-full bg-card text-sm font-semibold leading-tight tabular-nums">
                {imminent ? "Jetzt" : <>{due}<span className="text-xs font-normal text-muted-foreground">Min.</span></>}
              </span>
            </div>}
            <p className="mt-1 text-xs text-muted-foreground">Losfahren</p>
            <p className="text-sm font-semibold tabular-nums">{clockWithDay(departure.at.toISOString(), now)}</p>
          </div>}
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
        <div className="flex flex-wrap gap-2 empty:hidden">
          {!running && route && <Button asChild variant={routeFirst ? "default" : "secondary"}
            className={cn(action, imminent ? amber : routeFirst && green)}>
            <a href={route} target="_blank" rel="noreferrer"><Navigation aria-hidden="true" />{imminent ? "Jetzt losfahren · Route starten" : routeFirst ? "Route starten" : "Route ansehen"}</a>
          </Button>}
          {briefingPath && <Button asChild variant="secondary" className={cn(action, !running && (!route || !routeFirst) && green)}>
            <Link to={briefingPath}>{running || imminent ? "Briefing" : `Briefing lesen · ${readingMinutes} Min.`}</Link>
          </Button>}
        </div>
      </CardContent>
    </Card>
  );
}
