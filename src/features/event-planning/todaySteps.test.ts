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
  it("empfiehlt nur der Planungsleitung und zugewiesenen Personen offene Punkte", () => {
    expect(openPlanningSteps([planning()], "leitung").map(step => step.id)).toEqual(["offen"]);
    // Allgemeines Bearbeitungsrecht an der Planung reicht nicht.
    expect(openPlanningSteps([planning()], "mitarbeit")).toEqual([]);
    // Eine offene Unteraufgabe begründet die Verantwortung für genau diesen Punkt.
    expect(openPlanningSteps([planning()], "mitarbeit", new Set(["offen"])).map(step => step.id)).toEqual(["offen"]);
    // Erledigte Punkte bleiben draußen, auch wenn eine Unteraufgabe zugeordnet ist.
    expect(openPlanningSteps([planning()], "mitarbeit", new Set(["fertig"]))).toEqual([]);
  });

  it("carries the item's fachlich geplante Vorlaufzeit", () => {
    const steps = openPlanningSteps([planning({ event_planning_checklist_items: [
      { id: "frueh", title: "Einladungen", is_completed: false, type: "item", relative_due_days: -30 },
      { id: "spaet", title: "Nachbereiten", is_completed: false, type: "item", relative_due_days: 2 },
    ] })], "leitung");
    expect(steps.map(step => [step.id, step.relativeDueDays])).toEqual([["frueh", -30], ["spaet", 2]]);
  });

  it("skips completed points, section markers and inactive plannings", () => {
    expect(openPlanningSteps([planning({ is_archived: true })], "leitung")).toEqual([]);
    expect(openPlanningSteps([planning({ is_completed: true })], "leitung")).toEqual([]);
    expect(openPlanningSteps([planning({ event_planning_checklist_items: [
      { id: "fertig", title: "Raum buchen", is_completed: true, type: "item" },
      { id: "phase", title: "Ablauf", is_completed: false, type: "phase_start" },
      { id: "leer", title: "   ", is_completed: false, type: "item" },
    ] })], "leitung")).toEqual([]);
  });

  it("keeps one entry per point, carries the event date and survives a missing date", () => {
    const steps = openPlanningSteps([planning(), planning()], "leitung");
    expect(steps).toEqual([{
      id: "offen", planningId: "plan", planningTitle: "Bürgerdialog",
      title: "Technik prüfen", eventDate: "2026-11-26T18:00:00+01:00", relativeDueDays: null,
      othersWaiting: false,
    }]);
    expect(openPlanningSteps([planning({ confirmed_date: null })], "leitung")[0].eventDate).toBeNull();
  });

  it("kennzeichnet Punkte, auf die andere Personen warten", () => {
    expect(openPlanningSteps([planning()], "leitung", new Set(), new Set(["offen"]))[0].othersWaiting).toBe(true);
    expect(openPlanningSteps([planning()], "leitung", new Set(), new Set(["fertig"]))[0].othersWaiting).toBe(false);
  });
});
