import { expect, it, vi } from "vitest";
import type { TestContext } from "../types";

const client = vi.hoisted(() => {
  const rpc = vi.fn<(fn: string, args?: Record<string, unknown>) => Promise<unknown>>();
  return {
    rpc,
    from: vi.fn(() => ({
      insert: vi.fn(async () => ({ data: null, error: { code: "42501" } })),
    })),
  };
});
vi.mock("@/integrations/supabase/client", () => ({ supabase: client }));

import { legislativeMemoryScenario } from "./legislative-memory";

it("führt Deep-Link-, Lebenszyklus- und Zugriffsgrenzen-Schritte aus", async () => {
  client.rpc.mockImplementation(async fn => {
    if (fn === "legislative_memory_selftest") {
      return {
        data: {
          ok: true,
          mode: "rollback",
          checks: { law_created: true, law_restored: true },
          unverified: [],
        },
        error: null,
      };
    }
    return { data: null, error: { code: "42501" } };
  });

  const context: TestContext = {
    runId: "legislative-memory-test",
    tenantId: "office",
    userId: "user",
    data: {},
    created: [],
    storageObjects: [],
    trackRecord: vi.fn(),
    trackStorage: vi.fn(),
  };

  const results = new Map<string, unknown>();
  for (const step of legislativeMemoryScenario.steps) {
    const result = await step.run(context);
    expect(result, step.label).toMatchObject({ ok: true });
    results.set(step.id, result);
  }

  // Die Zugriffsgrenzen nennen die tatsächlichen Codes der fremden
  // Mandantenabfragen und direkten Schreibpfade in details.errors.
  expect(results.get("access-boundaries")).toMatchObject({
    details: {
      errors: {
        foreignLaws: "42501",
        foreignKnowledge: "42501",
        directLaw: "42501",
        directLink: "42501",
      },
    },
  });
  expect(context.trackRecord).not.toHaveBeenCalled();
  expect(context.trackStorage).not.toHaveBeenCalled();
});
