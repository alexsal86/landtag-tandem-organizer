import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { PropsWithChildren } from "react";
import { expect, it, vi } from "vitest";
import { useMyWorkNewCounts } from "./useMyWorkNewCounts";

const mock = vi.hoisted(() => ({
  rpc: vi.fn(),
  currentTenant: { id: "buero-a", tenant_type: "buero", is_active: true },
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: mock.rpc } }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "konto" } }) }));
vi.mock("@/hooks/useTenant", () => ({ useTenant: () => ({ currentTenant: mock.currentTenant }) }));

it("speichert Neu-Zähler je Konto und Büro und fragt in der Fraktion keine Büro-Zähler ab", async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  function Wrapper({ children }: PropsWithChildren) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  }
  mock.rpc.mockResolvedValueOnce({ data: { tasks: 4 }, error: null })
    .mockResolvedValueOnce({ data: { tasks: 1 }, error: null });
  const { result, rerender } = renderHook(useMyWorkNewCounts, { wrapper: Wrapper });
  await waitFor(() => expect(result.current.newCounts.tasks).toBe(4));

  mock.currentTenant = { id: "buero-b", tenant_type: "buero", is_active: true };
  rerender();
  await waitFor(() => expect(result.current.newCounts.tasks).toBe(1));
  expect(client.getQueryData(["my-work-new-counts", "konto", "buero-a"])).toMatchObject({ tasks: 4 });

  mock.currentTenant = { id: "fraktion", tenant_type: "fraktion", is_active: true };
  rerender();
  expect(result.current.newCounts.tasks).toBe(0);
  expect(mock.rpc.mock.calls).toEqual([
    ["get_my_work_new_counts", { p_user_id: "konto", p_tenant_id: "buero-a", p_contexts: undefined }],
    ["get_my_work_new_counts", { p_user_id: "konto", p_tenant_id: "buero-b", p_contexts: undefined }],
  ]);
});
