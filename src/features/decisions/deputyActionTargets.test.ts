import { describe, expect, it } from "vitest";
import { deputyActionTarget } from "./deputyActionTargets";

describe("Ziel einer Erinnerung aus „Beim Abgeordneten“", () => {
  it("führt Freigaben aus der Unterschriftenmappe zum genauen Vorgang", () => {
    const press = deputyActionTarget("press", "press-1");
    expect(press).toBe("/mywork?tab=dashboard&folderEntry=press%3Apress-1#unterschriftenmappe");
    expect(deputyActionTarget("social", "item-2")).toContain("folderEntry=social%3Aitem-2");
    expect(deputyActionTarget("protocol", "meeting-3")).toContain("folderEntry=protocol%3Ameeting-3");
  });

  it("öffnet Brief, Briefing, Terminanfrage und Antrag an ihrer Stelle", () => {
    expect(deputyActionTarget("letter", "letter-1")).toBe("/letters/letter-1");
    expect(deputyActionTarget("briefing", "appointment-1")).toBe("/appointment-preparation/appointment-1");
    expect(deputyActionTarget("appointment_request", "request-1")).toBe("/mywork?tab=dashboard&appointmentRequest=request-1");
    expect(deputyActionTarget("leave", "leave-1")).toBe("/employee?tab=overview&leaveRequest=leave-1");
    expect(deputyActionTarget("case_item", "case-1")).toBe("/vorgaenge/case-1");
    expect(deputyActionTarget("employee_meeting_request", "req-1")).toBe("/employee?tab=overview");
  });

  it("führt Entscheidungen und Aufgaben an die gewohnten Ziele und fällt sonst auf das Dashboard zurück", () => {
    expect(deputyActionTarget("decision", "decision-1")).toBe("/decisions?highlight=decision-1&respond=1");
    expect(deputyActionTarget("task", "task-1")).toBe("/tasks?highlight=task-1");
    expect(deputyActionTarget("unbekannt", "x")).toBe("/mywork?tab=dashboard");
  });
});
