import { supabase } from "@/integrations/supabase/client";
import { asJson } from "@/lib/json";
import type { Json, TablesUpdate } from "@/integrations/supabase/types";
import type { TestContext, TestScenario, StepResult } from "../types";
import { SELFTEST_MARKER, SELFTEST_PREFIX } from "../runner";
import { describeError, expectFields } from "../verify";
import {
  ballChangeEvents, isOnResubmission, isPersonalCaseAction, stepState, withAutoDeadline, resubmissionHint,
  MINISTRY_RESPONSE_DAYS, type TriageItem,
} from "@/features/cases/items/ball";
import { buildTodayPriorities, selectTodayPriorities } from "@/components/my-work/todayPriorities";
import { PRIORITY_LEVELS } from "@/features/priority/priorityLevels";
import { canReachTarget, unreachableTargets } from "@/features/my-work/targetReachability";
import { failedSourceLabels, TODAY_PRIORITY_SOURCES, TODAY_PRIORITY_SOURCE_IDS } from "@/components/my-work/todayPrioritySources";
import { COMPLETED_TTL_MS, nextCompletedEntries } from "@/components/my-work/recentlyCompleted";
import { caseClosureReason, closedReasonFor, closedSubject, noteClosureReason, taskClosureReason } from "@/components/my-work/closedPriorities";
import { buildCaseItemHref, buildSearchHref } from "@/lib/appTargets";
import { canApproveLeaveRequests, LEAVE_APPROVAL_HREF, managedEmployeeIds, pendingLeaveActions } from "@/features/employees/todayLeaveActions";
import { allowedLeaveDecisions, decisionForCancelApproval, LEAVE_NOTIFICATION_CONTRACT } from "@/features/employees/leaveDecision";
import { deadlinesDuringAbsence, handoverOpenCount, isHandoverOverdue } from "@/features/timetracking/leaveHandover";
import { carryOverExpiryDate, expiredCarryOverDays, isCarryOverExpired, validCarryOverDays } from "@/features/timetracking/leaveDays";
import { timeTrackingIssues } from "@/features/timetracking/todayTimeIssues";
import { absenceDateSet, countLeaveDays, countLeaveDaysInYear, countsAsTaken, leaveOverlapsYear, takenVacationDays, workingDaysInRange } from "@/features/timetracking/leaveDays";
import { calculateVacationBalance } from "@/utils/vacationCalculations";
import vacationScenario from "@/features/timetracking/__fixtures__/vacationScenario.json";
import { groupDecisionQuestions, mentionQuestions, participantQuestions, type DecisionCommentLike } from "@/features/decisions/todayQuestions";
import { appendEntries, normalizeStore } from "@/components/dayslip/daySlipState";
import { parseTimelineEvents } from "@/components/my-work/cases/workspace/utils/timeline";
import { caseCompletionPatch, caseDeadlineCompletionPatch } from "@/features/cases/items/completion";
import { canDeleteCaseItem } from "@/features/cases/items/deletion";
import { toCaseTimelineInsert } from "@/features/cases/items/timelineEvents";
import {
  CASE_INTERACTION_PII_FIELDS,
  CASE_ITEM_PII_FIELDS,
  stripCaseIntakePii,
} from "@/features/contacts/privacy/anonymization";
import { testDay } from "../fixtures";

const tag = (run: string, label: string) => `${SELFTEST_PREFIX} ${label} (${run})`;
const FIELDS = "ball_owner,ball_since,next_action_label,next_action_due_at,next_action_assignee_id,intake_payload,status,pending_for_jour_fixe";
type Row = TriageItem & { intake_payload: Json | null; status: string; pending_for_jour_fixe: boolean };

async function load(id: string): Promise<Row> {
  const { data, error } = await supabase.from("case_items").select(FIELDS).eq("id", id).single();
  if (error || !data) throw new Error(describeError(error));
  return data as unknown as Row;
}

function events(row: Row) {
  return parseTimelineEvents((row.intake_payload ?? null) as Parameters<typeof parseTimelineEvents>[0]);
}

/** Schreibt Feld-Patch + Verlaufseinträge in case_item_timeline — derselbe Pfad wie „Schritt festlegen“ in der UI. */
async function applyBallPatch(ctx: TestContext, patch: Partial<TriageItem>, now = new Date()): Promise<{ titles: string[] }> {
  const id = ctx.data.caseItemId as string;
  const prev = await load(id);
  const autoPatch = withAutoDeadline(prev, patch, now);
  const ev = ballChangeEvents(prev, autoPatch, () => null, now);
  const { error } = await supabase.from("case_items").update(autoPatch as unknown as TablesUpdate<"case_items">).eq("id", id);
  if (error) throw new Error(describeError(error));
  if (ev.length) {
    const { error: eventError } = await supabase.from("case_item_timeline").insert(
      ev.map((e) => toCaseTimelineInsert(
        { caseItemId: id, tenantId: ctx.tenantId, createdBy: ctx.userId },
        { type: "system", title: e.title, note: e.note, timestamp: now.toISOString() },
      )),
    );
    if (eventError) throw new Error(describeError(eventError));
  }
  return { titles: ev.map((e) => e.title) };
}

const wrap = (fn: (ctx: TestContext) => Promise<StepResult>) => async (ctx: TestContext): Promise<StepResult> => {
  try { return await fn(ctx); } catch (e) { return { ok: false, message: e instanceof Error ? e.message : String(e) }; }
};

const inDays = (d: number) => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate() + d, 12).toISOString(); };

export const caseItemLifecycleScenario: TestScenario = {
  id: "case-item-lifecycle",
  title: "Vorgangs-Lifecycle (Am Zug → Schritt → Wiedervorlage → Entscheidung → Tageszettel → Abschluss)",
  description:
    "Durchläuft einen Vorgang so, wie das Büro ihn bearbeitet: Interaktionen, „Wer ist am Zug?“, Schritt festlegen, Wiedervorlage, Ministeriumsfrist, Übergabe, Entscheidung mit Abstimmung, Tageszettel-Link, Jour fixe, Ortstermin, Schritt erledigt und Abschluss. Regel-Schritte prüfen die Logik ohne Datenbank.",
  touches: ["case_items", "case_item_timeline", "case_item_interactions", "case_item_handover_log", "task_decisions", "task_decision_participants", "task_decision_responses", "appointment_requests", "day_slips", "tasks"],
  features: ["case-items", "decisions", "dayslip", "appointment-requests"],
  requiredRoles: ["abgeordneter", "bueroleitung"],
  checks: ["Verlauf ist append-only und erscheint im Anzeige-Cache", "Vertraulichkeitsstufen und Schreibrechte gelten für eine zweite Person", "Geschäftsregeln für Wiedervorlage und Fristen", "Abschlussregel (Notiz + Zeitpunkt) und Löschregel (nur Ersteller)", "DSGVO-Feldliste deckt vorhandene Spalten", "Übergabe über die Anwendungs-RPC", "Entscheidung und Abstimmung", "Tageszettel-Link nach erneutem Laden", "Vorgang bleibt im eigenen Büro"],
  limitations: ["Keine Bedienprüfung der Vorgangsoberfläche", "Übergabe benötigt eine zweite aktive Person im Büro"],
  collectArtifacts: async (ctx) => {
    const id = ctx.data.caseItemId as string | undefined;
    if (!id) return;
    const result = await supabase.from("tasks").select("id").eq("tenant_id", ctx.tenantId).eq("source_type", "case_step").eq("source_id", id);
    if (result.error) throw new Error(result.error.message);
    for (const task of result.data ?? []) ctx.trackRecord({ table: "tasks", id: task.id });
  },
  writes: [
    { table: "case_items", columns: ["subject", "summary", "user_id", "tenant_id", "status", "ball_owner", "next_action_label", "next_action_due_at", "next_action_assignee_id", "intake_payload", "pending_for_jour_fixe", "completion_note", "completed_at", "resolution_summary"] },
    { table: "case_item_timeline", columns: ["case_item_id", "tenant_id", "event_type", "title", "description", "metadata", "created_by"] },
    { table: "case_item_interactions", columns: ["case_item_id", "tenant_id", "interaction_type", "direction", "interaction_at", "summary", "visibility", "created_by"] },
    { table: "case_item_handover_log", columns: ["case_item_id", "tenant_id", "from_user_id", "to_user_id", "handed_over_by"] },
    { table: "task_decisions", columns: ["title", "description", "status", "created_by", "tenant_id", "case_item_id"] },
    { table: "appointment_requests", columns: ["title", "tenant_id", "requested_date", "channel", "notes"] },
    { table: "day_slips", columns: ["user_id", "tenant_id", "day_key", "data"] },
  ],
  links: (ctx) => ctx.data.caseItemId ? [{ label: "Vorgang öffnen", href: `/mywork?tab=cases&caseItemId=${ctx.data.caseItemId}` }] : [],
  steps: [
    {
      id: "rules", label: "Regeln prüfen: Schritt, Wiedervorlage, Fristen (ohne Datenbank)", kind: "logic", critical: false,
      run: async () => {
        const now = new Date(2026, 10, 6, 10);
        const fails: string[] = [];
        const tomorrow = new Date(2026, 10, 7, 12).toISOString();
        if (stepState({ next_action_label: "  " }) !== "none") fails.push("leerer Schritt gilt als festgelegt");
        if (!isOnResubmission({ next_action_label: "X", next_action_due_at: tomorrow }, now)) fails.push("Frist morgen ≠ Wiedervorlage");
        if (isOnResubmission({ next_action_label: "X", next_action_due_at: new Date(2026, 10, 6, 18).toISOString() }, now)) fails.push("Frist heute bleibt auf Wiedervorlage");
        if (isOnResubmission({ next_action_label: "", next_action_due_at: tomorrow }, now)) fails.push("ohne Schritt auf Wiedervorlage");
        if (!resubmissionHint({ next_action_label: "X", next_action_due_at: tomorrow, ball_owner: "authority" }, now)?.includes("Verwaltung")) fails.push("Hinweistext fehlt");
        const auto = withAutoDeadline<Partial<TriageItem>>({ ball_owner: "office" }, { ball_owner: "ministry" }, now);
        const days = Math.round((new Date(auto.next_action_due_at!).getTime() - new Date(2026, 10, 6, 12).getTime()) / 86400000);
        if (days !== MINISTRY_RESPONSE_DAYS) fails.push(`Ministeriumsfrist ${days} statt ${MINISTRY_RESPONSE_DAYS} Tage`);
        const ev = ballChangeEvents({ ball_owner: "office" }, { ball_owner: "authority" }, () => null, now);
        if (ev[0]?.title !== "Am Zug geändert") fails.push("Wechsel am Zug nicht im Verlauf");
        const personalCase = { status: "in_klaerung", ball_owner: "office", owner_user_id: "ich" };
        if (!isPersonalCaseAction(personalCase, "ich", now)) fails.push("Eigener fälliger Bürovorgang fehlt");
        if (isPersonalCaseAction({ ...personalCase, next_action_assignee_id: "vertretung" }, "ich", now)) fails.push("Übergebener Vorgang wird als persönlich gezählt");
        return fails.length ? { ok: false, message: fails.join(" · ") } : { ok: true, message: "9 Regeln bestanden." };
      },
    },
    {
      id: "today-priorities", label: "Heute zuerst: eigene Vorgänge am Zug, fälliges Nachfassen und Wartezeit erscheinen genau einmal", kind: "logic", critical: false,
      run: async () => {
        const now = new Date(2026, 10, 26, 10);
        const context = { userId: "ich", tenantId: "office", now, snoozes: {} };
        const base = { status: "in_klaerung", ball_owner: "office", owner_user_id: "ich", next_action_assignee_id: "ich", next_action_due_at: null, priority: "medium" };
        const withStep = buildTodayPriorities({ caseItems: [{ ...base, id: "mit-schritt", subject: "Rückruf Wahlkreis", next_action_label: "Unterlagen prüfen" }] }, context);
        const withoutStep = buildTodayPriorities({ caseItems: [{ ...base, id: "ohne-schritt", subject: "Bürgeranliegen", next_action_label: null }] }, context);
        const waiting = buildTodayPriorities({ caseItems: [{ ...base, id: "verwaltung", subject: "Anfrage", ball_owner: "authority", next_action_label: null }] }, context);
        const followUp = buildTodayPriorities({ caseItems: [{ ...base, id: "nachfassen", subject: "Antwort", ball_owner: "ministry", next_action_label: "Antwort des Ministeriums nachhalten", next_action_due_at: "2026-11-26T12:00:00+01:00" }] }, context);
        const followUpLater = buildTodayPriorities({ caseItems: [{ ...base, id: "spaeter", subject: "Antwort", ball_owner: "citizen", next_action_due_at: "2026-12-10T12:00:00+01:00" }] }, context);
        const waitedLong = buildTodayPriorities({ caseItems: [{ ...base, id: "ohne-frist", subject: "Antwort", ball_owner: "authority", next_action_label: null, ball_since: "2026-11-01T09:00:00+01:00" }] }, context);
        const waitedShort = buildTodayPriorities({ caseItems: [{ ...base, id: "frisch", subject: "Antwort", ball_owner: "authority", next_action_label: null, ball_since: "2026-11-25T09:00:00+01:00" }] }, context);
        // Eine Sachbearbeitung schreibt `updated_at` fort und darf die Wartezeit nicht zurücksetzen.
        const editedFactsRow = { ...base, id: "bearbeitet", subject: "Antwort", ball_owner: "authority",
          next_action_label: null, ball_since: "2026-11-01T09:00:00+01:00", updated_at: "2026-11-26T09:30:00+01:00" };
        const editedFacts = buildTodayPriorities({ caseItems: [editedFactsRow] }, context);
        const duplicate = buildTodayPriorities({
          caseItems: [{ ...base, id: "frist", subject: "Frist", next_action_label: "Nachhalten" }],
          deadlines: [{ id: "frist", title: "Frist", type: "caseAction", dueDate: "2026-11-26", personalAction: true, canSnooze: true }],
        }, context);
        const checks = {
          stepWithoutDueDate: withStep.length === 1 && withStep[0].id === "case:mit-schritt" && withStep[0].rank === 3 && !withStep[0].due,
          missingStep: withoutStep.length === 1 && withoutStep[0].id === "case:ohne-schritt" && withoutStep[0].reason === "Am Zug · nächster Schritt fehlt",
          waitingBallIgnored: waiting.length === 0,
          followUpWhenDue: followUp.length === 1 && followUp[0].id === "case:nachfassen" && followUp[0].type === "Nachfassen" && followUp[0].rank === 0 && followUp[0].due?.day === "2026-11-26",
          followUpNotYetDue: followUpLater.length === 0,
          followUpAfterUsualWait: waitedLong.length === 1 && waitedLong[0].id === "case:ohne-frist"
            && waitedLong[0].type === "Nachfassen" && waitedLong[0].rank === 4 && !waitedLong[0].due
            && waitedLong[0].reason === "Wartet auf Verwaltung · seit 25 Tagen ohne Rückmeldung",
          contentEditKeepsWait: editedFacts.length === 1 && editedFacts[0].id === "case:bearbeitet"
            && editedFacts[0].reason === "Wartet auf Verwaltung · seit 25 Tagen ohne Rückmeldung"
            && editedFacts[0].since === "2026-11-01T09:00:00+01:00",
          recentWaitIgnored: waitedShort.length === 0,
          singleEntry: duplicate.length === 1 && duplicate[0].id === "deadline:caseAction:frist" && duplicate[0].rank === 0,
        };
        const ok = Object.values(checks).every(Boolean);
        return { ok, message: ok
          ? "Eigene Vorgänge am Zug erscheinen mit und ohne Frist, wartende erst mit erreichtem Nachfass-Termin, je Vorgang ein Eintrag."
          : "Priorisierung der Vorgänge weicht ab.", details: checks };
      },
    },
    {
      id: "urgent-today", label: "Ausdrücklich dringende Aufgaben und Vorgänge bleiben unabhängig von der Frist „Heute relevant“", kind: "logic", critical: false,
      run: async () => {
        const now = new Date(2026, 10, 26, 10);
        const context = { userId: "ich", tenantId: "office", now, snoozes: {} };
        const task = (id: string, due_date: string | null) => ({ id, title: id, description: null,
          priority: "urgent", status: "todo", due_date, assigned_to: "ich", user_id: "ich",
          tenant_id: "office", created_at: now.toISOString() });
        const byId = (entries: ReturnType<typeof buildTodayPriorities>) => new Map(entries.map(entry => [entry.id, entry]));
        const tasks = byId(buildTodayPriorities({ tasks: [task("ohne", null), task("heute", "2026-11-26"), task("spaeter", "2026-12-10")] }, context));
        const base = { status: "in_klaerung", ball_owner: "office", owner_user_id: "ich", next_action_assignee_id: "ich", next_action_due_at: null, priority: "urgent" };
        const ownCase = buildTodayPriorities({ caseItems: [{ ...base, id: "dringend", subject: "Rückruf", next_action_label: "Unterlagen prüfen" }] }, context);
        const waitingCase = buildTodayPriorities({ caseItems: [{ ...base, id: "wartet", subject: "Antwort", ball_owner: "authority", next_action_due_at: "2026-12-10T12:00:00+01:00" }] }, context);
        const deadline = buildTodayPriorities({
          caseItems: [{ ...base, id: "frist", subject: "Frist", next_action_label: "Nachhalten" }],
          deadlines: [{ id: "frist", title: "Frist", type: "caseAction", dueDate: "2026-12-10", personalAction: true, canSnooze: true, priority: 3 }],
        }, context);
        const checks = {
          withoutDeadlineToday: tasks.get("task:ohne")?.rank === 2 && tasks.get("task:ohne")?.reason === "Dringend · ohne Frist",
          dueTodayTodayRelevant: tasks.get("task:heute")?.rank === 0 && tasks.get("task:heute")?.due?.day === "2026-11-26",
          futureDeadlineTodayRelevant: tasks.get("task:spaeter")?.rank === 2 && tasks.get("task:spaeter")?.group === "today"
            && tasks.get("task:spaeter")?.due?.day === "2026-12-10" && tasks.get("task:spaeter")?.reason === "Dringend · Endfrist 10.12.",
          urgentCaseTodayRelevant: ownCase.length === 1 && ownCase[0].group === "today" && ownCase[0].reason === "Dringend · Am Zug · Unterlagen prüfen",
          urgentWaitingCaseTodayRelevant: waitingCase.length === 1 && waitingCase[0].group === "today"
            && waitingCase[0].rank === 2 && waitingCase[0].due?.day === "2026-12-10",
          urgentDeadlineTodayRelevant: deadline.length === 1 && deadline[0].group === "today" && deadline[0].reason === "Dringend · Schrittfrist 10.12.",
        };
        const ok = Object.values(checks).every(Boolean);
        return { ok, message: ok
          ? "Dringende Aufgaben und Vorgänge stehen ohne, mit heutiger und mit späterer Frist in „Heute relevant“, die Frist bleibt sichtbar."
          : "Dringlichkeit wird nicht fristunabhängig eingeordnet.", details: checks };
      },
    },
    {
      id: "older-action-first", label: "Gleichrangige Empfehlungen: länger bestehender Handlungsbedarf zuerst, Alphabet zuletzt", kind: "logic", critical: false,
      run: async () => {
        const now = new Date(2026, 10, 26, 10);
        const context = { userId: "ich", tenantId: "office", now, snoozes: {} };
        const task = (id: string, title: string, created_at: string) => ({ id, title, description: null,
          priority: "medium", status: "todo", due_date: null, assigned_to: "ich", user_id: "ich",
          tenant_id: "office", created_at });
        const older = buildTodayPriorities({ tasks: [
          task("alt", "Zebra", "2026-11-10T09:00:00+01:00"),
          task("neu", "Alpha", "2026-11-25T09:00:00+01:00"),
        ] }, context).map(entry => entry.id);
        const sameAge = buildTodayPriorities({ tasks: [
          task("zuerst", "Zebra", "2026-11-10T09:00:00+01:00"),
          task("danach", "Alpha", "2026-11-10T09:00:00+01:00"),
        ] }, context).map(entry => entry.id);
        // Alle drei tragen denselben Rang; nur einer hat keinen lesbaren Zeitpunkt.
        const unknown = buildTodayPriorities({ tasks: [
          task("alt", "Zebra", "2026-11-10T09:00:00+01:00"),
          task("neu", "Zzz", "2026-11-25T09:00:00+01:00"),
          task("ohne", "Aaa", ""),
        ] }, context).map(entry => entry.id);
        // Ein bearbeiteter Vorgang behält den Beginn seines Handlungsbedarfs: `updated_at`
        // zählt nicht, `ball_since` entscheidet.
        const caseBase = { status: "in_klaerung", ball_owner: "office", owner_user_id: "ich",
          next_action_assignee_id: "ich", next_action_due_at: null, priority: "medium" };
        const caseRow = (id: string, ball_since: string, updated_at: string) => ({ ...caseBase, id,
          subject: id, next_action_label: null, ball_since, updated_at });
        const editedCase = buildTodayPriorities({ caseItems: [
          caseRow("alt-bearbeitet", "2026-11-10T09:00:00+01:00", "2026-11-26T09:30:00+01:00"),
          caseRow("neu", "2026-11-25T09:00:00+01:00", "2026-11-25T09:00:00+01:00"),
        ] }, context).map(entry => entry.id);
        const checks = {
          longerNeedFirst: older.length === 2 && older[0] === "task:alt" && older[1] === "task:neu",
          alphabeticalLast: sameAge.length === 2 && sameAge[0] === "task:danach" && sameAge[1] === "task:zuerst",
          unknownTimestampLast: unknown.length === 3 && unknown[0] === "task:alt"
            && unknown[1] === "task:neu" && unknown[2] === "task:ohne",
          editedFactsDoNotReset: editedCase.length === 2 && editedCase[0] === "case:alt-bearbeitet"
            && editedCase[1] === "case:neu",
        };
        const ok = Object.values(checks).every(Boolean);
        return { ok, message: ok
          ? "Bei gleichem Rang steht der ältere Handlungsbedarf vor neueren Punkten; ohne Zeitpunkt sortiert der Eintrag dahinter, das Alphabet entscheidet zuletzt."
          : "Die Sortierung gleichrangiger Empfehlungen weicht ab.", details: checks };
      },
    },
    {
      id: "stalled-step-visible", label: "Heute zuerst: ein liegen gebliebener eigener Handlungsschritt behält einen sichtbaren Platz", kind: "logic", critical: false,
      run: async () => {
        const now = new Date(2026, 10, 26, 10);
        const context = { userId: "ich", tenantId: "office", now, snoozes: {} };
        const deadlines = Array.from({ length: 8 }, (_, index) => ({ id: `frist-${index}`, title: `Frist ${index}`,
          type: "case" as const, dueDate: "2026-11-26", personalAction: true, canSnooze: true }));
        const step = (id: string, created_at: string) => ({ id, title: id, description: null, priority: "medium",
          status: "todo", due_date: null, assigned_to: "ich", user_id: "ich", tenant_id: "office",
          created_at, next_action: "Unterlagen prüfen" });
        const entries = buildTodayPriorities({ deadlines, tasks: [
          step("alt", "2026-11-20T09:00:00+01:00"), step("frisch", "2026-11-26T09:00:00+01:00")] }, context);
        const selection = selectTodayPriorities(entries, false, now);
        const visible = [...selection.today, ...selection.additional].map(entry => entry.id);
        const freshOnly = buildTodayPriorities({ deadlines, tasks: [step("frisch", "2026-11-26T09:00:00+01:00")] }, context);
        const freshSelection = selectTodayPriorities(freshOnly, false, now);
        const stalled = entries.find(entry => entry.id === "task:alt");
        const visibleIds = (tasks: ReturnType<typeof step>[]) => {
          const selection = selectTodayPriorities(buildTodayPriorities({ deadlines, tasks }, context), false, now);
          return [...selection.today, ...selection.additional].map(entry => entry.id);
        };
        const twoLong = visibleIds([step("seit-acht", "2026-11-18T09:00:00+01:00"),
          step("seit-neun", "2026-11-17T09:00:00+01:00")]);
        const short = visibleIds([step("seit-vier", "2026-11-22T09:00:00+01:00"),
          step("seit-fuenf", "2026-11-21T09:00:00+01:00")]);
        const many = visibleIds([step("seit-sieben", "2026-11-19T09:00:00+01:00"),
          step("seit-acht", "2026-11-18T09:00:00+01:00"), step("seit-neun", "2026-11-17T09:00:00+01:00")]);
        const checks = {
          stalledStepVisible: visible.length === 7 && visible.includes("task:alt"),
          freshStepNotForced: !visible.includes("task:frisch")
            && ![...freshSelection.today, ...freshSelection.additional].some(entry => entry.id === "task:frisch"),
          notMadeUrgent: stalled?.rank === 7 && stalled?.group === "additional" && !stalled?.due,
          hiddenStillCounted: selection.hiddenUrgentCount === 2,
          secondSlotWhenLong: twoLong.length === 7 && twoLong.includes("task:seit-neun")
            && twoLong.includes("task:seit-acht"),
          secondSlotOnlyWhenLong: short.length === 7 && short.includes("task:seit-fuenf")
            && !short.includes("task:seit-vier"),
          neverBlanketUpgrade: many.filter(id => id.startsWith("task:seit-")).length === 2,
        };
        const ok = Object.values(checks).every(Boolean);
        return { ok, message: ok
          ? "Ein seit Tagen ohne Fortschritt offener Handlungsschritt bleibt sichtbar, ohne dringlicher zu werden; ein frischer Schritt verdrängt nichts, und nur deutlich länger liegen gebliebene Schritte belegen einen zweiten Platz."
          : "Liegen gebliebene Handlungsschritte werden nicht angemessen berücksichtigt.", details: checks };
      },
    },
    {
      id: "waiting-start", label: "Wartezeit beginnt mit dem aktuellen Handlungsschritt bzw. der Zuständigkeit, nicht mit der Anlage oder einer Änderung", kind: "logic", critical: false,
      run: async () => {
        const now = new Date(2026, 10, 26, 10);
        const context = { userId: "ich", tenantId: "office", now, snoozes: {}, canClarifyResponsibilities: true };
        const task = (id: string, fields: Record<string, unknown> = {}) => ({ id, title: id, description: null,
          priority: "medium", status: "todo", due_date: null, assigned_to: "ich", user_id: "andere",
          tenant_id: "office", created_at: "2026-10-01T09:00:00+02:00", ...fields });
        const [handed] = buildTodayPriorities({ tasks: [task("uebergeben", { ball_handed_by: "kollege",
          ball_handed_at: "2026-11-25T15:00:00+01:00", next_action: "Prüfen", next_action_due: "2026-11-27" })] }, context);
        const [created] = buildTodayPriorities({ tasks: [task("angelegt", {
          created_at: "2026-11-20T09:00:00+01:00", nudged_at: "2026-11-26T08:00:00+01:00" })] }, context);
        const [conflict] = buildTodayPriorities({ tasks: [task("konflikt", { ball_handed_by: "kollege",
          ball_handed_at: "2026-11-24T15:00:00+01:00", stafette_resume_on: "2026-12-03", due_date: "2026-11-26" })] }, context);
        const [clarified] = buildTodayPriorities({ clarificationCases: [{ id: "fall", subject: "Fall",
          status: "in_klaerung", created_at: "2026-10-01T09:00:00+02:00", ball_since: "2026-11-23T09:00:00+01:00" }] }, context);
        const [implemented] = buildTodayPriorities({ decisions: [{ id: "ergebnis", title: "Ergebnis", status: "active",
          created_by: "ich", isCreator: true, isParticipant: false, hasResponded: true, response_deadline: null,
          created_at: "2026-10-01T09:00:00+02:00", task_id: null, outcomeReady: true, decisive: true, hasFollowUpTask: false,
          participants: [{ id: "p", user_id: "kollege", responses: [
            { id: "r1", response_type: "yes", comment: null, creator_response: null, created_at: "2026-11-18T09:00:00+01:00" },
            { id: "r2", response_type: "yes", comment: null, creator_response: null, created_at: "2026-11-24T15:00:00+01:00" },
          ] }] }] }, context);
        const crowded = buildTodayPriorities({ tasks: [
          ...[1, 2, 3, 4, 5, 6, 7].map(index => task(`frist-${index}`, { due_date: "2026-11-26" })),
          task("alt", { ball_handed_by: "kollege", ball_handed_at: "2026-11-21T09:00:00+01:00", next_action: "Prüfen" }),
          task("frisch", { ball_handed_by: "kollege", ball_handed_at: "2026-11-25T09:00:00+01:00", next_action: "Prüfen" }),
        ] }, context);
        const selection = selectTodayPriorities(crowded, false, now);
        const visible = [...selection.today, ...selection.additional].map(entry => entry.id);
        const checks = {
          handoverStartsWait: handed.since === "2026-11-25T15:00:00+01:00",
          creationIsRealStart: created.since === "2026-11-20T09:00:00+01:00",
          conflictUsesResponsibility: conflict.since === "2026-11-24T15:00:00+01:00",
          clarificationUsesBallSince: clarified.since === "2026-11-23T09:00:00+01:00",
          implementationUsesLastAnswer: implemented.since === "2026-11-24T15:00:00+01:00",
          stalledRespectsHandover: visible.includes("task:alt") && !visible.includes("task:frisch"),
        };
        const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        return { ok: failed.length === 0, message: failed.length === 0
          ? "Die Wartezeit beginnt mit der aktuellen Zuständigkeit, dem Handlungsschritt oder der tatsächlichen Wartephase; Anlage, Anstupser und bloße Änderungen verschieben sie nicht."
          : `Wartezeit weicht ab: ${failed.join(", ")}`, details: checks };
      },
    },
    {
      id: "closed-reasons", label: "Verschwundene Empfehlungen: erledigt, übergeben, zurückgestellt, nicht mehr relevant – nur mit Beleg", kind: "logic", critical: false,
      run: async () => {
        const now = new Date(2026, 10, 26, 10).getTime();
        const userId = "ich";
        const task = { id: "t1", status: "todo", assigned_to: userId, user_id: "andere", ball_assignee_id: null as string | null,
          stafette_resume_on: null as string | null, task_assignees: [{ user_id: userId }] };
        const item = { id: "c1", status: "in_klaerung", ball_owner: "office", owner_user_id: userId,
          next_action_label: null as string | null, next_action_due_at: null as string | null,
          next_action_assignee_id: null as string | null };
        const checks = {
          erledigt: taskClosureReason({ ...task, status: "completed" }, { userId, now }) === "erledigt"
            && caseClosureReason({ ...item, status: "erledigt" }, { userId, now }) === "erledigt"
            && noteClosureReason({ id: "n1", is_archived: true, follow_up_date: null }, { userId, now }) === "erledigt",
          uebergeben: taskClosureReason({ ...task, ball_assignee_id: "du" }, { userId, now }) === "uebergeben"
            && caseClosureReason({ ...item, next_action_assignee_id: "du" }, { userId, now }) === "uebergeben",
          zurueckgestellt: taskClosureReason(task, { userId, now, snoozedUntil: "2026-12-02T12:00:00Z" }) === "zurueckgestellt"
            && caseClosureReason({ ...item, ball_owner: "snoozed" }, { userId, now }) === "zurueckgestellt"
            && noteClosureReason({ id: "n1", is_archived: false, follow_up_date: "2026-12-04" }, { userId, now }) === "zurueckgestellt",
          nichtMehrRelevant: taskClosureReason(task, { userId, now }) === "nicht_mehr_relevant"
            && noteClosureReason({ id: "n1", is_archived: false, follow_up_date: null }, { userId, now }) === "nicht_mehr_relevant",
          ohneBeleg: closedReasonFor({ found: false }) === null && closedSubject("decision:d1") === null
            && closedSubject("briefing:b1") === null,
          vorrang: closedReasonFor({ found: true, closed: true, onHold: true, mine: false }) === "erledigt",
        };
        const ok = Object.values(checks).every(Boolean);
        return { ok, message: ok
          ? "Verschwundene Empfehlungen werden als erledigt, übergeben, zurückgestellt oder nicht mehr relevant belegt; ohne Beleg bleibt der Nachweis ohne Zuordnung."
          : "Die Gründe verschwundener Empfehlungen werden nicht wie erwartet belegt.", details: checks };
      },
    },
    {
      id: "impact-order", label: "Gleiche Frist: blockierende Abläufe vor Verpflichtungen gegenüber Dritten vor organisatorischen Korrekturen", kind: "logic", critical: false,
      run: async () => {
        const now = new Date(2026, 10, 26, 10);
        const context = { userId: "ich", tenantId: "office", now, snoozes: {} };
        const sameDue = { dueDate: "2026-11-28", personalAction: true, canSnooze: true };
        const result = buildTodayPriorities({ deadlines: [
          { id: "korrektur", title: "Veranstaltung prüfen", type: "eventPlanning", planningId: "plan", ...sameDue },
          { id: "verpflichtung", title: "Vorgang", type: "case", ...sameDue },
          { id: "blockierend", title: "Schritt", type: "caseAction", ...sameDue },
        ] }, context);
        const leave = buildTodayPriorities({ leaveActions: [{ requestId: "urlaub", employeeId: "anna",
          employeeName: "Anna", typeLabel: "Urlaub", startLabel: "Urlaubsbeginn", range: "28.11.–02.12.",
          startDate: "2026-11-28", kind: "approve", since: "2026-11-20T09:00:00+01:00" }] }, context);
        const checks = {
          order: result.map(entry => entry.id).join(",")
            === "deadline:caseAction:blockierend,deadline:case:verpflichtung,deadline:eventPlanning:korrektur",
          noRankChange: result.every(entry => entry.rank === 4 && entry.group === "additional"),
          impacts: result.map(entry => entry.impact).join(",") === "2,1,0",
          leaveBlocks: leave.length === 1 && leave[0].impact === 2 && leave[0].rank === 4,
        };
        const ok = Object.values(checks).every(Boolean);
        return { ok, message: ok
          ? "Bei gleicher Frist ordnen blockierende Abläufe vor Verpflichtungen gegenüber Dritten vor organisatorischen Korrekturen; der Rang bleibt gleich."
          : "Die Wirkung einer unterlassenen Handlung wird nicht wie erwartet berücksichtigt.", details: checks };
      },
    },
    {
      id: "hold-conflict", label: "Wiedervorlage bleibt respektiert, nahe Endfrist und heute fällige Schrittfrist werden als Konflikt sichtbar", kind: "logic", critical: false,
      run: async () => {
        const now = new Date(2026, 10, 26, 10);
        const context = { userId: "ich", tenantId: "office", now, snoozes: {} };
        const hold = { next_action: "Unterlagen prüfen", stafette_resume_on: "2026-11-27" };
        const task = (id: string, due_date: string | null, fields: Record<string, unknown> = {}) => ({ id, title: id, description: null, priority: "medium",
          status: "todo", due_date, assigned_to: "ich", user_id: "ich", tenant_id: "office",
          created_at: "2026-11-20T09:00:00+01:00", ...hold, ...fields });
        const taskEntry = (due_date: string) => buildTodayPriorities({ tasks: [task("aufgabe", due_date)] }, context);
        const caseHold = (due_at: string) => buildTodayPriorities({ caseItems: [{ id: "vorgang", subject: "Vorgang",
          status: "in_klaerung", ball_owner: "office", owner_user_id: "ich", next_action_assignee_id: "ich",
          next_action_label: "Nachhalten", next_action_due_at: "2026-12-10T12:00:00+01:00", due_at, priority: "medium" }] }, context);
        const far = taskEntry("2026-12-20");
        const todayTask = taskEntry("2026-11-26");
        const soonTask = taskEntry("2026-11-28");
        const todayCase = caseHold("2026-11-26");
        const farCase = caseHold("2026-12-20");
        // Auch eine heute fällige Schrittfrist und eine verknüpfte Aufgabe dürfen nicht verdeckt werden.
        const stepConflict = buildTodayPriorities({ tasks: [task("schritt", null, { next_action_due: "2026-11-26" })] },
          { ...context, snoozes: { schritt: "2026-12-03T09:00:00+01:00" } });
        const stepTomorrow = buildTodayPriorities({ tasks: [task("morgen", null,
          { next_action_due: "2026-11-27", stafette_resume_on: "2026-11-27" })] }, context);
        const snoozedCase = buildTodayPriorities({ caseItems: [{ id: "ruhend", subject: "Ruhend",
          status: "in_klaerung", ball_owner: "snoozed", owner_user_id: "ich", next_action_assignee_id: "ich",
          next_action_label: "Nachhalten", next_action_due_at: "2026-11-26T12:00:00+01:00", priority: "medium" }] }, context);
        const linkedCase = buildTodayPriorities({
          caseItems: [{ id: "mit-aufgabe", subject: "Mit Aufgabe", status: "in_klaerung", ball_owner: "office",
            owner_user_id: "ich", next_action_assignee_id: "ich", next_action_label: "Nachhalten",
            next_action_due_at: "2026-12-10T12:00:00+01:00", due_at: "2026-11-26", priority: "medium" }],
          tasks: [{ id: "aufgabe-zum-vorgang", title: "Aufgabe zum Vorgang", description: null, priority: "medium",
            status: "todo", due_date: null, assigned_to: "ich", user_id: "ich", tenant_id: "office",
            created_at: "2026-11-20T09:00:00+01:00", source_type: "case_step", source_id: "mit-aufgabe",
            next_action: "Nachhalten", ball_assignee_id: "ich" }],
        }, context);
        const checks = {
          holdRespected: far.length === 0 && farCase.length === 0,
          dueTaskConflict: todayTask.length === 1 && todayTask[0].type === "Konflikt" && todayTask[0].rank === 0
            && todayTask[0].reason === "Wiedervorlage 27.11. · Endfrist heute",
          imminentTaskConflict: soonTask.length === 1 && soonTask[0].rank === 4 && soonTask[0].type === "Konflikt"
            && soonTask[0].timeCritical === true,
          dueCaseConflict: todayCase.length === 1 && todayCase[0].id === "case:vorgang"
            && todayCase[0].type === "Konflikt" && todayCase[0].rank === 0
            && todayCase[0].reason === "Wiedervorlage 10.12. · Endfrist heute",
          noInventedHold: todayTask[0].due?.day === "2026-11-26" && !todayTask[0].personalStep,
          stepDeadlineConflict: stepConflict.length === 1 && stepConflict[0].type === "Konflikt"
            && stepConflict[0].rank === 0 && stepConflict[0].reason === "Wiedervorlage 03.12. · Schrittfrist heute",
          tomorrowStepIsTheHold: stepTomorrow.length === 0,
          snoozedCaseConflict: snoozedCase.length === 1 && snoozedCase[0].id === "case:ruhend"
            && snoozedCase[0].type === "Konflikt" && snoozedCase[0].rank === 0
            && snoozedCase[0].reason === "Ruhend 26.11. · Schrittfrist heute, 12:00 Uhr",
          linkedTaskKeepsDeadline: linkedCase.length === 1 && linkedCase[0].id === "task:aufgabe-zum-vorgang"
            && linkedCase[0].type === "Konflikt" && linkedCase[0].rank === 0
            && linkedCase[0].reason.includes("Endfrist heute"),
        };
        const ok = Object.values(checks).every(Boolean);
        return { ok, message: ok
          ? "Wiedervorlagen bleiben respektiert; eine nahe oder überschrittene Endfrist und eine heute fällige Schrittfrist erscheinen als Konflikt im normalen Fristband – auch dann, wenn eine verknüpfte Aufgabe den Vorgang vertritt –, ohne neue Frist."
          : "Der Konflikt zwischen Wiedervorlage und Endfrist wird nicht wie erwartet behandelt.", details: checks };
      },
    },
    {
      id: "priority-levels", label: "Prioritätsstufen sind benannt, eindeutig und tragen dieselbe Begründung wie ihre Einordnung", kind: "logic", critical: false,
      run: async () => {
        const now = new Date(2026, 10, 26, 10);
        const context = { userId: "ich", tenantId: "office", now, snoozes: {} };
        const task = (id: string, fields: Record<string, unknown> = {}) => ({ id, title: id, description: null,
          priority: "medium", status: "todo", due_date: null, assigned_to: "ich", user_id: "ich",
          tenant_id: "office", created_at: "2026-11-20T09:00:00+01:00", ...fields });
        const [urgent] = buildTodayPriorities({ tasks: [task("dringend", { priority: "urgent" })] }, context);
        const [important] = buildTodayPriorities({ tasks: [task("wichtig", { priority: "high" })] }, context);
        const [plain] = buildTodayPriorities({ tasks: [task("normal")] }, context);
        const [dueToday] = buildTodayPriorities({ tasks: [task("heute", { due_date: "2026-11-26" })] }, context);
        const levels = Object.entries(PRIORITY_LEVELS);
        const ranks = levels.map(([, level]) => level.rank);
        const checks = {
          uniqueRanks: new Set(ranks).size === ranks.length,
          bandsStayBands: levels.every(([, level]) =>
            (level.rank <= 2) === (level.group === "today") && (level.rank >= 3) === (level.group === "additional")),
          urgentTaskDecision: urgent.level === "dringend" && urgent.rank === PRIORITY_LEVELS.dringend.rank
            && urgent.reason === "Dringend · ohne Frist" && urgent.group === "today",
          importantTaskDecision: important.level === "bald-faellig"
            && important.rank === PRIORITY_LEVELS["bald-faellig"].rank && important.reason === "Hohe Priorität",
          plainTaskDecision: plain.level === "ohne-frist" && plain.reason === "Dir zugewiesen"
            && plain.group === "additional",
          deadlineTaskDecision: dueToday.level === "heute-faellig" && dueToday.rank === 0
            && dueToday.reason === "Endfrist heute",
          reasonsNameNoRank: [urgent, important, plain, dueToday].every(entry => !/Rang\s*\d/.test(entry.reason)),
        };
        const ok = Object.values(checks).every(Boolean);
        return { ok, message: ok
          ? "Jede Empfehlung trägt eine benannte Stufe; Rang und Gruppe folgen aus ihr, und Begründung und Stufe stammen aus derselben Entscheidung."
          : "Prioritätsstufe, Rang oder Begründung werden nicht aus derselben Entscheidung abgeleitet.", details: checks };
      },
    },
    {
      id: "waiting-parties", label: "Andere Personen und Folgeschritte: wartende persönliche Handlungen stehen mindestens bei Rang 5", kind: "logic", critical: false,
      run: async () => {
        const now = new Date(2026, 10, 26, 10);
        const context = { userId: "ich", tenantId: "office", now, snoozes: {} };
        const vote = { id: "vote", title: "Position abstimmen", status: "open", created_by: "kollegin",
          isCreator: false, isParticipant: true, hasResponded: false, response_deadline: null as string | null };
        const plain = buildTodayPriorities({ decisions: [vote] }, context);
        const important = buildTodayPriorities({ decisions: [{ ...vote, priority: 1 }] }, context);
        const handed = buildTodayPriorities({ tasks: [{ id: "uebergeben", title: "Übergeben", description: null,
          priority: "medium", status: "todo", due_date: null, assigned_to: "ich", user_id: "kollegin",
          tenant_id: "office", created_at: "2026-11-20T09:00:00+01:00", ball_owner: "deputy",
          ball_handed_by: "kollegin", ball_assignee_id: "ich" }] }, context);
        const planning = buildTodayPriorities({ planningSteps: [
          { id: "vorbereiten", planningId: "plan", planningTitle: "Bürgerdialog", title: "Vorbereiten",
            eventDate: "2026-12-10T18:00:00+01:00", othersWaiting: true },
          { id: "allein", planningId: "plan", planningTitle: "Bürgerdialog", title: "Allein",
            eventDate: "2026-12-10T18:00:00+01:00", othersWaiting: false },
        ] }, context);
        const planningById = new Map(planning.map(entry => [entry.id, entry]));
        const checks = {
          voteLifted: plain.length === 1 && plain[0].rank === 5 && plain[0].group === "additional"
            && plain[0].reason === "Andere warten auf deine Antwort" && !plain[0].due,
          priorityStaysAbove: important.length === 1 && important[0].rank === 4,
          handoverKeepsItsRank: handed.length === 1 && handed[0].rank === 4,
          planningWaitingLifted: planningById.get("planning:vorbereiten")?.rank === 5
            && planningById.get("planning:vorbereiten")?.group === "additional",
          planningWithoutWaitingStays: planningById.get("planning:allein")?.rank === 7,
        };
        const ok = Object.values(checks).every(Boolean);
        return { ok, message: ok
          ? "Ausstehende Stimmen, Übergaben und Checklistenpunkte mit wartenden Unteraufgaben anderer stehen mindestens bei Rang 5; bessere Einordnungen bleiben erhalten, Fristen entstehen nicht."
          : "Wartende persönliche Handlungen werden nicht angemessen gehoben.", details: checks };
      },
    },
    {
      id: "clarification-visibility", label: "Zuständigkeitslücken: nur die Büroleitung sieht die Klärung, je Sachverhalt einmal", kind: "logic", critical: false,
      run: async () => {
        const now = new Date(2026, 10, 26, 10);
        const context = { userId: "ich", tenantId: "office", now, snoozes: {} };
        const sources = {
          clarificationTasks: [{ id: "offen", title: "Ohne Zuständigkeit", created_at: "2026-11-20T09:00:00+01:00" }],
          clarificationCases: [{ id: "fall", subject: "Bürgeranfrage", status: "in_klaerung", created_at: "2026-11-21T09:00:00+01:00" }],
        };
        const clarifier = buildTodayPriorities(sources, { ...context, canClarifyResponsibilities: true });
        const employee = buildTodayPriorities(sources, context);
        const covered = buildTodayPriorities({ ...sources, deadlines: [
          { id: "fall", title: "Frist", type: "case", dueDate: "2026-11-26", personalAction: true, canSnooze: true },
        ] }, { ...context, canClarifyResponsibilities: true });
        const checks = {
          onlyClarifierSees: clarifier.length === 2 && clarifier.every(entry => entry.type === "Klärung" && entry.rank === 5),
          employeeSeesNothing: employee.length === 0,
          reasonNamesGap: clarifier[0]?.reason === "Zuständigkeit fehlt · Aufgabe zuweisen"
            && clarifier[1]?.reason === "Zuständigkeit fehlt · Vorgang zuweisen",
          singleEntryPerCase: covered.filter(entry => entry.source === "fall").length === 1
            && covered.some(entry => entry.id === "deadline:case:fall"),
          noInventedDeadline: clarifier.every(entry => !entry.due),
        };
        const ok = Object.values(checks).every(Boolean);
        return { ok, message: ok
          ? "Aufgaben und Vorgänge ohne Zuständigkeit erscheinen als Klärung nur bei der Büroleitung, je Sachverhalt ein Eintrag und ohne erfundene Frist."
          : "Zuständigkeitslücken werden nicht rollenbegrenzt sichtbar.", details: checks };
      },
    },
    {
      id: "leave-actions", label: "Personal & Urlaub: Freigaben, Rückfragen und fehlende Angaben nur für administrierte Personen", kind: "logic", critical: false,
      run: async () => {
        const now = new Date(2026, 10, 26, 10);
        const context = { userId: "admin", tenantId: "office", now, snoozes: {} };
        const employees = [
          { userId: "anna", name: "Anna Muster" },
          { userId: "ben", name: "Ben Beispiel" },
        ];
        const base = { start_date: "2026-12-12", end_date: "2026-12-16", type: "vacation", status: "pending",
          deputy_user_id: "vertretung", start_time: null, end_time: null, created_at: "2026-11-20T09:00:00+01:00" };
        const requests = [
          { ...base, id: "freigabe", user_id: "anna" },
          { ...base, id: "rueckfrage", user_id: "ben", deputy_user_id: null },
          { ...base, id: "zeiten", user_id: "anna", type: "medical", start_date: "2026-11-26", end_date: "2026-11-26" },
          { ...base, id: "storno", user_id: "anna", status: "cancel_requested" },
          { ...base, id: "fremd", user_id: "extern" },
          { ...base, id: "erledigt", user_id: "anna", status: "approved" },
        ];
        const actions = pendingLeaveActions(requests, employees, "admin");
        // employee_settings und leave_requests tragen keine Tenant-ID: verwaltete Personen
        // müssen zusätzlich aktive Mitglieder des aktuellen Tenants sein.
        const tenantManaged = managedEmployeeIds([{ user_id: "anna" }, { user_id: "ben" }, { user_id: "extern" }],
          new Set(["anna", "ben"]), "admin");
        const entries = buildTodayPriorities({ leaveActions: actions }, context);
        const byId = new Map(entries.map(entry => [entry.id, entry]));
        const checks = {
          scopedToManaged: actions.length === 4 && actions.every(action => action.employeeId !== "extern"),
          oneEntryPerRequest: entries.length === 4,
          approvalNamed: byId.get("leave:freigabe")?.type === "Freigabe"
            && byId.get("leave:freigabe")?.reason === "Freigabe · Urlaubsbeginn 12.12.",
          questionForMissingDeputy: byId.get("leave:rueckfrage")?.type === "Rückfrage"
            && byId.get("leave:rueckfrage")?.reason === "Rückfrage · Vertretung fehlt · Urlaub 12.12.–16.12.",
          missingDetailsOnDay: byId.get("leave:zeiten")?.type === "Fehlende Angaben"
            && byId.get("leave:zeiten")?.rank === 0,
          cancellationSeparate: byId.get("leave:storno")?.reason === "Stornierung prüfen · Urlaub 12.12.–16.12.",
          ownRequestsIgnored: pendingLeaveActions([{ ...base, id: "eigen", user_id: "admin" }], employees, "admin").length === 0,
          approvalTarget: entries.length > 0 && entries.every(entry =>
            entry.target.kind === "link" && entry.target.href === LEAVE_APPROVAL_HREF)
            && LEAVE_APPROVAL_HREF === "/employee?tab=overview",
          approvalRoleOnly: canApproveLeaveRequests("abgeordneter")
            && !canApproveLeaveRequests("bueroleitung") && !canApproveLeaveRequests("mitarbeiter"),
          scopedToTenantMembers: tenantManaged.join() === "anna,ben"
            && pendingLeaveActions(requests, tenantManaged.map(id => ({ userId: id, name: id })), "admin")
              .every(action => action.employeeId !== "extern"),
        };
        const ok = Object.values(checks).every(Boolean);
        return { ok, message: ok
          ? "Offene Anträge administrierter Personen erscheinen je Antrag einmal als Freigabe, Stornierung, Rückfrage oder fehlende Angabe; fremde und eigene Anträge nicht."
          : "Urlaubsbezogene Handlungen werden nicht berechtigungsbegrenzt abgebildet.", details: checks };
      },
    },
    {
      id: "vacation-day-counting", label: "Urlaubskonto, Statistik und Resturlaub nutzen dieselbe Tageszählung", kind: "logic", critical: false,
      run: async () => {
        const options = {
          workdays: vacationScenario.workdays,
          holidayDates: new Set(vacationScenario.holidays),
        };
        const leaves = vacationScenario.leaves;
        const balance = calculateVacationBalance({
          annualVacationDays: vacationScenario.annualVacationDays,
          carryOverDays: vacationScenario.carryOverDays,
          employmentStartDate: vacationScenario.employmentStartDate,
          vacationLeaves: leaves,
          currentYear: vacationScenario.year,
          workdays: vacationScenario.workdays,
          holidayDates: options.holidayDates,
          today: new Date(2026, 11, 1),
        });
        const perLeave = Object.fromEntries(leaves.map(leave =>
          [leave.id, countLeaveDays(leave.start_date, leave.end_date, options)]));
        const expected = vacationScenario.expected;
        const checks = {
          // Arbeitsplan (Mo/Mi/Fr) und Feiertag am 25.12. zählen mit.
          perLeaveMatches: leaves.every(leave =>
            perLeave[leave.id] === expected.leaveDays[leave.id as keyof typeof expected.leaveDays]),
          holidaySkipped: countLeaveDays("2026-12-25", "2026-12-25", options) === 0
            && countLeaveDays("2026-12-25", "2026-12-25", { workdays: options.workdays }) === 1,
          // Urlaub über den Jahreswechsel gehört in beide Jahre.
          crossYearSpilt: leaveOverlapsYear("2026-12-30", "2027-01-05", 2026)
            && countLeaveDaysInYear("2026-12-30", "2027-01-05", 2026, options)
              === countLeaveDaysInYear("2026-12-30", "2027-01-05", 2027, options),
          // Stornobehaftet zählt bis zur Entscheidung, storniert und offen nicht.
          statusRule: countsAsTaken("approved") && countsAsTaken("cancel_requested")
            && !countsAsTaken("cancelled") && !countsAsTaken("pending"),
          noDoubleCounting: takenVacationDays([
            { start_date: "2026-12-21", end_date: "2026-12-31", status: "approved" },
            { start_date: "2026-12-28", end_date: "2026-12-30", status: "cancel_requested" },
          ], 2026, options) === perLeave.weihnachten,
          accountMatchesStatistics: balance.taken === expected.statisticsUsedVacationDays2026
            && balance.taken === expected.countedDays2026,
          carriedRemainderMatchesAccount: balance.remaining === expected.remaining2026
            && balance.remaining === expected.carryOverTo2027,
        };
        const ok = Object.values(checks).every(Boolean);
        return { ok, message: ok
          ? "Urlaubstage zählen nach Arbeitsplan und Feiertagen, überlappen nicht doppelt, verteilen sich über den Jahreswechsel und ergeben in Konto, Statistik und Übertrag dieselbe Zahl."
          : "Die Tageszählung von Konto, Statistik und Resturlaub weicht ab.", details: checks };
      },
    },
    {
      id: "leave-decisions", label: "Urlaubsentscheidung: zulässige Übergänge und feste Benachrichtigungsadressaten", kind: "logic", critical: false,
      run: async () => {
        const contract = LEAVE_NOTIFICATION_CONTRACT;
        const checks = {
          pendingDecidable: allowedLeaveDecisions("pending").join() === "approved,rejected",
          cancellationDecidable: allowedLeaveDecisions("cancel_requested").join() === "cancelled,approved",
          decidedImmutable: allowedLeaveDecisions("approved").length === 0
            && allowedLeaveDecisions("rejected").length === 0
            && allowedLeaveDecisions("cancelled").length === 0,
          cancelApprovalMapping: decisionForCancelApproval(true) === "cancelled"
            && decisionForCancelApproval(false) === "approved",
          tenantScoped: contract.tenantScoped === true,
          requestToLeadership: contract.events.pending.recipients.join() === "admin,tenant-leadership"
            && contract.events.cancellation_requested.recipients.join() === "admin,tenant-leadership",
          decisionToEmployeeAndDeputy: contract.events.approved.recipients.includes("employee")
            && contract.events.approved.recipients.includes("deputy")
            && contract.events.cancelled.recipients.includes("deputy"),
          rejectionToEmployeeOnly: contract.events.rejected.recipients.join() === "employee",
          selfWithdrawalToDeputyOnly: contract.events.self_withdrawn.recipients.join() === "deputy",
        };
        const ok = Object.values(checks).every(Boolean);
        return { ok, message: ok
          ? "Offene Anträge sind genehmigbar/ablehnbar, Stornierungen nur stornierbar oder ablehnbar; Mitarbeiter und Vertretung werden bei Entscheidungen benachrichtigt, ohne admin_id übernimmt die Mandantenleitung."
          : "Übergänge oder Benachrichtigungsadressaten weichen ab.", details: checks };
      },
    },
    {
      id: "leave-carry-over-expiry", label: "Resturlaub: am 31.03. noch gültig, ab 01.04. in Konto, Statistik und Übertrag 0", kind: "logic", critical: false,
      run: async () => {
        const lastValidDay = new Date(2026, 2, 31, 16, 30);
        const firstExpiredDay = new Date(2026, 3, 1, 0, 15);
        const checks = {
          cutoffIsMarch31: carryOverExpiryDate(2026, null).getMonth() === 2
            && carryOverExpiryDate(2026, null).getDate() === 31,
          explicitDateWins: carryOverExpiryDate(2026, "2026-04-30").getMonth() === 3,
          lastDayStillValid: !isCarryOverExpired(5, 2026, { today: lastValidDay })
            && validCarryOverDays(5, 2026, { today: lastValidDay }) === 5,
          dayAfterExpired: isCarryOverExpired(5, 2026, { today: firstExpiredDay })
            && validCarryOverDays(5, 2026, { today: firstExpiredDay }) === 0,
          expiredAmountKept: expiredCarryOverDays(5, 2026, { today: firstExpiredDay }) === 5
            && expiredCarryOverDays(5, 2026, { today: lastValidDay }) === 0,
          noneNeverExpires: !isCarryOverExpired(0, 2026, { today: firstExpiredDay }),
        };
        const ok = Object.values(checks).every(Boolean);
        return { ok, message: ok
          ? "Resturlaub gilt bis einschließlich 31.03. und ist ab 01.04. in Konto, Statistik und Übertrag 0 – die verfallene Zahl bleibt benannt."
          : "Stichtag oder Verfallsbetrag weicht von der gemeinsamen Regel ab.", details: checks };
      },
    },
    {
      id: "leave-day-counting-parity", label: "Monats-Soll und Urlaubskonto zählen für Teilzeit dieselben Arbeitstage", kind: "logic", critical: false,
      run: async () => {
        // Arbeitsplan Mo/Mi/Fr, Feiertag am 25.12. (Freitag).
        const options = { workdays: vacationScenario.workdays, holidayDates: new Set(vacationScenario.holidays) };
        const monthStart = new Date(2026, 11, 1);
        const monthEnd = new Date(2026, 11, 31);
        const targetDays = workingDaysInRange(monthStart, monthEnd, options);
        const wholeMonthLeave = [{ start_date: "2026-12-01", end_date: "2026-12-31", status: "approved" }];
        const checks = {
          partTimeTargetBelowFullTime: targetDays > 0 && targetDays < 23,
          targetMatchesAccount: takenVacationDays(wholeMonthLeave, 2026, options) === targetDays
            && countLeaveDays("2026-12-01", "2026-12-31", options) === targetDays,
          weekendWithoutCredit: absenceDateSet(
            [{ start_date: "2026-12-26", end_date: "2026-12-27", status: "approved" }],
            monthStart, monthEnd, options,
          ).size === 0,
          freeWeekdayWithoutCredit: absenceDateSet(
            [{ start_date: "2026-12-22", end_date: "2026-12-22", status: "approved" }],
            monthStart, monthEnd, options,
          ).size === 0,
          holidayOnWorkdayReduces: countLeaveDays("2026-12-25", "2026-12-25", options) === 0
            && workingDaysInRange(monthStart, monthEnd, { workdays: vacationScenario.workdays, holidayDates: new Set() }) === targetDays + 1,
        };
        const ok = Object.values(checks).every(Boolean);
        return { ok, message: ok
          ? "Monats-Soll, Gutschrift und Konto zählen für Teilzeit nach Arbeitsplan und Feiertagen – ein Urlaub über den ganzen Monat kostet genau die Solltage."
          : "Soll und Konto zählen für Teilzeit unterschiedlich.", details: checks };
      },
    },
    {
      id: "leave-handover", label: "Urlaubsübergabe: Verantwortliche, Fristen und Rückkehr-Fristen sind eindeutig", kind: "logic", critical: false,
      run: async () => {
        const today = new Date("2026-12-01T09:00:00");
        const items = [
          { completed: false, due_on: "2026-11-30" },
          { completed: false, due_on: "2026-12-13" },
          { completed: true, due_on: "2026-11-01" },
        ];
        const deadlines = [
          { status: "todo", dueDate: "2026-12-15" },
          { status: "todo", dueDate: "2026-12-17" },
          { status: "done", dueDate: "2026-12-16" },
          { status: "cancelled", dueDate: "2026-12-16" },
          { status: "todo", dueDate: "2026-12-18" },
          { status: "todo", dueDate: null },
        ];
        const duringAbsence = deadlinesDuringAbsence(deadlines, { start: "2026-12-14", end: "2026-12-18" });
        const checks = {
          openCountIgnoresCompleted: handoverOpenCount(items) === 2,
          overdueOnlyBeforeDue: isHandoverOverdue(items[0], today) && !isHandoverOverdue(items[1], today),
          completedNeverOverdue: !isHandoverOverdue(items[2], today),
          // Zeitraum [start, end] ist einschließlich beider Tage (leaveHandover.test.ts).
          absenceWindowInclusive: duringAbsence.length === 3,
          finishedDeadlinesExcluded: duringAbsence.every((d) => d.status === "todo"),
          noDeadlineNoMiss: deadlinesDuringAbsence(deadlines, { start: "2026-12-14", end: "2026-12-18" })
            .every((d) => d.dueDate !== null),
        };
        const ok = Object.values(checks).every(Boolean);
        return { ok, message: ok
          ? "Offene Übergaben zählen ohne erledigte Punkte, überfällig ist nur vor der Frist, und als verpasst gelten ausschließlich offene Fristen im Abwesenheitszeitraum."
          : "Übergabe- oder Rückkehr-Fristen weichen von der Regel ab.", details: checks };
      },
    },
    {
      id: "time-issues", label: "Arbeitszeiten: nur tatsächliche Klärungsfälle, fehlende Tage gesammelt statt täglich", kind: "logic", critical: false,
      run: async () => {
        const now = new Date(2026, 10, 26, 10);
        const context = { userId: "ich", tenantId: "office", now, snoozes: {} };
        const entry = (fields: Record<string, unknown> = {}) => ({ id: "e", work_date: "2026-11-25", minutes: 0,
          started_at: null, ended_at: null, pause_minutes: 0, ...fields });
        const issues = timeTrackingIssues([
          entry({ id: "offen", started_at: "2026-11-25T08:00+01:00" }),
          entry({ id: "pause", work_date: "2026-11-24", started_at: "2026-11-24T08:00+01:00",
            ended_at: "2026-11-24T15:00+01:00", minutes: 420 }),
        ], { today: now });
        const entries = buildTodayPriorities({ timeIssues: issues }, context);
        const todayIssue = timeTrackingIssues([entry({ work_date: "2026-11-26", started_at: "2026-11-26T08:00+01:00" })], { today: now });
        const checks = {
          openRecognized: issues.some(issue => issue.kind === "open" && issue.date === "2026-11-25"),
          pauseRecognized: issues.some(issue => issue.kind === "pause" && issue.missingPauseMinutes === 30),
          todayIgnored: todayIssue.every(issue => issue.date !== "2026-11-26"),
          singleGapEntry: issues.filter(issue => issue.kind === "gap").length === 1
            && (issues.find(issue => issue.kind === "gap")?.missingDays ?? 0) >= 3,
          notPerDay: entries.filter(entryItem => entryItem.id.startsWith("time:")).length === 2,
          noFakeDeadline: entries.every(entryItem => !entryItem.due),
        };
        const ok = Object.values(checks).every(Boolean);
        return { ok, message: ok
          ? "Offene Einträge und fehlende Pausen erscheinen je Tag einmal, fehlende Tage nur als ein Sammelhinweis; heute laufende Einträge erzeugen nichts."
          : "Arbeitszeit-Klärungsfälle werden nicht wie erwartet abgebildet.", details: checks };
      },
    },
    {
      id: "question-actions", label: "Rückfragen: nur unbeantwortete Fragen an mich, Erwähnungen ohne Frage zählen nicht", kind: "logic", critical: false,
      run: async () => {
        const now = new Date(2026, 10, 26, 10);
        const context = { userId: "me", tenantId: "office", now, snoozes: {} };
        const asker = { id: "p", user_id: "anna", profile: { display_name: "Anna Muster", badge_color: null, avatar_url: null },
          responses: [{ id: "r", response_type: "question", comment: "Welche Frist gilt?", creator_response: null,
            created_at: "2026-11-25T09:00:00+01:00" }] };
        const decision = { id: "d1", title: "Position abstimmen", status: "open", created_by: "me",
          isCreator: true, isParticipant: false, hasResponded: false, response_deadline: null, participants: [asker] };
        const answered = { ...decision, participants: [{ ...asker,
          responses: [{ ...asker.responses[0], creator_response: "Bis Freitag." }] }] };
        const comments: DecisionCommentLike[] = [
          { id: "c1", decisionId: "d1", userId: "anna", authorName: "Anna Muster",
            content: "@Ich bitte um die Zahlen?", createdAt: "2026-11-25T10:00:00+01:00" },
          { id: "c2", decisionId: "d1", userId: "anna", authorName: "Anna Muster",
            content: "@Ich zur Kenntnis", createdAt: "2026-11-25T11:00:00+01:00" },
        ];
        const mentions = mentionQuestions([decision], comments, "Ich", "me");
        const grouped = groupDecisionQuestions([...participantQuestions([decision], "me"), ...mentions]);
        const entries = buildTodayPriorities({ decisions: [decision], questionMentions: mentions }, context);
        const answeredEntries = buildTodayPriorities({ decisions: [answered] }, context);
        // Erwähnungen werden in allen sichtbaren, nicht archivierten Entscheidungen
        // gescannt – auch wenn ich selbst schon geantwortet habe.
        const answeredVisible = { ...decision, isCreator: false, hasResponded: true, status: "closed" };
        const answeredMentions = mentionQuestions([answeredVisible], [...comments,
          { id: "c3", decisionId: "d1", userId: "anna", authorName: "Anna Muster",
            content: "@Ich welche Unterlagen?", createdAt: "2026-11-25T12:00:00+01:00" }], "Ich", "me");
        const answeredMentionEntries = buildTodayPriorities({ questionMentions: answeredMentions }, context);
        const checks = {
          oneEntryPerDecision: grouped.length === 1 && grouped[0]?.questions.length === 2
            && entries.filter(entry => entry.type === "Rückfrage").length === 1,
          questionNamed: entries.some(entry => entry.id === "decision:d1"
            && entry.reason === "2 Rückfragen beantworten · Anna Muster"),
          mentionWithoutQuestionIgnored: mentionQuestions([decision], [comments[1]!], "Ich", "me").length === 0,
          answeredIgnored: answeredEntries.every(entry => entry.type !== "Rückfrage"),
          noUnreadNoise: mentionQuestions([decision], [{ ...comments[0]!, content: "@Ich danke" }], "Ich", "me").length === 0,
          answeredDecisionMention: answeredMentions.length === 2
            && answeredMentionEntries.filter(entryItem => entryItem.type === "Rückfrage").length === 1
            && answeredMentionEntries[0]?.reason === "2 Rückfragen beantworten · Anna Muster",
          archivedMentionIgnored: mentionQuestions([{ ...answeredVisible, status: "archived" }], comments, "Ich", "me").length === 0,
        };
        const ok = Object.values(checks).every(Boolean);
        return { ok, message: ok
          ? "Unbeantwortete Rückfragen und Erwähnungen mit Frage erscheinen je Entscheidung einmal – auch in bereits beantworteten Entscheidungen; Erwähnungen ohne Frage, archivierte Entscheidungen und ungelesene Meldungen nicht."
          : "Rückfragen werden nicht auf tatsächlichen, offenen Handlungsbedarf begrenzt.", details: checks };
      },
    },
    {
      id: "today-target-reachability", label: "Heute zuerst: jedes Ziel ist mit der empfangenden Rolle erreichbar", kind: "logic", critical: false,
      run: async () => {
        const roles = ["abgeordneter", "bueroleitung", "mitarbeiter", "praktikant"] as const;
        // Alle Zielarten der zentralen Registry, wie sie „Heute zuerst“ baut.
        const hrefs = [
          buildCaseItemHref("case-1"),
          buildSearchHref("contact", { id: "p-1" }),
          buildSearchHref("appointment", { id: "a-1", start_time: "2026-12-01T10:00:00+01:00" }),
          buildSearchHref("task", { id: "task-1" }),
          buildSearchHref("quickNote", { id: "note-1" }),
          buildSearchHref("archivedTask", { id: "task-2" }),
          buildSearchHref("document", { id: "doc-1" }),
          buildSearchHref("letter", { id: "letter-1" }),
          buildSearchHref("protocol", { id: "meeting-1" }),
          buildSearchHref("caseFile", { id: "casefile-1" }),
          buildSearchHref("decision", { id: "decision-1" }),
          buildSearchHref("archivedDecision", { id: "decision-2" }),
          buildSearchHref("planning", { id: "planning-1" }),
        ];
        const entries = [
          { id: "leave:1", target: { kind: "link" as const, href: LEAVE_APPROVAL_HREF } },
          { id: "task:1", target: { kind: "link" as const, href: buildSearchHref("task", { id: "task-1" }) } },
          { id: "decision:1", target: { kind: "link" as const, href: buildSearchHref("decision", { id: "decision-1" }) } },
          { id: "jour-fixe-prep:1", target: { kind: "link" as const, href: "/meetings" } },
        ];
        const unreachableForOffice = unreachableTargets(entries, "bueroleitung");
        const checks = {
          everyBuilderReachable: hrefs.every(href => roles.every(role => canReachTarget(href, role))),
          approverOnly: unreachableTargets(entries, "abgeordneter").length === 0
            && unreachableForOffice.length === 1 && unreachableForOffice[0]?.id === "leave:1",
          timeEmployeeOnly: canReachTarget("/time", "mitarbeiter")
            && canReachTarget("/time", "bueroleitung")
            && canReachTarget("/time", "praktikant")
            && !canReachTarget("/time", "abgeordneter"),
          unknownFailsClosed: !canReachTarget("/employees?tab=overview", "abgeordneter")
            && !canReachTarget("/gibt-es-nicht", "abgeordneter"),
        };
        const ok = Object.values(checks).every(Boolean);
        return { ok, message: ok
          ? "Jeder Ziel-Link ist für die Rolle erreichbar, die den Eintrag erhält; die Urlaubs-Freigabe nur für Abgeordnete, die Zeiterfassung nur für Mitarbeiterrollen, unbekannte Routen fallen durch."
          : "Mindestens ein Ziel ist für die empfangende Rolle nicht erreichbar oder eine unbekannte Route gilt fälschlich als erreichbar.", details: checks };
      },
    },
    {
      id: "today-source-registry", label: "Heute zuerst: Quellen-Registry trägt Scope, Dedupe und Fehlerlabels", kind: "logic", critical: false,
      run: async () => {
        const allIds = new Set<string>(TODAY_PRIORITY_SOURCE_IDS);
        const employeeOnly = failedSourceLabels(allIds, { office: false, approver: false, responsibility: false, editorial: false });
        const officeView = failedSourceLabels(allIds, { office: true, approver: false, responsibility: false, editorial: false });
        const approverView = failedSourceLabels(allIds, { office: true, approver: true, responsibility: true, editorial: true });
        const leave = TODAY_PRIORITY_SOURCES.find(source => source.id === "leaveActions");
        const receivedOnce = failedSourceLabels(new Set(["tasks", "tasks", "nextJourFixe"]), { office: true, approver: true, responsibility: true, editorial: true });
        const checks = {
          uniqueSources: new Set(TODAY_PRIORITY_SOURCE_IDS).size === TODAY_PRIORITY_SOURCES.length
            && new Set(TODAY_PRIORITY_SOURCES.map(source => source.label)).size === TODAY_PRIORITY_SOURCES.length,
          everySourceDocumented: TODAY_PRIORITY_SOURCES.every(source => /^use[A-Z]/.test(source.loader)
            && ["task", "decision", "source", "none"].includes(source.dedupe)
            && ["link", "inline", "request", "mixed"].includes(source.target)),
          employeeScope: employeeOnly.join("|") === "Aufgaben|Entscheidungen|Rückfragen in Entscheidungen|Terminanfragen|Jour fixe",
          officeScope: officeView.includes("Briefings") && officeView.includes("Jour-fixe-Vorbereitung")
            && !officeView.includes("Personal- und Urlaubsverwaltung") && !officeView.includes("Zuständigkeiten"),
          approverScope: approverView.includes("Personal- und Urlaubsverwaltung")
            && approverView.includes("Zuständigkeiten") && leave?.dedupe === "source" && leave?.target === "link",
          oneLabelPerSource: receivedOnce.join("|") === "Aufgaben|Jour fixe",
        };
        const ok = Object.values(checks).every(Boolean);
        return { ok, message: ok
          ? "Jede Quelle ist genau einmal mit Scope, Dedupe-Schlüssel, Zielart und Fehlerlabel registriert; Fehlerhinweise folgen nur den aktiven Quellen."
          : "Quellen-Registry oder Fehlerlabels weichen von den erwarteten Scope-Regeln ab.", details: checks };
      },
    },
    {
      id: "today-recently-completed", label: "Heute zuerst: verschwundene Empfehlungen nur nach Rückkehr neutral nachweisen", kind: "logic", critical: false,
      run: async () => {
        const item = { id: "task:1", title: "Unterlagen freigeben", type: "Aufgabe", reason: "Heute fällig" };
        const done = (id: string, completedAt = 1_000) => ({ ...item, id, completedAt });
        const marked = nextCompletedEntries({ previous: [item], current: [], existing: [], canInfer: true, now: 5_000 });
        const onError = nextCompletedEntries({ previous: [item], current: [], existing: [], canInfer: false, now: 5_000 });
        const reappeared = nextCompletedEntries({ previous: [item], current: [item], existing: [done("task:1")], canInfer: true, now: 5_000 });
        const capped = nextCompletedEntries({ previous: [1, 2, 3, 4, 5, 6].map(index => ({ ...item, id: `task:${index}` })),
          current: [], existing: [], canInfer: true, now: 5_000 });
        const checks = {
          markedOnce: marked.length === 1 && marked[0]?.title === "Unterlagen freigeben"
            && marked[0]?.reason === "Heute fällig" && marked[0]?.completedAt === 5_000,
          notOnErrors: onError.length === 0 && COMPLETED_TTL_MS === 120_000,
          noInferenceWithoutReturn: nextCompletedEntries({ previous: [item], current: [], existing: [], canInfer: false, now: 5_000 }).length === 0,
          disappearsWhenBack: reappeared.length === 0,
          cappedAtFive: capped.length === 5 && capped[4]?.id === "task:5",
        };
        const ok = Object.values(checks).every(Boolean);
        return { ok, message: ok
          ? "Nur nach einer Rückkehr-Aktualisierung verschwundene Empfehlungen bleiben kurz neutral nachweisbar; Änderungen ohne Rückkehr, Ladefehler, Wiederauftauchen und die Obergrenze werden beachtet."
          : "Der Nachweis „Nicht mehr offen“ verhält sich nicht wie erwartet.", details: checks };
      },
    },
    {
      id: "decision-follow-up", label: "Selbst initiierte Entscheidung: Nachfassen erst nach der üblichen Antwortzeit", kind: "logic", critical: false,
      run: async () => {
        const now = new Date(2026, 10, 26, 10);
        const context = { userId: "ich", tenantId: "office", now, snoozes: {} };
        const base = {
          id: "eigene", title: "Position abstimmen", status: "open", created_by: "ich",
          isCreator: true, isParticipant: false, hasResponded: false, response_deadline: null as string | null,
          created_at: "2026-11-16T09:00:00+01:00", pendingCount: 2,
        };
        const waited = buildTodayPriorities({ decisions: [base] }, context);
        const fresh = buildTodayPriorities({ decisions: [{ ...base, created_at: "2026-11-25T09:00:00+01:00" }] }, context);
        const answered = buildTodayPriorities({ decisions: [{ ...base, pendingCount: 0 }] }, context);
        const overdue = buildTodayPriorities({ decisions: [{ ...base, response_deadline: "2026-11-20T12:00:00+01:00" }] }, context);
        const laterDeadline = buildTodayPriorities({ decisions: [{ ...base, response_deadline: "2026-12-10T12:00:00+01:00" }] }, context);
        const decided = { ...base, pendingCount: 0, outcomeReady: true, decisive: true, hasFollowUpTask: false };
        const result = buildTodayPriorities({ decisions: [decided] }, context);
        const resultHandled = buildTodayPriorities({ decisions: [
          { ...decided, hasFollowUpTask: true },
          { ...decided, id: "mit-aufgabe", task_id: "aufgabe" },
          { ...decided, id: "kenntnisnahme", decisive: false },
          { ...decided, id: "offen", outcomeReady: false },
        ] }, context);
        const checks = {
          waitedWeek: waited.length === 1 && waited[0].id === "decision:eigene" && waited[0].type === "Nachfassen"
            && waited[0].rank === 4 && !waited[0].due && waited[0].reason === "Wartet auf Antworten · seit 10 Tagen offen",
          freshIgnored: fresh.length === 0,
          answeredIgnored: answered.length === 0,
          overdueDeadline: overdue.length === 1 && overdue[0].rank === 0 && overdue[0].due?.day === "2026-11-20",
          futureDeadlineIgnored: laterDeadline.length === 0,
          resultFollowUp: result.length === 1 && result[0].type === "Umsetzung" && result[0].rank === 4
            && !result[0].due && result[0].reason === "Ergebnis liegt vor · Aufgabe aus der Entscheidung erstellen",
          resultHandled: resultHandled.length === 0,
        };
        const ok = Object.values(checks).every(Boolean);
        return { ok, message: ok
          ? "Selbst initiierte Entscheidungen erscheinen erst beim sinnvollen Nachfassen und mit feststehendem Ergebnis als Folgeaufgabe – ohne künstliche Frist."
          : "Nachfassen oder Folgeaufgabe bei eigenen Entscheidungen weicht ab.", details: checks };
      },
    },
    {
      id: "completion-delete-rules", label: "Abschluss-, Lösch- und Anonymisierungsregeln (ohne Datenbank)", kind: "logic", critical: false,
      run: async () => {
        const now = new Date(2026, 10, 28, 10, 0);
        const fails: string[] = [];
        if (caseCompletionPatch(now, "   ")) fails.push("Abschluss ohne Notiz wurde erzeugt");
        if (caseCompletionPatch(null, "erledigt")) fails.push("Abschluss ohne Zeitpunkt wurde erzeugt");
        if (caseCompletionPatch("kein Datum", "erledigt")) fails.push("Abschluss mit ungültigem Datum wurde erzeugt");
        const deadlinePatch = caseDeadlineCompletionPatch(now);
        if (!deadlinePatch || deadlinePatch.status !== "erledigt" || !deadlinePatch.completion_note.trim()
          || Number.isNaN(Date.parse(deadlinePatch.completed_at))) {
          fails.push("Fristenlisten-Abschluss verletzt die Abschlussregel");
        }
        if (!canDeleteCaseItem({ user_id: "ich" }, "ich")) fails.push("Ersteller darf nicht löschen");
        if (canDeleteCaseItem({ user_id: "ich" }, "kollegin")) fails.push("Fremde Person darf löschen");
        if (canDeleteCaseItem({ user_id: "ich" }, null)) fails.push("Ohne Anmeldung darf gelöscht werden");
        const stripped = stripCaseIntakePii({ category: "Kategorie", assignee_ids: ["a"], contact_name: "Name", contact_email: "mail" });
        if (stripped.removed.length !== 2 || "contact_name" in stripped.payload) fails.push("Personenbezug im Intake bleibt stehen");
        if (stripped.payload.category !== "Kategorie") fails.push("Fachfelder im Intake wurden entfernt");
        return fails.length ? { ok: false, message: fails.join(" · ") } : { ok: true, message: "Abschluss-, Lösch- und Anonymisierungsregeln bestanden." };
      },
    },
    {
      id: "create", label: "Vorgang anlegen + Standardwerte (Büro am Zug, kein Schritt)", critical: true,
      run: wrap(async (ctx) => {
        const insert = { subject: tag(ctx.runId, "Vorgang"), summary: `${SELFTEST_MARKER} Selbsttest`, user_id: ctx.userId, tenant_id: ctx.tenantId };
        const data = { id: crypto.randomUUID() };
        const { error } = await supabase.from("case_items").insert({ ...insert, id: data.id });
        if (error) return { ok: false, message: describeError(error) };
        ctx.trackRecord({ table: "case_items", id: data.id });
        ctx.data.caseItemId = data.id;
        const row = await load(data.id);
        if (stepState(row) !== "none" || isOnResubmission(row)) return { ok: false, message: "Neuer Vorgang hat bereits Schritt oder Wiedervorlage." };
        return expectFields("case_items", data.id, { ...insert, status: "neu", ball_owner: "office", pending_for_jour_fixe: false }, "Anlage");
      }),
    },
    {
      id: "interactions", label: "Interaktionen erfassen (Anruf, Mail, Treffen)",
      run: wrap(async (ctx) => {
        for (const t of ["phone", "email", "in_person"] as const) {
          const payload = { case_item_id: ctx.data.caseItemId as string, tenant_id: ctx.tenantId, interaction_type: t, direction: "inbound" as const, interaction_at: new Date().toISOString(), summary: `${SELFTEST_MARKER} ${t}`, visibility: "internal" as const, created_by: ctx.userId };
          const { data, error } = await supabase.from("case_item_interactions").insert(payload).select("id").single();
          if (error || !data) return { ok: false, message: `${t}: ${describeError(error)}` };
          ctx.trackRecord({ table: "case_item_interactions", id: data.id });
        }
        return { ok: true, message: "3 Interaktionen gespeichert." };
      }),
    },
    {
      id: "gdpr-fields", label: "DSGVO-Feldliste zeigt auf vorhandene Spalten", kind: "db", critical: false,
      run: wrap(async () => {
        const caseRead = await supabase.from("case_items").select(CASE_ITEM_PII_FIELDS.join(", ")).limit(1);
        if (caseRead.error) return { ok: false, message: `case_items: ${describeError(caseRead.error)}` };
        const interactionRead = await supabase.from("case_item_interactions").select(CASE_INTERACTION_PII_FIELDS.join(", ")).limit(1);
        if (interactionRead.error) return { ok: false, message: `case_item_interactions: ${describeError(interactionRead.error)}` };
        return { ok: true, message: `${CASE_ITEM_PII_FIELDS.length} Vorgangs- und ${CASE_INTERACTION_PII_FIELDS.length} Interaktionsfelder existieren.` };
      }),
    },
    {
      id: "interaction-mention", label: "Erwähnung in Interaktion → Meldung im Mandanten des Vorgangs",
      run: wrap(async (ctx) => {
        const { data, error } = await supabase.rpc("case_interaction_mention_selftest", { p_tenant: ctx.tenantId });
        if (error) return { ok: false, message: describeError(error) };
        const result = data as { ok: boolean; skipped?: string; delivered?: number; message?: string };
        if (!result?.ok) return { ok: false, message: result?.message ?? "Selbsttest fehlgeschlagen" };
        return { ok: true, skipped: result.skipped, message: result.skipped ?? `${result.delivered ?? 0} Meldung(en) im Mandanten des Vorgangs zugestellt.` };
      }),
    },
    {
      id: "draft-no-resubmission", label: "Am Zug nur vorbereiten → keine Wiedervorlage",
      run: wrap(async (ctx) => {
        // In der UI ist das ein lokaler Entwurf; gespeichert wird erst bei „Schritt festlegen“.
        const row = await load(ctx.data.caseItemId as string);
        const draft = withAutoDeadline(row, { ball_owner: "authority" });
        if (isOnResubmission(row)) return { ok: false, message: "Gespeicherter Stand ist bereits auf Wiedervorlage." };
        if (stepState({ ...row, ...draft }) === "set" && !row.next_action_label) {
          return { ok: true, message: "Entwurf enthält Vorschlag, gespeicherter Vorgang bleibt ohne Wiedervorlage." };
        }
        return { ok: true, message: "Gespeicherter Vorgang bleibt ohne Wiedervorlage." };
      }),
    },
    {
      id: "set-step", label: "Schritt festlegen mit Frist → Wiedervorlage + Verlauf",
      run: wrap(async (ctx) => {
        const { titles } = await applyBallPatch(ctx, { next_action_label: "Rückruf Bürger", next_action_due_at: inDays(7), next_action_assignee_id: ctx.userId });
        const row = await load(ctx.data.caseItemId as string);
        // Schritt und Wiedervorlage landen als ein zusammengefasster Verlaufseintrag (ballChangeEvents).
        const expected = "Neuer Schritt festgelegt + Wiedervorlage";
        const miss = [expected].filter((t) => !titles.includes(t) || !events(row).some((e) => e.title === t));
        if (!isOnResubmission(row)) return { ok: false, message: "Vorgang liegt nicht auf Wiedervorlage." };
        return miss.length ? { ok: false, message: `Verlauf fehlt: ${miss.join(", ")} (vorhanden: ${titles.join(", ") || "keine"})` } : { ok: true, message: "Wiedervorlage aktiv, Verlaufseintrag geschrieben." };
      }),
    },
    {
      id: "office-task", label: "Büroschritt erzeugt genau eine verknüpfte Aufgabe", kind: "workflow",
      run: wrap(async ctx => {
        const result = await supabase.from("tasks").select("id").eq("tenant_id", ctx.tenantId)
          .eq("source_type", "case_step").eq("source_id", ctx.data.caseItemId as string).in("status", ["todo", "in_progress"]);
        if (result.error) return { ok: false, message: describeError(result.error) };
        for (const task of result.data ?? []) ctx.trackRecord({ table: "tasks", id: task.id });
        if (result.data?.length !== 1) return { ok: false, message: `${result.data?.length ?? 0} aktive Büro-Aufgaben statt einer.`, details: { expected: 1, actual: result.data?.length } };
        const row = await load(ctx.data.caseItemId as string);
        return expectFields("tasks", result.data[0].id, { title: row.next_action_label, assigned_to: ctx.userId, due_date: row.next_action_due_at }, "Verknüpfte Aufgabe");
      }),
    },
    {
      id: "reverse-task", label: "Aufgabe erledigen schließt den zugehörigen Vorgangsschritt", kind: "workflow",
      run: wrap(async ctx => {
        const tasks = await supabase.from("tasks").select("id").eq("source_type", "case_step").eq("source_id", ctx.data.caseItemId as string).eq("status", "todo").single();
        if (tasks.error) throw tasks.error;
        const update = await supabase.from("tasks").update({ status: "completed" }).eq("id", tasks.data.id);
        if (update.error) throw update.error;
        const row = await load(ctx.data.caseItemId as string);
        if (row.next_action_label || row.next_action_due_at) return { ok: false, message: "Erledigter Schritt bleibt offen" };
        await applyBallPatch(ctx, { next_action_label: "Antwort nachhalten" });
        return { ok: true, message: "Rückkopplung bestätigt" };
      }),
    },
    {
      id: "ministry", label: "Am Zug: Ministerium (21-Tage-Frist + Verlauf)",
      run: wrap(async (ctx) => {
        await applyBallPatch(ctx, { next_action_due_at: null });
        await applyBallPatch(ctx, { ball_owner: "ministry" });
        const row = await load(ctx.data.caseItemId as string);
        if (row.ball_owner !== "ministry") return { ok: false, message: `ball_owner = ${row.ball_owner}` };
        // Bei festgelegtem Schritt fasst ballChangeEvents Zuständigkeitswechsel und Wiedervorlage zusammen.
        const change = events(row).find((e) => e.title === "Schritt geändert + Wiedervorlage" && !!e.note?.includes("→"));
        if (!change) return { ok: false, message: "Kein Verlaufseintrag zum Wechsel an „Am Zug“.", details: events(row).map((e) => e.title) };
        const days = Math.round((new Date(row.next_action_due_at!).getTime() - new Date(inDays(0)).getTime()) / 86400000);
        return days === MINISTRY_RESPONSE_DAYS ? { ok: true, message: "Ministerium am Zug, Frist 21 Tage, Verlauf geschrieben." } : { ok: false, message: `Frist ${days} Tage` };
      }),
    },
    {
      id: "handover", label: "Übergabe an zweite Person über Freigabe-Funktion", kind: "workflow", critical: false,
      run: wrap(async (ctx) => {
        const peer = await supabase.from("user_tenant_memberships").select("user_id")
          .eq("tenant_id", ctx.tenantId).eq("is_active", true).neq("user_id", ctx.userId).limit(1).maybeSingle();
        if (peer.error) return { ok: false, message: describeError(peer.error) };
        if (!peer.data) return { ok: false, message: "Für die Übergabe fehlt eine zweite aktive Person im Büro." };
        const id = ctx.data.caseItemId as string;
        const { error } = await supabase.rpc("handover_case_items", { p_item_ids: [id], p_to_user_id: peer.data.user_id });
        if (error) return { ok: false, message: describeError(error) };
        const log = await supabase.from("case_item_handover_log").select("id, to_user_id, handed_over_by")
          .eq("case_item_id", id).eq("to_user_id", peer.data.user_id).eq("handed_over_by", ctx.userId);
        if (log.error) return { ok: false, message: describeError(log.error) };
        // Das schreibgeschützte Protokoll wird per CASCADE mit dem Testvorgang entfernt.
        if (log.data?.length !== 1) return { ok: false, message: "Übergabeprotokoll fehlt oder ist doppelt.", details: log.data };
        return expectFields("case_items", id, { next_action_assignee_id: peer.data.user_id }, "Übergabe");
      }),
    },
    {
      id: "decision", label: "Entscheidung anfordern + abstimmen",
      run: wrap(async (ctx) => {
        const d = { title: tag(ctx.runId, "Vorgang-Entscheidung"), description: SELFTEST_MARKER, status: "active", created_by: ctx.userId, tenant_id: ctx.tenantId, case_item_id: ctx.data.caseItemId as string, visible_to_all: false };
        const { data, error } = await supabase.from("task_decisions").insert(d).select("id").single();
        if (error || !data) return { ok: false, message: describeError(error) };
        ctx.trackRecord({ table: "task_decisions", id: data.id });
        const { data: p, error: pe } = await supabase.from("task_decision_participants").insert({ decision_id: data.id, user_id: ctx.userId }).select("id").single();
        if (pe || !p) return { ok: false, message: `Teilnehmer: ${describeError(pe)}` };
        ctx.trackRecord({ table: "task_decision_participants", id: p.id });
        const { data: r, error: re } = await supabase.from("task_decision_responses").insert({ decision_id: data.id, participant_id: p.id, response_type: "yes", comment: SELFTEST_MARKER }).select("id").single();
        if (re || !r) return { ok: false, message: `Stimme: ${describeError(re)}` };
        ctx.trackRecord({ table: "task_decision_responses", id: r.id });
        const caseItemId = ctx.data.caseItemId as string;
        const stored = await supabase.from("task_decisions")
          .select("id,case_item_id,tenant_id").eq("id", data.id).maybeSingle();
        if (stored.error || !stored.data) return { ok: false, message: `Entscheidung lesen: ${describeError(stored.error)}` };
        const linked = await supabase.from("task_decisions")
          .select("id").eq("case_item_id", caseItemId).eq("tenant_id", ctx.tenantId);
        if (linked.error) return { ok: false, message: `Entscheidungen am Vorgang lesen: ${describeError(linked.error)}` };
        const linkedIds = (linked.data ?? []).map(row => row.id);
        const votes = await supabase.from("task_decision_responses")
          .select("id").eq("decision_id", data.id).eq("response_type", "yes");
        if (votes.error) return { ok: false, message: `Stimme lesen: ${describeError(votes.error)}` };
        const checks = {
          decisionPointsToCaseItem: stored.data.case_item_id === caseItemId && stored.data.tenant_id === ctx.tenantId,
          listedExactlyOnce: linkedIds.length === 1 && linkedIds[0] === data.id,
          votePersisted: (votes.data ?? []).length === 1,
        };
        const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        return {
          ok: failed.length === 0,
          message: failed.length === 0
            ? "Die Entscheidung zeigt auf den Vorgang, wird dort als einzige gefunden und die Ja-Stimme ist gespeichert."
            : `Verknüpfung unvollständig: ${failed.join(", ")}`,
          details: { ...checks, linkedIds },
        };
      }),
    },
    {
      id: "dayslip", label: "Auf Tageszettel → Link übersteht erneutes Laden",
      run: wrap(async (ctx) => {
        const dayKey = testDay(ctx.runId, 2);
        const day = appendEntries({ html: "", plainText: "" }, [{ id: crypto.randomUUID(), text: "Rückruf Bürger", source: { type: "case", id: ctx.data.caseItemId as string } }]);
        const { data, error } = await supabase.from("day_slips").insert({ user_id: ctx.userId, tenant_id: ctx.tenantId, day_key: dayKey, data: asJson(day) }).select("id").single();
        if (error || !data) return { ok: false, message: describeError(error) };
        ctx.trackRecord({ table: "day_slips", id: data.id });
        const { data: back } = await supabase.from("day_slips").select("data").eq("id", data.id).single();
        const store = normalizeStore({ [dayKey]: back?.data });
        const links = Object.values(store[dayKey]?.sources ?? {});
        return links.some((s) => s.type === "case" && s.id === ctx.data.caseItemId)
          ? { ok: true, message: "Link zum Vorgang nach Neuladen vorhanden." }
          : { ok: false, message: "Link nach Neuladen verloren." };
      }),
    },
    {
      id: "jour-fixe", label: "Auf Jour fixe setzen",
      run: wrap(async (ctx) => {
        const id = ctx.data.caseItemId as string;
        const { error } = await supabase.from("case_items").update({ pending_for_jour_fixe: true }).eq("id", id);
        if (error) return { ok: false, message: describeError(error) };
        return expectFields("case_items", id, { pending_for_jour_fixe: true }, "Jour fixe");
      }),
    },
    {
      id: "onsite", label: "Ortstermin anfragen (Eingang per: Vorgang)",
      run: wrap(async (ctx) => {
        const payload = { title: tag(ctx.runId, "Ortstermin"), tenant_id: ctx.tenantId, requested_date: inDays(10).slice(0, 10), channel: "case", notes: SELFTEST_MARKER };
        const { data, error } = await supabase.from("appointment_requests").insert(payload).select("id").single();
        if (error || !data) return { ok: false, message: describeError(error) };
        ctx.trackRecord({ table: "appointment_requests", id: data.id });
        return expectFields("appointment_requests", data.id, { channel: "case", status: "open" }, "Ortstermin");
      }),
    },
    {
      id: "step-done", label: "Schritt erledigt → Schritt leer, „Schritt festlegen“ erscheint wieder",
      run: wrap(async (ctx) => {
        const id = ctx.data.caseItemId as string;
        const prev = await load(id);
        const { error } = await supabase.from("case_items").update({ next_action_label: null, next_action_due_at: null }).eq("id", id);
        if (error) return { ok: false, message: describeError(error) };
        const { error: eventError } = await supabase.from("case_item_timeline").insert(
          toCaseTimelineInsert(
            { caseItemId: id, tenantId: ctx.tenantId, createdBy: ctx.userId },
            { type: "system", title: "Schritt erledigt", note: prev.next_action_label },
          ),
        );
        if (eventError) return { ok: false, message: describeError(eventError) };
        const row = await load(id);
        if (stepState(row) !== "none" || isOnResubmission(row)) return { ok: false, message: "Schritt nicht geleert oder noch auf Wiedervorlage." };
        return events(row).some((e) => e.title === "Schritt erledigt")
          ? { ok: true, message: "Schritt erledigt und im gespiegelten Verlauf." }
          : { ok: false, message: "Verlaufseintrag fehlt im Anzeige-Cache." };
      }),
    },
    {
      id: "timeline-append-only", label: "Verlauf ist append-only: Ändern und Löschen werden abgewiesen", kind: "workflow",
      run: wrap(async (ctx) => {
        const id = ctx.data.caseItemId as string;
        const { data, error } = await supabase.from("case_item_timeline")
          .insert(toCaseTimelineInsert(
            { caseItemId: id, tenantId: ctx.tenantId, createdBy: ctx.userId },
            { type: "system", title: "Selbsttest Verlaufssperre" },
          ))
          .select("id").single();
        if (error || !data) return { ok: false, message: describeError(error) };

        const { error: updateError } = await supabase.from("case_item_timeline").update({ title: "geändert" }).eq("id", data.id);
        if (!updateError) return { ok: false, message: "Ein Verlaufseintrag ließ sich ändern — Append-only fehlt!" };
        const { error: deleteError } = await supabase.from("case_item_timeline").delete().eq("id", data.id);
        if (!deleteError) return { ok: false, message: "Ein Verlaufseintrag ließ sich löschen — Append-only fehlt!" };
        if (updateError.code !== "42501" || deleteError.code !== "42501") {
          return { ok: false, message: `Unerwarteter Fehler statt Sperre: ${describeError(updateError)} / ${describeError(deleteError)}` };
        }

        const row = await load(id);
        return events(row).some((e) => e.title === "Selbsttest Verlaufssperre")
          ? { ok: true, message: "Ändern und Löschen verweigert; neuer Eintrag erscheint im Verlauf." }
          : { ok: false, message: "Neuer Eintrag fehlt im gespiegelten Verlauf." };
      }),
    },
    {
      id: "access-rules", label: "Vertraulichkeit: strenge Stufe bleibt außen vor, Teilnehmerrolle steuert Schreiben", kind: "workflow",
      run: wrap(async (ctx) => {
        const { data, error } = await supabase.rpc("case_item_access_selftest", { p_tenant: ctx.tenantId });
        if (error) return { ok: false, message: describeError(error) };
        const result = data as { ok?: boolean; skipped?: string; message?: string; checks?: Record<string, unknown>; peerRole?: string } | null;
        if (!result) return { ok: false, message: "Kein Ergebnis vom Zugriffstest." };
        if (result.skipped) return { ok: true, skipped: result.skipped, message: result.skipped, details: result };
        if (result.ok) {
          return { ok: true, message: "Zugriffs- und Schreibregeln greifen für eine zweite Person.", details: result };
        }
        // Ohne die Namen der verletzten Teilprüfungen bliebe am Prüfpunkt nur "ok".
        // Sie stehen deshalb zusätzlich oben in den Details: Der Prüfpunkt zeigt
        // die verletzte Regel, nicht nur das `ok` des Gesamtergebnisses.
        const violated = Object.entries(result.checks ?? {}).filter(([, value]) => value === false);
        const failed = violated.map(([key]) => key);
        const reason = failed.length > 0 ? failed.join(", ") : result.message;
        return {
          ok: false,
          message: `Zugriffsregeln greifen nicht wie erwartet${reason ? `: ${reason}` : ""}.`,
          details: {
            ...Object.fromEntries(violated),
            ...(result.message ? { message: result.message } : {}),
            checks: result.checks,
            peerRole: result.peerRole,
          },
        };
      }),
    },
    {
      id: "completion-constraint", label: "Abschluss ohne Abschlussnotiz wird abgewiesen, Fristenlisten-Patch schließt",
      run: wrap(async (ctx) => {
        const id = ctx.data.caseItemId as string;
        const { error: blocked } = await supabase.from("case_items")
          .update({ status: "erledigt", completed_at: new Date().toISOString() }).eq("id", id);
        if (!blocked) return { ok: false, message: "Abschluss ohne Abschlussnotiz wurde gespeichert — Constraint fehlt!" };
        if (blocked.code !== "23514") return { ok: false, message: `Unerwarteter Fehler statt Constraint: ${describeError(blocked)}` };
        const completion = caseDeadlineCompletionPatch();
        if (!completion) return { ok: false, message: "Abschluss-Patch fehlt." };
        const { error } = await supabase.from("case_items").update(completion).eq("id", id);
        if (error) return { ok: false, message: `Abschluss aus der Fristenliste scheitert: ${describeError(error)}` };
        return expectFields("case_items", id, completion, "Abschluss aus der Fristenliste");
      }),
    },
    {
      id: "ball-since", label: "Wartezeit: Sachbearbeitung setzt sie nicht zurück, Zuständigkeitswechsel schon",
      run: wrap(async (ctx) => {
        const id = ctx.data.caseItemId as string;
        const before = (await load(id)).ball_since;
        if (!before) return { ok: false, message: "ball_since fehlt nach der Anlage." };
        const { error: contentError } = await supabase.from("case_items")
          .update({ subject: tag(ctx.runId, "Vorgang bearbeitet"), summary: `${SELFTEST_MARKER} Sachstand` })
          .eq("id", id);
        if (contentError) return { ok: false, message: describeError(contentError) };
        const afterEdit = (await load(id)).ball_since;
        if (Date.parse(afterEdit ?? "") !== Date.parse(before)) {
          return { ok: false, message: "Eine Sachbearbeitung hat die Wartezeit zurückgesetzt.", details: { before, afterEdit } };
        }
        const { error: ownerError } = await supabase.from("case_items")
          .update({ ball_owner: "citizen" }).eq("id", id);
        if (ownerError) return { ok: false, message: describeError(ownerError) };
        const afterOwner = (await load(id)).ball_since;
        if (!(Date.parse(afterOwner ?? "") > Date.parse(before))) {
          return { ok: false, message: "Der Zuständigkeitswechsel hat die Wartezeit nicht neu begonnen.", details: { before, afterOwner } };
        }
        return { ok: true, message: "Sachbearbeitung ließ die Wartezeit unverändert, der Zuständigkeitswechsel begann sie neu." };
      }),
    },
    {
      id: "complete", label: "Vorgang abschließen",
      run: wrap(async (ctx) => {
        const id = ctx.data.caseItemId as string;
        const update = { status: "erledigt" as const, completion_note: `${SELFTEST_MARKER} erledigt`, completed_at: new Date().toISOString(), resolution_summary: `${SELFTEST_MARKER} Lösung` };
        const { error } = await supabase.from("case_items").update(update).eq("id", id);
        if (error) return { ok: false, message: describeError(error) };
        return expectFields("case_items", id, update, "Abschluss");
      }),
    },
    {
      id: "tenant-boundary", label: "Vorgang lässt sich keinem fremden Büro zuordnen", kind: "workflow",
      run: wrap(async (ctx) => {
        const id = ctx.data.caseItemId as string;
        const { error } = await supabase.from("case_items").update({ tenant_id: crypto.randomUUID() }).eq("id", id);
        if (!error) return { ok: false, message: "Der Vorgang wurde in ein fremdes Büro umgehängt — Mandantensperre fehlt!" };
        const blocked = error.code === "42501" || error.code === "TENANT_SCOPE_CONFLICT"
          || /tenant reassignment|row-level security/i.test(error.message);
        if (!blocked) return { ok: false, message: `Unerwarteter Fehler statt Mandantensperre: ${describeError(error)}`, details: error };
        const unchanged = await expectFields("case_items", id, { tenant_id: ctx.tenantId }, "Büro nach abgewiesenem Umhängen");
        if (!unchanged.ok) return unchanged;
        return { ok: true, message: `Umhängen in ein fremdes Büro verweigert (${error.code ?? error.message}).` };
      }),
    },
  ],
};
