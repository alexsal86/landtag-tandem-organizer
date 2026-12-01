import { useMemo } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AlertTriangle, CheckCircle2, ClipboardList, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { berlinDay } from "@/utils/dashboard/daySummary";
import {
  appointmentBriefingReadiness,
  summarizeBriefingReadiness,
  type BriefingReadinessState,
} from "../appointmentBriefingReadiness";
import { officePreparationStatusLabel } from "../officePreparation";
import { useOfficePreparationList } from "../hooks/useOfficePreparationList";

const stateLabel: Record<BriefingReadinessState, string> = {
  filled: "Ausgefüllt",
  draft: "Entwurf",
  open: "Offen",
  none: "Kein Briefing",
};

const statusClass: Record<BriefingReadinessState, string> = {
  filled: "text-emerald-700",
  draft: "text-sky-700",
  open: "text-amber-800",
  none: "text-muted-foreground",
};

function dateTimeLabels(start: string, end: string, isAllDay: boolean): { date: string; time: string } {
  const date = new Intl.DateTimeFormat("de-DE", {
    timeZone: "Europe/Berlin", weekday: "short", day: "2-digit", month: "short",
  }).format(new Date(start));
  if (isAllDay) return { date, time: "Ganztägig" };
  const time = new Intl.DateTimeFormat("de-DE", {
    timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit",
  });
  return { date, time: `${time.format(new Date(start))}–${time.format(new Date(end))}` };
}

/**
 * Kompakte Vorbereitungsliste für die nächsten sieben Tage. Sie nutzt die
 * bestehenden Termine und Terminvorbereitungen – ohne eigene Aufgabenliste.
 */
export function OfficePreparationList() {
  const navigate = useNavigate();
  const { data, isLoading, isError, refetch } = useOfficePreparationList();
  const rows = useMemo(() => (data ?? []).map(row => ({
    ...row,
    readiness: appointmentBriefingReadiness(row.appointment, row.preparation),
  })), [data]);
  const summary = useMemo(() => summarizeBriefingReadiness(rows.map(row => row.readiness)), [rows]);
  const missingCount = useMemo(() => rows.reduce((total, row) => total + row.readiness.missing.length, 0), [rows]);

  return <Card className="dashboard-motion-card animate-rise rounded-dashboard-card border-border/60 shadow-dashboard-card hover:shadow-dashboard-card-hover">
    <CardHeader className="flex min-h-[52px] flex-row flex-wrap items-center justify-between gap-2 space-y-0 px-5 pb-3 pt-5">
      <h3 className="inline-flex items-center gap-2 text-card-title">
        <ClipboardList className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        Vorbereitung · nächste 7 Tage
      </h3>
      <Link to="/calendar" className="text-xs text-primary hover:underline">Kalender</Link>
    </CardHeader>
    <CardContent className="px-5 pb-5 pt-0">
      {isLoading ? <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />Vorbereitungen werden geladen…
      </p>
        : isError ? <div className="space-y-2">
          <p className="text-sm text-destructive">Vorbereitungsliste konnte nicht geladen werden.</p>
          <Button size="sm" variant="outline" onClick={() => void refetch()}><RefreshCw className="mr-2 h-4 w-4" />Erneut laden</Button>
        </div>
          : rows.length === 0 ? <p className="text-sm text-muted-foreground">Keine Termine mit Briefingbedarf in den nächsten sieben Tagen.</p>
            : <>
              <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                <span>{summary.appointments} {summary.appointments === 1 ? "Termin" : "Termine"}</span>
                {summary.open > 0
                  ? <span className="inline-flex items-center gap-1 font-medium text-amber-800"><AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />{summary.open} {summary.open === 1 ? "Briefing offen" : "Briefings offen"}</span>
                  : <span className="inline-flex items-center gap-1 font-medium text-emerald-700"><CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />Alle Briefings ausgefüllt</span>}
                {missingCount > 0 && <span>{missingCount} {missingCount === 1 ? "Hinweis fehlt" : "Hinweise fehlen"}</span>}
              </div>
              <ul className="max-h-[24rem] space-y-2 overflow-y-auto pr-1" aria-label="Vorbereitungsliste der nächsten sieben Tage">
                {rows.map(({ appointment, preparation, readiness }) => {
                  const { date, time } = dateTimeLabels(appointment.start_time, appointment.end_time, appointment.is_all_day);
                  const briefingPath = preparation
                    ? `/appointment-preparation/${preparation.id}?view=preparation&depth=${readiness.depth}`
                    : `/appointment-preparation?appointmentId=${appointment.id}&view=preparation&depth=${readiness.depth}`;
                  return <li key={appointment.id} className="rounded-lg border border-border bg-background p-2.5">
                    <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[11px] tabular-nums text-muted-foreground">{date} · {time}</p>
                        <p className="break-words text-sm font-medium">{appointment.title}</p>
                        <p className="text-[11px] text-muted-foreground">
                          Briefing: <span className={statusClass[readiness.state]}>{officePreparationStatusLabel(appointment.briefing_status)}</span>
                          {" · "}{stateLabel[readiness.state]}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <Button size="sm" variant="ghost" className="h-7 px-2 text-xs"
                          aria-label={`Termin bearbeiten: ${appointment.title}`}
                          onClick={() => navigate(`/calendar?date=${berlinDay(new Date(appointment.start_time))}&event=${appointment.id}`)}>
                          Termin
                        </Button>
                        <Button size="sm" variant={readiness.filled ? "outline" : "default"} className="h-7 px-2 text-xs"
                          aria-label={`${readiness.filled ? "Briefing öffnen" : "Briefing bearbeiten"}: ${appointment.title}`}
                          onClick={() => navigate(briefingPath)}>
                          {readiness.filled ? "Öffnen" : "Bearbeiten"}
                        </Button>
                      </div>
                    </div>
                    {readiness.missing.length > 0 && <div className="mt-1.5 flex flex-wrap items-center gap-1">
                      <span className="text-[11px] font-medium text-amber-800">Fehlt:</span>
                      {readiness.missing.map(label => <span key={label}
                        className="rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[11px] text-amber-900">
                        {label}
                      </span>)}
                    </div>}
                  </li>;
                })}
              </ul>
            </>}
    </CardContent>
  </Card>;
}
