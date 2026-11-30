import { describe, expect, it } from "vitest";
import {
  caseClosureReason, closedReasonFor, closedSubject, noteClosureReason, taskClosureReason,
  type CaseClosureRow, type TaskClosureRow,
} from "./closedPriorities";

const now = new Date(2026, 10, 26, 10).getTime();
const me = "ich";

const task = (patch: Partial<TaskClosureRow> = {}): TaskClosureRow => ({
  id: "t1", status: "todo", assigned_to: me, user_id: "andere", ball_assignee_id: null,
  stafette_resume_on: null, task_assignees: [{ user_id: me }], ...patch,
});

const item = (patch: Partial<CaseClosureRow> = {}): CaseClosureRow => ({
  id: "c1", status: "in_klaerung", ball_owner: "office", owner_user_id: me,
  next_action_label: null, next_action_due_at: null, next_action_assignee_id: null, ...patch,
});

describe("Grund einer verschwundenen Empfehlung", () => {
  it("liest die Quelle aus der Empfehlungs-ID", () => {
    expect(closedSubject("task:t1")).toEqual({ kind: "task", id: "t1" });
    expect(closedSubject("case:c1")).toEqual({ kind: "case", id: "c1" });
    expect(closedSubject("clarify:task:t1")).toEqual({ kind: "task", id: "t1" });
    expect(closedSubject("clarify:case:c1")).toEqual({ kind: "case", id: "c1" });
    expect(closedSubject("deadline:note:n1")).toEqual({ kind: "note", id: "n1" });
    expect(closedSubject("deadline:caseAction:c1")).toEqual({ kind: "case", id: "c1" });
    expect(closedSubject("deadline:case:c1")).toEqual({ kind: "case", id: "c1" });
    // Ohne belastbare Quelle bleibt der Eintrag ohne Zuordnung.
    expect(closedSubject("decision:d1")).toBeNull();
    expect(closedSubject("deadline:eventPlanning:p1")).toBeNull();
    expect(closedSubject("briefing:b1")).toBeNull();
  });

  it("belegt ohne lesbare Quelle keinen Grund", () => {
    expect(closedReasonFor({ found: false })).toBeNull();
  });

  it("ordnet Abschluss vor Zurückstellung vor Übergabe vor Wegfall des Anlasses", () => {
    expect(closedReasonFor({ found: true, closed: true, onHold: true, mine: false })).toBe("erledigt");
    expect(closedReasonFor({ found: true, onHold: true, mine: false })).toBe("zurueckgestellt");
    expect(closedReasonFor({ found: true, mine: false })).toBe("uebergeben");
    expect(closedReasonFor({ found: true, mine: true })).toBe("nicht_mehr_relevant");
  });

  it("erkennt erledigte, übergebene, zurückgestellte und nicht mehr relevante Aufgaben", () => {
    expect(taskClosureReason(task({ status: "completed" }), { userId: me, now })).toBe("erledigt");
    expect(taskClosureReason(task({ status: "cancelled", ball_assignee_id: "du" }), { userId: me, now })).toBe("erledigt");
    expect(taskClosureReason(task({ stafette_resume_on: "2026-12-04T00:00:00Z" }), { userId: me, now })).toBe("zurueckgestellt");
    expect(taskClosureReason(task(), { userId: me, now, snoozedUntil: "2026-12-02T12:00:00Z" })).toBe("zurueckgestellt");
    expect(taskClosureReason(task({ ball_assignee_id: "du" }), { userId: me, now })).toBe("uebergeben");
    expect(taskClosureReason(task({ assigned_to: "du", user_id: "du", task_assignees: [] }), { userId: me, now })).toBe("uebergeben");
    // Offen, weiter bei mir, ohne Anlass für eine Empfehlung: Frist oder Dringlichkeit entfallen.
    expect(taskClosureReason(task(), { userId: me, now })).toBe("nicht_mehr_relevant");
  });

  it("erkennt erledigte, übergebene und zurückgestellte Vorgänge", () => {
    expect(caseClosureReason(item({ status: "erledigt" }), { userId: me, now })).toBe("erledigt");
    expect(caseClosureReason(item({ status: "archiviert" }), { userId: me, now })).toBe("erledigt");
    expect(caseClosureReason(item({ ball_owner: "snoozed" }), { userId: me, now })).toBe("zurueckgestellt");
    expect(caseClosureReason(item({ next_action_label: "Antwort abwarten", next_action_due_at: "2026-12-04T12:00:00Z" }), { userId: me, now }))
      .toBe("zurueckgestellt");
    expect(caseClosureReason(item({ next_action_assignee_id: "du" }), { userId: me, now })).toBe("uebergeben");
    expect(caseClosureReason(item({ owner_user_id: "du" }), { userId: me, now })).toBe("uebergeben");
    expect(caseClosureReason(item(), { userId: me, now })).toBe("nicht_mehr_relevant");
  });

  it("erkennt archivierte und zurückgestellte Notizen", () => {
    expect(noteClosureReason({ id: "n1", is_archived: true, follow_up_date: "2026-12-04" }, { userId: me, now })).toBe("erledigt");
    expect(noteClosureReason({ id: "n1", is_archived: false, follow_up_date: "2026-12-04" }, { userId: me, now })).toBe("zurueckgestellt");
    // Wiedervorlage entfernt: der Anlass für die Empfehlung ist entfallen, die Notiz bleibt offen.
    expect(noteClosureReason({ id: "n1", is_archived: false, follow_up_date: null }, { userId: me, now })).toBe("nicht_mehr_relevant");
  });
});
