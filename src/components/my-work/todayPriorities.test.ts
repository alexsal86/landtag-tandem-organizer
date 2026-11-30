import { describe, expect, it } from "vitest";
import { buildTodayPriorities, compareTodayPriorities, readPriorityDeadline, selectTodayPriorities, taskRecommendation } from "./todayPriorities";
import type { MyWorkTask } from "@/hooks/useMyWorkTasksData";
import type { DebriefReport } from "@/features/appointments/briefing/officeDebriefInbox";
import type { AppointmentRequest } from "@/features/appointment-requests/logic";

const now = new Date("2026-11-26T10:00:00+01:00");
const context = { userId: "me", tenantId: "office", now, snoozes: {} };
const task = (id: string, fields: Partial<MyWorkTask> = {}): MyWorkTask => ({
  id, title: id, description: null, priority: "medium", status: "todo", due_date: null,
  assigned_to: "me", user_id: "author", tenant_id: "office", created_at: now.toISOString(), ...fields,
});
const decision = { id: "vote", title: "Vote", status: "open", created_by: "author", isCreator: false,
  isParticipant: true, hasResponded: false, response_deadline: null };
const briefing = { id: "appointment", title: "Briefing", start_time: "2026-11-26T16:00:00+01:00",
  briefing_due_at: "2026-11-26T15:00:00+01:00", briefing_assignee_id: "me" };
const appointmentRequest = (id: string, fields: Partial<AppointmentRequest> = {}): AppointmentRequest => ({
  id, tenant_id: "office", created_by: "author", title: "Terminanfrage", requester: null,
  channel: "email", requested_date: "2026-11-26", requested_time: null, duration_minutes: 60,
  location: null, response_deadline: null, notes: null, recommendation: null, recommendation_note: null,
  recommended_by: null, status: "open", appointment_id: null, created_at: now.toISOString(), ...fields,
});
const requestContext = { ...context, nextJourFixeDate: "2026-12-01", canDecideAppointmentRequests: true };
const report: DebriefReport = {
  id: "report", title: "Termin", appointment_id: "past", received_at: "2026-11-24T12:00:00Z",
  starts_at: "2026-11-24T10:00:00Z", deputy_name: null, notes: "Bericht", entered_by: null, source: null,
  confirmed_at: null, promise: null, due_on: null, spoken_seconds: null, question: null,
};

describe("Heute zuerst", () => {
  it("ranks earlier deadlines ahead of a later briefing and considers step and end independently", () => {
    const result = buildTodayPriorities({ briefings: [briefing], tasks: [
      task("end", { due_date: "2026-11-26T12:00:00+01:00", next_action: "Schreiben", next_action_due: "2026-11-27" }),
      task("step", { due_date: "2026-11-28", next_action: "Schreiben", next_action_due: "2026-11-26" }),
      task("later", { due_date: "2026-11-28" }),
    ] }, context);
    expect(result.map(entry => [entry.id, entry.rank])).toEqual([
      ["task:end", 0], ["briefing:appointment", 0], ["task:step", 0], ["task:later", 4],
    ]);
    expect(result[3].reason).toBe("Endfrist übermorgen");
  });

  it("preserves the relative workflow order and sorts comparable reports oldest first", () => {
    const result = buildTodayPriorities({
      briefings: [briefing],
      tasks: [task("regular"), task("important", { priority: "urgent" })],
      reports: [{ ...report, id: "new", received_at: "2026-11-25T12:00:00Z" }, report,
        { ...report, id: "promise", promise: "Rückruf" }],
      missing: [{ id: "past", title: "Nachfrage", starts_at: report.starts_at, deputy_name: null, is_external: false }],
      deadlines: [{ id: "old", title: "Alt", type: "note", dueDate: "2026-10-01", personalAction: true, canSnooze: true }],
    }, context);
    expect(result.map(entry => entry.rank)).toEqual([0, 2, 3, 5, 5, 6, 7, 8]);
    expect(result.filter(entry => entry.type === "Rückläufer").map(entry => entry.id)).toEqual(["report:report", "report:new"]);
  });

  it("uses personal assignment, tenant, reminders, snoozes and Berlin resubmission", () => {
    const snoozes = { snoozed: "2026-11-26T12:00:00Z" };
    const result = buildTodayPriorities({ tasks: [
      task("done", { status: "completed" }), task("archived", { status: "archived" }),
      task("other", { ball_assignee_id: "someone" }), task("unassigned", { assigned_to: null, user_id: "me" }),
      task("foreign", { tenant_id: "elsewhere" }), task("snoozed"),
      task("resume", { stafette_resume_on: "2026-11-27" }),
      task("external", { ball_owner: "external", reminder_at: "2026-11-26T12:00:00Z", ball_assignee_id: "me" }),
      task("follow", { ball_owner: "external", reminder_at: "2026-11-26T08:00:00Z", ball_assignee_id: "me" }),
      task("nudged", { nudged_at: "2026-11-25T08:00:00Z", ball_assignee_id: "me" }),
    ] }, { ...context, snoozes });
    expect(result.map(entry => [entry.id, entry.rank])).toEqual([["task:follow", 2], ["task:nudged", 2]]);
    expect(taskRecommendation(task("resume", { stafette_resume_on: "2026-11-27" }),
      { ...context, now: new Date("2026-11-26T23:00:00Z") })?.id).toBe("task:resume");
  });

  it("deduplicates a briefing shadow task, keeps its earlier real deadline and keeps independent tasks", () => {
    const result = buildTodayPriorities({ briefings: [briefing], tasks: [
      task("shadow", { source_type: "appointment_briefing", source_id: briefing.id, due_date: "2026-11-26T13:00:00+01:00" }),
      task("related", { source_type: "appointment_preparation", source_id: briefing.id }),
    ] }, context);
    expect(result.map(entry => entry.id)).toEqual(["briefing:appointment", "task:related"]);
    expect(result[0].reason).toContain("13:00");
  });

  it("only merges the explicit blocking task handover with its unanswered decision", () => {
    const fields = { ball_owner: "deputy", ball_assignee_id: "me", ball_handed_by: "author",
      next_action: "Freigabe prüfen", due_date: "2026-11-25" };
    const result = buildTodayPriorities({ tasks: [task("blocked", fields), task("different")], decisions: [
      { ...decision, task_id: "blocked" }, { ...decision, id: "regular", task_id: "different" },
      { ...decision, id: "answered", hasResponded: true },
    ] }, context);
    expect(result.map(entry => entry.id)).toEqual(["decision:vote", "task:different", "decision:regular"]);
    expect(result[0].rank).toBe(0);
    expect(result[0].reason).toContain("überfällig");
    expect(buildTodayPriorities({ tasks: [task("blocked", { ...fields, due_date: null })],
      decisions: [{ ...decision, task_id: "blocked" }] }, context)[0].rank).toBe(1);
  });

  it("prioritises undated work by substance instead of the missing date and invents no deadline", () => {
    const handed = { ball_owner: "deputy", ball_assignee_id: "me", ball_handed_by: "author" };
    const result = buildTodayPriorities({ tasks: [
      task("plain"),
      task("handed", handed),
      task("step", { ...handed, next_action: "Freigabe vorbereiten" }),
      task("urgent", { priority: "urgent" }),
    ] }, context);
    expect(result.map(entry => [entry.id, entry.rank, entry.due, entry.reason])).toEqual([
      ["task:urgent", 2, undefined, "Dringend · ohne Frist"],
      ["task:step", 3, undefined, "Nächster Schritt offen · ohne Frist"],
      ["task:handed", 4, undefined, "Wurde dir übergeben · ohne Frist"],
      ["task:plain", 7, undefined, "Dir zugewiesen"],
    ]);
  });

  it("counts an unseen nudge as waiting work and leaves a seen nudge in the regular band", () => {
    const nudged = task("nudged", { ball_owner: "deputy", ball_assignee_id: "me", nudged_at: "2026-11-25T08:00:00Z" });
    expect(buildTodayPriorities({ tasks: [nudged] }, context)[0])
      .toMatchObject({ rank: 2, due: undefined, reason: "Angestupst · wartet auf dich" });
    expect(buildTodayPriorities({ tasks: [{ ...nudged, nudge_seen_at: "2026-11-25T09:00:00Z" }] }, context)[0])
      .toMatchObject({ rank: 7, due: undefined, reason: "Dir zugewiesen" });
  });

  it("keeps a decision marked as important above the plain reminder without a deadline", () => {
    const plain = buildTodayPriorities({ decisions: [decision] }, context);
    expect(plain[0]).toMatchObject({ rank: 7, due: undefined, reason: "Deine Antwort steht aus" });
    const flagged = buildTodayPriorities({ decisions: [{ ...decision, priority: 1 }] }, context);
    expect(flagged[0]).toMatchObject({ rank: 4, due: undefined, reason: "Als wichtig markiert · ohne Frist" });
  });

  it("ranks open planning steps by the upcoming event even without an own deadline", () => {
    const step = (id: string, eventDate: string | null) =>
      ({ id, planningId: "plan", planningTitle: "Bürgerdialog", title: id, eventDate });
    const result = buildTodayPriorities({ planningSteps: [
      step("today", "2026-11-26T18:00:00+01:00"),
      step("soon", "2026-11-28T10:00:00+01:00"),
      step("later", "2026-12-10T18:00:00+01:00"),
      step("past", "2026-11-20T18:00:00+01:00"),
      step("undated", null),
    ] }, context);
    expect(result.map(entry => [entry.id, entry.rank, entry.due?.day, entry.reason])).toEqual([
      ["planning:today", 0, "2026-11-26", "Veranstaltung heute, 18:00 Uhr"],
      ["planning:soon", 4, "2026-11-28", "Veranstaltung übermorgen, 10:00 Uhr"],
      ["planning:past", 4, undefined, "Veranstaltung vorbei · 20.11."],
      ["planning:later", 7, "2026-12-10", "Veranstaltung 10.12., 18:00 Uhr"],
      ["planning:undated", 7, undefined, "Checklistenpunkt offen · ohne Veranstaltungstermin"],
    ]);
    expect(result[0].title).toBe("today · Bürgerdialog");
    expect(result[0].target).toEqual({ kind: "link", href: "/eventplanning/plan" });
  });

  it("keeps one recommendation when a timeline deadline already covers the planning step", () => {
    const result = buildTodayPriorities({
      planningSteps: [{ id: "item", planningId: "plan", planningTitle: "Bürgerdialog",
        title: "Technik prüfen", eventDate: "2026-11-26T18:00:00+01:00" }],
      deadlines: [{ id: "assignment", title: "Technik prüfen · Bürgerdialog", type: "eventPlanning",
        dueDate: "2026-11-28", planningId: "plan", checklistItemId: "item", personalAction: true, canSnooze: true }],
    }, context);
    expect(result.map(entry => entry.id)).toEqual(["deadline:eventPlanning:assignment"]);
  });

  it("uses the folder action for an unanswered linked letter and excludes answered letters", () => {
    const folder = [{ id: "letter", title: "Schreiben", type: "letter" as const, decisionId: "vote" }];
    const items = buildTodayPriorities({ folder, decisions: [decision] }, context);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ rank: 1, target: { href: expect.stringContaining("folderEntry=letter%3Aletter") } });
    expect(buildTodayPriorities({ folder, decisions: [{ ...decision, hasResponded: true }] }, context)).toEqual([]);
  });

  it("keeps an old obligation urgent and merges a case step’s timestamp without merging its end obligation", () => {
    const result = buildTodayPriorities({ tasks: [task("case-task", { source_type: "case_step", source_id: "case", due_date: "2026-11-26" })],
      deadlines: [
        { id: "case", type: "caseAction", title: "Nächster Schritt", dueDate: "2026-11-26T12:00:00+01:00", personalAction: true, canSnooze: true },
        { id: "case", type: "case", title: "Endfrist", dueDate: "2026-10-01", personalAction: true, canSnooze: true },
      ] }, context);
    expect(result.map(entry => [entry.id, entry.rank])).toEqual([["deadline:case:case", 0], ["task:case-task", 0]]);
    expect(result[1].reason).toContain("12:00");
  });

  it("uses a confirmed promise's deadline and preserves independently necessary follow-up work", () => {
    const result = buildTodayPriorities({ reports: [{ ...report, promise: "Rückruf", due_on: "2026-11-26" }],
      tasks: [task("commitment", { source_type: "appointment_feedback", source_id: report.id, next_action: "Rückruf", description: "Rückruf" }),
        task("separate", { source_type: "appointment_feedback", source_id: report.id, next_action: "Aktenablage" })],
    }, context);
    expect(result.map(entry => [entry.id, entry.rank])).toEqual([["task:commitment", 0], ["task:separate", 7]]);
  });

  it("places an urgent appointment request next to the other handlungs, but only for the responsible person", () => {
    const request = appointmentRequest("req");
    const decider = buildTodayPriorities({ appointmentRequests: [request] }, requestContext);
    expect(decider).toHaveLength(1);
    expect(decider[0]).toMatchObject({ id: "request:req", rank: 0, type: "Terminanfrage", target: { kind: "request", requestId: "req" } });
    expect(decider[0].reason).toBe("Terminwunsch heute");

    // Wer die Anfrage erfasst hat, ist zuständig; Unbeteiligte ohne Entscheiderrolle nicht.
    expect(buildTodayPriorities({ appointmentRequests: [request] },
      { ...requestContext, userId: "author", canDecideAppointmentRequests: false })).toHaveLength(1);
    expect(buildTodayPriorities({ appointmentRequests: [request] },
      { ...requestContext, userId: "unbeteiligt", canDecideAppointmentRequests: false })).toHaveLength(0);
  });

  it("includes an urgent request the employee prepared or captured, but no one else", () => {
    const request = appointmentRequest("req", { created_by: "author", recommended_by: "me" });
    const prepared = buildTodayPriorities({ appointmentRequests: [request] },
      { ...requestContext, userId: "me", canDecideAppointmentRequests: false });
    expect(prepared.map(entry => [entry.id, entry.rank, entry.target.kind])).toEqual([["request:req", 0, "request"]]);
    // Wer die Anfrage erfasst hat, bleibt zuständig; unbeteiligte Mitarbeitende nicht.
    expect(buildTodayPriorities({ appointmentRequests: [request] },
      { ...requestContext, userId: "author", canDecideAppointmentRequests: false })).toHaveLength(1);
    expect(buildTodayPriorities({ appointmentRequests: [request] },
      { ...requestContext, userId: "unbeteiligt", canDecideAppointmentRequests: false })).toHaveLength(0);
  });

  it("keeps one entry when capture and preparation are the same person", () => {
    const request = appointmentRequest("req", { created_by: "me", recommended_by: "me" });
    const result = buildTodayPriorities({ appointmentRequests: [request] },
      { ...requestContext, userId: "me", canDecideAppointmentRequests: false });
    expect(result.map(entry => entry.id)).toEqual(["request:req"]);
  });

  it("keeps later appointment requests in the additional group and drops requests after the next Jour fixe", () => {
    const later = buildTodayPriorities({ appointmentRequests: [appointmentRequest("later", { requested_date: "2026-11-28" })] }, requestContext);
    expect(later.map(entry => [entry.id, entry.rank])).toEqual([["request:later", 4]]);
    const afterJourFixe = buildTodayPriorities({ appointmentRequests: [appointmentRequest("after", { requested_date: "2026-12-03" })] }, requestContext);
    expect(afterJourFixe).toEqual([]);
  });

  it.each([0, 2, 4, 7, 9])("fills to seven and reports hidden urgent items with %s urgent", count => {
    const tasks = Array.from({ length: 17 }, (_, index) => task(String(index), { due_date: index < count ? "2026-11-26" : null }));
    const list = buildTodayPriorities({ tasks }, context);
    const collapsed = selectTodayPriorities(list);
    expect(collapsed.today).toHaveLength(Math.min(count, 7));
    expect(collapsed.additional).toHaveLength(Math.max(0, 7 - count));
    expect(collapsed.hiddenUrgentCount).toBe(Math.max(0, count - 7));
    const expanded = selectTodayPriorities(list, true);
    expect([...expanded.today, ...expanded.additional]).toEqual(list);
  });

  it("does not pad and yields the same task order for consumers of the shared comparator", () => {
    const tasks = [task("same", { title: "Gleich" }), task("another", { title: "Gleich" }), task("important", { priority: "high" })];
    const result = buildTodayPriorities({ tasks }, context);
    expect(selectTodayPriorities(result).additional).toHaveLength(3);
    expect(tasks.map(item => taskRecommendation(item, context)).filter(item => !!item).sort(compareTodayPriorities)).toEqual(result);
    expect(result.map(entry => entry.id)).toEqual(["task:important", "task:another", "task:same"]);
  });

  it("rejects bad dates and places date-only deadlines at Berlin end of day across DST", () => {
    expect(readPriorityDeadline("2026-02-30", "Frist")).toBeUndefined();
    expect(readPriorityDeadline("12Z", "Frist")).toBeUndefined();
    expect(readPriorityDeadline("2026-03-29", "Frist")?.at).toBe(Date.parse("2026-03-29T21:59:59.999Z"));
    expect(readPriorityDeadline("2026-10-25", "Frist")?.at).toBe(Date.parse("2026-10-25T22:59:59.999Z"));
    expect(readPriorityDeadline("2026-10-24T22:00:00.000Z", "Frist", "berlin"))
      .toMatchObject({ day: "2026-10-25", timed: false, at: Date.parse("2026-10-25T22:59:59.999Z") });
    expect(readPriorityDeadline("2026-10-25T00:00:00.000Z", "Frist", "berlin")?.timed).toBe(true);
    expect(taskRecommendation(task("invalid", { due_date: "invalid" }), context)?.rank).toBe(7);
  });
});
