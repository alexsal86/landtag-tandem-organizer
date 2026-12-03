import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useAdministrationAccess } from "./useAdministrationAccess";

const mock = vi.hoisted(() => ({ rpc: vi.fn(), membership: vi.fn(), platform: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: mock.rpc } }));
vi.mock("@/utils/debugConsole", () => ({ debugConsole: { error: vi.fn() } }));
beforeEach(() => {
  mock.platform.mockReset().mockResolvedValue({ data: false, error: null });
  mock.membership.mockReset().mockResolvedValue({ data: "bueroleitung", error: null });
  mock.rpc.mockReset().mockImplementation((name: string) => name === "is_superadmin" ? mock.platform() : mock.membership());
});

describe("administration access resolution", () => {
  it("waits for auth and tenant loading, then checks the selected tenant", async () => {
    const { result, rerender } = renderHook(({ waiting }) => useAdministrationAccess("user", "office", waiting), { initialProps: { waiting: true } });
    expect(result.current.checkingAdmin).toBe(true);
    expect(mock.rpc).not.toHaveBeenCalled();
    rerender({ waiting: false });
    await waitFor(() => expect(result.current.checkingAdmin).toBe(false));
    expect(result.current.isAdmin).toBe(true);
    expect(result.current.isSuperAdmin).toBe(false);
    expect(mock.rpc).toHaveBeenCalledWith("get_current_tenant_role", { _tenant_id: "office" });
  });

  it("keeps access pending until the platform check completes", async () => {
    let finish!: (value: { data: boolean; error: null }) => void;
    mock.platform.mockReturnValue(new Promise(resolve => { finish = resolve; }));
    const { result } = renderHook(() => useAdministrationAccess("user", "office", false));
    expect(result.current.checkingAdmin).toBe(true);
    expect(result.current.isSuperAdmin).toBe(false);
    await act(async () => finish({ data: true, error: null }));
    expect(result.current.checkingAdmin).toBe(false);
    expect(result.current.isSuperAdmin).toBe(true);
  });

  it("revokes old access immediately on a tenant change and ignores stale responses", async () => {
    let finish!: (value: { data: string; error: null }) => void;
    mock.membership.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }))
      .mockResolvedValueOnce({ data: "mitarbeiter", error: null });
    const { result, rerender } = renderHook(({ tenant }) => useAdministrationAccess("user", tenant, false), { initialProps: { tenant: "old" } });
    rerender({ tenant: "new" });
    expect(result.current.isAdmin).toBe(false);
    await waitFor(() => expect(result.current.checkingAdmin).toBe(false));
    await act(async () => finish({ data: "abgeordneter", error: null }));
    expect(result.current.isAdmin).toBe(false);
  });

  it("denies access on a query error", async () => {
    mock.membership.mockResolvedValue({ data: null, error: { message: "offline" } });
    const { result } = renderHook(() => useAdministrationAccess("user", "office", false));
    await waitFor(() => expect(result.current.error).toBe(true));
    expect(result.current.isAdmin).toBe(false);
  });

  it("clears privileges on logout and allows platform admins without a tenant", async () => {
    mock.platform.mockResolvedValue({ data: true, error: null });
    const { result, rerender } = renderHook(({ user }) => useAdministrationAccess(user, undefined, false), { initialProps: { user: "admin" as string | undefined } });
    await waitFor(() => expect(result.current.isSuperAdmin).toBe(true));
    expect(mock.membership).not.toHaveBeenCalled();
    rerender({ user: undefined });
    expect(result.current.isAdmin).toBe(false);
    expect(result.current.isSuperAdmin).toBe(false);
  });
});
