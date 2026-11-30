import { describe, expect, it } from "vitest";
import { openPlanningSteps, type PlanningStepPlanning } from "./todaySteps";

const planning = (fields: Partial<PlanningStepPlanning> = {}): PlanningStepPlanning => ({
  id: "plan",
  title: "Bürgerdialog",
  user_id: "leitung",
  confirmed_date: "2026-11-26T18:00:00+01:00",
  is_archived: false,
  is_completed: false,
  event_planning_checklist_items: [
    { id: "offen", title: "Technik prüfen", is_completed: false, type: "item" },
    { id: "fertig", title: "Raum buchen", is_completed: true, type: "item" },
    { id: "phase", title: "Ablauf", is_completed: false, type: "phase_start" },
  ],
  ...fields,
});

describe("offene Checklistenpunkte der Veranstaltungsplanung", () => {
  it("includes only open points of plannings the person leads or may edit", () => {
    expect(openPlanningSteps([planning()], new Set(), "leitung").map(step => step.id)).toEqual(["offen"]);
    expect(openPlanningSteps([planning()], new Set(), "mitarbeit")).toEqual([]);
    expect(openPlanningSteps([planning()], new Set(["plan"]), "mitarbeit").map(step => step.id)).toEqual(["offen"]);
  });

  it("skips completed points, section markers and inactive plannings", () => {
    expect(openPlanningSteps([planning({ is_archived: true })], new Set(), "leitung")).toEqual([]);
    expect(openPlanningSteps([planning({ is_completed: true })], new Set(), "leitung")).toEqual([]);
    expect(openPlanningSteps([planning({ event_planning_checklist_items: [
      { id: "fertig", title: "Raum buchen", is_completed: true, type: "item" },
      { id: "phase", title: "Ablauf", is_completed: false, type: "phase_start" },
      { id: "leer", title: "   ", is_completed: false, type: "item" },
    ] })], new Set(), "leitung")).toEqual([]);
  });

  it("keeps one entry per point, carries the event date and survives a missing date", () => {
    const steps = openPlanningSteps([planning(), planning()], new Set(["plan"]), "leitung");
    expect(steps).toEqual([{
      id: "offen", planningId: "plan", planningTitle: "Bürgerdialog",
      title: "Technik prüfen", eventDate: "2026-11-26T18:00:00+01:00",
    }]);
    expect(openPlanningSteps([planning({ confirmed_date: null })], new Set(), "leitung")[0].eventDate).toBeNull();
  });
});
