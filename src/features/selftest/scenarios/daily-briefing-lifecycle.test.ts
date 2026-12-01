import { describe, expect, it } from "vitest";
import type { TestContext } from "../types";
import { dailyBriefingLifecycleScenario } from "./daily-briefing-lifecycle";

const context = (): TestContext => ({
  runId: "logic-run", tenantId: "tenant", userId: "user",
  created: [], storageObjects: [], data: {},
  trackRecord: () => {}, trackStorage: () => {},
});

const logicIds = [
  "relative-read-day", "read-ahead", "collapse-read-briefing",
  "read-receipt-time", "date-chips", "appointment-readiness", "office-preparation-window",
];

describe("daily-briefing-lifecycle: reine Regeln", () => {
  for (const step of dailyBriefingLifecycleScenario.steps.filter(step => logicIds.includes(step.id))) {
    it(step.label, async () => {
      const result = await step.run(context());
      expect(result.ok, result.message).toBe(true);
    });
  }

  it("prüft Terminübersicht, Ausfüllstand und fehlende Angaben", () => {
    const ids = new Set(dailyBriefingLifecycleScenario.steps.map(step => step.id));
    for (const id of logicIds) expect(ids.has(id), `Schritt ${id} fehlt`).toBe(true);
    expect(dailyBriefingLifecycleScenario.steps.find(step => step.id === "appointment-readiness")?.kind).toBe("logic");
  });
});
