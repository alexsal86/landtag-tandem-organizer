import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { PropsWithChildren } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useResolvedUserRole } from "./useResolvedUserRole";

const mock = vi.hoisted(() => ({
  rpc: vi.fn(),
  currentTenant: { id: "buero-a", tenant_type: "buero", is_active: true },
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: mock.rpc } }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "user" } }) }));
vi.mock("@/hooks/useTenant", () => ({ useTenant: () => ({ currentTenant: mock.currentTenant }) }));

function mountRole() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  function Wrapper({ children }: PropsWithChildren) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  }
  return renderHook(useResolvedUserRole, { wrapper: Wrapper });
}

beforeEach(() => {
  mock.currentTenant = { id: "buero-a", tenant_type: "buero", is_active: true };
  mock.rpc.mockReset();
});

describe("mandantengebundene Rollenauflösung", () => {
  it("verliert Bürorechte beim Wechsel in die Fraktion", async () => {
    mock.rpc.mockResolvedValueOnce({ data: "abgeordneter", error: null })
      .mockResolvedValueOnce({ data: "fraktionsgeschaeftsfuehrer", error: null });
    const { result, rerender } = mountRole();
    await waitFor(() => expect(result.current.hasAdminAccess).toBe(true));
    mock.currentTenant = { id: "fraktion", tenant_type: "fraktion", is_active: true };
    rerender();
    expect(result.current.hasAdminAccess).toBe(false);
    await waitFor(() => expect(result.current.fraktionRole).toBe("fraktionsgeschaeftsfuehrer"));
    expect(result.current.role).toBeNull();
    expect(result.current.isAdminClaim).toBe(false);
    expect(mock.rpc.mock.calls).toEqual([
      ["get_current_tenant_role", { _tenant_id: "buero-a" }],
      ["get_current_tenant_role", { _tenant_id: "fraktion" }],
    ]);
  });

  it("akzeptiert weder eine falsche Rollenfamilie noch einen Fehler als Freigabe", async () => {
    mock.currentTenant = { id: "fraktion", tenant_type: "fraktion", is_active: true };
    mock.rpc.mockResolvedValueOnce({ data: "abgeordneter", error: null })
      .mockResolvedValueOnce({ data: null, error: new Error("offline") });
    const { result, rerender } = mountRole();
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.role).toBeNull();
    expect(result.current.fraktionRole).toBeNull();
    expect(result.current.hasAdminAccess).toBe(false);
    mock.currentTenant = { id: "buero-b", tenant_type: "buero", is_active: true };
    rerender();
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.hasAdminAccess).toBe(false);
    expect(mock.rpc).toHaveBeenCalledTimes(2);
  });
});
