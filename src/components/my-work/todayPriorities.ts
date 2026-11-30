import { needsOwnDecision, type MyWorkDecision } from "./decisions/types";
import type { FolderEntry } from "./signatureFolderData";
import type { MyWorkTask } from "@/hooks/useMyWorkTasksData";
import { isOnResubmission, isTaskReminderFor, stepState, taskZone } from "@/features/tasks/stafette";
import { isPersonalCaseAction, isWaitingCaseFollowUp, stepState as caseStepState } from "@/features/cases/items/ball";
import { type DebriefEvent, type DebriefReport, debriefReceivedAt } from "@/features/appointments/briefing/officeDebriefInbox";
import { getTaskAssigneeIds } from "@/lib/taskAssignees";
import { buildCaseItemHref, buildQuickNoteHref, buildSearchHref } from "@/lib/appTargets";
import { handlesAppointmentRequest, isUrgent, type AppointmentRequest } from "@/features/appointment-requests/logic";
import type { DeadlineItem } from "@/types/dashboardDeadlines";
import type { OpenPlanningStep } from "@/features/event-planning/todaySteps";
import { editorialStepKind, editorialTitle, type EditorialItem } from "@/features/redaktion/todaySteps";
import { letterApprovalLetterId, publicationLabel, publicationStepKind, publicationTitle, type PublicationItem } from "@/features/publishing/todaySteps";
import { berlinClock, berlinDateShort, berlinDateTimeToInstant, berlinDayKey, berlinDaysSince, shiftBerlinDay, berlinStartOfDay } from "@/utils/berlinDate";

export const TARGET_COUNT = 7;
const UPCOMING_DAYS = 2;
type Rank = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
const groupByRank = ["today", "today", "today", "additional", "additional", "additional", "additional", "additional", "additional"] as const;

type Briefing = { id: string; title: string; start_time: string; briefing_due_at: string | null; briefing_assignee_id?: string | null };
type DecisionRow = Pick<MyWorkDecision, "id" | "title" | "isCreator" | "isParticipant" | "hasResponded" | "status" | "priority"> & {
  response_deadline: string | null;
  task_id?: string | null;
  created_by?: string;
  /** Bei Brief-Freigaben steht hier der Bezug zum Dokument (`letter_approval_letter_id:`). */
  description?: string | null;
};
type Target =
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
  title: string;
  type: string;
  rank: Rank;
  group: (typeof groupByRank)[number];
  due?: Deadline;
  received?: string | null;
  importance?: number;
  reason: string;
  action: string;
  target: Target;
};

type Candidate = Omit<TodayPriority, "group">;
const priority = (entry: Candidate): TodayPriority => ({ ...entry, group: groupByRank[entry.rank] });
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

export function compareTodayPriorities(a: TodayPriority, b: TodayPriority): number {
  return a.rank - b.rank
    || (a.due?.at ?? Infinity) - (b.due?.at ?? Infinity)
    || (a.received ?? "\uffff").localeCompare(b.received ?? "\uffff")
    || (b.importance ?? 0) - (a.importance ?? 0)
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
  const nudgedByOthers = zone === "nudged";
  const handedToMe = !!task.ball_handed_by && task.ball_handed_by !== userId;
  const rank: Rank = due && due.day <= today ? 0 : approval ? 1 : nudgedByOthers || reminder ? 2
    : !due && importance >= 3 ? 2
    : !due && handedToMe && step ? 3
    : importance >= 2 || (due && due.day <= shiftBerlinDay(today, UPCOMING_DAYS)) || (!due && handedToMe) ? 4
    : 7;
  const type = task.ball_owner === "external" ? "Nachfassen" : approval ? "Freigabe" : step ? "Handlungsschritt" : "Aufgabe";
  const reason = rank === 0 ? (due ? deadlineReason(due, now) : "Heute fällig")
    : rank === 1 ? "Büro wartet auf deine Freigabe"
    : rank === 2 ? (task.ball_owner === "external" ? "Jetzt nachfassen"
      : nudgedByOthers ? "Angestupst · wartet auf dich"
      : reminder ? "Erinnerung fällig" : "Dringend · ohne Frist")
    : rank === 3 ? "Nächster Schritt offen · ohne Frist"
    : due && due.day <= shiftBerlinDay(today, UPCOMING_DAYS) ? deadlineReason(due, now)
    : importance >= 2 ? "Hohe Priorität"
    : handedToMe ? "Wurde dir übergeben · ohne Frist"
    : step ? "Dein nächster Schritt" : "Dir zugewiesen";
  const nextAction = task.next_action?.trim();
  const title = nextAction && nextAction !== task.title ? `${nextAction} · ${task.title}` : task.title;
  return priority({ id: `task:${task.id}`, source: task.id, title, type, rank,
    due: rank === 2 && reminder ? readPriorityDeadline(task.reminder_at, "Erinnerung") : due,
    importance, reason, action: step ? "Schritt öffnen" : "Aufgabe öffnen",
    target: { kind: "link", href: buildSearchHref("task", task) } });
}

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
};

type Sources = {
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
    const entry = priority(candidate);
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
      candidate = { ...candidate, due, importance: Math.max(candidate.importance ?? 0, duplicate.importance ?? 0) };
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
    const linkedTask = item.type === "caseAction" ? tasksBySource.get(`case_step:${item.id}`)?.[0] : undefined;
    if (linkedTask) {
      const action = actions.get(`task:${linkedTask.id}`);
      if (action) merge({ ...action, due: earliest(action.due, due) }, action.id);
      continue;
    }
    // A note's old reminder is an organisational review; binding deadlines keep their rank.
    if (item.type === "note" && due.day < oldest) { cleanup.push(item); continue; }
    if (item.type === "note" && due.day > today) continue;
    put({ id, source: item.id, title: item.title, type: item.type === "note" ? "Wiedervorlage" : "Frist",
      rank: due.day <= today ? 0 : due.day <= shiftBerlinDay(today, UPCOMING_DAYS) ? 4 : 7,
      due, importance: item.priority, reason: deadlineReason(due, now), action: "Öffnen", target: { kind: "link", href } });
  }
  if (cleanup.length) put({ id: "deadline-review", source: "deadline-review", title: "Alte Fristen prüfen", type: "Fristen",
    rank: 8, reason: "Wiedervorlagen seit mehr als 30 Tagen offen", action: "Aufräumen", target: { kind: "review", items: cleanup } });

  // Offene Checklistenpunkte der Veranstaltungsplanung: persönlich verantwortet und am
  // bevorstehenden Veranstaltungstermin ausgerichtet, auch wenn der einzelne Punkt keine
  // eigene Frist hat. Ein vorhandener Timeline-Termin desselben Punktes bleibt die
  // maßgebliche Empfehlung, damit nichts doppelt erscheint.
  const coveredPlanningSteps = new Set((sources.deadlines ?? [])
    .filter(item => item.type === "eventPlanning" && item.personalAction && item.checklistItemId)
    .map(item => item.checklistItemId!));
  for (const step of sources.planningSteps ?? []) {
    if (coveredPlanningSteps.has(step.id)) continue;
    const event = readPriorityDeadline(step.eventDate, "Veranstaltung");
    const upcoming = !!event && event.day >= today;
    const rank: Rank = !event ? 7
      : event.day === today ? 0
      : event.day > today ? (event.day <= shiftBerlinDay(today, UPCOMING_DAYS) ? 4 : 7)
      : 4; // Termin vorbei: der offene Punkt bleibt eine wichtige Ergänzung, keine heutige Frist.
    const reason = !event ? "Checklistenpunkt offen · ohne Veranstaltungstermin"
      : event.day < today ? `Veranstaltung vorbei · ${berlinDateShort(new Date(event.at))}`
      : deadlineReason(event, now);
    put({ id: `planning:${step.id}`, source: step.id,
      title: `${step.title} · ${step.planningTitle}`, type: "Veranstaltung", rank,
      due: upcoming ? event : undefined, reason, action: "Öffnen",
      target: { kind: "link", href: buildSearchHref("planning", { id: step.planningId }) } });
  }

  // Persönlich verantwortete Vorgänge: Wer am Zug ist, sieht den Vorgang auch ohne Frist.
  // Fehlt der nächste Schritt, ist genau das die Empfehlung. Wartet das Büro auf eine
  // Antwort von außen, wird erst der gespeicherte Nachfass-Termin zur Empfehlung – ein
  // noch nicht fälliger oder fehlender Termin erzeugt keinen Handlungsbedarf. Ein
  // vorhandener Fristen- oder Aufgabeneintrag desselben Vorgangs bleibt maßgeblich.
  for (const item of sources.caseItems ?? []) {
    const ownAction = isPersonalCaseAction(item, userId, now);
    const followUp = !ownAction && isWaitingCaseFollowUp(item, userId, now);
    if (!ownAction && !followUp) continue;
    const linkedTasks = tasksBySource.get(`case_step:${item.id}`) ?? [];
    if (actions.has(`deadline:case:${item.id}`) || actions.has(`deadline:caseAction:${item.id}`)
      || linkedTasks.some(task => actions.has(`task:${task.id}`))) continue;
    const subject = item.subject?.trim() || "Vorgang";
    const step = caseStepState(item) === "set" ? item.next_action_label!.trim() : null;
    const importance = importanceByTask[item.priority ?? ""] ?? 0;
    if (!ownAction) {
      const due = readPriorityDeadline(item.next_action_due_at, "Antwortfrist", "berlin");
      if (!due) continue;
      put({ id: `case:${item.id}`, source: item.id, title: step ? `${step} · ${subject}` : subject,
        type: "Nachfassen", rank: 0, due, importance,
        reason: `Wartet auf ${waitingParty[item.ball_owner ?? ""] ?? "andere Stelle"} · ${deadlineReason(due, now)}`,
        action: "Vorgang öffnen", target: { kind: "link", href: buildCaseItemHref(item.id) } });
      continue;
    }
    put({ id: `case:${item.id}`, source: item.id, title: subject,
      type: "Vorgang", rank: step ? 3 : 4, importance,
      reason: step ? `Am Zug · ${step}` : "Am Zug · nächster Schritt fehlt",
      action: "Vorgang öffnen", target: { kind: "link", href: buildCaseItemHref(item.id) } });
  }

  // Persönliche Handlungsschritte der Redaktion: Überarbeitung nach einem Änderungswunsch,
  // offene Freigabe und ausstehender Veröffentlichungsschritt. Zuständig ist die hinterlegte
  // Person, ohne Zuordnung die anlegende Person; Freigaben betreffen nur, wer sie entscheiden
  // darf. Der geplante Veröffentlichungstermin ist die einzige Frist – ein ferner Termin
  // erzeugt noch keinen Handlungsbedarf, und ein Aufgabeneintrag desselben Beitrags
  // (Änderungswunsch, erneute Freigabe) bleibt die maßgebliche Empfehlung.
  for (const item of sources.editorialItems ?? []) {
    const kind = editorialStepKind(item, { profileId: context.profileId, canDecideApprovals: context.canDecideApprovals });
    if (!kind) continue;
    const linkedTasks = tasksBySource.get(`social_content_item:${item.id}`) ?? [];
    if (actions.has(`editorial:${item.id}`) || linkedTasks.some(task => actions.has(`task:${task.id}`))) continue;
    const planned = readPriorityDeadline(item.scheduled_for, "Veröffentlichung", "berlin");
    const title = editorialTitle(item);
    if (kind === "approval") {
      const soon = planned && planned.day <= shiftBerlinDay(today, UPCOMING_DAYS) ? planned : undefined;
      put({ id: `editorial:${item.id}`, source: item.id, title, type: "Freigabe",
        rank: soon ? (soon.day <= today ? 0 : 4) : 5, due: soon,
        reason: soon ? `Freigabe vor Veröffentlichung · ${deadlineReason(soon, now)}`
          : "Offene Freigabe · ohne geplanten Termin",
        action: "Beitrag öffnen", target: { kind: "link", href: editorialHref(item.id) } });
      continue;
    }
    const due = kind === "publish" ? planned : undefined;
    if (kind === "publish" && due && due.day > shiftBerlinDay(today, UPCOMING_DAYS)) continue;
    put({ id: `editorial:${item.id}`, source: item.id, title,
      type: kind === "publish" ? "Veröffentlichung" : "Überarbeitung",
      rank: kind === "publish" && due && due.day <= today ? 0 : 4,
      due, reason: kind === "publish"
        ? due ? deadlineReason(due, now) : "Geplant · Veröffentlichungstermin fehlt"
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
      rank: due && due.day <= today ? 0 : 4, due,
      reason: due ? deadlineReason(due, now) : "Vor dem nächsten Jour fixe zu entscheiden",
      action: "Anfrage öffnen", target: { kind: "request", requestId: request.id } });
  }


  for (const briefing of sources.briefings ?? []) {
    const start = readPriorityDeadline(briefing.start_time, "Termin");
    if (!start || start.at <= now.getTime() || (briefing.briefing_assignee_id && briefing.briefing_assignee_id !== userId)) continue;
    const linked = tasksBySource.get(`appointment_briefing:${briefing.id}`) ?? [];
    if (linked.length && !linked.some(task => actions.has(`task:${task.id}`))) continue;
    let due = earliest(readPriorityDeadline(briefing.briefing_due_at, "Briefingfrist"), start)!;
    for (const task of linked) {
      const taskDue = actions.get(`task:${task.id}`)?.due;
      if (taskDue && (taskDue.timed || taskDue.day !== due.day)) due = earliest(due, taskDue)!;
    }
    put({ id: `briefing:${briefing.id}`, source: briefing.id, title: briefing.title, type: "Briefing",
      rank: due.day <= today ? 0 : 7, due, reason: deadlineReason(due, now), action: "Schreiben", target: { kind: "briefing", briefing } });
    // The linked task represents this exact workflow. Its derived dates do not override the appointment's precise deadline.
    for (const task of linked) actions.delete(`task:${task.id}`);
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
        rank: due && due.day <= today ? 0 : 5, due, importance: decision.priority,
        reason: due && due.day <= today ? deadlineReason(due, now) : "Offene Freigabe · ohne geplanten Termin",
        action: "Entscheidung öffnen",
        target: { kind: "link", href: buildSearchHref("decision", decision) } },
      blocked ? `task:${task.id}` : undefined);
      continue;
    }
    merge({ id: `decision:${decision.id}`, source: decision.id, title: folder?.title ?? decision.title,
      type: folder || blocked ? "Freigabe" : "Entscheidung",
      rank: due && due.day <= today ? 0 : folder || blocked ? 1 : decision.priority ? 4 : 7,
      due, importance: decision.priority,
      reason: due && due.day <= today ? deadlineReason(due, now) : folder ? "Brief wartet auf Freigabe"
        : blocked ? "Büro wartet auf deine Freigabe" : due ? deadlineReason(due, now)
        : decision.priority ? "Als wichtig markiert · ohne Frist" : "Deine Antwort steht aus",
      action: folder ? "Freigabe öffnen" : "Entscheidung öffnen",
      target: { kind: "link", href: folder ? folderHref(folder) : buildSearchHref("decision", decision) } },
    blocked ? `task:${task.id}` : undefined);
  }
  for (const entry of sources.folder ?? []) {
    if (entry.decisionId) continue; // Linked letters use the participant’s current response state.
    put({ id: `folder:${entry.type}:${entry.id}`, source: entry.id, title: entry.title,
      type: entry.type === "letter" ? "Unterschrift" : "Freigabe",
      rank: entry.type === "protocol" ? 7 : 1, reason: "Wartet im Freigabeworkflow", action: "Mappe öffnen",
      target: { kind: "link", href: folderHref(entry) } });
  }

  // Freigabe- und Überarbeitungsschritte für Briefe und Pressemitteilungen: dieselben
  // Zuständigkeits- und Rangregeln wie bei den Redaktionsbeiträgen. Eine Rückgabe gehört
  // der anlegenden Person, eine offene Freigabe nur, wer sie entscheiden darf – bei Briefen
  // zusätzlich nur die zugewiesene prüfende Person oder eine offene Freigabe-Entscheidung.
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
      type: kind === "approval" ? "Freigabe" : "Überarbeitung",
      rank: kind === "approval" ? 5 : 4,
      reason: kind === "approval" ? "Offene Freigabe · ohne geplanten Termin"
        : `Überarbeitung angefordert · ${publicationLabel(item.kind)} überarbeiten`,
      action: "Öffnen", target: { kind: "link", href: publicationHref(item) },
    });
  }

  for (const report of sources.reports ?? []) {
    const due = report.promise ? readPriorityDeadline(report.due_on, "Zusagenfrist") : undefined;
    const isPromise = Boolean(report.promise && (!due || due.day <= today));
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
      type: isPromise ? "Zusage" : "Rückläufer", rank: isPromise ? due ? 0 : 3 : 5, due: isPromise ? due : undefined,
      received: report.received_at,
      reason: isPromise ? due ? deadlineReason(due, now) : "Zusage ohne geklärte Frist"
        : report.received_at && Number.isFinite(Date.parse(report.received_at)) ? `Eingegangen ${debriefReceivedAt(report.received_at, now)}` : "Nachbereitung eingegangen",
      action: "Nachbereitung öffnen", target: { kind: "report", report } });
  }

  for (const event of sources.missing ?? []) {
    const id = `${event.is_external ? "external" : "appointment"}:${event.id}`;
    const start = readPriorityDeadline(event.starts_at, "Termin");
    const days = start ? berlinDaysSince(new Date(start.at), now) : 0;
    put({ id: `follow-up:${id}`, source: id, title: event.title, type: "Nachfrage", rank: 6,
      reason: days > 0 ? `Seit ${days === 1 ? "einem Tag" : `${days} Tagen`} ohne Rückmeldung` : "Rückmeldung steht aus", action: "Rückmeldung eintragen", target: { kind: "followUp", event } });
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
