import { describe, expect, it } from "vitest";
import type { TestContext } from "../types";
import { appointmentBriefingLifecycleScenario } from "./appointment-briefing-lifecycle";

const context = (): TestContext => ({
  runId: "logic-run", tenantId: "tenant", userId: "user",
  created: [], storageObjects: [], data: {},
  trackRecord: () => {}, trackStorage: () => {},
});

const logicIds = [
  "appointment-dashboard-sources", "appointment-focus-precedence-changes", "briefing-role-approval",
  "mobile-focus-layout", "appointment-focus-timing", "office-debrief-memory-handoff",
  "appointment-briefing-key-points", "today-priorities",
];

describe("appointment-briefing-lifecycle: reine Regeln", () => {
  for (const step of appointmentBriefingLifecycleScenario.steps.filter(step => logicIds.includes(step.id))) {
    it(step.label, async () => {
      const result = await step.run(context());
      expect(result.ok, result.message).toBe(true);
    });
  }

  it("prüft Datenvorrang, Rollen, Freigaben, externe Termine, Ladefehler und Abfahrtskonflikte", () => {
    const ids = new Set(appointmentBriefingLifecycleScenario.steps.map(step => step.id));
    for (const id of logicIds) expect(ids.has(id), `Schritt ${id} fehlt`).toBe(true);
    expect(appointmentBriefingLifecycleScenario.steps.find(step => step.id === "appointment-tenant-boundary")?.kind).toBe("workflow");
  });
});
