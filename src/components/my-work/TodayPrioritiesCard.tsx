import { useEffect, useId, useState } from "react";
import { Link } from "react-router-dom";
import { Target } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { LoadingState, WidgetLoadWarning } from "@/components/ui-patterns";
import { DeadlineReviewDialog } from "@/components/dashboard/DeadlineReviewDialog";
import { CompactBriefingEditor } from "@/features/appointments/briefing/CompactBriefingEditor";
import { OfficeDebriefActionDialog } from "@/features/appointments/briefing/OfficeDebriefInboxCard";
import { usePendingBriefings } from "@/features/appointments/briefing/PendingBriefingNotice";
import { useOfficeDebriefInbox } from "@/features/appointments/briefing/useOfficeDebriefInbox";
import { useAuth } from "@/hooks/useAuth";
import type { useDashboardDeadlines } from "@/hooks/useDashboardDeadlines";
import { useMyWorkTasksData } from "@/hooks/useMyWorkTasksData";
import { useResolvedUserRole } from "@/hooks/useResolvedUserRole";
import { useTenant } from "@/hooks/useTenant";
import { buildTodayPriorities, selectTodayPriorities, type TodayPriority } from "./todayPriorities";
import { canDecide } from "@/features/appointment-requests/logic";
import { openAppointmentRequestDetail } from "@/features/appointment-requests/events";
import { useNextJourFixeDate, useOpenAppointmentRequests } from "@/features/appointment-requests/useAppointmentRequests";
import { useTodayPriorityDecisions } from "./useTodayPriorityDecisions";
import { useTodayPriorityQuestionMentions } from "./useTodayPriorityQuestionMentions";
import { useTodayPriorityPlanningSteps } from "./useTodayPriorityPlanningSteps";
import { useTodayPriorityCases } from "./useTodayPriorityCases";
import { useTodayPriorityEditorial } from "./useTodayPriorityEditorial";
import { useTodayPriorityPublications } from "./useTodayPriorityPublications";
import { useTodayPriorityClarifications } from "./useTodayPriorityClarifications";
import { useTodayPriorityAppointmentChanges } from "./useTodayPriorityAppointmentChanges";
import { useTodayPriorityJourFixePreparation } from "./useTodayPriorityJourFixePreparation";
import { useTodayPriorityLeaveActions } from "./useTodayPriorityLeaveActions";
import { canApproveLeaveRequests } from "@/features/employees/todayLeaveActions";
import { useTodayPriorityTimeIssues } from "./useTodayPriorityTimeIssues";
import { useCurrentProfileId } from "@/hooks/useCurrentProfileId";
import { useTenantFeatureFlag } from "@/hooks/useTenantFeatureFlag";
import { canDecideApproval } from "@/features/redaktion/approval";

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
        {rows.map((row, index) => (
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
          </li>
        ))}
      </ol>
    </section>
  );
}

function TodayPriorities({ deadlines, tenantId, userId, office }: {
  deadlines: Props["deadlines"];
  tenantId: string;
  userId: string;
  office: boolean;
}) {
  const tasks = useMyWorkTasksData(userId, tenantId);
  const decisions = useTodayPriorityDecisions(userId, tenantId);
  const questionMentions = useTodayPriorityQuestionMentions(userId, tenantId);
  const planningSteps = useTodayPriorityPlanningSteps(office ? userId : undefined, tenantId);
  const cases = useTodayPriorityCases(office ? userId : undefined, tenantId);
  const profileId = useCurrentProfileId();
  const { enabled: editorialEnabled } = useTenantFeatureFlag("module.editorial");
  const editorial = useTodayPriorityEditorial(profileId, tenantId, editorialEnabled);
  const publications = useTodayPriorityPublications(office ? userId : undefined, tenantId);
  const briefings = usePendingBriefings(office);
  const appointmentChanges = useTodayPriorityAppointmentChanges(office ? userId : undefined, tenantId);
  const jourFixePreparation = useTodayPriorityJourFixePreparation(office ? userId : undefined, tenantId);
  const { role, hasAdminAccess, isBueroleitungClaim } = useResolvedUserRole();
  // Die Freigabe-Oberfläche der Mitarbeiterverwaltung sehen nur Abgeordnete; ohne diese
  // Rolle gäbe es kein erreichbares Ziel, deshalb wird die Quelle gar nicht geladen.
  const canApproveLeave = canApproveLeaveRequests(role);
  const leaveActions = useTodayPriorityLeaveActions(office && canApproveLeave ? userId : undefined, tenantId);
  const timeIssues = useTodayPriorityTimeIssues(office ? userId : undefined, tenantId);
  const { query: debriefs, update } = useOfficeDebriefInbox(false, office);
  const requests = useOpenAppointmentRequests();
  const nextJourFixe = useNextJourFixeDate();
  // Zuständigkeitslücken sieht nur die Büroleitung – nicht alle Mitarbeitenden.
  const canClarifyResponsibilities = role === "bueroleitung" || isBueroleitungClaim;
  const clarifications = useTodayPriorityClarifications(canClarifyResponsibilities ? tenantId : undefined);
  const [active, setActive] = useState<TodayPriority | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const listId = useId();

  useEffect(() => {
    const refresh = () => setNow(new Date());
    const timer = window.setInterval(refresh, 15_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  const loading = tasks.isLoading || decisions.isLoading
    || (office && (briefings.isLoading || appointmentChanges.isLoading || debriefs.isLoading || deadlines.isLoading || requests.isLoading
      || planningSteps.isLoading || cases.isLoading || jourFixePreparation.isLoading || leaveActions.isLoading || timeIssues.isLoading || questionMentions.isLoading))
    || (editorialEnabled && editorial.isLoading)
    || (office && publications.isLoading)
    || (canClarifyResponsibilities && clarifications.isLoading);
  const failed = [
    (tasks.error || tasks.recommendationsIncomplete) && "Aufgaben",
    decisions.error && "Entscheidungen",
    questionMentions.error && "Rückfragen in Entscheidungen",
    office && briefings.isError && "Briefings",
    office && appointmentChanges.error && "Terminänderungen",
    office && jourFixePreparation.error && "Jour-fixe-Vorbereitung",
    office && canApproveLeave && leaveActions.error && "Personal- und Urlaubsverwaltung",
    office && timeIssues.error && "Arbeitszeiterfassung",
    office && debriefs.isError && "Nachbereitungen",
    office && (deadlines.isError || deadlines.failedSources.length > 0) && "Fristen",
    office && planningSteps.error && "Veranstaltungs-Checklisten",
    office && cases.error && "Vorgänge",
    canClarifyResponsibilities && clarifications.error && "Zuständigkeiten",
    office && publications.error && "Briefe und Pressemitteilungen",
    editorialEnabled && editorial.error && "Redaktion",
    requests.isError && "Terminanfragen",
    nextJourFixe.isError && "Jour fixe",
  ].filter(Boolean);

  const entries = buildTodayPriorities({
    tasks: tasks.snoozesUnavailable ? [] : [...tasks.assignedTasks, ...tasks.createdTasks, ...Object.values(tasks.subtasks).flat()],
    decisions: decisions.items,
    questionMentions: questionMentions.items,
    briefings: office ? briefings.data : undefined,
    appointmentChanges: office ? appointmentChanges.items : undefined,
    jourFixePreparations: office ? jourFixePreparation.items : undefined,
    leaveActions: office && canApproveLeave ? leaveActions.items : undefined,
    timeIssues: office ? timeIssues.items : undefined,
    reports: office ? debriefs.data?.reports : undefined,
    missing: office ? debriefs.data?.missing : undefined,
    deadlines: office ? deadlines.recommendationItems : undefined,
    appointmentRequests: requests.data,
    planningSteps: office ? planningSteps.steps : undefined,
    caseItems: office ? cases.items : undefined,
    clarificationTasks: canClarifyResponsibilities ? clarifications.tasks : undefined,
    clarificationCases: canClarifyResponsibilities ? clarifications.cases : undefined,
    editorialItems: editorialEnabled ? editorial.items : undefined,
    publications: office ? publications.items : undefined,
  }, { now, userId, tenantId, snoozes: tasks.taskSnoozes,
    nextJourFixeDate: nextJourFixe.data ?? null, canDecideAppointmentRequests: canDecide(role),
    profileId, canDecideApprovals: canDecideApproval(hasAdminAccess),
    canClarifyResponsibilities });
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
          onRetry={() => {
            tasks.refetch();
            decisions.refetch();
            questionMentions.refetch();
            void requests.refetch();
            void nextJourFixe.refetch();
            if (office) { void briefings.refetch(); appointmentChanges.refetch(); jourFixePreparation.refetch(); leaveActions.refetch(); timeIssues.refetch(); void debriefs.refetch(); deadlines.refetch(); planningSteps.refetch(); cases.refetch(); publications.refetch(); }
            if (canClarifyResponsibilities) clarifications.refetch();
            if (editorialEnabled) editorial.refetch();
          }} />}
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
        {selection.totalCount > selection.today.length + selection.additional.length || expanded ? (
          <Button variant="ghost" size="sm" className="mt-2" aria-controls={listId} aria-expanded={expanded}
            onClick={() => setExpanded(value => !value)}>{expanded ? "Weniger anzeigen" : "Alle anzeigen"}</Button>
        ) : null}
      </CardContent>
      {target?.kind === "briefing" && <CompactBriefingEditor open onOpenChange={open => { if (!open) setActive(null); }}
        appointmentId={target.briefing.id} title={target.briefing.title} />}
      {(target?.kind === "report" || target?.kind === "followUp") && (
        <OfficeDebriefActionDialog key={active?.id} entry={target} tenantId={tenantId} userId={userId}
          update={update} close={() => setActive(null)} />
      )}
      {target?.kind === "review" && <DeadlineReviewDialog items={review?.kind === "review" ? review.items : []}
        open onOpenChange={open => { if (!open) setActive(null); }} />}
    </Card>
  );
}
