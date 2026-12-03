import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const inner = vi.fn(async (_fn: string, _args?: Record<string, unknown>) => ({
    data: [],
    error: null,
  }));
  const supabase = {
    rest: { rpc: inner },
    rpc: vi.fn(function (
      this: { rest: { rpc: typeof inner } },
      fn: string,
      args?: Record<string, unknown>,
    ) {
      // Der echte Supabase-Client greift hier auf this.rest zu.
      return this.rest.rpc(fn, args);
    }),
  };
  return { inner, supabase };
});

vi.mock("@/integrations/supabase/client", () => ({ supabase: mocks.supabase }));

import { getAdminSources } from "../api";

describe("legal-admin api", () => {
  it("ruft supabase.rpc gebunden auf und verliert this.rest nicht", async () => {
    await expect(getAdminSources()).resolves.toEqual([]);
    expect(mocks.inner).toHaveBeenCalledWith("legal_corpus_admin_sources", {});
  });
});
