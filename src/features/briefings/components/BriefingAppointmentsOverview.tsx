import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { format, parseISO } from "date-fns";
import { de } from "date-fns/locale";
import { AlertTriangle, CheckCircle2, ChevronRight, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { notify } from "@/lib/notify";
import {
  appointmentBriefingReadiness,
  sortByBriefingNeed,
  summarizeBriefingReadiness,
  type BriefingReadinessState,
} from "../appointmentBriefingReadiness";
import { useBriefingDayAppointments, useSetBriefingDepth } from "../hooks/useBriefingDayAppointments";

const stateLabel: Record<BriefingReadinessState, string> = {
  filled: "Ausgefüllt",
  draft: "Entwurf",
  open: "Offen",
  none: "Kein Briefing",
};

const stateClass: Record<BriefingReadinessState, string> = {
  filled: "border-emerald-200 bg-emerald-50 text-emerald-800",
  draft: "border-sky-200 bg-sky-50 text-sky-800",
  open: "border-amber-200 bg-amber-50 text-amber-900",
  none: "border-border bg-muted text-muted-foreground",
};

function clock(value: string): string {
  return new Intl.DateTimeFormat("de-DE", {
    timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit",
  }).format(new Date(value));
}

/**
 * Terminübersicht direkt in der Tagesbriefing-Erstellung: zeigt zuerst, was
 * fehlt, und erlaubt Ausführlichkeit und Öffnen des Briefings ohne Umweg.
 */
export function BriefingAppointmentsOverview({ date }: { date: string }) {
  const navigate = useNavigate();
  const { data, isLoading, isError, refetch } = useBriefingDayAppointments(date);
  const depthMutation = useSetBriefingDepth();
  const rows = useMemo(() => sortByBriefingNeed((data ?? []).map(row => ({
    ...row,
    readiness: appointmentBriefingReadiness(row.appointment, row.preparation),
  }))), [data]);
  const summary = useMemo(() => summarizeBriefingReadiness(rows.map(row => row.readiness)), [rows]);
  const dateLabel = format(parseISO(date), "EEEE, d. MMMM", { locale: de });

  const changeDepth = (appointmentId: string, depth: "compact" | "full") => {
    depthMutation.mutate({ appointmentId, depth }, {
      onError: error => notify.actionError("Ausführlichkeit ändern", {
        error,
        impact: "Die Ausführlichkeit des Briefings bleibt unverändert.",
        nextStep: "Laden Sie die Terminübersicht neu und versuchen Sie es erneut.",
      }),
    });
  };

  return <section className="space-y-3 rounded-xl border border-border/70 bg-muted/20 p-3" aria-label={`Termine am ${dateLabel}`}>
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div className="min-w-0">
        <h3 className="text-sm font-medium">Termine am {dateLabel}</h3>
        <p className="text-caption text-muted-foreground">Was für die Briefings noch fehlt – direkt hier ergänzen.</p>
      </div>
      {!isLoading && !isError && rows.length > 0 && <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        <span className="text-muted-foreground">{summary.appointments} {summary.appointments === 1 ? "Termin" : "Termine"}</span>
        {summary.appointments === summary.notRequested
          ? <span className="text-muted-foreground">Keine Briefings beauftragt</span>
          : summary.open > 0
            ? <span className="inline-flex items-center gap-1 font-medium text-amber-800"><AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />{summary.open} {summary.open === 1 ? "Briefing offen" : "Briefings offen"}</span>
            : <span className="inline-flex items-center gap-1 font-medium text-emerald-700"><CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />Alle Briefings ausgefüllt</span>}
        {summary.missingDetails > 0 && <span className="text-amber-800">{summary.missingDetails} {summary.missingDetails === 1 ? "Angabe fehlt" : "Angaben fehlen"}</span>}
      </div>}
    </div>

    {isLoading ? <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />Termine werden geladen…
    </p>
      : isError ? <div className="space-y-2">
        <p className="text-sm text-destructive">Termine und Briefingstand konnten nicht geladen werden.</p>
        <Button size="sm" variant="outline" onClick={() => void refetch()}><RefreshCw className="mr-2 h-4 w-4" />Erneut laden</Button>
      </div>
        : rows.length === 0 ? <p className="text-sm text-muted-foreground">Keine Termine an diesem Tag.</p>
          : <ul className="space-y-2">
            {rows.map(({ appointment, preparation, readiness }) => {
              const pending = depthMutation.isPending && depthMutation.variables?.appointmentId === appointment.id;
              const path = preparation
                ? `/appointment-preparation/${preparation.id}?view=preparation&depth=${readiness.depth}`
                : `/appointment-preparation?appointmentId=${appointment.id}&view=preparation&depth=${readiness.depth}`;
              return <li key={appointment.id} className="rounded-lg border border-border bg-background p-3">
                <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-caption tabular-nums text-muted-foreground">
                      {appointment.is_all_day ? "Ganztägig" : `${clock(appointment.start_time)}–${clock(appointment.end_time)}`}
                    </p>
                    <p className="break-words text-sm font-medium">{appointment.title}</p>
                  </div>
                  <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium ${stateClass[readiness.state]}`}>
                    {stateLabel[readiness.state]}
                  </span>
                </div>

                {readiness.missing.length > 0 && <div className="mt-2 space-y-1">
                  <p className="text-[11px] font-medium uppercase tracking-wide text-amber-800">Was fehlt</p>
                  <div className="flex flex-wrap gap-1.5">
                    {readiness.missing.map(label => <span key={label}
                      className="rounded-md border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[11px] text-amber-900">
                      {label}
                    </span>)}
                  </div>
                </div>}

                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                  {readiness.state === "none"
                    ? <p className="text-caption text-muted-foreground">Für diesen Termin ist kein Briefing beauftragt.</p>
                    : <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] text-muted-foreground">Ausführlichkeit</span>
                      <div className="inline-flex rounded-md border p-0.5" role="group" aria-label={`Ausführlichkeit für ${appointment.title}`}>
                        <Button size="sm" variant={readiness.depth === "compact" ? "default" : "ghost"} className="h-7 px-2 text-xs"
                          aria-pressed={readiness.depth === "compact"} disabled={pending}
                          onClick={() => changeDepth(appointment.id, "compact")}>Kurz</Button>
                        <Button size="sm" variant={readiness.depth === "full" ? "default" : "ghost"} className="h-7 px-2 text-xs"
                          aria-pressed={readiness.depth === "full"} disabled={pending}
                          onClick={() => changeDepth(appointment.id, "full")}>Lang</Button>
                      </div>
                    </div>}
                  {readiness.state !== "none" && <Button size="sm" variant={readiness.filled ? "outline" : "default"}
                    className="h-8" disabled={pending} onClick={() => navigate(path)}>
                    {pending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden="true" /> : null}
                    {readiness.state === "filled" ? "Briefing öffnen" : readiness.state === "draft" ? "Weiter ausfüllen" : "Briefing ausfüllen"}
                    <ChevronRight className="ml-1 h-4 w-4" aria-hidden="true" />
                  </Button>}
                </div>
              </li>;
            })}
          </ul>}
  </section>;
}
