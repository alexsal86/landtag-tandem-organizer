import { describe, expect, it } from "vitest";
import { buildTodayPriorities, compareTodayPriorities, readPriorityDeadline, selectTodayPriorities, taskRecommendation, type TodayPriority } from "./todayPriorities";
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
  location: null, urgent_override: false, response_deadline: null, notes: null, recommendation: null, recommendation_note: null,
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

  it("ordnet bei gleichem Rang nach Wichtigkeit und Wirkung, nicht nach dem Eingangszeitpunkt", () => {
    const result = buildTodayPriorities({
      briefings: [{ ...briefing, id: "compact", start_time: "2026-11-28T10:00:00+01:00", briefing_due_at: null, briefing_depth: "compact" }],
      reports: [{ ...report, id: "promise", promise: "Rückruf", due_on: null, received_at: "2026-11-20T08:00:00Z" }],
      tasks: [task("handover", { ball_owner: "deputy", ball_assignee_id: "me", ball_handed_by: "author", next_action: "Freigabe vorbereiten" })],
    }, context);
    expect(result.map(entry => [entry.id, entry.rank])).toEqual([
      ["task:handover", 3], ["report:promise", 3], ["briefing:compact", 4],
    ]);
    expect(result.find(entry => entry.id === "report:promise")?.reason).toBe("Zusage ohne geklärte Frist");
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

  it("prepares an appointment as soon as the briefing effort needs the lead time", () => {
    const appointment = (fields: Record<string, unknown> = {}) => ({ id: "dossier", title: "Dossier",
      start_time: "2026-12-03T10:00:00+01:00", briefing_due_at: null, briefing_assignee_id: "me",
      briefing_status: "assigned", briefing_depth: "full", ...fields });
    const [entry] = buildTodayPriorities({ briefings: [appointment()] }, context);
    expect(entry).toMatchObject({ id: "briefing:dossier", type: "Briefing", rank: 4,
      due: { day: "2026-12-03", label: "Termin" } });
    expect(entry.reason).toBe("Dossier vorbereiten · Termin 03.12., 10:00 Uhr");
    expect(buildTodayPriorities({ briefings: [appointment({ briefing_depth: "compact" })] }, context)).toEqual([]);
    expect(buildTodayPriorities({ briefings: [appointment({ start_time: "2026-12-10T10:00:00+01:00" })] }, context)).toEqual([]);
    expect(buildTodayPriorities({ briefings: [appointment({ briefing_status: "undecided" })] }, context)).toEqual([]);

    const [compact] = buildTodayPriorities({ briefings: [appointment({ briefing_depth: "compact", start_time: "2026-11-28T10:00:00+01:00" })] }, context);
    expect(compact).toMatchObject({ rank: 4 });
    expect(compact.reason).toBe("Kurzbriefing vorbereiten · Termin übermorgen, 10:00 Uhr");
    const [dueToday] = buildTodayPriorities({ briefings: [appointment({ briefing_depth: "compact", briefing_due_at: "2026-11-26T12:00:00+01:00" })] }, context);
    expect(dueToday).toMatchObject({ rank: 0, due: { day: "2026-11-26", label: "Briefingfrist" } });
  });

  it("zeigt zur Freigabe vorgelegte Briefings den Entscheidern nach dem Termin", () => {
    const submitted = { id: "freigabe", title: "Dossier", start_time: "2026-11-26T16:00:00+01:00",
      briefing_due_at: null, briefing_assignee_id: "author", briefing_status: "in_review", briefing_depth: "full" };
    const decider = { ...context, canDecideApprovals: true };
    const [today] = buildTodayPriorities({ briefings: [submitted] }, decider);
    expect(today).toMatchObject({ id: "briefing:freigabe", type: "Freigabe", rank: 0,
      due: { day: "2026-11-26", label: "Termin" } });
    expect(today.reason).toBe("Briefing freigeben · Termin heute, 16:00 Uhr");
    // Nach der Vorlage liegt der Ball beim Entscheider, nicht mehr bei der Zuarbeit.
    expect(buildTodayPriorities({ briefings: [submitted] }, { ...context, userId: "author" })).toEqual([]);
    expect(buildTodayPriorities({ briefings: [submitted] }, context)).toEqual([]);
    const [later] = buildTodayPriorities({ briefings: [{ ...submitted, start_time: "2026-12-03T10:00:00+01:00" }] }, decider);
    expect(later).toMatchObject({ rank: 4, due: { day: "2026-12-03" } });
    expect(later.reason).toBe("Briefing freigeben · Termin 03.12., 10:00 Uhr");
    expect(buildTodayPriorities({ briefings: [{ ...submitted, start_time: "2026-11-25T10:00:00+01:00" }] }, decider)).toEqual([]);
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
    expect(result.map(entry => entry.id)).toEqual(["decision:vote", "decision:regular", "task:different"]);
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

  it("hebt ausdrücklich als dringend gekennzeichnete Aufgaben unabhängig von der Frist nach „Heute relevant“", () => {
    const result = buildTodayPriorities({ tasks: [
      task("ohne", { priority: "urgent" }),
      task("heute", { priority: "urgent", due_date: "2026-11-26" }),
      task("spaeter", { priority: "urgent", due_date: "2026-12-10" }),
      task("normal-spaeter", { due_date: "2026-12-10" }),
    ] }, context);
    const byId = new Map(result.map(entry => [entry.id, entry]));
    expect(byId.get("task:ohne")).toMatchObject({ rank: 2, group: "today", reason: "Dringend · ohne Frist" });
    expect(byId.get("task:heute")).toMatchObject({ rank: 0, group: "today", due: { day: "2026-11-26" } });
    expect(byId.get("task:spaeter")).toMatchObject({ rank: 2, group: "today",
      due: { day: "2026-12-10", label: "Endfrist" } });
    expect(byId.get("task:spaeter")?.reason).toBe("Dringend · Endfrist 10.12.");
    expect(byId.get("task:normal-spaeter")).toMatchObject({ rank: 7, group: "additional" });
  });

  it("counts an unseen nudge as waiting work and leaves a seen nudge in the regular band", () => {
    const nudged = task("nudged", { ball_owner: "deputy", ball_assignee_id: "me", nudged_at: "2026-11-25T08:00:00Z" });
    expect(buildTodayPriorities({ tasks: [nudged] }, context)[0])
      .toMatchObject({ rank: 2, due: undefined, reason: "Angestupst · wartet auf dich" });
    expect(buildTodayPriorities({ tasks: [{ ...nudged, nudge_seen_at: "2026-11-25T09:00:00Z" }] }, context)[0])
      .toMatchObject({ rank: 7, due: undefined, reason: "Dir zugewiesen" });
  });

  it("hebt persönliche Handlungen, auf die andere warten, in die wichtigen Ergänzungen", () => {
    const plain = buildTodayPriorities({ decisions: [decision] }, context);
    expect(plain[0]).toMatchObject({ rank: 5, group: "additional", due: undefined,
      reason: "Andere warten auf deine Antwort" });
    // Ohne wartende Stelle bleibt eine einfache Zuweisung hinten.
    expect(buildTodayPriorities({ tasks: [task("plain")] }, context)[0].rank).toBe(7);
    const flagged = buildTodayPriorities({ decisions: [{ ...decision, priority: 1 }] }, context);
    expect(flagged[0]).toMatchObject({ rank: 4, due: undefined, reason: "Als wichtig markiert · ohne Frist" });
  });

  it("ordnet Entscheidung, Aufgabe, Vorbereitung und Zusage mit gleicher Frist gleich ein", () => {
    const due = "2026-11-27";
    const preparation = { id: "vorbereitung", title: "Ausschuss", start_time: `${due}T10:00:00+01:00`,
      briefing_due_at: null, briefing_assignee_id: "me", briefing_status: "assigned", briefing_depth: "compact" };
    const entries = buildTodayPriorities({
      tasks: [task("aufgabe", { due_date: due })],
      decisions: [{ ...decision, id: "entscheidung", response_deadline: due }],
      briefings: [preparation],
      reports: [{ ...report, id: "zusage", promise: "Unterlagen schicken", due_on: due }],
    }, context);
    const byId = new Map(entries.map(entry => [entry.id, entry]));
    for (const id of ["task:aufgabe", "decision:entscheidung", "briefing:vorbereitung", "report:zusage"]) {
      expect(byId.get(id)).toMatchObject({ rank: 4, group: "additional", due: { day: due } });
    }
  });

  it("zeigt Zuständigkeitslücken nur der Büroleitung und je Sachverhalt einmal", () => {
    const sources = {
      clarificationTasks: [{ id: "offen", title: "Ohne Zuständigkeit", created_at: "2026-11-20T09:00:00+01:00" }],
      clarificationCases: [{ id: "fall", subject: "Bürgeranfrage", status: "in_klaerung", created_at: "2026-11-21T09:00:00+01:00" }],
    };
    const clarifier = buildTodayPriorities(sources, { ...context, canClarifyResponsibilities: true });
    expect(clarifier.map(entry => [entry.id, entry.type, entry.rank, entry.group])).toEqual([
      ["clarify:task:offen", "Klärung", 5, "additional"],
      ["clarify:case:fall", "Klärung", 5, "additional"],
    ]);
    expect(clarifier[0].reason).toBe("Zuständigkeit fehlt · Aufgabe zuweisen");
    expect(clarifier[1].reason).toBe("Zuständigkeit fehlt · Vorgang zuweisen");
    // Ohne Berechtigung erscheint nichts – auch wenn die Daten vorliegen.
    expect(buildTodayPriorities(sources, context)).toEqual([]);
    // Eine vorhandene Frist desselben Vorgangs bleibt der eine Eintrag.
    const covered = buildTodayPriorities({ ...sources, deadlines: [
      { id: "fall", title: "Frist", type: "case", dueDate: "2026-11-26", personalAction: true, canSnooze: true },
    ] }, { ...context, canClarifyResponsibilities: true });
    expect(covered.map(entry => entry.id)).toEqual(["deadline:case:fall", "clarify:task:offen"]);
  });

  it("datiert die Wartezeit ab dem aktuellen Handlungsschritt bzw. der aktuellen Zuständigkeit", () => {
    const handed = buildTodayPriorities({ tasks: [task("uebergeben", {
      created_at: "2026-10-01T09:00:00+02:00", ball_handed_by: "kollege",
      ball_handed_at: "2026-11-25T15:00:00+01:00", next_action: "Prüfen", next_action_due: "2026-11-27",
    })] }, context)[0];
    expect(handed.since).toBe("2026-11-25T15:00:00+01:00");

    // Ohne Übergabe ist die Anlage der tatsächliche Beginn; ein Anstupser verschiebt ihn nicht.
    const created = buildTodayPriorities({ tasks: [task("angelegt", {
      created_at: "2026-11-20T09:00:00+01:00", nudged_at: "2026-11-26T08:00:00+01:00",
    })] }, context)[0];
    expect(created.since).toBe("2026-11-20T09:00:00+01:00");

    // Auch der Fristenkonflikt einer Wiedervorlage datiert ab der aktuellen Zuständigkeit.
    const conflict = buildTodayPriorities({ tasks: [task("konflikt", {
      created_at: "2026-10-01T09:00:00+02:00", ball_handed_at: "2026-11-24T15:00:00+01:00",
      ball_handed_by: "kollege", stafette_resume_on: "2026-12-03", due_date: "2026-11-26",
    })] }, context)[0];
    expect(conflict).toMatchObject({ type: "Konflikt", since: "2026-11-24T15:00:00+01:00" });
  });

  it("beginnt die Wartezeit einer Zuständigkeitslücke nicht mit der Anlage", () => {
    const entries = buildTodayPriorities({
      clarificationTasks: [{ id: "t", title: "Ohne Zuständigkeit",
        created_at: "2026-10-01T09:00:00+02:00", ball_handed_at: "2026-11-24T09:00:00+01:00" }],
      clarificationCases: [{ id: "c", subject: "Bürgeranfrage", status: "in_klaerung",
        created_at: "2026-10-01T09:00:00+02:00", ball_since: "2026-11-23T09:00:00+01:00" }],
    }, { ...context, canClarifyResponsibilities: true });
    const since = new Map(entries.map(entry => [entry.id, entry.since]));
    expect(since.get("clarify:task:t")).toBe("2026-11-24T09:00:00+01:00");
    expect(since.get("clarify:case:c")).toBe("2026-11-23T09:00:00+01:00");
    // Ohne Wechsel bleibt die Anlage der Beginn.
    const [fresh] = buildTodayPriorities({ clarificationTasks: [{ id: "neu", title: "Ohne",
      created_at: "2026-11-20T09:00:00+01:00" }] }, { ...context, canClarifyResponsibilities: true });
    expect(fresh.since).toBe("2026-11-20T09:00:00+01:00");
  });

  it("macht Terminänderungen zur persönlichen Vorbereitungshandlung", () => {
    const change = { appointmentId: "a", title: "Bürgerdialog", startTime: "2026-12-03T18:00:00+01:00",
      changedAt: "2026-11-25T09:00:00+01:00", time: true, location: false };
    const [entry] = buildTodayPriorities({ appointmentChanges: [change] }, context);
    expect(entry).toMatchObject({ id: "appointment-change:a", type: "Terminänderung", rank: 4,
      due: { day: "2026-12-03" }, target: { kind: "link" } });
    expect(entry.reason).toBe("Zeit geändert · Vorbereitung anpassen · Termin 03.12., 18:00 Uhr");

    // Eine bereits empfohlene Vorbereitung bleibt der eine Eintrag und nennt die Änderung.
    const briefing = { id: "a", title: "Bürgerdialog", start_time: "2026-12-03T18:00:00+01:00",
      briefing_due_at: null, briefing_assignee_id: "me", briefing_status: "assigned", briefing_depth: "full" };
    const merged = buildTodayPriorities({ appointmentChanges: [change], briefings: [briefing] }, context);
    expect(merged.map(item => item.id)).toEqual(["briefing:a"]);
    expect(merged[0].reason).toBe("Zeit geändert · Dossier vorbereiten · Termin 03.12., 18:00 Uhr");

    // Am Termintag selbst wird die Anpassung heute relevant.
    const [todayChange] = buildTodayPriorities({ appointmentChanges: [
      { ...change, startTime: "2026-11-26T16:00:00+01:00", location: true },
    ] }, context);
    expect(todayChange).toMatchObject({ rank: 0, type: "Terminänderung" });
    expect(todayChange.reason).toContain("Zeit und Ort geändert");
  });

  it("nimmt offene eigene Jour-fixe-Vorbereitungen auf, ohne Aufgaben zu doppeln", () => {
    const preparation = { itemId: "p1", meetingId: "m1", title: "Wahlkreisbericht",
      meetingDate: "2026-12-04", createdAt: "2026-11-20T09:00:00+01:00", taskId: null };
    const [entry] = buildTodayPriorities({ jourFixePreparations: [preparation] }, context);
    expect(entry).toMatchObject({ id: "jour-fixe-prep:p1", type: "Jour fixe", rank: 4,
      due: { day: "2026-12-04" }, target: { kind: "link", href: "/meetings" } });
    expect(entry.reason).toBe("Vorbereitung · Jour fixe 04.12.");
    // Ein Punkt mit offener Aufgabe erzeugt keine zweite Empfehlung.
    expect(buildTodayPriorities({ jourFixePreparations: [{ ...preparation, taskId: "t1" }],
      tasks: [task("t1", { due_date: "2026-12-04" })] }, context)
      .some(entry => entry.id === "jour-fixe-prep:p1")).toBe(false);
    // Eine erledigte Aufgabe schließt den offenen Tagesordnungspunkt nicht: Die Vorbereitung bleibt.
    expect(buildTodayPriorities({ jourFixePreparations: [{ ...preparation, taskId: "t1" }],
      tasks: [task("t1", { status: "completed" })] }, context)
      .find(entry => entry.id === "jour-fixe-prep:p1")?.reason).toBe("Vorbereitung · Jour fixe 04.12.");
  });

  it("nimmt Freigaben, Rückfragen und fehlende Angaben aus der Personalverwaltung auf", () => {
    const base = { employeeId: "anna", employeeName: "Anna Muster", typeLabel: "Urlaub",
      startLabel: "Urlaubsbeginn", range: "12.12.–16.12.", startDate: "2026-12-12",
      since: "2026-11-20T09:00:00+01:00" };
    const entries = buildTodayPriorities({ leaveActions: [
      { ...base, requestId: "freigabe", kind: "approve" },
      { ...base, requestId: "storno", kind: "cancellation" },
      { ...base, requestId: "rueckfrage", kind: "deputy" },
      { ...base, requestId: "zeiten", kind: "times" },
    ] }, context);
    const byId = new Map(entries.map(entry => [entry.id, entry]));
    expect(byId.get("leave:freigabe")).toMatchObject({ type: "Freigabe", rank: 4,
      title: "Anna Muster · Urlaub", reason: "Freigabe · Urlaubsbeginn 12.12.",
      target: { kind: "link", href: "/employee?tab=overview" } });
    expect(byId.get("leave:storno")).toMatchObject({ type: "Freigabe",
      reason: "Stornierung prüfen · Urlaub 12.12.–16.12." });
    expect(byId.get("leave:rueckfrage")).toMatchObject({ type: "Rückfrage",
      reason: "Rückfrage · Vertretung fehlt · Urlaub 12.12.–16.12." });
    expect(byId.get("leave:zeiten")).toMatchObject({ type: "Fehlende Angaben",
      reason: "Fehlende Angaben · Zeiten ergänzen · Urlaub 12.12.–16.12." });

    // Ein Antrag, der heute beginnt, wird heute relevant.
    const [todayLeave] = buildTodayPriorities({ leaveActions: [
      { ...base, requestId: "heute", kind: "approve", startDate: "2026-11-26", range: "26.11." },
    ] }, context);
    expect(todayLeave).toMatchObject({ rank: 0, reason: "Freigabe · Urlaubsbeginn heute" });
  });

  it("nimmt nur tatsächlich klärungsbedürftige Arbeitszeiten auf", () => {
    const entries = buildTodayPriorities({ timeIssues: [
      { date: "2026-11-25", kind: "open", openCount: 1 },
      { date: "2026-11-24", kind: "pause", missingPauseMinutes: 30 },
      { date: "2026-11-23", kind: "zero" },
      { date: "2026-11-21", kind: "gap", missingDays: 3 },
    ] }, context);
    const byId = new Map(entries.map(entry => [entry.id, entry]));
    expect(byId.get("time:2026-11-25")).toMatchObject({ type: "Zeiterfassung", rank: 4,
      title: "Arbeitszeit 25.11. · Ende fehlt", reason: "Eintrag ohne Ende · 25.11. nachtragen" });
    expect(byId.get("time:2026-11-24")?.reason).toBe("Ruhepause fehlt · 30 Min · 24.11.");
    expect(byId.get("time:2026-11-23")?.reason).toBe("Zeit unklar · 23.11.");
    expect(byId.get("time-gap")).toMatchObject({ title: "Arbeitszeiten nachtragen",
      reason: "Fehlende Arbeitstage · 3 Tage offen · ältester 21.11." });
    // Keine erfundene Frist und ohne Befund keine Erinnerung.
    expect(entries.every(entry => !entry.due)).toBe(true);
    expect(buildTodayPriorities({ timeIssues: [] }, context)).toEqual([]);
  });

  it("nimmt offene Rückfragen an mich als Ersteller und Erwähnungen mit Frage auf", () => {
    const asker = { id: "p", user_id: "anna", profile: { display_name: "Anna Muster", badge_color: null, avatar_url: null },
      responses: [{ id: "r", response_type: "question", comment: "Welche Frist gilt?",
        creator_response: null, created_at: "2026-11-25T09:00:00+01:00" }] };
    const ownDecision = { id: "d1", title: "Position abstimmen", status: "open", created_by: "me",
      isCreator: true, isParticipant: false, hasResponded: false, response_deadline: null,
      participants: [asker] };
    const [entry] = buildTodayPriorities({ decisions: [ownDecision] }, context);
    expect(entry).toMatchObject({ id: "decision:d1", type: "Rückfrage", rank: 4 });
    expect(entry.reason).toContain("Rückfrage beantworten · Anna Muster");

    const [mentioned] = buildTodayPriorities({ questionMentions: [{
      decisionId: "d2", decisionTitle: "Zahlen prüfen", askerName: "Ben Beispiel",
      comment: "@Ich welche Zahlen?", kind: "mention", createdAt: "2026-11-25T08:00:00+01:00",
    }] }, context);
    expect(mentioned).toMatchObject({ id: "decision:d2", type: "Rückfrage",
      reason: "Rückfrage beantworten · Ben Beispiel" });

    // Eine beantwortete Rückfrage erzeugt keine Handlung.
    const answered = { ...ownDecision, participants: [{ ...asker,
      responses: [{ ...asker.responses[0], creator_response: "Bis Freitag." }] }] };
    expect(buildTodayPriorities({ decisions: [answered] }, context).some(item => item.type === "Rückfrage")).toBe(false);
  });

  it("empfiehlt das Nachfassen in eigenen Entscheidungen erst nach der üblichen Antwortzeit", () => {
    const own = { ...decision, id: "eigene", isCreator: true, isParticipant: false, hasResponded: true,
      created_at: "2026-11-16T09:00:00+01:00", pendingCount: 2 };
    const [entry] = buildTodayPriorities({ decisions: [own] }, context);
    expect(entry).toMatchObject({ id: "decision:eigene", type: "Nachfassen", rank: 4,
      reason: "Wartet auf Antworten · seit 10 Tagen offen" });
    expect(entry.due).toBeUndefined();
    expect(buildTodayPriorities({ decisions: [{ ...own, created_at: "2026-11-24T09:00:00+01:00" }] }, context)).toEqual([]);
    expect(buildTodayPriorities({ decisions: [{ ...own, pendingCount: 0 }] }, context)).toEqual([]);
    expect(buildTodayPriorities({ decisions: [{ ...own, response_deadline: "2026-12-10T12:00:00+01:00" }] }, context)).toEqual([]);

    const [dueToday] = buildTodayPriorities({ decisions: [{ ...own, response_deadline: "2026-11-26T12:00:00+01:00" }] }, context);
    expect(dueToday).toMatchObject({ id: "decision:eigene", rank: 0, due: { day: "2026-11-26" } });
    expect(dueToday.reason).toContain("Antwortfrist heute");
  });

  it("zeigt das Ergebnis einer eigenen Entscheidung, solange die Folgeaufgabe fehlt", () => {
    const own = { ...decision, id: "ergebnis", isCreator: true, isParticipant: false, hasResponded: true,
      status: "active", task_id: null, outcomeReady: true, decisive: true, hasFollowUpTask: false };
    const [entry] = buildTodayPriorities({ decisions: [own] }, context);
    expect(entry).toMatchObject({ id: "decision:ergebnis", type: "Umsetzung", rank: 4,
      reason: "Ergebnis liegt vor · Aufgabe aus der Entscheidung erstellen" });
    expect(entry.due).toBeUndefined();
    // Der Umsetzungsschritt datiert ab der letzten Antwort, nicht ab der Anlage der Entscheidung.
    const answered = { ...own, created_at: "2026-10-01T09:00:00+02:00", participants: [{
      id: "p1", user_id: "kollege", responses: [
        { id: "r1", response_type: "yes", comment: null, creator_response: null, created_at: "2026-11-18T09:00:00+01:00" },
        { id: "r2", response_type: "yes", comment: null, creator_response: null, created_at: "2026-11-24T15:00:00+01:00" },
      ] }] };
    expect(buildTodayPriorities({ decisions: [answered] }, context)[0].since).toBe("2026-11-24T15:00:00+01:00");
    expect(buildTodayPriorities({ decisions: [{ ...own, hasFollowUpTask: true }] }, context)).toEqual([]);
    expect(buildTodayPriorities({ decisions: [{ ...own, task_id: "task" }] }, context)).toEqual([]);
    expect(buildTodayPriorities({ decisions: [{ ...own, decisive: false }] }, context)).toEqual([]);
    expect(buildTodayPriorities({ decisions: [{ ...own, outcomeReady: false }] }, context)).toEqual([]);
  });

  it("steigert fehlende Terminrückmeldungen mit der Wartezeit und ignoriert bewusste Skips", () => {
    const event = (id: string, starts_at: string, fields: Record<string, unknown> = {}) =>
      ({ id, title: id, starts_at, deputy_name: null, is_external: false, ...fields });
    const result = buildTodayPriorities({ missing: [
      event("frisch", "2026-11-24T12:00:00+01:00"),
      event("woche", "2026-11-18T12:00:00+01:00"),
      event("lange", "2026-11-15T12:00:00+01:00"),
      event("bewusst", "2026-11-10T12:00:00+01:00", { feedback_status: "skipped" }),
    ] }, context);
    expect(result.map(entry => [entry.id, entry.rank])).toEqual([
      ["follow-up:appointment:lange", 2],
      ["follow-up:appointment:woche", 4],
      ["follow-up:appointment:frisch", 6],
    ]);
    expect(result[0].reason).toBe("Seit 11 Tagen ohne Rückmeldung");
    expect(result.every(entry => !entry.due)).toBe(true);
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
    const [waitingForOthers] = buildTodayPriorities({ planningSteps: [
      { id: "wartet", planningId: "plan", planningTitle: "Bürgerdialog", title: "wartet",
        eventDate: "2026-12-10T18:00:00+01:00", othersWaiting: true },
    ] }, context);
    expect(waitingForOthers).toMatchObject({ rank: 5, due: { day: "2026-12-10" } });
  });

  it("berücksichtigt die fachlich geplante Vorlaufzeit umfangreicher Vorbereitungsschritte", () => {
    const step = (id: string, relativeDueDays: number | null, eventDate = "2026-12-20T18:00:00+01:00") =>
      ({ id, planningId: "plan", planningTitle: "Bürgerdialog", title: id, eventDate, relativeDueDays });
    const [early] = buildTodayPriorities({ planningSteps: [step("einladungen", -30)] }, context);
    expect(early).toMatchObject({ id: "planning:einladungen", rank: 0,
      due: { day: "2026-11-20", label: "Vorbereitung" } });
    expect(early.reason).toBe("Vorbereitung überfällig · 20.11.");
    const [soon] = buildTodayPriorities({ planningSteps: [step("technik", -3, "2026-12-01T18:00:00+01:00")] }, context);
    expect(soon).toMatchObject({ rank: 4, due: { day: "2026-11-28", label: "Vorbereitung" } });
    expect(soon.reason).toBe("Vorbereitung übermorgen");
    const [unplanned] = buildTodayPriorities({ planningSteps: [step("einladungen", null)] }, context);
    expect(unplanned).toMatchObject({ rank: 7, due: { day: "2026-12-20", label: "Veranstaltung" } });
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
    // Ein Protokoll im Freigabeworkflow wartet ebenfalls auf diese Person.
    const protocol = buildTodayPriorities({ folder: [{ id: "protokoll", title: "Protokoll", type: "protocol" as const }] }, context);
    expect(protocol[0]).toMatchObject({ rank: 5, type: "Freigabe" });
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

  it("nimmt Zusagen bereits im Vorlauf vor ihrer Frist als Handlung auf", () => {
    const promises = (id: string, due_on: string | null) => ({ ...report, id, promise: "Unterlagen schicken", due_on });
    const result = buildTodayPriorities({ reports: [
      promises("heute", "2026-11-26"),
      promises("bald", "2026-11-28"),
      promises("spaeter", "2026-12-05"),
      promises("ohne", null),
    ] }, context);
    expect(result.map(entry => [entry.id, entry.type, entry.rank])).toEqual([
      ["report:heute", "Zusage", 0],
      ["report:ohne", "Zusage", 3],
      ["report:bald", "Zusage", 4],
      ["report:spaeter", "Rückläufer", 5],
    ]);
    expect(result[2]).toMatchObject({ due: { day: "2026-11-28", label: "Zusagenfrist" } });
    expect(result[2].reason).toBe("Zusage vorbereiten · Zusagenfrist übermorgen");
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

  it("sichert bevorstehenden Terminen einen sichtbaren Platz vor älteren Wiedervorlagen", () => {
    const notes = Array.from({ length: 8 }, (_, index) => ({
      id: `note-${index}`, title: `Wiedervorlage ${index}`, type: "note",
      dueDate: "2026-11-20", personalAction: true, canSnooze: true,
    }));
    const appointment = { id: "termin", title: "Ausschuss", start_time: "2026-11-27T10:00:00+01:00",
      briefing_due_at: null, briefing_assignee_id: "me", briefing_status: "assigned", briefing_depth: "compact" };
    const promise = { ...report, id: "zusage", promise: "Unterlagen schicken", due_on: "2026-11-27" };
    const entries = buildTodayPriorities({ deadlines: notes, briefings: [appointment], reports: [promise] }, context);
    expect(entries.find(entry => entry.id === "briefing:termin")?.timeCritical).toBe(true);
    expect(entries.find(entry => entry.id === "report:zusage")?.timeCritical).toBe(true);
    expect(entries.find(entry => entry.id === "deadline:note:note-0")?.timeCritical).toBeUndefined();

    const selection = selectTodayPriorities(entries);
    expect([...selection.today, ...selection.additional]).toHaveLength(7);
    expect(selection.additional.map(entry => entry.id)).toEqual(expect.arrayContaining(["briefing:termin", "report:zusage"]));
    expect(selection.today).toHaveLength(5);
    expect(selection.hiddenUrgentCount).toBe(3);
  });

  it("respektiert Wiedervorlage und Snooze, macht aber einen Konflikt mit naher Endfrist sichtbar", () => {
    const hold = { next_action: "Unterlagen prüfen", stafette_resume_on: "2026-11-27" };
    const build = (id: string, due_date: string) => buildTodayPriorities({ tasks: [task(id, { ...hold, due_date })] }, context);

    // Ferne Endfrist: Die Wiedervorlage bleibt respektiert, es entsteht kein Eintrag.
    expect(build("fern", "2026-12-20")).toEqual([]);
    // Heute fällig, überfällig und bis übermorgen: derselbe Konflikt, im Fristband der Frist.
    const dueToday = build("heute", "2026-11-26");
    expect(dueToday).toHaveLength(1);
    expect(dueToday[0]).toMatchObject({ id: "task:heute", type: "Konflikt", rank: 0, group: "today" });
    expect(dueToday[0].reason).toBe("Wiedervorlage 27.11. · Endfrist heute");
    expect(dueToday[0].due?.day).toBe("2026-11-26");
    expect(dueToday[0].personalStep).toBeFalsy();
    expect(build("ueberfaellig", "2026-11-20")[0].reason).toContain("Endfrist überfällig");
    const soon = build("bald", "2026-11-28");
    expect(soon[0]).toMatchObject({ type: "Konflikt", rank: 4, group: "additional", timeCritical: true });

    // Ein Snooze wird genauso respektiert und derselbe Konflikt sichtbar.
    const snoozed = buildTodayPriorities({ tasks: [task("snooze", { due_date: "2026-11-26" })] },
      { ...context, snoozes: { snooze: "2026-11-29T09:00:00+01:00" } });
    expect(snoozed[0]).toMatchObject({ type: "Konflikt", rank: 0 });
    expect(snoozed[0].reason).toBe("Wiedervorlage 29.11. · Endfrist heute");
  });

  it("verdeckt eine heute fällige Schrittfrist nicht hinter einer Wiedervorlage", () => {
    const snoozed = buildTodayPriorities({ tasks: [task("schritt", {
      next_action: "Unterlagen prüfen", next_action_due: "2026-11-26",
    })] }, { ...context, snoozes: { schritt: "2026-12-03T09:00:00+01:00" } });
    expect(snoozed).toHaveLength(1);
    expect(snoozed[0]).toMatchObject({ id: "task:schritt", type: "Konflikt", rank: 0,
      due: { day: "2026-11-26", label: "Schrittfrist" } });
    expect(snoozed[0].reason).toBe("Wiedervorlage 03.12. · Schrittfrist heute");

    const overdue = buildTodayPriorities({ tasks: [task("alt", {
      next_action: "Prüfen", next_action_due: "2026-11-20",
    })] }, { ...context, snoozes: { alt: "2026-12-03T09:00:00+01:00" } });
    expect(overdue[0].type).toBe("Konflikt");
    expect(overdue[0].reason).toContain("Schrittfrist überfällig");

    // Eine erst morgen fällige Schrittfrist ist der Grund der Wiedervorlage, kein Widerspruch.
    expect(buildTodayPriorities({ tasks: [task("morgen", {
      next_action: "Prüfen", next_action_due: "2026-11-27", stafette_resume_on: "2026-11-27",
    })] }, context)).toEqual([]);
  });

  it("hält einen seit Tagen offenen eigenen Handlungsschritt unter den sieben sichtbaren Empfehlungen", () => {
    const deadlines = Array.from({ length: 8 }, (_, index) => ({
      id: `frist-${index}`, title: `Frist ${index}`, type: "case",
      dueDate: "2026-11-26", personalAction: true, canSnooze: true,
    }));
    const stalledStep = (id: string, created_at: string) => task(id, { created_at, next_action: "Unterlagen prüfen" });
    const entries = buildTodayPriorities({ deadlines, tasks: [
      stalledStep("alt", "2026-11-20T09:00:00+01:00"),
      stalledStep("frisch", "2026-11-26T09:00:00+01:00"),
    ] }, context);
    expect(entries.find(entry => entry.id === "task:alt")?.personalStep).toBe(true);
    expect(entries.find(entry => entry.id === "task:frisch")?.personalStep).toBe(true);
    // Ein Schritt ohne festgelegten nächsten Schritt bleibt eine reine Zuweisung.
    expect(buildTodayPriorities({ tasks: [task("ohne-schritt", { created_at: "2026-11-20T09:00:00+01:00" })] }, context)[0].personalStep)
      .toBe(false);

    const selection = selectTodayPriorities(entries, false, now);
    const visible = [...selection.today, ...selection.additional];
    expect(visible).toHaveLength(7);
    expect(visible.map(entry => entry.id)).toContain("task:alt");
    expect(visible.map(entry => entry.id)).not.toContain("task:frisch");
    // Der Schritt bleibt ein zusätzlicher Handlungsschritt ohne erfundene Frist und ohne Rangwechsel.
    expect(visible.find(entry => entry.id === "task:alt")).toMatchObject({
      rank: 7, group: "additional", personalStep: true,
    });
    expect(visible.find(entry => entry.id === "task:alt")?.due).toBeUndefined();
    expect(selection.hiddenUrgentCount).toBe(2);
    expect(selection.totalCount).toBe(10);
  });

  it("berücksichtigt länger ausbleibenden Fortschritt gestuft, ohne alle alten Schritte hochzustufen", () => {
    const deadlines = Array.from({ length: 8 }, (_, index) => ({
      id: `frist-${index}`, title: `Frist ${index}`, type: "case",
      dueDate: "2026-11-26", personalAction: true, canSnooze: true,
    }));
    const step = (id: string, created_at: string) => task(id, { created_at, next_action: "Unterlagen prüfen" });
    const visibleIds = (tasks: MyWorkTask[]) => {
      const selection = selectTodayPriorities(buildTodayPriorities({ deadlines, tasks }, context), false, now);
      return [...selection.today, ...selection.additional];
    };

    // Zwei Schritte mit deutlich langem Stillstand belegen zwei der sieben Plätze.
    const long = visibleIds([step("seit-acht", "2026-11-18T09:00:00+01:00"),
      step("seit-neun", "2026-11-17T09:00:00+01:00")]);
    expect(long).toHaveLength(7);
    expect(long.map(entry => entry.id)).toEqual(expect.arrayContaining(["task:seit-neun", "task:seit-acht"]));
    expect(long.filter(entry => entry.personalStep)).toHaveLength(2);

    // Der zweite Platz entsteht erst bei deutlich längerem Stillstand, nicht schon ab vier Tagen.
    const short = visibleIds([step("seit-vier", "2026-11-22T09:00:00+01:00"),
      step("seit-fuenf", "2026-11-21T09:00:00+01:00")]);
    expect(short).toHaveLength(7);
    expect(short.map(entry => entry.id)).toContain("task:seit-fuenf");
    expect(short.map(entry => entry.id)).not.toContain("task:seit-vier");

    // Auch bei vielen alten Schritten bleiben es höchstens zwei Plätze – die ältesten zuerst.
    const many = visibleIds([step("seit-sieben", "2026-11-19T09:00:00+01:00"),
      step("seit-acht", "2026-11-18T09:00:00+01:00"), step("seit-neun", "2026-11-17T09:00:00+01:00")]);
    expect(many.filter(entry => entry.personalStep).map(entry => entry.id).sort())
      .toEqual(["task:seit-acht", "task:seit-neun"]);
    expect(many).toHaveLength(7);
    for (const entry of many.filter(item => item.personalStep)) {
      expect(entry).toMatchObject({ rank: 7, group: "additional", due: undefined });
    }
  });

  it("reserviert keinen sichtbaren Platz für einen frischen eigenen Handlungsschritt", () => {
    const deadlines = Array.from({ length: 8 }, (_, index) => ({
      id: `frist-${index}`, title: `Frist ${index}`, type: "case",
      dueDate: "2026-11-26", personalAction: true, canSnooze: true,
    }));
    const entries = buildTodayPriorities({ deadlines, tasks: [
      task("frisch", { created_at: "2026-11-26T09:00:00+01:00", next_action: "Rückruf" }),
    ] }, context);
    const selection = selectTodayPriorities(entries, false, now);
    expect([...selection.today, ...selection.additional].map(entry => entry.id)).not.toContain("task:frisch");
    expect(selection.today).toHaveLength(7);
    expect(selection.hiddenUrgentCount).toBe(1);
  });

  it("ersetzt nichts, wenn bereits ein eigener Handlungsschritt sichtbar ist", () => {
    const deadlines = Array.from({ length: 6 }, (_, index) => ({
      id: `frist-${index}`, title: `Frist ${index}`, type: "case",
      dueDate: "2026-11-26", personalAction: true, canSnooze: true,
    }));
    const entries = buildTodayPriorities({ deadlines, tasks: [
      task("alt", { created_at: "2026-11-20T09:00:00+01:00", next_action: "Unterlagen prüfen" }),
      task("frisch", { created_at: "2026-11-25T09:00:00+01:00", next_action: "Rückruf" }),
    ] }, context);
    const selection = selectTodayPriorities(entries, false, now);
    const visible = [...selection.today, ...selection.additional].map(entry => entry.id);
    expect(visible).toHaveLength(7);
    expect(visible).toContain("task:alt");
    expect(visible).not.toContain("task:frisch");
    expect(selection.hiddenUrgentCount).toBe(0);
  });

  it("ordnet bei gleicher Frist und Wichtigkeit nach der Wirkung: blockierend, Verpflichtung, Korrektur", () => {
    const sameDue = { dueDate: "2026-11-28", personalAction: true, canSnooze: true };
    const result = buildTodayPriorities({ deadlines: [
      { id: "korrektur", title: "Veranstaltung prüfen", type: "eventPlanning", planningId: "plan", ...sameDue },
      { id: "verpflichtung", title: "Vorgang", type: "case", ...sameDue },
      { id: "blockierend", title: "Schritt", type: "caseAction", ...sameDue },
    ] }, context);
    expect(result.map(entry => entry.id)).toEqual([
      "deadline:caseAction:blockierend", "deadline:case:verpflichtung", "deadline:eventPlanning:korrektur",
    ]);
    // Alle drei bleiben im selben Fristband; die Wirkung macht nichts dringlicher.
    expect(result.map(entry => entry.rank)).toEqual([4, 4, 4]);

    const comparable = (id: string, impact: 0 | 1 | 2): TodayPriority => ({ id, source: id, title: id, type: "Test",
      rank: 4, group: "additional", since: "2026-11-20T09:00:00+01:00", impact, reason: "", action: "",
      due: { at: Date.parse("2026-11-27T18:00:00+01:00"), day: "2026-11-27", timed: true, label: "Frist" },
      target: { kind: "link", href: "/" } });
    expect([comparable("korrektur", 0), comparable("blockierend", 2), comparable("verpflichtung", 1)]
      .sort(compareTodayPriorities).map(entry => entry.id))
      .toEqual(["blockierend", "verpflichtung", "korrektur"]);
    // Ein älterer organisatorischer Punkt überholt keine blockierende Arbeit derselben Frist.
    expect([{ ...comparable("alt-korrektur", 0), since: "2026-11-01T09:00:00+01:00" }, comparable("blockierend", 2)]
      .sort(compareTodayPriorities).map(entry => entry.id))
      .toEqual(["blockierend", "alt-korrektur"]);
  });

  it("bevorzugt bei gleichem Rang den länger bestehenden Bedarf und nutzt das Alphabet zuletzt", () => {
    const result = buildTodayPriorities({ tasks: [
      task("neu", { title: "Alpha", created_at: "2026-11-25T09:00:00+01:00" }),
      task("alt", { title: "Zebra", created_at: "2026-11-10T09:00:00+01:00" }),
      task("gleich-alt", { title: "Anfang", created_at: "2026-11-10T09:00:00+01:00" }),
    ] }, context);
    expect(result.map(entry => entry.id)).toEqual(["task:gleich-alt", "task:alt", "task:neu"]);
    const unknown = buildTodayPriorities({ tasks: [task("alt", { title: "Zebra", created_at: "2026-11-10T09:00:00+01:00" })],
      decisions: [{ ...decision, id: "ohne", title: "Aaa" }, { ...decision, id: "neu", title: "Zzz", created_at: "2026-11-25T09:00:00+01:00" }] }, context);
    expect(unknown.map(entry => entry.id)).toEqual(["decision:neu", "decision:ohne", "task:alt"]);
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
