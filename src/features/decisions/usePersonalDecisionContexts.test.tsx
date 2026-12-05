import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const USER = "user-1";
const OFFICE = "office-1";
const FACTION = "faction-1";

const mocks = vi.hoisted(() => {
  const channel = {
    on: vi.fn(),
    subscribe: vi.fn(),
  };
  channel.on.mockReturnValue(channel);
  channel.subscribe.mockReturnValue(channel);
  return {
    rpc: vi.fn(),
    channel,
    createChannel: vi.fn((_name: string) => channel),
    removeChannel: vi.fn(),
    user: { id: "user-1" },
    currentTenant: { id: "office-1", name: "Büro", tenant_type: "buero", is_active: true },
    memberships: [{
      tenant_id: "faction-1",
      user_id: "user-1",
      is_active: true,
      role: "fraktionsmitglied",
      tenant: { id: "faction-1", name: "Fraktion", tenant_type: "fraktion", is_active: true, settings: {} },
    }],
  };
});

vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: mocks.user }) }));
vi.mock("@/hooks/useTenant", () => ({
  useTenant: () => ({
    currentTenant: mocks.currentTenant,
    memberships: mocks.memberships,
    loading: false,
  }),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: mocks.rpc,
    channel: mocks.createChannel,
    removeChannel: mocks.removeChannel,
  },
}));

import { usePersonalDecisionContexts } from "./usePersonalDecisionContexts";

const online = (value: boolean) => {
  Object.defineProperty(window.navigator, "onLine", { configurable: true, value });
};

const wrapper = (client: QueryClient) => ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);

const OFFICE_CONTEXT = { id: "office-1", name: "Büro", tenant_type: "buero", is_active: true };
const FACTION_CONTEXT = { id: "faction-1", name: "Fraktion", tenant_type: "fraktion", is_active: true, settings: {} };

describe("usePersonalDecisionContexts", () => {
  afterEach(() => {
    mocks.createChannel.mockReset().mockImplementation(() => mocks.channel);
    online(true);
    mocks.rpc.mockReset();
    mocks.currentTenant = OFFICE_CONTEXT;
    mocks.memberships = [{
      tenant_id: FACTION,
      user_id: USER,
      is_active: true,
      role: "fraktionsmitglied",
      tenant: FACTION_CONTEXT,
    }];
  });

  it("isoliert gleichzeitige Dashboard-Abonnements und räumt nur den eigenen Kanal auf", () => {
    online(true);
    mocks.memberships = [];
    const channels = new Map<string, typeof mocks.channel>();
    mocks.createChannel.mockImplementation((name) => {
      const existing = channels.get(name);
      if (existing) return existing;
      let subscribed = false;
      const channel = {
        on: vi.fn(() => {
          if (subscribed) throw new Error("cannot add callbacks after subscribe()");
          return channel;
        }),
        subscribe: vi.fn(() => {
          subscribed = true;
          return channel;
        }),
      };
      channels.set(name, channel);
      return channel;
    });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const first = renderHook(() => usePersonalDecisionContexts(), { wrapper: wrapper(client) });
    const second = renderHook(() => usePersonalDecisionContexts(), { wrapper: wrapper(client) });

    expect(channels.size).toBe(2);
    const [firstChannel, secondChannel] = [...channels.values()];
    for (const channel of channels.values()) {
      expect(channel.on).toHaveBeenCalledWith(
        "postgres_changes",
        { event: "*", schema: "public", table: "user_tenant_memberships", filter: `user_id=eq.${USER}` },
        expect.any(Function),
      );
      expect(channel.subscribe).toHaveBeenCalledTimes(1);
    }
    mocks.removeChannel.mockClear();
    first.unmount();
    expect(mocks.removeChannel).toHaveBeenCalledExactlyOnceWith(firstChannel);
    second.unmount();
    expect(mocks.removeChannel).toHaveBeenLastCalledWith(secondChannel);
  });

  it("lädt den Fraktionsmandanten auch ohne Büromitgliedschaft", async () => {
    online(true);
    mocks.currentTenant = FACTION_CONTEXT;
    mocks.rpc.mockImplementation(() => ({
      setHeader: () => Promise.resolve({
        data: { read: true, vote: true, cosign: true, manage: false },
        error: null,
      }),
    }));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    const { result } = renderHook(() => usePersonalDecisionContexts(), {
      wrapper: wrapper(client),
    });

    await waitFor(() => expect(result.current.factionContexts).toHaveLength(1));
    expect(result.current.officeContext).toBeNull();
    expect(result.current.contexts.map((context) => context.tenantId)).toEqual([FACTION]);
    expect(result.current.factionContexts[0]).toMatchObject({
      tenantId: FACTION,
      canVote: true,
      canCosign: true,
      canManage: false,
    });
  });

  it("blendet persönliche Fraktionskontexte beim Offline-Wechsel aus", () => {
    online(true);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(
      ["personal-decision-contexts", USER, OFFICE, [FACTION]],
      [{
        tenantId: FACTION,
        tenantName: "Fraktion",
        tenantType: "fraktion",
        canVote: true,
        canCosign: true,
        canManage: false,
      }],
    );

    const { result } = renderHook(() => usePersonalDecisionContexts(), {
      wrapper: wrapper(client),
    });
    expect(result.current.factionContexts.map((context) => context.tenantId)).toEqual([FACTION]);

    act(() => {
      online(false);
      window.dispatchEvent(new Event("offline"));
    });

    expect(result.current.isOnline).toBe(false);
    expect(result.current.factionContexts).toEqual([]);
    expect(result.current.contexts.map((context) => context.tenantId)).toEqual([OFFICE]);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
