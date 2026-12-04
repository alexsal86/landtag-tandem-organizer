// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/utils/debugConsole", () => ({ debugConsole: { error: vi.fn() } }));

import { setActiveTenantScope } from "@/integrations/supabase/tenantScope";
import { decisionQueryKey, resolveDecisionTenant } from "./api";

describe("decision request context", () => {
  beforeEach(() => setActiveTenantScope(null));

  it("prefers the explicit target over the active scope", () => {
    setActiveTenantScope({ userId: "user-1", tenantId: "active-office" });
    expect(resolveDecisionTenant({ tenantId: "parallel-office" })).toBe("parallel-office");
    expect(resolveDecisionTenant(undefined, "legacy-office")).toBe("legacy-office");
    expect(resolveDecisionTenant()).toBe("active-office");
  });

  it("keeps the same target in query keys", () => {
    setActiveTenantScope({ userId: "user-1", tenantId: "active-office" });
    expect(decisionQueryKey({ tenantId: "parallel-office" }, null, "decisions", "open"))
      .toEqual(["decisions", "parallel-office", "open"]);
  });

  it("fails without any tenant", () => {
    expect(() => resolveDecisionTenant()).toThrow("Kein Mandant ausgewählt.");
  });
});
