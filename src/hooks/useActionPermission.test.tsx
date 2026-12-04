import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const USER = "user-1";
const TENANT = "faction-1";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
}));

vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: USER } }) }));
vi.mock("@/hooks/useTenant", () => ({
  useTenant: () => ({
    currentTenant: { id: TENANT, name: "Fraktion", tenant_type: "fraktion", is_active: true },
  }),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { rpc: mocks.rpc },
}));

import { useActionPermission } from "./useActionPermission";

const online = (value: boolean) => {
  Object.defineProperty(window.navigator, "onLine", { configurable: true, value });
};

const wrapper = (client: QueryClient) => ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);

describe("useActionPermission offline", () => {
  afterEach(() => online(true));

  it("wertet ein zwischengespeichertes Recht offline nicht als Freigabe", () => {
    online(false);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(
      ["action-permission", USER, TENANT, "fraktion.workspace.read"],
      true,
    );

    const { result } = renderHook(
      () => useActionPermission("fraktion.workspace.read"),
      { wrapper: wrapper(client) },
    );

    expect(result.current.allowed).toBe(false);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
