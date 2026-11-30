import { useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Check, ClipboardPlus, Target } from "lucide-react";
import { sendToDaySlip } from "@/lib/daySlipBridge";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { LoadingState, WidgetLoadWarning } from "@/components/ui-patterns";
import { DeadlineReviewDialog } from "@/components/dashboard/DeadlineReviewDialog";
import { CompactBriefingEditor } from "@/features/appointments/briefing/CompactBriefingEditor";
import { OfficeDebriefActionDialog } from "@/features/appointments/briefing/OfficeDebriefInboxCard";
import { useAuth } from "@/hooks/useAuth";
import type { useDashboardDeadlines } from "@/hooks/useDashboardDeadlines";
import { useResolvedUserRole } from "@/hooks/useResolvedUserRole";
import { useTenant } from "@/hooks/useTenant";
import { buildTodayPriorities, selectTodayPriorities, type TodayPriority } from "./todayPriorities";
import { openAppointmentRequestDetail } from "@/features/appointment-requests/events";
import { useTodayPrioritySources } from "./useTodayPrioritySources";
import { COMPLETED_TTL_MS, nextCompletedEntries, type NotedPriority } from "./recentlyCompleted";
import { CLOSED_REASON_LABELS } from "./closedPriorities";
import { loadClosedReasons } from "./loadClosedReasons";

type Props = {
  deadlines: ReturnType<typeof useDashboardDeadlines>;
};

export function TodayPrioritiesCard({ deadlines }: Props) {
  const { currentTenant } = useTenant();
  const { user } = useAuth();
  const { isEmployee } = useResolvedUserRole();
  if (!currentTenant || !user) return null;
  return <TodayPriorities key={`${currentTenant.id}:${user.id}`}
    tenantId={currentTenant.id} userId={user.id} office={isEmployee} deadlines={deadlines} />;
}

const priorityChipColors: Record<string, string> = {
  Briefing: "bg-red-50 text-red-800 dark:bg-red-950 dark:text-red-200",
  Zusage: "bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  Rückläufer: "bg-violet-50 text-violet-800 dark:bg-violet-950 dark:text-violet-200",
  Nachfrage: "bg-blue-50 text-blue-800 dark:bg-blue-950 dark:text-blue-200",
  Nachfassen: "bg-blue-50 text-blue-800 dark:bg-blue-950 dark:text-blue-200",
  Konflikt: "bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
};

const priorityActionClass = "col-start-2 justify-self-end min-h-9 h-auto whitespace-normal rounded-full bg-slate-100 py-1.5 text-foreground hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 @min-[27rem]:col-start-4 @min-[27rem]:row-start-1";

function PriorityGroup({ title, count, rows, onOpen, start = 1, additional }: {
  title: string;
  count: number;
  rows: TodayPriority[];
  onOpen: (entry: TodayPriority) => void;
  start?: number;
  additional?: boolean;
}) {
  if (!rows.length) return null;
  return (
    <section className="mt-4" aria-label={title}>
      <h4 className="text-sm font-semibold">{title} · {count}</h4>
      {additional && <p className="mt-0.5 text-xs text-muted-foreground">Weitere Empfehlungen · keine zusätzliche Frist für heute.</p>}
      <ol role="list" start={start} className="mt-2 list-none divide-y border-t">
        {rows.map((row, index) => {
          const taskId = row.daySlipTaskId;
          return (
            <li key={row.id} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-1.5 py-3 @min-[27rem]:grid-cols-[auto_auto_minmax(0,1fr)_auto]">
              <span aria-hidden="true" className="col-start-1 row-start-1 inline-flex size-7 items-center justify-center rounded-full bg-slate-100 text-sm font-semibold tabular-nums dark:bg-slate-800">
                {start + index}
              </span>
              <span className={cn(
                "col-start-2 row-start-1 justify-self-start rounded-full px-2.5 py-1 text-xs font-medium",
                priorityChipColors[row.type] ?? "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200",
              )}>{row.type}</span>
              <div className="col-start-2 row-start-2 min-w-0 @min-[27rem]:col-start-3 @min-[27rem]:row-start-1">
                <p className="break-words text-sm font-semibold">{row.title}</p>
                <p className="mt-0.5 break-words text-xs text-muted-foreground">{row.reason}</p>
              </div>
              {row.target.kind === "link" ? (
                <Button asChild size="sm" variant="ghost" className={priorityActionClass}>
                  <Link to={row.target.href} aria-label={`${row.action}: ${row.title}`}>{row.action}</Link>
                </Button>
              ) : (
                <Button size="sm" variant="ghost" className={priorityActionClass}
                  aria-label={`${row.action}: ${row.title}`} onClick={() => onOpen(row)}>{row.action}</Button>
              )}
              {taskId && (
                <Button type="button" size="sm" variant="outline"
                  className="col-start-2 justify-self-end @min-[27rem]:col-start-4"
                  aria-label={`Auf Tageszettel: ${row.title}`}
                  onClick={() => sendToDaySlip({
                    text: row.title,
                    source: { type: "task", id: taskId, completeTask: true },
                    showSheet: true,
                  })}>
                  <ClipboardPlus className="size-4" aria-hidden="true" />
                  Auf Tageszettel
                </Button>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function readCompleted(key: string): NotedPriority[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(window.sessionStorage.getItem(key) ?? "[]") as NotedPriority[];
    return parsed.filter(entry => entry.completedAt + COMPLETED_TTL_MS > Date.now()).slice(0, 5);
  } catch {
    return [];
  }
}

function TodayPriorities({ deadlines, tenantId, userId, office }: {
  deadlines: Props["deadlines"];
  tenantId: string;
  userId: string;
  office: boolean;
}) {
  const prioritySources = useTodayPrioritySources({ userId, tenantId, office, deadlines });
  const [active, setActive] = useState<TodayPriority | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const completedKey = `today-priorities-completed:${tenantId}:${userId}`;
  const [completed, setCompleted] = useState<NotedPriority[]>(() => readCompleted(completedKey));
  const previousEntries = useRef<TodayPriority[]>([]);
  const refetchRef = useRef(prioritySources.refetch);
  refetchRef.current = prioritySources.refetch;
  const lastAutoRefresh = useRef(0);
  // Nur eine Rückkehr-Aktualisierung darf verschwundene Einträge als „nicht mehr offen“
  // nachweisen. Änderungen durch Übergaben oder Realtime-Updates lösen keinen Nachweis aus.
  // Der Zeitstempel verfällt nach fünf Sekunden, damit ein späterer Datenwechsel nicht
  // rückwirkend als Rückkehr gilt.
  const returnRefreshAt = useRef(0);
  const listId = useId();

  useEffect(() => {
    const refresh = () => setNow(new Date());
    const timer = window.setInterval(refresh, 15_000);
    // Nach Rückkehr auf die Karte (Tab wieder sichtbar oder Fensterfokus) sofort
    // aktualisieren – der 15-Sekunden-Takt allein ist zu träge. Gedrosselt, damit
    // Alt-Tab-Wechsel keine Abfrageflut auslösen.
    const refreshOnReturn = () => {
      if (document.visibilityState !== "visible") return;
      refresh();
      if (Date.now() - lastAutoRefresh.current < 5_000) return;
      lastAutoRefresh.current = Date.now();
      returnRefreshAt.current = Date.now();
      refetchRef.current();
    };
    document.addEventListener("visibilitychange", refreshOnReturn);
    window.addEventListener("focus", refreshOnReturn);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshOnReturn);
      window.removeEventListener("focus", refreshOnReturn);
    };
  }, []);

  const loading = prioritySources.loading;
  const failed = prioritySources.failed;

  const entries = buildTodayPriorities(prioritySources.sources, { now, userId, tenantId,
    snoozes: prioritySources.taskSnoozes,
    nextJourFixeDate: prioritySources.nextJourFixeDate,
    canDecideAppointmentRequests: prioritySources.canDecideAppointmentRequests,
    profileId: prioritySources.profileId,
    canDecideApprovals: prioritySources.canDecideApprovals,
    canClarifyResponsibilities: prioritySources.canClarifyResponsibilities });

  // Verschwindet eine Empfehlung nach einer erfolgreichen Aktualisierung, bleibt sie
  // kurz durchgestrichen als Nachweis der erledigten Arbeit stehen, statt sofort zu
  // verschwinden. Bei Ladefehlern wird nichts als erledigt gewertet.
  const entriesRef = useRef(entries);
  entriesRef.current = entries;
  const entryIds = entries.map(entry => entry.id).join("|");
  useEffect(() => {
    const currentEntries = entriesRef.current;
    const previousSnapshot = previousEntries.current;
    previousEntries.current = currentEntries;
    const canInfer = Date.now() - returnRefreshAt.current < 5_000 && !loading && failed.length === 0;
    if (!loading) returnRefreshAt.current = 0;
    setCompleted(previous => nextCompletedEntries({
      previous: previousSnapshot,
      current: currentEntries,
      existing: previous,
      canInfer,
      now: Date.now(),
    }));
  }, [entryIds, loading, failed.length]);

  // Den Grund eines Verschwindens belegen die Quellen selbst (Status, Zuständigkeit,
  // Wiedervorlage). Bleibt der Beleg aus, steht der Eintrag ohne Zuordnung da.
  const snoozesRef = useRef(prioritySources.taskSnoozes);
  snoozesRef.current = prioritySources.taskSnoozes;
  useEffect(() => {
    const pending = completed.filter(entry => !entry.closedReason);
    if (!pending.length) return;
    let cancelled = false;
    void loadClosedReasons(pending.map(entry => entry.id), { userId, now: Date.now(), snoozedUntil: snoozesRef.current })
      .then(reasons => {
        if (cancelled || !reasons.size) return;
        setCompleted(items => items.map(item => (reasons.has(item.id) ? { ...item, closedReason: reasons.get(item.id) } : item)));
      });
    return () => { cancelled = true; };
  }, [completed, userId]);

  useEffect(() => {
    try { window.sessionStorage.setItem(completedKey, JSON.stringify(completed)); } catch { /* Speicher nicht verfügbar */ }
  }, [completed, completedKey]);

  useEffect(() => {
    if (!completed.length) return;
    const nextExpiry = Math.min(...completed.map(entry => entry.completedAt + COMPLETED_TTL_MS));
    const timer = window.setTimeout(() => setCompleted(items =>
      items.filter(entry => entry.completedAt + COMPLETED_TTL_MS > Date.now())), Math.max(nextExpiry - Date.now(), 0) + 50);
    return () => window.clearTimeout(timer);
  }, [completed]);

  const selection = selectTodayPriorities(entries, expanded);
  // Keep an open dialog usable even when its recommendation drops out of the selected seven.
  const target = active && (entries.find(entry => entry.id === active.id)?.target ?? active.target);
  const review = entries.find(entry => entry.id === active?.id)?.target;
  // Terminanfragen öffnen ihren Dialog über den bestehenden Host; alle andere Ziele laufen über `active`.
  const openEntry = (entry: TodayPriority) => {
    if (entry.target.kind === "request") { openAppointmentRequestDetail(entry.target.requestId); return; }
    setActive(entry);
  };

  return (
    <Card className="rounded-dashboard-card border-border/60 shadow-dashboard-card">
      <CardHeader className="px-5 pb-2 pt-5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <h3 className="inline-flex items-center gap-2 text-card-title">
            <Target className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" /> Heute zuerst
          </h3>
          {(!loading && !failed.length || selection.totalCount > 0) && (
            <p className="ml-auto text-sm tabular-nums text-muted-foreground">
              {selection.totalCount} {selection.totalCount === 1 ? "Punkt" : "Punkte"}
            </p>
          )}
        </div>
        <p className="text-sm text-muted-foreground">Was heute zählt – und was du sinnvoll vorarbeiten kannst.</p>
      </CardHeader>
      <CardContent className="@container px-5 pb-5 pt-0">
        {failed.length > 0 && <WidgetLoadWarning message={`Unvollständige Übersicht · ${failed.join(", ")} konnten nicht vollständig geladen werden.`}
          onRetry={prioritySources.refetch} />}
        {loading && !entries.length && <LoadingState variant="list" rows={2} />}
        {!loading && !failed.length && (
          !entries.length ? <p className="text-sm text-muted-foreground">Aktuell keine offenen Handlungspunkte.</p>
            : !selection.todayCount && <p className="text-sm text-muted-foreground">Aktuell keine zeitkritischen Handlungspunkte.</p>
        )}
        <div id={listId}>
          <PriorityGroup title="Heute relevant" count={selection.todayCount} rows={selection.today} onOpen={openEntry} />
          {selection.hiddenUrgentCount > 0 && <p className="mt-2 text-sm font-medium">
            {selection.hiddenUrgentCount} weitere heute relevante {selection.hiddenUrgentCount === 1 ? "Empfehlung" : "Punkte"}
          </p>}
          <PriorityGroup additional start={selection.today.length + 1} title="Wenn noch Zeit ist" count={selection.additionalCount} rows={selection.additional} onOpen={openEntry} />
        </div>
        {completed.length > 0 && (
          <section className="mt-4" aria-label="Nicht mehr offen">
            <h4 className="text-sm font-semibold">Nicht mehr offen · {completed.length}</h4>
            <p className="mt-0.5 text-xs text-muted-foreground">Seit deiner Rückkehr aus „Heute zuerst“ verschwunden – mit belegtem Grund, sonst ohne Zuordnung.</p>
            <ul role="list" className="mt-2 list-none divide-y border-t">
              {completed.map(entry => (
                <li key={entry.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 text-muted-foreground">
                  <Check className="size-4 shrink-0" aria-hidden="true" />
                  <span className="text-xs">{entry.type}</span>
                  <span className="line-through text-sm font-medium">{entry.title}</span>
                  <span className="text-xs">{entry.reason}</span>
                  {entry.closedReason && (
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                      {CLOSED_REASON_LABELS[entry.closedReason]}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}
        {selection.totalCount > selection.today.length + selection.additional.length || expanded ? (
          <Button variant="ghost" size="sm" className="mt-2" aria-controls={listId} aria-expanded={expanded}
            onClick={() => setExpanded(value => !value)}>{expanded ? "Weniger anzeigen" : "Alle anzeigen"}</Button>
        ) : null}
      </CardContent>
      {target?.kind === "briefing" && <CompactBriefingEditor open onOpenChange={open => { if (!open) setActive(null); }}
        appointmentId={target.briefing.id} title={target.briefing.title} />}
      {(target?.kind === "report" || target?.kind === "followUp") && (
        <OfficeDebriefActionDialog key={active?.id} entry={target} tenantId={tenantId} userId={userId}
          update={prioritySources.debriefUpdate} close={() => setActive(null)} />
      )}
      {target?.kind === "review" && <DeadlineReviewDialog items={review?.kind === "review" ? review.items : []}
        open onOpenChange={open => { if (!open) setActive(null); }} />}
    </Card>
  );
}
