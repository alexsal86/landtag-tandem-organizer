import { useMyWorkTasksData } from "@/hooks/useMyWorkTasksData";
import { useResolvedUserRole } from "@/hooks/useResolvedUserRole";
import { useCurrentProfileId } from "@/hooks/useCurrentProfileId";
import { useTenantFeatureFlag } from "@/hooks/useTenantFeatureFlag";
import { usePendingBriefings } from "@/features/appointments/briefing/PendingBriefingNotice";
import { useOfficeDebriefInbox } from "@/features/appointments/briefing/useOfficeDebriefInbox";
import { useNextJourFixeDate, useOpenAppointmentRequests } from "@/features/appointment-requests/useAppointmentRequests";
import { canDecide } from "@/features/appointment-requests/logic";
import { canDecideApproval } from "@/features/redaktion/approval";
import { canApproveLeaveRequests } from "@/features/employees/todayLeaveActions";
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
import { useTodayPriorityTimeIssues } from "./useTodayPriorityTimeIssues";
import type { useDashboardDeadlines } from "@/hooks/useDashboardDeadlines";
import type { Sources } from "./todayPriorities";
import {
  failedSourceLabels,
  type SourceAvailability,
  type TodayPrioritySourceId,
} from "./todayPrioritySources";

export interface TodayPrioritySourcesState {
  sources: Sources;
  failed: string[];
  loading: boolean;
  refetch: () => void;
  taskSnoozes: ReturnType<typeof useMyWorkTasksData>["taskSnoozes"];
  snoozesUnavailable: boolean;
  debriefUpdate: ReturnType<typeof useOfficeDebriefInbox>["update"];
  profileId: string | undefined;
  nextJourFixeDate: string | null;
  canDecideAppointmentRequests: boolean;
  canDecideApprovals: boolean;
  canClarifyResponsibilities: boolean;
}

/**
 * Lädt alle Quellen für „Heute zuerst“ in der Reihenfolge der Registry und liefert die
 * Fehlerlabels aus derselben Registry. Die Scope-Regeln (Büro, Freigabe, Zuständigkeit,
 * Redaktionsmodul) stehen hier zentral; die fachlichen Rang- und Dedupe-Regeln bleiben
 * in `buildTodayPriorities`.
 */
export function useTodayPrioritySources({
  userId,
  tenantId,
  office,
  deadlines,
}: {
  userId: string;
  tenantId: string;
  office: boolean;
  deadlines: ReturnType<typeof useDashboardDeadlines>;
}): TodayPrioritySourcesState {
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

  const availability: SourceAvailability = {
    office,
    approver: office && canApproveLeave,
    responsibility: canClarifyResponsibilities,
    editorial: editorialEnabled,
  };
  const failedIds = new Set<TodayPrioritySourceId>();
  if (tasks.error || tasks.recommendationsIncomplete) failedIds.add("tasks");
  if (decisions.error) failedIds.add("decisions");
  if (questionMentions.error) failedIds.add("questionMentions");
  if (briefings.isError) failedIds.add("briefings");
  if (appointmentChanges.error) failedIds.add("appointmentChanges");
  if (jourFixePreparation.error) failedIds.add("jourFixePreparation");
  if (leaveActions.error) failedIds.add("leaveActions");
  if (timeIssues.error) failedIds.add("timeIssues");
  if (debriefs.isError) failedIds.add("debriefs");
  if (deadlines.isError || deadlines.failedSources.length > 0) failedIds.add("deadlines");
  if (planningSteps.error) failedIds.add("planningSteps");
  if (cases.error) failedIds.add("cases");
  if (clarifications.error) failedIds.add("clarifications");
  if (publications.error) failedIds.add("publications");
  if (editorial.error) failedIds.add("editorial");
  if (requests.isError) failedIds.add("requests");
  if (nextJourFixe.isError) failedIds.add("nextJourFixe");

  const sources: Sources = {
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
  };

  return {
    sources,
    failed: failedSourceLabels(failedIds, availability),
    loading: tasks.isLoading || decisions.isLoading
      || (office && (briefings.isLoading || appointmentChanges.isLoading || debriefs.isLoading || deadlines.isLoading || requests.isLoading
        || planningSteps.isLoading || cases.isLoading || jourFixePreparation.isLoading || leaveActions.isLoading || timeIssues.isLoading || questionMentions.isLoading))
      || (editorialEnabled && editorial.isLoading)
      || (office && publications.isLoading)
      || (canClarifyResponsibilities && clarifications.isLoading),
    refetch: () => {
      tasks.refetch();
      decisions.refetch();
      questionMentions.refetch();
      void requests.refetch();
      void nextJourFixe.refetch();
      if (office) { void briefings.refetch(); appointmentChanges.refetch(); jourFixePreparation.refetch(); leaveActions.refetch(); timeIssues.refetch(); void debriefs.refetch(); deadlines.refetch(); planningSteps.refetch(); cases.refetch(); publications.refetch(); }
      if (canClarifyResponsibilities) clarifications.refetch();
      if (editorialEnabled) editorial.refetch();
    },
    taskSnoozes: tasks.taskSnoozes,
    snoozesUnavailable: tasks.snoozesUnavailable,
    debriefUpdate: update,
    profileId: profileId ?? undefined,
    nextJourFixeDate: nextJourFixe.data ?? null,
    canDecideAppointmentRequests: canDecide(role),
    canDecideApprovals: canDecideApproval(hasAdminAccess),
    canClarifyResponsibilities,
  };
}
