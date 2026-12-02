import { decisionFollowUpWait, needsDecisionResultFollowUp, needsOwnDecision, type MyWorkDecision } from "./decisions/types";
import type { FolderEntry } from "./signatureFolderData";
import type { MyWorkTask } from "@/hooks/useMyWorkTasksData";
import { isOnResubmission, isTaskReminderFor, stepState, taskZone } from "@/features/tasks/stafette";
import { caseWaitingSince, isOnResubmission as isCaseOnResubmission, isPersonalCaseAction, isWaitingCaseFollowUp, stepState as caseStepState, waitingForReplyDays } from "@/features/cases/items/ball";
import { DEBRIEF_WAIT_DAYS, type DebriefEvent, type DebriefReport, debriefNeed, debriefReceivedAt, debriefWaitingDays, needsPromisePreparation } from "@/features/appointments/briefing/officeDebriefInbox";
import { getTaskAssigneeIds } from "@/lib/taskAssignees";
import { buildCaseItemHref, buildQuickNoteHref, buildSearchHref } from "@/lib/appTargets";
import { handlesAppointmentRequest, isUrgent, type AppointmentRequest } from "@/features/appointment-requests/logic";
import type { DeadlineItem } from "@/types/dashboardDeadlines";
import type { OpenPlanningStep } from "@/features/event-planning/todaySteps";
import type { EditorialItem } from "@/features/redaktion/todaySteps";
import { LETTER_SEND_TASK_SOURCE, letterApprovalLetterId, publicationTitle, type PublicationItem } from "@/features/publishing/todaySteps";
import {
  approvalEntryId,
  approvalRecommendation,
  type ApprovalDocument,
} from "@/features/approvals/register";
import { editorialToApprovalDocument } from "@/features/redaktion/todaySteps";
import { EDITORIAL_TASK_SOURCE, planEditorialPriority } from "@/features/redaktion/todayPriorityPlan";
import { publicationToApprovalDocument } from "@/features/publishing/todaySteps";
import { berlinDateShort, berlinDayKey, berlinDaysSince, shiftBerlinDay } from "@/utils/berlinDate";
import { levelForDeadline, levelRank, moreUrgentLevel, PRIORITY_LEVELS, type PriorityGroup, type PriorityLevel } from "@/features/priority/priorityLevels";
export { PRIORITY_LEVELS, type PriorityLevel } from "@/features/priority/priorityLevels";
import { deadlineRank, deadlineReason, earliest, readPriorityDeadline, type Deadline } from "./priorityDates";
export { readPriorityDeadline } from "./priorityDates";
import { briefingPreparationLabel, needsBriefingApproval, needsBriefingPreparation } from "@/features/appointments/briefing";
import { preparationChangeLabel, type PreparationChange } from "@/features/appointments/change-alerts/preparationChanges";
import type { JourFixePreparation } from "@/features/meetings/todayPreparation";
import { LEAVE_APPROVAL_HREF, type LeaveAction } from "@/features/employees/todayLeaveActions";
import type { TimeIssue } from "@/features/timetracking/todayTimeIssues";
import { participantQuestions, type DecisionQuestion } from "@/features/decisions/todayQuestions";

export const TARGET_COUNT = 7;
type Rank = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

type Briefing = { id: string; title: string; start_time: string; briefing_due_at: string | null;
  briefing_assignee_id?: string | null; briefing_status?: string | null; briefing_depth?: string | null };
type DecisionRow = Pick<MyWorkDecision, "id" | "title" | "isCreator" | "isParticipant" | "hasResponded" | "status" | "priority"> & {
  response_deadline: string | null;
  task_id?: string | null;
  created_by?: string;
  /** Bei Brief-Freigaben steht hier der Bezug zum Dokument (`letter_approval_letter_id:`). */
  description?: string | null;
  created_at?: string;
  pendingCount?: number;
  outcomeReady?: boolean;
  decisive?: boolean;
  hasFollowUpTask?: boolean;
  participants?: NonNullable<MyWorkDecision["participants"]>;
};
export type TodayPriorityTarget =
  | { kind: "link"; href: string }
  | { kind: "briefing"; briefing: Briefing }
  | { kind: "report"; report: DebriefReport }
  | { kind: "followUp"; event: DebriefEvent }
  | { kind: "review"; items: DeadlineItem[] }
  | { kind: "request"; requestId: string };

export type TodayPriority = {
  id: string;
  source: string;
  daySlipTaskId?: string;
  title: string;
  type: string;
  /** Fachliche Stufe, aus der Rang und Gruppe folgen. */
  level: PriorityLevel;
  rank: Rank;
  group: PriorityGroup;
  due?: Deadline;
  /** Fällig bis übermorgen und keine organisatorische Wiedervorlage. Sichert sich einen der sieben sichtbaren Plätze. */
  timeCritical?: boolean;
  received?: string | null;
  /** Beginn des Handlungsbedarfs; bei Gleichrang entscheidet der ältere Bedarf. Eine bloße Sachbearbeitung setzt ihn nicht zurück. */
  since?: string | null;
  /** Andere Personen oder nachfolgende Arbeitsschritte warten auf diese Handlung. */
  blocksOthers?: boolean;
  /** Persönlich verantworteter, konkreter Arbeitsschritt – kein Warten und keine Entscheidung. */
  personalStep?: boolean;
  /** Wirkung einer unterlassenen Handlung bei vergleichbarer Frist (2 blockiert, 1 Verpflichtung, 0 Korrektur). */
  impact?: PriorityImpact;
  importance?: number;
  reason: string;
  action: string;
  target: TodayPriorityTarget;
};

type Candidate = Omit<TodayPriority, "rank" | "group">;
const priority = (entry: Candidate): TodayPriority => ({
  ...entry,
  rank: PRIORITY_LEVELS[entry.level].rank,
  group: PRIORITY_LEVELS[entry.level].group,
});

const WAITING_LEVEL: PriorityLevel = "wichtig";
/**
 * Wartet jemand auf diese persönliche Handlung, gehört sie mindestens zu den wichtigen
 * Ergänzungen (`wichtig`) – auch ohne Frist. Eine bereits bessere Stufe bleibt erhalten,
 * und es wird keine Frist erfunden.
 */
function waitingParties(candidate: Candidate): Candidate {
  return candidate.blocksOthers && levelRank(candidate.level) > levelRank(WAITING_LEVEL)
    ? { ...candidate, level: WAITING_LEVEL }
    : candidate;
}
const importanceByTask: Record<string, number> = { urgent: 3, high: 2, medium: 1 };
const waitingParty: Record<string, string> = { citizen: "Bürger", ministry: "Ministerium", authority: "Verwaltung", fraction: "Fraktion" };

/**
 * Wirkung einer unterlassenen Handlung, wenn Frist und Wichtigkeit vergleichbar sind:
 * 2 blockiert andere Personen oder einen nachfolgenden Arbeitsschritt, 1 ist eine
 * persönliche Verpflichtung gegenüber Dritten, 0 ist eine organisatorische Korrektur
 * (eigene Ordnung, Arbeitszeiten, Aufräumen). Die Wirkung ändert nie den Rang – sie ordnet
 * nur innerhalb desselben Fristbands.
 */
export type PriorityImpact = 0 | 1 | 2;
const IMPACT_BLOCKING: PriorityImpact = 2;
const IMPACT_OBLIGATION: PriorityImpact = 1;
const IMPACT_CORRECTION: PriorityImpact = 0;
const collator = new Intl.Collator("de");

/**
 * Älterer Handlungsbedarf zuerst. Ein fehlender oder unlesbarer Zeitpunkt zählt als
 * neuer Bedarf und sortiert daher hinter alle bekannten Zeitpunkte.
 */
function olderNeedFirst(a?: string | null, b?: string | null): number {
  const left = Date.parse(a ?? "");
  const right = Date.parse(b ?? "");
  const hasLeft = Number.isFinite(left);
  const hasRight = Number.isFinite(right);
  if (!hasLeft || !hasRight) return Number(hasRight) - Number(hasLeft);
  return left - right;
}

/** Bei fachlich gleichwertigen Empfehlungen entscheidet der länger bestehende Bedarf. */
function earliestSince(a?: string | null, b?: string | null): string | null {
  const left = Date.parse(a ?? "");
  const right = Date.parse(b ?? "");
  if (!Number.isFinite(right)) return Number.isFinite(left) ? a! : null;
  if (!Number.isFinite(left)) return b!;
  return left <= right ? a! : b!;
}

/**
 * Rang, Frist, Wichtigkeit und Wirkung entscheiden vor dem Alter des Bedarfs. Der
 * Eingangszeitpunkt von Nachbereitungen steckt bereits in `since` und darf als eigener
 * Schlüssel nicht die dokumentierte Reihenfolge (Wichtigkeit, Wirkung) überholen.
 */
export function compareTodayPriorities(a: TodayPriority, b: TodayPriority): number {
  return a.rank - b.rank
    || (a.due?.at ?? Infinity) - (b.due?.at ?? Infinity)
    || (b.importance ?? 0) - (a.importance ?? 0)
    || (b.impact ?? IMPACT_CORRECTION) - (a.impact ?? IMPACT_CORRECTION)
    || olderNeedFirst(a.since, b.since)
    || collator.compare(a.title, b.title)
    || a.id.localeCompare(b.id);
}

type TaskContext = {
  userId: string;
  tenantId: string;
  now: Date;
  snoozes: Record<string, string>;
  /** Nächster Jour fixe als Berliner Kalendertag; ohne Termin gilt die 7-Tage-Regel. */
  nextJourFixeDate?: string | null;
  /** Abgeordnete und Büroleitung dürfen Terminanfragen entscheiden. */
  canDecideAppointmentRequests?: boolean;
  /** Profil-ID der Person; Redaktionsbeiträge tragen Zuständigkeiten als Profil-ID. */
  profileId?: string | null;
  /** Büroleitung und Abgeordnete entscheiden über Freigaben (Redaktion, Presse, Briefe). */
  canDecideApprovals?: boolean;
  /** Büroleitung darf Zuständigkeiten klären und Vorgänge übergeben. */
  canClarifyResponsibilities?: boolean;
};

const isOpenTask = (task: MyWorkTask) => !["completed", "archived", "cancelled", "canceled"].includes(task.status);

/**
 * Beginn des aktuellen Handlungsschritts bzw. der aktuellen Zuständigkeit einer Aufgabe:
 * der letzte Ballwechsel (`ball_handed_at`), sonst die Anlage. Eine spätere Sachbearbeitung,
 * ein Anstupser oder eine bloße Änderung setzt die Wartezeit nicht zurück; ohne Übergabe
 * ist die Anlage der tatsächliche Beginn.
 */
export function taskWaitingSince(task: Pick<MyWorkTask, "ball_handed_at" | "created_at">): string {
  return task.ball_handed_at ?? task.created_at;
}

/**
 * Beginn der Umsetzung einer abgestimmten Entscheidung: die letzte eingegangene Antwort
 * (Anlagezeitpunkt der Antwort, nicht ihre spätere Bearbeitung). So datiert der Schritt ab
 * dem Ergebnis, nicht ab der Anlage der Entscheidung; ohne Antworten bleibt es bei der Anlage.
 */
function decisionOutcomeSince(decision: DecisionRow): string | undefined {
  const answered = (decision.participants ?? []).flatMap(participant => participant.responses)
    .filter(response => !response.parent_response_id)
    .map(response => response.created_at)
    .filter(at => Number.isFinite(Date.parse(at)))
    .sort();
  return answered.at(-1) ?? decision.created_at;
}

/**
 * Grund eines Fristenkonflikts: Die Wiedervorlage bleibt bestehen, aber die verbindliche
 * Endfrist steht unmittelbar an oder ist überschritten. Nennt beide Termine und erfindet
 * keine neue Frist.
 */
function holdConflictReason(holdUntil: string | null | undefined, due: Deadline, now: Date, holdLabel = "Wiedervorlage") {
  const hold = readPriorityDeadline(holdUntil, holdLabel);
  const label = hold ? `${holdLabel} ${berlinDateShort(new Date(hold.at))}` : holdLabel;
  return `${label} · ${deadlineReason(due, now)}`;
}

/** Eine fachliche Entscheidung je Aufgabe: Stufe, Typ, Begründung und Frist stammen aus demselben Zweig. */
type TaskDecision = { level: PriorityLevel; type: string; reason: string; due?: Deadline };

function decideTaskPriority(
  task: MyWorkTask,
  flags: { approval: boolean; nudgedByOthers: boolean; reminder: boolean; urgent: boolean; handedToMe: boolean; step: boolean; importance: number },
  due: Deadline | undefined,
  dueRank: 0 | 4 | 7,
  now: Date,
): TaskDecision {
  const { approval, nudgedByOthers, reminder, urgent, handedToMe, step, importance } = flags;
  const type = task.ball_owner === "external" ? "Nachfassen" : approval ? "Freigabe" : step ? "Handlungsschritt" : "Aufgabe";
  const decision = (level: PriorityLevel, reason: string, dueOverride?: Deadline): TaskDecision =>
    ({ level, type, reason, due: dueOverride ?? due });

  if (dueRank === 0) return decision("heute-faellig", due ? deadlineReason(due, now) : "Heute fällig");
  if (approval) return decision("freigabe", "Büro wartet auf deine Freigabe");
  if (nudgedByOthers || reminder || urgent) {
    const reason = task.ball_owner === "external" ? "Jetzt nachfassen"
      : nudgedByOthers ? "Angestupst · wartet auf dich"
      : reminder ? "Erinnerung fällig"
      : due ? `Dringend · ${deadlineReason(due, now)}` : "Dringend · ohne Frist";
    return decision("dringend", reason, reminder ? readPriorityDeadline(task.reminder_at, "Erinnerung") : due);
  }
  if (!due && handedToMe && step) return decision("eigener-schritt", "Nächster Schritt offen · ohne Frist");
  if (importance >= 2 || dueRank === 4 || (!due && handedToMe)) {
    const reason = due && dueRank === 4 ? deadlineReason(due, now)
      : importance >= 2 ? "Hohe Priorität"
      : handedToMe ? "Wurde dir übergeben · ohne Frist"
      : step ? "Dein nächster Schritt" : "Dir zugewiesen";
    return decision("bald-faellig", reason);
  }
  return decision("ohne-frist", step ? "Dein nächster Schritt" : "Dir zugewiesen");
}

export function taskRecommendation(task: MyWorkTask, context: TaskContext): TodayPriority | undefined {
  const { userId, tenantId, now, snoozes } = context;
  if (task.tenant_id !== tenantId || !isOpenTask(task)) return;
  const assignees = getTaskAssigneeIds(task);
  const explicitlyAssigned = task.ball_assignee_id ? task.ball_assignee_id === userId : assignees.includes(userId);
  const reminder = isTaskReminderFor(task, userId, now)
    && (Boolean(task.ball_assignee_id) || assignees.length === 0 || assignees.includes(userId));
  const zone = taskZone(task, userId, now);
  const today = berlinDayKey(now);
  // Bewusst gesetzte Wiedervorlage oder Snooze: Die Aufgabe bleibt draußen. Steht aber eine
  // verbindliche Endfrist unmittelbar an oder ist sie überschritten, wird der Widerspruch
  // sichtbar – als Konflikt, ohne die Wiedervorlage aufzuheben und ohne neue Frist.
  const snoozedUntil = Date.parse(snoozes[task.id] ?? "") > now.getTime() ? snoozes[task.id] : null;
  const onHold = Boolean(snoozedUntil) || isOnResubmission(task, now);
  if (task.ball_owner === "external" ? !reminder
    : !explicitlyAssigned || (!onHold && zone !== "mine" && zone !== "nudged")) return;
  if (onHold) {
    // Eine Wiedervorlage darf keine kritische Frist verdecken: eine nahe oder überschrittene
    // Endfrist und eine heute fällige bzw. überschrittene Schrittfrist werden als Konflikt
    // sichtbar. Eine erst in ein bis zwei Tagen fällige Schrittfrist ist dagegen der Grund
    // der Wiedervorlage selbst und kein Widerspruch.
    const endDue = readPriorityDeadline(task.due_date, "Endfrist", "task");
    const nearEnd = endDue && deadlineRank(endDue, today) !== 7 ? endDue : undefined;
    const stepDue = stepState(task) === "set" ? readPriorityDeadline(task.next_action_due, "Schrittfrist", "task") : undefined;
    const dueStep = stepDue && deadlineRank(stepDue, today) === 0 ? stepDue : undefined;
    const critical = earliest(nearEnd, dueStep);
    if (critical) {
      return priority({ id: `task:${task.id}`, source: task.id, title: task.title, type: "Konflikt",
        level: levelForDeadline(deadlineRank(critical, today)), due: critical, since: taskWaitingSince(task), impact: IMPACT_OBLIGATION,
        importance: importanceByTask[task.priority] ?? 0,
        reason: holdConflictReason(snoozedUntil ?? task.stafette_resume_on, critical, now),
        action: "Aufgabe öffnen", target: { kind: "link", href: buildSearchHref("task", task) } });
    }
    return;
  }

  const step = stepState(task) === "set";
  const due = earliest(step ? readPriorityDeadline(task.next_action_due, "Schrittfrist", "task") : undefined,
    readPriorityDeadline(task.due_date, "Endfrist", "task"));
  const importance = importanceByTask[task.priority] ?? 0;
  const approval = task.ball_owner === "deputy" && !!task.ball_handed_by && task.next_action === "Freigabe prüfen";
  // Ohne Frist entscheidet die Substanz: eine noch nicht gesehene Anstupser-Nachricht,
  // Dringlichkeit und ein persönlich übergebener Ball mit offenem nächstem Schritt.
  // Das fehlende Datum allein führt nicht nach unten, und es wird keine Ersatzfrist erfunden.
  // Ausdrücklich als dringend gekennzeichnete Arbeit gehört unabhängig von ihrer Frist nach
  // „Heute relevant“ – auch wenn die Frist erst später liegt.
  const nudgedByOthers = zone === "nudged";
  const handedToMe = !!task.ball_handed_by && task.ball_handed_by !== userId;
  const urgent = task.priority === "urgent";
  const dueRank = deadlineRank(due, today);
  const decision = decideTaskPriority(task, { approval, nudgedByOthers, reminder, urgent, handedToMe, step, importance },
    due, dueRank, now);
  const type = decision.type;
  const nextAction = task.next_action?.trim();
  const title = nextAction && nextAction !== task.title ? `${nextAction} · ${task.title}` : task.title;
  return priority({ id: `task:${task.id}`, source: task.id, title, type, level: decision.level,
    due: decision.due,
    daySlipTaskId: !approval && task.ball_owner !== "external" ? task.id : undefined,
    since: taskWaitingSince(task), importance, personalStep: step,
    impact: approval || nudgedByOthers || handedToMe ? IMPACT_BLOCKING : IMPACT_CORRECTION,
    blocksOthers: approval || nudgedByOthers || handedToMe,
    reason: decision.reason, action: step ? "Schritt öffnen" : "Aufgabe öffnen",
    target: { kind: "link", href: buildSearchHref("task", task) } });
}

/** Handlungsbedarf ohne geklärte Zuständigkeit; nur für die Büroleitung sichtbar. */
export type ClarificationTask = { id: string; title: string; created_at?: string | null; ball_handed_at?: string | null };
export type ClarificationCase = { id: string; subject: string | null; status: string; created_at?: string | null;
  ball_since?: string | null };

/** Offener Vorgang, wie ihn die persönliche Empfehlung braucht (Felder nach `TriageItem`). */
export type TodayPriorityCase = {
  id: string;
  subject: string | null;
  status: string;
  ball_owner?: string | null;
  owner_user_id?: string | null;
  next_action_label?: string | null;
  next_action_due_at?: string | null;
  next_action_assignee_id?: string | null;
  /** Verbindliche Endfrist des Vorgangs; Grundlage eines Fristenkonflikts mit einer Wiedervorlage. */
  due_at?: string | null;
  priority?: string | null;
  /** Beginn der aktuellen Zuständigkeit; Grundlage der tatsächlichen Wartezeit. */
  ball_since?: string | null;
  created_at?: string | null;
};

export type Sources = {
  tasks?: MyWorkTask[];
  decisions?: DecisionRow[];
  folder?: FolderEntry[];
  briefings?: Briefing[];
  reports?: DebriefReport[];
  missing?: DebriefEvent[];
  deadlines?: DeadlineItem[];
  appointmentRequests?: AppointmentRequest[];
  /** Bereits auf persönliche Zuständigkeit geprüfte offene Checklistenpunkte. */
  planningSteps?: OpenPlanningStep[];
  /** Offene Vorgänge des eigenen Büros; die Zuständigkeit prüft `isPersonalCaseAction`. */
  caseItems?: TodayPriorityCase[];
  /** Gemeinsames Freigabe-Register für alle Dokumentarten. */
  approvals?: ApprovalDocument[];
  /** @deprecated Nur noch für bestehende Aufrufer; wird in das Register übersetzt. */
  editorialItems?: EditorialItem[];
  /** @deprecated Nur noch für bestehende Aufrufer; wird in das Register übersetzt. */
  publications?: PublicationItem[];
  /** Offene Aufgaben ohne Zuständigkeit; nur mit `canClarifyResponsibilities`. */
  clarificationTasks?: ClarificationTask[];
  /** Offene Vorgänge ohne Zuständigkeit; nur mit `canClarifyResponsibilities`. */
  clarificationCases?: ClarificationCase[];
  /** Zeit-/Ortsänderungen an Terminen mit zugearbeiteter Vorbereitung dieser Person. */
  appointmentChanges?: PreparationChange[];
  /** Offene, persönlich verantwortete Punkte des nächsten Jour fixe. */
  jourFixePreparations?: JourFixePreparation[];
  /** Freigaben, Rückfragen und fehlende Angaben aus der Personalverwaltung. */
  leaveActions?: LeaveAction[];
  /** Eigene klärungsbedürftige oder unvollständige Arbeitszeiten. */
  timeIssues?: TimeIssue[];
  /** Offene Erwähnungen mit Frage aus Entscheidungs-Kommentaren. */
  questionMentions?: DecisionQuestion[];
};

export function buildTodayPriorities(sources: Sources, context: TaskContext): TodayPriority[] {
  const { now, userId } = context;
  const today = berlinDayKey(now);
  const tasks = new Map((sources.tasks ?? []).filter(task => task.tenant_id === context.tenantId && isOpenTask(task))
    .map(task => [task.id, task]));
  const tasksBySource = new Map<string, MyWorkTask[]>();
  for (const task of tasks.values()) {
    if (!task.source_type || !task.source_id) continue;
    const key = `${task.source_type}:${task.source_id}`;
    const linked = tasksBySource.get(key) ?? [];
    linked.push(task);
    tasksBySource.set(key, linked);
  }
  const actions = new Map<string, TodayPriority>();
  const put = (candidate: Candidate) => {
    const entry = priority(waitingParties(candidate));
    actions.set(entry.id, entry);
  };
  for (const task of tasks.values()) {
    const action = taskRecommendation(task, context);
    if (action) actions.set(action.id, action);
  }

  const merge = (candidate: Candidate, duplicateId: string | undefined) => {
    const duplicate = duplicateId ? actions.get(duplicateId) : undefined;
    if (duplicate) {
      actions.delete(duplicate.id);
      const due = earliest(candidate.due, duplicate.due);
      candidate = { ...candidate, due, since: earliestSince(candidate.since, duplicate.since),
        importance: Math.max(candidate.importance ?? 0, duplicate.importance ?? 0),
        impact: Math.max(candidate.impact ?? IMPACT_CORRECTION, duplicate.impact ?? IMPACT_CORRECTION) as PriorityImpact };
      if (due && due.day <= today && due.label !== "Erinnerung") {
        candidate = { ...candidate, level: "heute-faellig", reason: deadlineReason(due, now) };
      } else if (levelRank(duplicate.level) < levelRank(candidate.level)) {
        candidate = { ...candidate, level: duplicate.level, reason: duplicate.reason };
      }
    }
    put(candidate);
  };

  const cleanup: DeadlineItem[] = [];
  const oldest = shiftBerlinDay(today, -30);
  for (const item of sources.deadlines ?? []) {
    if (item.type === "task" || item.type === "decision" || !item.personalAction) continue;
    const due = readPriorityDeadline(item.dueDate, item.type === "note" ? "Wiedervorlage"
      : item.type === "caseAction" ? "Schrittfrist" : "Endfrist", "berlin");
    if (!due) continue;
    const id = `deadline:${item.type}:${item.id}`;
    const href = item.type === "note" ? buildQuickNoteHref(item.id)
      : item.type === "eventPlanning" && item.planningId ? buildSearchHref("planning", { id: item.planningId })
      : buildCaseItemHref(item.id);
    // Eine ausdrücklich als dringend gekennzeichnete Frist gehört unabhängig vom Datum nach
    // „Heute relevant“; das Datum bleibt sichtbar und wird nicht ersetzt.
    const urgent = (item.priority ?? 0) >= 3;
    const dueRank = deadlineRank(due, today);
    const level: PriorityLevel = dueRank === 0 ? "heute-faellig" : urgent ? "dringend"
      : dueRank === 4 ? "bald-faellig" : "ohne-frist";
    const reason = urgent && due.day > today ? `Dringend · ${deadlineReason(due, now)}` : deadlineReason(due, now);
    const linkedTask = item.type === "caseAction" ? tasksBySource.get(`case_step:${item.id}`)?.[0] : undefined;
    if (linkedTask) {
      const action = actions.get(`task:${linkedTask.id}`);
      if (action) {
        const mergedLevel = moreUrgentLevel(action.level, level);
        merge({ ...action, level: mergedLevel, due: earliest(action.due, due),
          reason: mergedLevel === action.level ? action.reason : reason }, action.id);
      }
      continue;
    }
    // A note's old reminder is an organisational review; binding deadlines keep their rank.
    if (item.type === "note" && due.day < oldest) { cleanup.push(item); continue; }
    if (item.type === "note" && due.day > today) continue;
    put({ id, source: item.id, title: item.title, type: item.type === "note" ? "Wiedervorlage" : "Frist",
      level, due, importance: item.priority,
      impact: item.type === "caseAction" ? IMPACT_BLOCKING : item.type === "case" ? IMPACT_OBLIGATION : IMPACT_CORRECTION,
      reason, action: "Öffnen", target: { kind: "link", href } });
  }
  if (cleanup.length) put({ id: "deadline-review", source: "deadline-review", title: "Alte Fristen prüfen", type: "Fristen",
    level: "aufraeumen", reason: "Wiedervorlagen seit mehr als 30 Tagen offen", action: "Aufräumen", target: { kind: "review", items: cleanup } });

  // Offene Checklistenpunkte der Veranstaltungsplanung: persönlich verantwortet und an der
  // fachlich geplanten Vorlaufzeit ausgerichtet. Plant die Checkliste einen Punkt relativ
  // zum Termin (`relative_due_days`, negativ = Tage davor), ist diese geplante Frist der
  // Bezug – ein umfangreicher Schritt wird so schon deutlich vor der Veranstaltung
  // relevant. Ohne relativen Bezug bleiben Veranstaltungstag und Zwei-Tage-Vorlauf
  // maßgeblich. Ein vorhandener Timeline-Termin desselben Punktes bleibt die maßgebliche
  // Empfehlung, damit nichts doppelt erscheint.
  const coveredPlanningSteps = new Set((sources.deadlines ?? [])
    .filter(item => item.type === "eventPlanning" && item.personalAction && item.checklistItemId)
    .map(item => item.checklistItemId!));
  for (const step of sources.planningSteps ?? []) {
    if (coveredPlanningSteps.has(step.id)) continue;
    const event = readPriorityDeadline(step.eventDate, "Veranstaltung");
    // Nur ein Vorlauf vor dem Termin ist eine Vorbereitungsfrist; Nachlauf bleibt ohne Wirkung.
    const leadDays = typeof step.relativeDueDays === "number" && step.relativeDueDays < 0 ? -step.relativeDueDays : null;
    const preparation = event && leadDays
      ? readPriorityDeadline(shiftBerlinDay(event.day, -leadDays), "Vorbereitung") : undefined;
    const due = !event ? undefined
      : event.day <= today ? event // Am Termintag und danach gilt der Termin selbst.
      : preparation ?? event;
    const dueRank = deadlineRank(due, today);
    const level: PriorityLevel = !event ? "ohne-frist"
      : event.day < today ? "bald-faellig" // Termin vorbei: der offene Punkt bleibt eine wichtige Ergänzung.
      : dueRank === 0 ? "heute-faellig" : dueRank === 4 ? "bald-faellig" : "ohne-frist";
    const reason = !event ? "Checklistenpunkt offen · ohne Veranstaltungstermin"
      : event.day < today ? `Veranstaltung vorbei · ${berlinDateShort(new Date(event.at))}`
      : deadlineReason(due!, now);
    put({ id: `planning:${step.id}`, source: step.id,
      title: `${step.title} · ${step.planningTitle}`, type: "Veranstaltung", level,
      due: event && event.day >= today ? due : undefined, blocksOthers: step.othersWaiting,
      impact: step.othersWaiting ? IMPACT_BLOCKING : IMPACT_CORRECTION,
      reason, action: "Öffnen",
      target: { kind: "link", href: buildSearchHref("planning", { id: step.planningId }) } });
  }

  // Persönlich verantwortete Vorgänge: Wer am Zug ist, sieht den Vorgang auch ohne Frist.
  // Fehlt der nächste Schritt, ist genau das die Empfehlung. Wartet das Büro auf eine
  // Antwort von außen, wird der gespeicherte Nachfass-Termin zur Empfehlung; ohne Frist
  // lohnt das Nachfassen erst nach der üblichen Antwortzeit der Gegenstelle – als
  // Empfehlung ohne erfundene Frist. Ein vorhandener Fristen- oder Aufgabeneintrag
  // desselben Vorgangs bleibt maßgeblich.
  for (const item of sources.caseItems ?? []) {
    // Bewusst gesetzte Wiedervorlage oder ruhender Ball bleiben respektiert. Eine
    // verbindliche Endfrist, die unmittelbar ansteht oder überschritten ist, wird als
    // Konflikt sichtbar; ein vorhandener Aufgabeneintrag desselben Vorgangs bleibt maßgeblich.
    const responsible = (item.next_action_assignee_id ?? item.owner_user_id) === userId;
    if (responsible && (isCaseOnResubmission(item, now) || item.ball_owner === "snoozed")) {
      const linked = (tasksBySource.get(`case_step:${item.id}`) ?? [])
        .filter(task => actions.has(`task:${task.id}`));
      const endDue = readPriorityDeadline(item.due_at, "Endfrist", "berlin");
      const nearEnd = endDue && deadlineRank(endDue, today) !== 7 ? endDue : undefined;
      const stepDue = readPriorityDeadline(item.next_action_due_at, "Schrittfrist", "berlin");
      const dueStep = stepDue && deadlineRank(stepDue, today) === 0 ? stepDue : undefined;
      const critical = earliest(nearEnd, dueStep);
      if (critical) {
        const level = levelForDeadline(deadlineRank(critical, today));
        const reason = holdConflictReason(item.next_action_due_at, critical, now,
          item.ball_owner === "snoozed" ? "Ruhend" : "Wiedervorlage");
        // Liegt bereits ein Eintrag des Vorgangs vor (Schrittfrist oder verknüpfte Aufgabe),
        // bleibt er der eine Eintrag und nennt den Konflikt, statt die Frist zu verdecken.
        const stepEntry = actions.get(`deadline:caseAction:${item.id}`);
        const linkedEntry = linked.map(task => actions.get(`task:${task.id}`))
          .find((entry): entry is TodayPriority => !!entry);
        if (stepEntry) {
          const nextLevel = moreUrgentLevel(stepEntry.level, level);
          actions.set(stepEntry.id, priority({ ...stepEntry, type: "Konflikt", level: nextLevel, due: critical,
            since: earliestSince(stepEntry.since, caseWaitingSince(item)), reason }));
        } else if (linkedEntry) {
          const nextLevel = moreUrgentLevel(linkedEntry.level, level);
          actions.set(linkedEntry.id, priority({ ...linkedEntry, type: "Konflikt", level: nextLevel,
            due: earliest(linkedEntry.due, critical), reason: `${reason} · ${linkedEntry.reason}` }));
        } else {
          put({ id: `case:${item.id}`, source: item.id, title: item.subject?.trim() || "Vorgang",
            type: "Konflikt", level, due: critical, impact: IMPACT_OBLIGATION,
            importance: importanceByTask[item.priority ?? ""] ?? 0,
            since: caseWaitingSince(item), reason,
            action: "Vorgang öffnen", target: { kind: "link" as const, href: buildCaseItemHref(item.id) } });
        }
      }
      continue;
    }
    const ownAction = isPersonalCaseAction(item, userId, now);
    const urgent = item.priority === "urgent";
    // Ein dringender Vorgang wird auch dann nachgefasst, wenn der gespeicherte Nachfass-Termin
    // noch in der Zukunft liegt – die Dringlichkeit ersetzt den Termin, nicht umgekehrt.
    const waitingOnOthers = !["office", "snoozed"].includes(item.ball_owner ?? "office")
      && !["erledigt", "archiviert"].includes(item.status)
      && (item.next_action_assignee_id ?? item.owner_user_id) === userId;
    const followUp = !ownAction && (isWaitingCaseFollowUp(item, userId, now) || (urgent && waitingOnOthers));
    if (!ownAction && !followUp) continue;
    const linkedTasks = tasksBySource.get(`case_step:${item.id}`) ?? [];
    if (actions.has(`deadline:case:${item.id}`) || actions.has(`deadline:caseAction:${item.id}`)
      || linkedTasks.some(task => actions.has(`task:${task.id}`))) continue;
    const subject = item.subject?.trim() || "Vorgang";
    const step = caseStepState(item) === "set" ? item.next_action_label!.trim() : null;
    const importance = importanceByTask[item.priority ?? ""] ?? 0;
    if (!ownAction) {
      const due = readPriorityDeadline(item.next_action_due_at, "Antwortfrist", "berlin");
      const waited = due ? null : waitingForReplyDays(item, now);
      if (!due && waited === null && !urgent) continue;
      const party = waitingParty[item.ball_owner ?? ""] ?? "andere Stelle";
      const reason = due ? `Wartet auf ${party} · ${deadlineReason(due, now)}`
        : waited !== null ? `Wartet auf ${party} · seit ${waited} Tagen ohne Rückmeldung`
        : `Wartet auf ${party} · dringend nachfassen`;
      put({ id: `case:${item.id}`, source: item.id, title: step ? `${step} · ${subject}` : subject,
        type: "Nachfassen", level: due && due.day <= today ? "heute-faellig" : urgent ? "dringend" : "bald-faellig", due, importance,
        impact: IMPACT_OBLIGATION, since: caseWaitingSince(item),
        reason: urgent ? `Dringend · ${reason}` : reason,
        action: "Vorgang öffnen", target: { kind: "link", href: buildCaseItemHref(item.id) } });
      continue;
    }
    const reason = step ? `Am Zug · ${step}` : "Am Zug · nächster Schritt fehlt";
    put({ id: `case:${item.id}`, source: item.id, title: subject,
      type: "Vorgang", level: urgent ? "dringend" : step ? "eigener-schritt" : "bald-faellig", importance, impact: IMPACT_BLOCKING,
      since: caseWaitingSince(item), blocksOthers: true, personalStep: true,
      reason: urgent ? `Dringend · ${reason}` : reason,
      action: "Vorgang öffnen", target: { kind: "link", href: buildCaseItemHref(item.id) } });
  }

  // Handlungsbedarf ohne geklärte Zuständigkeit: Offene Aufgaben und Vorgänge, für die
  // niemand verantwortlich ist, erscheinen nur bei der Büroleitung – sie darf Zuständigkeiten
  // klären und Vorgänge übergeben. Mitarbeitende sehen diese Punkte nicht, damit sie nicht
  // pauschal bei allen landen. Der Eintrag benennt nur die Lücke; eine Person oder Frist
  // wird nicht erfunden, und eine vorhandene Frist oder Aufgabe desselben Sachverhalts
  // bleibt der eine Eintrag.
  if (context.canClarifyResponsibilities) {
    for (const task of sources.clarificationTasks ?? []) {
      if (actions.has(`task:${task.id}`)) continue;
      put({ id: `clarify:task:${task.id}`, source: task.id, title: task.title, type: "Klärung",
        level: "wichtig", since: task.ball_handed_at ?? task.created_at, impact: IMPACT_BLOCKING,
        reason: "Zuständigkeit fehlt · Aufgabe zuweisen",
        action: "Aufgabe öffnen", target: { kind: "link", href: buildSearchHref("task", task) } });
    }
    for (const item of sources.clarificationCases ?? []) {
      if (actions.has(`case:${item.id}`) || actions.has(`deadline:case:${item.id}`)
        || actions.has(`deadline:caseAction:${item.id}`)) continue;
      put({ id: `clarify:case:${item.id}`, source: item.id,
        title: item.subject?.trim() || "Vorgang ohne Zuständigkeit", type: "Klärung",
        level: "wichtig", since: caseWaitingSince(item), impact: IMPACT_BLOCKING,
        reason: "Zuständigkeit fehlt · Vorgang zuweisen",
        action: "Vorgang öffnen", target: { kind: "link", href: buildCaseItemHref(item.id) } });
    }
  }

  // Eilige Terminanfragen konkurrieren mit den übrigen Handlungsschritten, statt nur
  // in der eigenen Kachel zu stehen. Zuständig ist, wer entscheiden darf, die Anfrage
  // erfasst oder die Empfehlung vorbereitet hat (und damit die Entscheidung nachhält).
  for (const request of sources.appointmentRequests ?? []) {
    if (request.status !== "open") continue;
    if (!handlesAppointmentRequest(request, userId, context.canDecideAppointmentRequests)) continue;
    if (!isUrgent(request, context.nextJourFixeDate ?? null, now)) continue;
    const due = earliest(
      readPriorityDeadline(request.response_deadline, "Antwortfrist", "berlin"),
      readPriorityDeadline(request.requested_date, "Terminwunsch", "berlin"),
    );
    put({ id: `request:${request.id}`, source: request.id, title: request.title, type: "Terminanfrage",
      level: due && due.day <= today ? "heute-faellig" : "bald-faellig", due, since: request.created_at, blocksOthers: true,
      impact: IMPACT_OBLIGATION,
      reason: due ? deadlineReason(due, now) : "Vor dem nächsten Jour fixe zu entscheiden",
      action: "Anfrage öffnen", target: { kind: "request", requestId: request.id } });
  }


  // Terminbriefings brauchen Vorlauf: Ein Dossier öffnet die Vorbereitung sieben, ein
  // Kurzbriefing drei Kalendertage vor dem Termin – nicht erst am Tag der Briefingfrist.
  // Die gespeicherte Frist bleibt die einzige harte Frist; der Termin ist der Bezug.
  // Ein zur Freigabe vorgelegtes Briefing wechselt zur entscheidungsberechtigten Person:
  // Es gilt unabhängig von der Zuarbeit und richtet sich allein am bevorstehenden Termin
  // aus – am Termintag „Heute relevant“, sonst als wichtige Ergänzung mit Termin als Bezug.
  for (const briefing of sources.briefings ?? []) {
    const start = readPriorityDeadline(briefing.start_time, "Termin");
    if (!start || start.at <= now.getTime()) continue;
    const approval = needsBriefingApproval(briefing, now);
    if (approval ? !context.canDecideApprovals
      : !!briefing.briefing_assignee_id && briefing.briefing_assignee_id !== userId) continue;
    const linked = tasksBySource.get(`appointment_briefing:${briefing.id}`) ?? [];
    if (!approval && linked.length && !linked.some(task => actions.has(`task:${task.id}`))) continue;
    if (approval) {
      put({ id: `briefing:${briefing.id}`, source: briefing.id, title: briefing.title, type: "Freigabe",
        level: start.day <= today ? "heute-faellig" : "bald-faellig", due: start, blocksOthers: true, impact: IMPACT_BLOCKING,
        reason: `Briefing freigeben · ${deadlineReason(start, now)}`,
        action: "Briefing prüfen", target: { kind: "briefing", briefing } });
      for (const task of linked) actions.delete(`task:${task.id}`);
      continue;
    }
    let due = earliest(readPriorityDeadline(briefing.briefing_due_at, "Briefingfrist"), start)!;
    for (const task of linked) {
      const taskDue = actions.get(`task:${task.id}`)?.due;
      if (taskDue && (taskDue.timed || taskDue.day !== due.day)) due = earliest(due, taskDue)!;
    }
    const reached = due.day <= today;
    // Ein noch nicht entschiedenes Briefing wird erst am Fristtag zur Vorbereitung.
    if (!reached && (briefing.briefing_status === "undecided" || !needsBriefingPreparation(briefing, now))) continue;
    put({ id: `briefing:${briefing.id}`, source: briefing.id, title: briefing.title, type: "Briefing",
      level: reached ? "heute-faellig" : "bald-faellig", due: reached ? due : start, impact: IMPACT_CORRECTION,
      reason: reached ? deadlineReason(due, now)
        : `${briefingPreparationLabel(briefing.briefing_depth)} vorbereiten · ${deadlineReason(start, now)}`,
      action: "Schreiben", target: { kind: "briefing", briefing } });
    // The linked task represents this exact workflow. Its derived dates do not override the appointment's precise deadline.
    for (const task of linked) actions.delete(`task:${task.id}`);
  }

  // Terminänderungen werden zur konkreten persönlichen Handlung, wenn daraus eine
  // Anpassung der zugearbeiteten Vorbereitung folgt: Eine Zeit- oder Ortsänderung bei
  // einem bevorstehenden Termin dieser Zuarbeit braucht eine überarbeitete Vorbereitung.
  // Eine bereits empfohlene Vorbereitung (auch eine Freigabe) bleibt der eine Eintrag und
  // nennt die Änderung; freie Hinweise und Termine ohne eigene Zuarbeit erzeugen keinen
  // Schritt, und es entsteht keine erfundene Umbuchung.
  for (const change of sources.appointmentChanges ?? []) {
    const start = readPriorityDeadline(change.startTime, "Termin");
    if (!start || start.at <= now.getTime()) continue;
    const label = preparationChangeLabel(change);
    const briefingId = `briefing:${change.appointmentId}`;
    const existing = actions.get(briefingId);
    if (existing) {
      const level = start.day <= today ? "heute-faellig" : moreUrgentLevel(existing.level, "bald-faellig");
      actions.set(briefingId, priority({ ...existing, level,
        due: earliest(existing.due, start), blocksOthers: true,
        reason: existing.reason.startsWith(label) ? existing.reason : `${label} · ${existing.reason}` }));
      continue;
    }
    put({ id: `appointment-change:${change.appointmentId}`, source: change.appointmentId,
      title: change.title, type: "Terminänderung",
      level: start.day <= today ? "heute-faellig" : "bald-faellig", due: start, since: change.changedAt, blocksOthers: true,
      impact: IMPACT_CORRECTION,
      reason: `${label} · Vorbereitung anpassen · ${deadlineReason(start, now)}`,
      action: "Termin öffnen",
      target: { kind: "link", href: buildSearchHref("appointment", { id: change.appointmentId, start_time: change.startTime }) } });
  }

  // Persönlich verantwortete, noch ausstehende Vorbereitung für den nächsten Jour fixe.
  // Ist zum Punkt bereits eine Aufgabe entstanden, bleibt sie der eine Eintrag – die
  // Aufgabe empfiehlt sich selbst, und es entsteht keine doppelte Empfehlung. Das gilt nur,
  // solange die Aufgabe offen ist: Eine erledigte Aufgabe erledigt den Tagesordnungspunkt
  // nicht, deshalb bleibt der offene Punkt weiter als Vorbereitung sichtbar.
  for (const preparation of sources.jourFixePreparations ?? []) {
    const due = readPriorityDeadline(preparation.meetingDate, "Jour fixe");
    if (!due || due.day < today) continue;
    const linkedTaskOpen = !!preparation.taskId
      && (tasks.has(preparation.taskId) || actions.has(`task:${preparation.taskId}`));
    if (linkedTaskOpen || tasksBySource.has(`jour_fixe_agenda:${preparation.itemId}`)) continue;
    put({ id: `jour-fixe-prep:${preparation.itemId}`, source: preparation.itemId,
      title: preparation.title, type: "Jour fixe", level: due.day <= today ? "heute-faellig" : "bald-faellig", due,
      since: preparation.createdAt, impact: IMPACT_CORRECTION, reason: `Vorbereitung · ${deadlineReason(due, now)}`,
      action: "Jour fixe öffnen", target: { kind: "link", href: "/meetings" } });
  }

  // Personal- und Urlaubsverwaltung: offene Freigaben, Stornierungen, Rückfragen bei
  // fehlender Vertretung und fehlende Zeitangaben. Die Quelle wird bereits auf die
  // Personen begrenzt, für die diese Person die Personalverwaltung übernimmt; eigene
  // Anträge und fremde Vorgänge erscheinen daher nicht.
  for (const leave of sources.leaveActions ?? []) {
    const due = readPriorityDeadline(leave.startDate, leave.startLabel);
    const level: PriorityLevel = due && due.day <= today ? "heute-faellig" : "bald-faellig";
    const period = `${leave.typeLabel} ${leave.range}`;
    const common = { id: `leave:${leave.requestId}`, source: leave.requestId, level, due,
      since: leave.since, blocksOthers: true, impact: IMPACT_BLOCKING, target: { kind: "link" as const, href: LEAVE_APPROVAL_HREF } };
    if (leave.kind === "cancellation") {
      put({ ...common, title: `${leave.employeeName} · Stornierung ${leave.typeLabel}`, type: "Freigabe",
        reason: `Stornierung prüfen · ${period}`, action: "Stornierung prüfen" });
    } else if (leave.kind === "deputy") {
      put({ ...common, title: `${leave.employeeName} · ${leave.typeLabel}`, type: "Rückfrage",
        reason: `Rückfrage · Vertretung fehlt · ${period}`, action: "Rückfrage stellen" });
    } else if (leave.kind === "times") {
      put({ ...common, title: `${leave.employeeName} · ${leave.typeLabel}`, type: "Fehlende Angaben",
        reason: `Fehlende Angaben · Zeiten ergänzen · ${period}`, action: "Angaben ergänzen" });
    } else {
      put({ ...common, title: `${leave.employeeName} · ${leave.typeLabel}`, type: "Freigabe",
        reason: due ? `Freigabe · ${deadlineReason(due, now)}` : `Freigabe · ${period}`, action: "Freigabe öffnen" });
    }
  }

  // Eigene Arbeitszeiten nur dort, wo tatsächlich etwas fehlt: ein offenes Ende, eine
  // fehlende Ruhepause oder eine unklare Zeit je Tag – fehlende Tage erst ab der
  // bestehenden Schwelle als ein Sammelhinweis. Keine tägliche Einzel-Erinnerung und
  // keine Frist für vergangene Tage.
  for (const issue of sources.timeIssues ?? []) {
    const day = berlinDateShort(new Date(`${issue.date}T12:00:00+01:00`));
    const common = { source: issue.date, type: "Zeiterfassung", level: "bald-faellig" as PriorityLevel, since: issue.date,
      impact: IMPACT_CORRECTION,
      target: { kind: "link" as const, href: "/time" }, action: "Zeiterfassung öffnen" };
    if (issue.kind === "gap") {
      put({ ...common, id: "time-gap", title: "Arbeitszeiten nachtragen",
        reason: `Fehlende Arbeitstage · ${issue.missingDays ?? 0} Tage offen · ältester ${day}` });
    } else if (issue.kind === "open") {
      put({ ...common, id: `time:${issue.date}`, title: `Arbeitszeit ${day} · Ende fehlt`,
        reason: `Eintrag ohne Ende · ${day} nachtragen` });
    } else if (issue.kind === "pause") {
      put({ ...common, id: `time:${issue.date}`, title: `Arbeitszeit ${day} · Pause fehlt`,
        reason: `Ruhepause fehlt · ${issue.missingPauseMinutes ?? 0} Min · ${day}` });
    } else {
      put({ ...common, id: `time:${issue.date}`, title: `Arbeitszeit ${day} prüfen`,
        reason: `Zeit unklar · ${day}` });
    }
  }

  // Brief-Freigaben werden über die Entscheidung abgestimmt. Der Entscheidungseintrag trägt
  // trotzdem Titel und Rang der Freigabe, damit die Zeile wie eine Redaktionsfreigabe liest
  // und das Ziel weiterhin zum Abstimmen führt.
  const pendingLetters = new Map((sources.publications ?? [])
    .filter(item => item.kind === "letter" && item.status === "pending_approval")
    .map(item => [item.id, item]));
  const folderDecisions = new Map((sources.folder ?? []).filter(entry => entry.decisionId).map(entry => [entry.decisionId, entry]));
  for (const decision of sources.decisions ?? []) {
    if (!needsOwnDecision(decision)) continue;
    const task = decision.task_id ? tasks.get(decision.task_id) : undefined;
    // The vote workflow hands the task back to its creator. Only a live handover from
    // that creator to this voter demonstrates that their next step is waiting on the vote.
    const blocked = task?.ball_owner === "deputy" && task.ball_assignee_id === userId
      && !!decision.created_by && task.ball_handed_by === decision.created_by
      && task.next_action === "Freigabe prüfen" && !isOnResubmission(task, now);
    const folder = folderDecisions.get(decision.id);
    const due = readPriorityDeadline(decision.response_deadline, "Antwortfrist", "berlin");
    const typedLetterId = (decision as { letter_id?: string | null }).letter_id;
    const letterApprovalId = typedLetterId ?? letterApprovalLetterId(decision.description);
    const letterApproval = letterApprovalId ? pendingLetters.get(letterApprovalId) : undefined;
    if (letterApproval) {
      merge({ id: `decision:${decision.id}`, source: decision.id,
        title: publicationTitle(letterApproval), type: "Freigabe",
        level: due && due.day <= today ? "heute-faellig" : "wichtig", due, since: decision.created_at, blocksOthers: true,
        impact: IMPACT_BLOCKING,
        importance: decision.priority,
        reason: due && due.day <= today ? deadlineReason(due, now) : "Offene Freigabe · ohne geplanten Termin",
        action: "Entscheidung öffnen",
        target: { kind: "link", href: buildSearchHref("decision", decision) } },
      blocked ? `task:${task.id}` : undefined);
      continue;
    }
    // Dieselbe Frist wie bei Aufgabe oder Vorbereitung ergibt dasselbe Band; erst ohne
    // unmittelbare Frist entscheiden Freigabe- oder Prioritätssignale.
    const dueRank = deadlineRank(due, today);
    merge({ id: `decision:${decision.id}`, source: decision.id, title: folder?.title ?? decision.title,
      type: folder || blocked ? "Freigabe" : "Entscheidung",
      level: dueRank === 0 ? "heute-faellig" : folder || blocked ? "freigabe"
        : dueRank === 4 ? "bald-faellig" : decision.priority ? "bald-faellig" : "ohne-frist",
      due, since: decision.created_at, blocksOthers: true, importance: decision.priority,
      impact: IMPACT_BLOCKING,
      reason: due && due.day <= today ? deadlineReason(due, now) : folder ? "Brief wartet auf Freigabe"
        : blocked ? "Büro wartet auf deine Freigabe" : due ? deadlineReason(due, now)
        : decision.priority ? "Als wichtig markiert · ohne Frist" : "Andere warten auf deine Antwort",
      action: folder ? "Freigabe öffnen" : "Entscheidung öffnen",
      target: { kind: "link", href: folder ? folderHref(folder) : buildSearchHref("decision", decision) } },
    blocked ? `task:${task.id}` : undefined);
  }
  // Selbst initiierte Entscheidungen, auf deren Antworten andere noch warten: Ein
  // Nachfassen lohnt erst mit erreichter Antwortfrist oder – ohne Frist – nach der
  // üblichen Antwortzeit ab Start der Entscheidung. Es entsteht dabei keine neue Frist.
  for (const decision of sources.decisions ?? []) {
    const followUp = decisionFollowUpWait(decision, now);
    if (!followUp || actions.has(`decision:${decision.id}`)) continue;
    const due = readPriorityDeadline(decision.response_deadline, "Antwortfrist", "berlin");
    put({ id: `decision:${decision.id}`, source: decision.id, title: decision.title,
      type: "Nachfassen", level: due && due.day <= today ? "heute-faellig" : "bald-faellig", due, since: decision.created_at,
      importance: decision.priority, impact: IMPACT_CORRECTION,
      reason: due ? `Wartet auf Antworten · ${deadlineReason(due, now)}`
        : `Wartet auf Antworten · seit ${followUp.waitedDays} Tagen offen`,
      action: "Entscheidung öffnen", target: { kind: "link", href: buildSearchHref("decision", decision) } });
  }

  // Abgestimmte eigene Entscheidung: Das Ergebnis ermöglicht die im Produkt vorgesehene
  // Folgeaufgabe („Aufgabe aus der Entscheidung“). Solange sie fehlt und die Entscheidung
  // an keine Aufgabe gebunden ist, bleibt das der nächste Schritt – ohne Frist, Rang 4.
  for (const decision of sources.decisions ?? []) {
    if (!needsDecisionResultFollowUp(decision) || actions.has(`decision:${decision.id}`)) continue;
    put({ id: `decision:${decision.id}`, source: decision.id, title: decision.title,
      type: "Umsetzung", level: "bald-faellig", since: decisionOutcomeSince(decision), importance: decision.priority,
      impact: IMPACT_CORRECTION,
      reason: "Ergebnis liegt vor · Aufgabe aus der Entscheidung erstellen",
      action: "Entscheidung öffnen", target: { kind: "link", href: buildSearchHref("decision", decision) } });
  }

  // Persönlich adressierte, noch offene Rückfragen: Antworten vom Typ „Rückfrage“ an mich
  // als Ersteller und Erwähnungen in Diskussionskommentaren, die ausdrücklich eine Frage
  // stellen und von mir noch nicht beantwortet wurden. Reine Erwähnungen und ungelesene
  // Meldungen werden nicht zur Handlung; je Entscheidung bleibt es ein Eintrag.
  const questionsByDecision = new Map<string, DecisionQuestion[]>();
  for (const question of [...participantQuestions(sources.decisions ?? [], userId),
    ...(sources.questionMentions ?? [])]) {
    const list = questionsByDecision.get(question.decisionId) ?? [];
    list.push(question);
    questionsByDecision.set(question.decisionId, list);
  }
  for (const [decisionId, questions] of questionsByDecision) {
    const first = [...questions].sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0];
    const askers = [...new Set(questions.map(question => question.askerName).filter((name): name is string => !!name))];
    const label = questions.length === 1 ? "Rückfrage beantworten" : `${questions.length} Rückfragen beantworten`;
    const reason = askers.length > 0 ? `${label} · ${askers.join(", ")}` : label;
    const existing = actions.get(`decision:${decisionId}`);
    if (existing) {
      if (existing.reason.includes("Rückfrage")) continue;
      actions.set(existing.id, priority({ ...existing, level: moreUrgentLevel(existing.level, "bald-faellig"), blocksOthers: true,
        reason: `${reason} · ${existing.reason}` }));
      continue;
    }
    put({ id: `decision:${decisionId}`, source: decisionId, title: first.decisionTitle, type: "Rückfrage",
      level: "bald-faellig", since: first.createdAt, blocksOthers: true, impact: IMPACT_BLOCKING, reason,
      action: "Entscheidung öffnen", target: { kind: "link", href: buildSearchHref("decision", { id: decisionId }) } });
  }

  for (const entry of sources.folder ?? []) {
    if (entry.decisionId) continue; // Linked letters use the participant’s current response state.
    put({ id: `folder:${entry.type}:${entry.id}`, source: entry.id, title: entry.title,
      type: entry.type === "letter" ? "Unterschrift" : "Freigabe",
      level: entry.type === "protocol" ? "ohne-frist" : "freigabe", blocksOthers: true, impact: IMPACT_BLOCKING,
      reason: "Wartet im Freigabeworkflow", action: "Mappe öffnen",
      target: { kind: "link", href: folderHref(entry) } });
  }

  // Ein gemeinsames Freigabe-Register für Briefe, Pressemitteilungen und
  // Redaktionsbeiträge: Zuständigkeit, Schrittart, Rang, Grund und Ziel entscheidet
  // `approvalRecommendation`. Die typabhängigen Loader liefern nur noch Dokumente;
  // Redaktionsaufgaben und die Brief-Versandaufgabe bleiben der eine Eintrag.
  const votedLetters = new Set<string>();
  for (const decision of sources.decisions ?? []) {
    if (!needsOwnDecision(decision)) continue;
    const letterId = (decision as { letter_id?: string | null }).letter_id
      ?? letterApprovalLetterId(decision.description);
    if (letterId) votedLetters.add(letterId);
  }
  const approvalDocuments: ApprovalDocument[] = sources.approvals ?? [
    ...(sources.publications ?? []).map(publicationToApprovalDocument),
    ...(sources.editorialItems ?? []).map(editorialToApprovalDocument),
  ];
  for (const document of approvalDocuments) {
    if (document.kind === "letter") {
      document.has_open_approval_decision ??= votedLetters.has(document.id);
    }
    // Die Redaktionslogik liegt im Redaktionsmodul (reine Planungsfunktion): Sie
    // entscheidet, ob der Beitrag selbst erscheint oder eine offene Aufgabe ihn trägt.
    if (document.kind === "editorial") {
      const plan = planEditorialPriority(document, {
        profileId: context.profileId,
        canDecideApprovals: context.canDecideApprovals,
        now,
        entryExists: actions.has(approvalEntryId(document)),
        linkedTasks: (tasksBySource.get(`${EDITORIAL_TASK_SOURCE}:${document.id}`) ?? [])
          .filter(task => actions.has(`task:${task.id}`))
          .map(task => ({ id: task.id, next_action: task.next_action, title: task.title })),
      });
      if (plan.kind === "skip") continue;
      if (plan.kind === "linkedTasks") {
        // Die verknüpfte Aufgabe bleibt der Eintrag; nur ihre Einordnung folgt dem Termin.
        for (const taskId of plan.taskIds) {
          const entry = actions.get(`task:${taskId}`);
          if (!entry || levelRank(entry.level) === 0) continue;
          const level = moreUrgentLevel(entry.level, plan.due.day <= today ? "heute-faellig" : "bald-faellig");
          actions.set(entry.id, priority({ ...entry, level,
            due: earliest(entry.due, plan.due),
            reason: `${plan.label} · ${deadlineReason(plan.due, now)}` }));
        }
        continue;
      }
      put({ id: plan.entryId, source: document.id, title: plan.recommendation.title,
        type: plan.recommendation.type, level: plan.recommendation.level, due: plan.recommendation.due,
        impact: IMPACT_BLOCKING,
        blocksOthers: plan.recommendation.blocksOthers, reason: plan.recommendation.reason,
        action: plan.recommendation.action, target: { kind: "link", href: plan.recommendation.href } });
      continue;
    }
    const recommendation = approvalRecommendation(document, {
      actorId: userId,
      canDecideApprovals: context.canDecideApprovals,
      now,
    });
    if (!recommendation) continue;
    const entryId = approvalEntryId(document);
    // Die beim Freigeben angelegte Versandaufgabe ist derselbe Handlungsschritt.
    // Solange sie offen ist, bleibt sie der eine Eintrag und der Brief tritt zurück.
    if (document.kind === "letter" && recommendation.step === "dispatch"
      && tasksBySource.has(`${LETTER_SEND_TASK_SOURCE}:${document.id}`)) continue;
    put({ id: entryId, source: document.id, title: recommendation.title,
      type: recommendation.type, level: recommendation.level, due: recommendation.due,
      impact: IMPACT_BLOCKING,
      blocksOthers: recommendation.blocksOthers, reason: recommendation.reason,
      action: recommendation.action, target: { kind: "link", href: recommendation.href } });
  }

  // Zusagen gegenüber Dritten werden schon vor ihrer Frist zur Handlung, sobald die
  // rechtzeitige Bearbeitung oder Vorbereitung beginnen muss: ab drei Kalendertagen vor
  // der Zusagenfrist als wichtige Ergänzung mit der Frist als Bezug. Am Fristtag selbst
  // gilt sie wie bisher als heute fällig; ferner liegende Zusagen bleiben der normale
  // Rückläufer-Eintrag. Eine vorhandene Folgeaufgabe ersetzt den Eintrag.
  for (const report of sources.reports ?? []) {
    const due = report.promise ? readPriorityDeadline(report.due_on, "Zusagenfrist") : undefined;
    const promiseDue = Boolean(report.promise && (!due || due.day <= today));
    const promisePreparation = Boolean(report.promise && due && due.day > today && needsPromisePreparation(report, now));
    const isPromise = promiseDue || promisePreparation;
    const linked = isPromise ? [...(tasksBySource.get(`appointment_feedback:${report.id}`) ?? []),
      ...(report.appointment_id ? tasksBySource.get(`appointment_briefing_followup:${report.appointment_id}`) ?? [] : [])]
      .filter(task => !!report.promise && task.next_action === report.promise.slice(0, 120)
        && task.description === report.promise) : [];
    // A feedback ID alone only identifies the report. The workflow can create several distinct follow-up tasks.
    if (linked.length === 1 && actions.has(`task:${linked[0].id}`)) {
      const action = actions.get(`task:${linked[0].id}`)!;
      merge({ ...action, due: earliest(action.due, due) }, action.id);
      continue;
    }
    put({ id: `report:${report.id}`, source: report.id, title: report.title,
      type: isPromise ? "Zusage" : "Rückläufer",
      level: isPromise ? (promiseDue ? due ? "heute-faellig" : "eigener-schritt" : "bald-faellig") : "wichtig", due: isPromise ? due : undefined,
      received: report.received_at, since: report.received_at, blocksOthers: isPromise,
      impact: isPromise ? IMPACT_OBLIGATION : IMPACT_CORRECTION,
      reason: isPromise ? promiseDue
          ? due ? deadlineReason(due, now) : "Zusage ohne geklärte Frist"
          : `Zusage vorbereiten · ${deadlineReason(due!, now)}`
        : report.received_at && Number.isFinite(Date.parse(report.received_at)) ? `Eingegangen ${debriefReceivedAt(report.received_at, now)}` : "Nachbereitung eingegangen",
      action: "Nachbereitung öffnen", target: { kind: "report", report } });
  }

  // Ausstehende Terminrückmeldungen werden mit der Wartezeit dringlicher, ohne dass eine
  // Frist erfunden wird. Bewusst als „nicht erforderlich“ geschlossene Termine lösen
  // keine Nachfrage aus; eine Rückmeldung ohne Text zählt weiterhin als fehlend.
  for (const event of sources.missing ?? []) {
    if (debriefNeed(event) === "not_required") continue;
    const id = `${event.is_external ? "external" : "appointment"}:${event.id}`;
    const days = debriefWaitingDays(event.starts_at, now) ?? 0;
    const level: PriorityLevel = days >= DEBRIEF_WAIT_DAYS.urgent ? "dringend"
      : days >= DEBRIEF_WAIT_DAYS.pressing ? "bald-faellig"
      : days >= DEBRIEF_WAIT_DAYS.attention ? "wichtig" : "beobachten";
    put({ id: `follow-up:${id}`, source: id, title: event.title, type: "Nachfrage", level,
      since: event.starts_at, impact: IMPACT_CORRECTION,
      reason: days > 0 ? `Seit ${days === 1 ? "einem Tag" : `${days} Tagen`} ohne Rückmeldung` : "Rückmeldung steht aus",
      action: "Rückmeldung eintragen", target: { kind: "followUp", event } });
  }

  // Zeitkritische Verpflichtungen sichern sich einen sichtbaren Platz, auch wenn ältere
  // organisatorische Wiedervorlagen mit Rang 0 die Liste füllen. Der Rang selbst bleibt
  // unverändert; die Auswahl in `selectTodayPriorities` zieht diese Einträge vor.
  return [...actions.values()]
    .map(entry => entry.type !== "Wiedervorlage" && entry.type !== "Fristen"
      && !!entry.due && deadlineRank(entry.due, today) !== 7
      && (entry.type !== "Veranstaltung" || entry.due.at >= now.getTime())
      ? { ...entry, timeCritical: true } : entry)
    .sort(compareTodayPriorities);
}

function folderHref(entry: FolderEntry) {
  return `/mywork?tab=dashboard&folderEntry=${encodeURIComponent(`${entry.type}:${entry.id}`)}#unterschriftenmappe`;
}

/**
 * Ab wie vielen Berliner Kalendertagen ohne Fortschritt ein persönlich verantworteter
 * Handlungsschritt einen sichtbaren Platz beansprucht. Der Rang bleibt dabei unverändert:
 * sichtbar wird der Schritt, nicht künstlich dringend.
 */
export const STALLED_STEP_DAYS = 3;

/**
 * Ab dieser Stillstandszeit kann ein zweiter liegen gebliebener Schritt einen Platz
 * beanspruchen. So wächst die Berücksichtigung mit der Dauer, ohne alte Sachverhalte
 * pauschal nach oben zu ziehen.
 */
export const STALLED_SECOND_SLOT_DAYS = 7;

/** Kalendertage ohne Fortschritt seit Beginn des Handlungsbedarfs; null ohne belastbaren Zeitpunkt. */
function stalledDays(entry: TodayPriority, now: Date): number | null {
  if (!entry.since || !Number.isFinite(Date.parse(entry.since))) return null;
  return Math.max(0, berlinDaysSince(entry.since, now));
}

/**
 * Eigene Handlungsschritte, die seit Tagen ohne Fortschritt liegen bleiben, verlieren ihren
 * Platz nicht dauerhaft an laufend neue fällige Empfehlungen. Sie belegen dann einen oder –
 * bei deutlich längerem Stillstand – zwei der sieben sichtbaren Plätze: die ältesten zuerst.
 * Frische Schritte verdrängen nichts, höchstens zwei Plätze werden reserviert, und die
 * Schritte behalten Rang, Gruppe und Frist – sie werden sichtbar, nicht dringlicher.
 */
function withStalledSteps(visible: TodayPriority[], all: TodayPriority[], now: Date) {
  const picked = visible.slice(0, TARGET_COUNT);
  const stalled = all
    .filter(entry => entry.personalStep && !picked.includes(entry)
      && (stalledDays(entry, now) ?? 0) >= STALLED_STEP_DAYS)
    .sort((a, b) => olderNeedFirst(a.since, b.since));
  if (!stalled.length) return picked;
  const secondLongEnough = stalled.length > 1
    && (stalledDays(stalled[1], now) ?? 0) >= STALLED_SECOND_SLOT_DAYS;
  const reserve = Math.min(picked.length, secondLongEnough ? 2 : 1);
  if (!reserve) return picked;
  const chosen = stalled.slice(0, reserve);
  return [...picked.slice(0, picked.length - chosen.length), ...chosen].sort(compareTodayPriorities);
}

export function selectTodayPriorities(sorted: TodayPriority[], expanded = false, now: Date = new Date()) {
  const todayAll = sorted.filter(entry => entry.group === "today");
  // Die sieben Plätze gehen zuerst an zeitkritische Verpflichtungen; erst danach füllen
  // die übrigen Empfehlungen auf. So verdrängen alte organisatorische Wiedervorlagen
  // weder einen bevorstehenden Termin noch eine fällige Zusage aus der sichtbaren Liste.
  // Ein liegen gebliebener eigener Handlungsschritt sichert sich danach einen Platz.
  const visible = expanded ? sorted : withStalledSteps([
    ...sorted.filter(entry => entry.timeCritical),
    ...sorted.filter(entry => !entry.timeCritical),
  ], sorted, now);
  const today = visible.filter(entry => entry.group === "today");
  const additional = visible.filter(entry => entry.group === "additional");
  return {
    today, additional,
    todayCount: today.length, additionalCount: additional.length,
    hiddenUrgentCount: expanded ? 0 : Math.max(0, todayAll.length - today.length),
    totalCount: sorted.length,
  };
}
