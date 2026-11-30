import { decisionFollowUpWait, needsDecisionResultFollowUp, needsOwnDecision, type MyWorkDecision } from "./decisions/types";
import type { FolderEntry } from "./signatureFolderData";
import type { MyWorkTask } from "@/hooks/useMyWorkTasksData";
import { isOnResubmission, isTaskReminderFor, stepState, taskZone } from "@/features/tasks/stafette";
import { isPersonalCaseAction, isWaitingCaseFollowUp, stepState as caseStepState, waitingForReplyDays } from "@/features/cases/items/ball";
import { DEBRIEF_WAIT_DAYS, type DebriefEvent, type DebriefReport, debriefNeed, debriefReceivedAt, debriefWaitingDays, needsPromisePreparation } from "@/features/appointments/briefing/officeDebriefInbox";
import { getTaskAssigneeIds } from "@/lib/taskAssignees";
import { buildCaseItemHref, buildQuickNoteHref, buildSearchHref } from "@/lib/appTargets";
import { handlesAppointmentRequest, isUrgent, type AppointmentRequest } from "@/features/appointment-requests/logic";
import type { DeadlineItem } from "@/types/dashboardDeadlines";
import type { OpenPlanningStep } from "@/features/event-planning/todaySteps";
import { editorialStepKind, editorialTitle, type EditorialItem } from "@/features/redaktion/todaySteps";
import { letterApprovalLetterId, publicationLabel, publicationStepKind, publicationTitle, type PublicationItem } from "@/features/publishing/todaySteps";
import { berlinClock, berlinDateShort, berlinDateTimeToInstant, berlinDayKey, shiftBerlinDay, berlinStartOfDay } from "@/utils/berlinDate";
import { briefingPreparationLabel, needsBriefingApproval, needsBriefingPreparation } from "@/features/appointments/briefing";
import { preparationChangeLabel, type PreparationChange } from "@/features/appointments/change-alerts/preparationChanges";
import type { JourFixePreparation } from "@/features/meetings/todayPreparation";
import { LEAVE_APPROVAL_HREF, type LeaveAction } from "@/features/employees/todayLeaveActions";
import type { TimeIssue } from "@/features/timetracking/todayTimeIssues";
import { participantQuestions, type DecisionQuestion } from "@/features/decisions/todayQuestions";

export const TARGET_COUNT = 7;
const UPCOMING_DAYS = 2;
type Rank = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
const groupByRank = ["today", "today", "today", "additional", "additional", "additional", "additional", "additional", "additional"] as const;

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

type Deadline = { at: number; day: string; timed: boolean; label: string };
export type TodayPriority = {
  id: string;
  source: string;
  daySlipTaskId?: string;
  title: string;
  type: string;
  rank: Rank;
  group: (typeof groupByRank)[number];
  due?: Deadline;
  received?: string | null;
  /** Beginn des Handlungsbedarfs; bei Gleichrang entscheidet der ältere Bedarf. */
  since?: string | null;
  /** Andere Personen oder nachfolgende Arbeitsschritte warten auf diese Handlung. */
  blocksOthers?: boolean;
  importance?: number;
  reason: string;
  action: string;
  target: TodayPriorityTarget;
};

type Candidate = Omit<TodayPriority, "group">;
const priority = (entry: Candidate): TodayPriority => ({ ...entry, group: groupByRank[entry.rank] });

const WAITING_RANK: Rank = 5;
/**
 * Wartet jemand auf diese persönliche Handlung, gehört sie mindestens zu den wichtigen
 * Ergänzungen (Rang 5) – auch ohne Frist. Eine bereits bessere Einordnung bleibt erhalten,
 * und es wird keine Frist erfunden.
 */
function waitingParties(candidate: Candidate): Candidate {
  return candidate.blocksOthers && candidate.rank > WAITING_RANK
    ? { ...candidate, rank: WAITING_RANK }
    : candidate;
}
const importanceByTask: Record<string, number> = { urgent: 3, high: 2, medium: 1 };
const waitingParty: Record<string, string> = { citizen: "Bürger", ministry: "Ministerium", authority: "Verwaltung", fraction: "Fraktion" };
const collator = new Intl.Collator("de");

export function readPriorityDeadline(value: string | null | undefined, label: string, dateField?: "berlin" | "task"): Deadline | undefined {
  if (!value) return;
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const storedAsUtcDate = dateField === "task" && /^\d{4}-\d{2}-\d{2}T00:00:00(?:\.0+)?(?:Z|\+00:00)$/.test(value);
  if (!dateOnly && !/(?:Z|[+-]\d{2}:\d{2})$/i.test(value)) return;
  const day = value.slice(0, 10);
  const dayAnchor = new Date(`${day}T00:00:00Z`);
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed) || !Number.isFinite(dayAnchor.getTime()) || dayAnchor.toISOString().slice(0, 10) !== day) return;
  const date = new Date(parsed);
  const berlinDay = berlinDayKey(date);
  const storedAsBerlinDate = dateField && berlinStartOfDay(date).getTime() === parsed;
  if (dateOnly || storedAsUtcDate || storedAsBerlinDate) {
    const calendarDay = dateOnly || storedAsUtcDate ? day : berlinDay;
    const at = berlinDateTimeToInstant(shiftBerlinDay(calendarDay, 1) + "T00:00").getTime() - 1;
    return { at, day: calendarDay, timed: false, label };
  }
  return { at: parsed, day: berlinDay, timed: true, label };
}

function earliest(a?: Deadline, b?: Deadline) {
  return a && b ? (a.at <= b.at ? a : b) : a ?? b;
}

function deadlineReason(due: Deadline, now: Date) {
  const today = berlinDayKey(now);
  const date = due.day === today ? "heute" : due.day === shiftBerlinDay(today, 1) ? "morgen"
    : due.day === shiftBerlinDay(today, 2) ? "übermorgen" : berlinDateShort(new Date(due.at));
  const time = due.timed ? `, ${berlinClock(new Date(due.at))} Uhr` : "";
  return due.at < now.getTime() ? `${due.label} überfällig · ${date}${time}` : `${due.label} ${date}${time}`;
}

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

export function compareTodayPriorities(a: TodayPriority, b: TodayPriority): number {
  return a.rank - b.rank
    || (a.due?.at ?? Infinity) - (b.due?.at ?? Infinity)
    || (a.received ?? "\uffff").localeCompare(b.received ?? "\uffff")
    || (b.importance ?? 0) - (a.importance ?? 0)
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

export function taskRecommendation(task: MyWorkTask, context: TaskContext): TodayPriority | undefined {
  const { userId, tenantId, now, snoozes } = context;
  if (task.tenant_id !== tenantId || !isOpenTask(task)
      || Date.parse(snoozes[task.id] ?? "") > now.getTime() || isOnResubmission(task, now)) return;
  const assignees = getTaskAssigneeIds(task);
  const explicitlyAssigned = task.ball_assignee_id ? task.ball_assignee_id === userId : assignees.includes(userId);
  const reminder = isTaskReminderFor(task, userId, now)
    && (Boolean(task.ball_assignee_id) || assignees.length === 0 || assignees.includes(userId));
  const zone = taskZone(task, userId, now);
  if (task.ball_owner === "external" ? !reminder : !explicitlyAssigned || (zone !== "mine" && zone !== "nudged")) return;

  const step = stepState(task) === "set";
  const due = earliest(step ? readPriorityDeadline(task.next_action_due, "Schrittfrist", "task") : undefined,
    readPriorityDeadline(task.due_date, "Endfrist", "task"));
  const today = berlinDayKey(now);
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
  const rank: Rank = due && due.day <= today ? 0 : approval ? 1 : nudgedByOthers || reminder ? 2
    : urgent ? 2
    : !due && handedToMe && step ? 3
    : importance >= 2 || (due && due.day <= shiftBerlinDay(today, UPCOMING_DAYS)) || (!due && handedToMe) ? 4
    : 7;
  const type = task.ball_owner === "external" ? "Nachfassen" : approval ? "Freigabe" : step ? "Handlungsschritt" : "Aufgabe";
  const reason = rank === 0 ? (due ? deadlineReason(due, now) : "Heute fällig")
    : rank === 1 ? "Büro wartet auf deine Freigabe"
    : rank === 2 ? (task.ball_owner === "external" ? "Jetzt nachfassen"
      : nudgedByOthers ? "Angestupst · wartet auf dich"
      : reminder ? "Erinnerung fällig"
      : due ? `Dringend · ${deadlineReason(due, now)}` : "Dringend · ohne Frist")
    : rank === 3 ? "Nächster Schritt offen · ohne Frist"
    : due && due.day <= shiftBerlinDay(today, UPCOMING_DAYS) ? deadlineReason(due, now)
    : importance >= 2 ? "Hohe Priorität"
    : handedToMe ? "Wurde dir übergeben · ohne Frist"
    : step ? "Dein nächster Schritt" : "Dir zugewiesen";
  const nextAction = task.next_action?.trim();
  const title = nextAction && nextAction !== task.title ? `${nextAction} · ${task.title}` : task.title;
  return priority({ id: `task:${task.id}`, source: task.id, title, type, rank,
    due: rank === 2 && reminder ? readPriorityDeadline(task.reminder_at, "Erinnerung") : due,
    daySlipTaskId: !approval && task.ball_owner !== "external" ? task.id : undefined,
    since: task.created_at, importance,
    blocksOthers: approval || nudgedByOthers || handedToMe,
    reason, action: step ? "Schritt öffnen" : "Aufgabe öffnen",
    target: { kind: "link", href: buildSearchHref("task", task) } });
}

/** Handlungsbedarf ohne geklärte Zuständigkeit; nur für die Büroleitung sichtbar. */
export type ClarificationTask = { id: string; title: string; created_at?: string | null };
export type ClarificationCase = { id: string; subject: string | null; status: string; created_at?: string | null };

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
  priority?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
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
  /** Beiträge der Redaktion; Zuständigkeit und Schrittart prüft `editorialStepKind`. */
  editorialItems?: EditorialItem[];
  /** Offene Briefe und Pressemitteilungen; Zuständigkeit prüft `publicationStepKind`. */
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
        importance: Math.max(candidate.importance ?? 0, duplicate.importance ?? 0) };
      if (due && due.day <= today && due.label !== "Erinnerung") {
        candidate = { ...candidate, rank: 0, reason: deadlineReason(due, now) };
      } else if (duplicate.rank < candidate.rank) {
        candidate = { ...candidate, rank: duplicate.rank, reason: duplicate.reason };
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
    const rank: Rank = due.day <= today ? 0 : urgent ? 2 : due.day <= shiftBerlinDay(today, UPCOMING_DAYS) ? 4 : 7;
    const reason = urgent && due.day > today ? `Dringend · ${deadlineReason(due, now)}` : deadlineReason(due, now);
    const linkedTask = item.type === "caseAction" ? tasksBySource.get(`case_step:${item.id}`)?.[0] : undefined;
    if (linkedTask) {
      const action = actions.get(`task:${linkedTask.id}`);
      if (action) {
        const mergedRank = Math.min(action.rank, rank) as Rank;
        merge({ ...action, rank: mergedRank, due: earliest(action.due, due),
          reason: mergedRank === action.rank ? action.reason : reason }, action.id);
      }
      continue;
    }
    // A note's old reminder is an organisational review; binding deadlines keep their rank.
    if (item.type === "note" && due.day < oldest) { cleanup.push(item); continue; }
    if (item.type === "note" && due.day > today) continue;
    put({ id, source: item.id, title: item.title, type: item.type === "note" ? "Wiedervorlage" : "Frist",
      rank, due, importance: item.priority, reason, action: "Öffnen", target: { kind: "link", href } });
  }
  if (cleanup.length) put({ id: "deadline-review", source: "deadline-review", title: "Alte Fristen prüfen", type: "Fristen",
    rank: 8, reason: "Wiedervorlagen seit mehr als 30 Tagen offen", action: "Aufräumen", target: { kind: "review", items: cleanup } });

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
    const rank: Rank = !event ? 7
      : event.day < today ? 4 // Termin vorbei: der offene Punkt bleibt eine wichtige Ergänzung.
      : due && due.day <= today ? 0
      : due && due.day <= shiftBerlinDay(today, UPCOMING_DAYS) ? 4 : 7;
    const reason = !event ? "Checklistenpunkt offen · ohne Veranstaltungstermin"
      : event.day < today ? `Veranstaltung vorbei · ${berlinDateShort(new Date(event.at))}`
      : deadlineReason(due!, now);
    put({ id: `planning:${step.id}`, source: step.id,
      title: `${step.title} · ${step.planningTitle}`, type: "Veranstaltung", rank,
      due: event && event.day >= today ? due : undefined, blocksOthers: step.othersWaiting,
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
        type: "Nachfassen", rank: due && due.day <= today ? 0 : urgent ? 2 : 4, due, importance,
        since: item.created_at ?? item.updated_at,
        reason: urgent ? `Dringend · ${reason}` : reason,
        action: "Vorgang öffnen", target: { kind: "link", href: buildCaseItemHref(item.id) } });
      continue;
    }
    const reason = step ? `Am Zug · ${step}` : "Am Zug · nächster Schritt fehlt";
    put({ id: `case:${item.id}`, source: item.id, title: subject,
      type: "Vorgang", rank: urgent ? 2 : step ? 3 : 4, importance,
      since: item.created_at ?? item.updated_at, blocksOthers: true,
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
        rank: 5, since: task.created_at, reason: "Zuständigkeit fehlt · Aufgabe zuweisen",
        action: "Aufgabe öffnen", target: { kind: "link", href: buildSearchHref("task", task) } });
    }
    for (const item of sources.clarificationCases ?? []) {
      if (actions.has(`case:${item.id}`) || actions.has(`deadline:case:${item.id}`)
        || actions.has(`deadline:caseAction:${item.id}`)) continue;
      put({ id: `clarify:case:${item.id}`, source: item.id,
        title: item.subject?.trim() || "Vorgang ohne Zuständigkeit", type: "Klärung",
        rank: 5, since: item.created_at, reason: "Zuständigkeit fehlt · Vorgang zuweisen",
        action: "Vorgang öffnen", target: { kind: "link", href: buildCaseItemHref(item.id) } });
    }
  }

  // Persönliche Handlungsschritte der Redaktion: Überarbeitung nach einem Änderungswunsch,
  // offene Freigabe, ausstehender Veröffentlichungsschritt und Fertigstellung eines
  // verbindlichen Entwurfs. Zuständig ist die hinterlegte Person, ohne Zuordnung die
  // anlegende Person; Freigaben betreffen nur, wer sie entscheiden darf. Der geplante
  // Veröffentlichungstermin ist die einzige Frist – ein ferner Termin erzeugt noch keinen
  // Handlungsbedarf, und ein Entwurf ohne Termin und ohne Freigabe bleibt unverbindlich
  // und erscheint nicht. Steht die Veröffentlichung unmittelbar bevor, zieht sie auch die
  // notwendige Überarbeitung nach vorn, selbst wenn die dazu angelegte Aufgabe eine
  // spätere Frist trägt; der Aufgabeneintrag bleibt dabei der eine Eintrag zum Beitrag.
  for (const item of sources.editorialItems ?? []) {
    const kind = editorialStepKind(item, { profileId: context.profileId, canDecideApprovals: context.canDecideApprovals });
    if (!kind) continue;
    const planned = readPriorityDeadline(item.scheduled_for, "Veröffentlichung", "berlin");
    // Ein Änderungswunsch und ein verbindlicher Entwurf müssen vor der Veröffentlichung
    // fertig sein; ihr Termin bestimmt die Dringlichkeit.
    const pressure = (kind === "revision" || kind === "work") && planned
      && planned.day <= shiftBerlinDay(today, UPCOMING_DAYS) ? planned : undefined;
    const linkedTasks = tasksBySource.get(`social_content_item:${item.id}`) ?? [];
    if (actions.has(`editorial:${item.id}`)) continue;
    if (kind === "work" && !pressure && item.approval_state !== "approved") continue;
    const linked = linkedTasks.filter(task => actions.has(`task:${task.id}`));
    if (linked.length) {
      if (!pressure) continue;
      // Die verknüpfte Aufgabe bleibt der Eintrag; nur ihre Einordnung folgt dem Termin.
      for (const task of linked) {
        const entry = actions.get(`task:${task.id}`);
        if (!entry || entry.rank === 0) continue;
        const rank: Rank = pressure.day <= today ? 0 : Math.min(entry.rank, 4) as Rank;
        actions.set(entry.id, { ...entry, rank, group: groupByRank[rank],
          due: earliest(entry.due, pressure),
          reason: `${kind === "work" ? "Beitrag fertigstellen" : "Änderungswunsch offen"} · ${deadlineReason(pressure, now)}` });
      }
      continue;
    }
    const title = editorialTitle(item);
    if (kind === "approval") {
      const soon = planned && planned.day <= shiftBerlinDay(today, UPCOMING_DAYS) ? planned : undefined;
      put({ id: `editorial:${item.id}`, source: item.id, title, type: "Freigabe",
        rank: soon ? (soon.day <= today ? 0 : 4) : 5, due: soon, blocksOthers: true,
        reason: soon ? `Freigabe vor Veröffentlichung · ${deadlineReason(soon, now)}`
          : "Offene Freigabe · ohne geplanten Termin",
        action: "Beitrag öffnen", target: { kind: "link", href: editorialHref(item.id) } });
      continue;
    }
    const due = kind === "publish" ? planned : pressure;
    if (kind === "publish" && due && due.day > shiftBerlinDay(today, UPCOMING_DAYS)) continue;
    put({ id: `editorial:${item.id}`, source: item.id, title,
      type: kind === "publish" ? "Veröffentlichung" : kind === "work" ? "Fertigstellung" : "Überarbeitung",
      rank: due && due.day <= today ? 0 : 4,
      due, blocksOthers: true, reason: kind === "publish"
        ? due ? deadlineReason(due, now) : "Geplant · Veröffentlichungstermin fehlt"
        : kind === "work"
          ? due ? `Beitrag fertigstellen · ${deadlineReason(due, now)}`
            : "Freigegeben · Einplanung und Fertigstellung ausstehend"
          : due ? `Änderungswunsch offen · ${deadlineReason(due, now)}`
          : "Änderungswunsch offen · Beitrag überarbeiten",
      action: "Beitrag öffnen", target: { kind: "link", href: editorialHref(item.id) } });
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
      rank: due && due.day <= today ? 0 : 4, due, since: request.created_at, blocksOthers: true,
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
        rank: start.day <= today ? 0 : 4, due: start, blocksOthers: true,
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
      rank: reached ? 0 : 4, due: reached ? due : start,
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
      const rank: Rank = start.day <= today ? 0 : Math.min(existing.rank, 4) as Rank;
      actions.set(briefingId, { ...existing, rank, group: groupByRank[rank],
        due: earliest(existing.due, start), blocksOthers: true,
        reason: existing.reason.startsWith(label) ? existing.reason : `${label} · ${existing.reason}` });
      continue;
    }
    put({ id: `appointment-change:${change.appointmentId}`, source: change.appointmentId,
      title: change.title, type: "Terminänderung",
      rank: start.day <= today ? 0 : 4, due: start, since: change.changedAt, blocksOthers: true,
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
      title: preparation.title, type: "Jour fixe", rank: due.day <= today ? 0 : 4, due,
      since: preparation.createdAt, reason: `Vorbereitung · ${deadlineReason(due, now)}`,
      action: "Jour fixe öffnen", target: { kind: "link", href: "/meetings" } });
  }

  // Personal- und Urlaubsverwaltung: offene Freigaben, Stornierungen, Rückfragen bei
  // fehlender Vertretung und fehlende Zeitangaben. Die Quelle wird bereits auf die
  // Personen begrenzt, für die diese Person die Personalverwaltung übernimmt; eigene
  // Anträge und fremde Vorgänge erscheinen daher nicht.
  for (const leave of sources.leaveActions ?? []) {
    const due = readPriorityDeadline(leave.startDate, leave.startLabel);
    const rank: Rank = due && due.day <= today ? 0 : 4;
    const period = `${leave.typeLabel} ${leave.range}`;
    const common = { id: `leave:${leave.requestId}`, source: leave.requestId, rank, due,
      since: leave.since, blocksOthers: true, target: { kind: "link" as const, href: LEAVE_APPROVAL_HREF } };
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
    const common = { source: issue.date, type: "Zeiterfassung", rank: 4 as Rank, since: issue.date,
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
    const letterApprovalId = letterApprovalLetterId(decision.description);
    const letterApproval = letterApprovalId ? pendingLetters.get(letterApprovalId) : undefined;
    if (letterApproval) {
      merge({ id: `decision:${decision.id}`, source: decision.id,
        title: publicationTitle(letterApproval), type: "Freigabe",
        rank: due && due.day <= today ? 0 : 5, due, since: decision.created_at, blocksOthers: true,
        importance: decision.priority,
        reason: due && due.day <= today ? deadlineReason(due, now) : "Offene Freigabe · ohne geplanten Termin",
        action: "Entscheidung öffnen",
        target: { kind: "link", href: buildSearchHref("decision", decision) } },
      blocked ? `task:${task.id}` : undefined);
      continue;
    }
    merge({ id: `decision:${decision.id}`, source: decision.id, title: folder?.title ?? decision.title,
      type: folder || blocked ? "Freigabe" : "Entscheidung",
      rank: due && due.day <= today ? 0 : folder || blocked ? 1 : decision.priority ? 4 : 7,
      due, since: decision.created_at, blocksOthers: true, importance: decision.priority,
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
      type: "Nachfassen", rank: due && due.day <= today ? 0 : 4, due, since: decision.created_at,
      importance: decision.priority,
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
      type: "Umsetzung", rank: 4, since: decision.created_at, importance: decision.priority,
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
      actions.set(existing.id, { ...existing, rank: Math.min(existing.rank, 4) as Rank, blocksOthers: true,
        reason: `${reason} · ${existing.reason}` });
      continue;
    }
    put({ id: `decision:${decisionId}`, source: decisionId, title: first.decisionTitle, type: "Rückfrage",
      rank: 4, since: first.createdAt, blocksOthers: true, reason,
      action: "Entscheidung öffnen", target: { kind: "link", href: buildSearchHref("decision", { id: decisionId }) } });
  }

  for (const entry of sources.folder ?? []) {
    if (entry.decisionId) continue; // Linked letters use the participant’s current response state.
    put({ id: `folder:${entry.type}:${entry.id}`, source: entry.id, title: entry.title,
      type: entry.type === "letter" ? "Unterschrift" : "Freigabe",
      rank: entry.type === "protocol" ? 7 : 1, blocksOthers: true,
      reason: "Wartet im Freigabeworkflow", action: "Mappe öffnen",
      target: { kind: "link", href: folderHref(entry) } });
  }

  // Freigabe-, Überarbeitungs- und Veröffentlichungsschritte für Briefe und
  // Pressemitteilungen: dieselben Zuständigkeits- und Rangregeln wie bei den
  // Redaktionsbeiträgen. Eine Rückgabe gehört der anlegenden Person, eine offene Freigabe
  // nur, wer sie entscheiden darf – bei Briefen zusätzlich nur die zugewiesene prüfende
  // Person. Eine freigegebene Pressemitteilung wartet als Veröffentlichungsschritt auf
  // die anlegende Person; einen eigenen Veröffentlichungstermin gibt es nicht.
  // Je Dokument ein Eintrag. Läuft zu einem Brief eine Freigabe-Entscheidung, bleibt sie
  // die Empfehlung (Rang 5, Brieftitel, Ziel Entscheidung): Nur sie führt zum Abstimmen,
  // während der Briefeditor bloß den Status ändert und die Entscheidung offen ließe.
  // Der Brief bekommt dann keinen zweiten Eintrag.
  const votedLetters = new Set<string>();
  for (const decision of sources.decisions ?? []) {
    if (!needsOwnDecision(decision)) continue;
    const letterId = letterApprovalLetterId(decision.description);
    if (letterId) votedLetters.add(letterId);
  }
  for (const item of sources.publications ?? []) {
    const kind = publicationStepKind(item, {
      userId, canDecideApprovals: context.canDecideApprovals,
      hasOpenApprovalDecision: item.kind === "letter" && votedLetters.has(item.id),
    });
    if (!kind) continue;
    put({
      id: `${item.kind}:${item.id}`, source: item.id, title: publicationTitle(item),
      type: kind === "publish" ? "Veröffentlichung" : kind === "approval" ? "Freigabe" : "Überarbeitung",
      rank: kind === "approval" ? 5 : 4, blocksOthers: true,
      reason: kind === "publish" ? "Freigegeben · Veröffentlichung ausstehend"
        : kind === "approval" ? "Offene Freigabe · ohne geplanten Termin"
        : `Überarbeitung angefordert · ${publicationLabel(item.kind)} überarbeiten`,
      action: "Öffnen", target: { kind: "link", href: publicationHref(item) },
    });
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
      rank: isPromise ? (promiseDue ? due ? 0 : 3 : 4) : 5, due: isPromise ? due : undefined,
      received: report.received_at, since: report.received_at, blocksOthers: isPromise,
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
    const rank: Rank = days >= DEBRIEF_WAIT_DAYS.urgent ? 2
      : days >= DEBRIEF_WAIT_DAYS.pressing ? 4
      : days >= DEBRIEF_WAIT_DAYS.attention ? 5 : 6;
    put({ id: `follow-up:${id}`, source: id, title: event.title, type: "Nachfrage", rank,
      since: event.starts_at,
      reason: days > 0 ? `Seit ${days === 1 ? "einem Tag" : `${days} Tagen`} ohne Rückmeldung` : "Rückmeldung steht aus",
      action: "Rückmeldung eintragen", target: { kind: "followUp", event } });
  }

  return [...actions.values()].sort(compareTodayPriorities);
}

function editorialHref(id: string) {
  return `/redaktion?highlight=${encodeURIComponent(id)}`;
}

/** Ziel ist das Dokument selbst – der Briefeditor bzw. die Pressemitteilung. */
function publicationHref(item: PublicationItem) {
  return item.kind === "letter"
    ? `/letters/${encodeURIComponent(item.id)}`
    : `/documents?tab=press&press=${encodeURIComponent(item.id)}`;
}

function folderHref(entry: FolderEntry) {
  return `/mywork?tab=dashboard&folderEntry=${encodeURIComponent(`${entry.type}:${entry.id}`)}#unterschriftenmappe`;
}

export function selectTodayPriorities(sorted: TodayPriority[], expanded = false) {
  const today = sorted.filter(entry => entry.group === "today");
  const additional = sorted.filter(entry => entry.group === "additional");
  return {
    today: expanded ? today : today.slice(0, TARGET_COUNT),
    additional: expanded ? additional : additional.slice(0, Math.max(0, TARGET_COUNT - today.length)),
    todayCount: today.length, additionalCount: additional.length,
    hiddenUrgentCount: expanded ? 0 : Math.max(0, today.length - TARGET_COUNT),
    totalCount: sorted.length,
  };
}
