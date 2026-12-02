import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

import { MAX_DECISION_CHILD_FILTER_IDS, decisionChildRealtimeFilter } from "./useDecisionChildRealtime";

describe("decisionChildRealtimeFilter", () => {
  it("abonniert ohne bekannte Entscheidungs-IDs nicht", () => {
    expect(decisionChildRealtimeFilter([])).toBeNull();
  });

  it("filtert auf die geladenen IDs und entfernt Duplikate", () => {
    expect(decisionChildRealtimeFilter(["zweite", "erste", "erste"])).toBe("decision_id=in.(zweite,erste)");
  });

  it("nutzt den Filter bis zur Obergrenze", () => {
    const ids = Array.from({ length: MAX_DECISION_CHILD_FILTER_IDS }, (_, index) => `id-${index}`);
    expect(decisionChildRealtimeFilter(ids)).toBe(`decision_id=in.(${ids.join(",")})`);
  });

  it("abonniert oberhalb der Obergrenze bewusst nicht", () => {
    const ids = Array.from({ length: MAX_DECISION_CHILD_FILTER_IDS + 1 }, (_, index) => `id-${index}`);
    expect(decisionChildRealtimeFilter(ids)).toBeNull();
  });
});
