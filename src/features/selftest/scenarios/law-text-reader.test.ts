import { describe, expect, it } from "vitest";
import type { TestContext } from "../types";
import { lawTextReaderScenario } from "./law-text-reader";

const context = (): TestContext => ({
  runId: "logic-run",
  tenantId: "tenant",
  userId: "user",
  created: [],
  storageObjects: [],
  data: {},
  trackRecord: () => {},
  trackStorage: () => {},
});

describe("law-text-reader: getrennte Aufgabenpfade", () => {
  const step = lawTextReaderScenario.steps.find(
    (entry) => entry.id === "task-outcome-rules",
  );

  it("registriert den reinen Regelschritt", () => {
    expect(step?.kind).toBe("logic");
  });

  it("führt den Regelschritt erfolgreich aus", async () => {
    const result = await step!.run(context());
    expect(result.ok, result.message).toBe(true);
  });
});
