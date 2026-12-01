import { describe, expect, it } from "vitest";
import { deadlinesDuringAbsence, handoverOpenCount, isHandoverOverdue } from "./leaveHandover";

const today = new Date("2026-12-01T09:00:00");

describe("leaveHandover", () => {
  it("zählt nur offene Übergabe-Punkte", () => {
    expect(handoverOpenCount([
      { completed: false, due_on: "2026-12-13" },
      { completed: true, due_on: null },
    ])).toBe(1);
  });

  it("meldet Rückstand erst vor der Frist, nicht am Fälligkeitstag", () => {
    expect(isHandoverOverdue({ completed: false, due_on: "2026-11-30" }, today)).toBe(true);
    expect(isHandoverOverdue({ completed: false, due_on: "2026-12-01" }, today)).toBe(false);
    expect(isHandoverOverdue({ completed: false, due_on: "2026-12-13" }, today)).toBe(false);
  });

  it("erledigte oder fristlose Punkte sind nie überfällig", () => {
    expect(isHandoverOverdue({ completed: true, due_on: "2026-11-01" }, today)).toBe(false);
    expect(isHandoverOverdue({ completed: false, due_on: null }, today)).toBe(false);
  });

  it("nimmt nur offene Fristen im Abwesenheitszeitraum auf", () => {
    const result = deadlinesDuringAbsence([
      { status: "todo", dueDate: "2026-12-13" },
      { status: "todo", dueDate: "2026-12-14" },
      { status: "done", dueDate: "2026-12-16" },
      { status: "cancelled", dueDate: "2026-12-16" },
      { status: "todo", dueDate: "2026-12-19" },
      { status: "todo", dueDate: null },
    ], { start: "2026-12-14", end: "2026-12-18" });

    expect(result.map((deadline) => deadline.dueDate)).toEqual(["2026-12-14"]);
  });
});
