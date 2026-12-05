import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { expect, it, vi } from "vitest";
import type { ReactNode } from "react";

const state = vi.hoisted(() => ({
  tenant: { id: "office-a" },
  user: { id: "user-a" },
  rpc: vi.fn(),
  from: vi.fn(),
}));

vi.mock("@/hooks/useTenant", () => ({
  useTenant: () => ({ currentTenant: state.tenant }),
}));
vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: state.user }),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: state.rpc,
    from: state.from,
  },
}));

import {
  lawProceedingHistoryKey,
  lawProceedingPageKey,
  useLawProceedingHistory,
  useLawProceedingMutations,
  useLawProceedingPage,
  useLawProceedingTargets,
} from "./proceedingsHooks";

const wrapperFor = (client: QueryClient) =>
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
  };

const queryClient = () =>
  new QueryClient({ defaultOptions: { queries: { retry: false } } });

it("requests a bounded proceeding page with filters and counts", async () => {
  state.rpc.mockImplementation(() => ({
    abortSignal: () =>
      Promise.resolve({
        data: [
          {
            items: [
              {
                id: "link-1",
                tenant_id: "office-a",
                legal_act_id: "law-1",
                legislature: 18,
                vorgangs_id: "V-1",
                relation_type: "antrag",
                provision_reference: "§ 7",
                note: "Hinweis",
                revision: 1,
                proceeding: {
                  vorgangs_id: "V-1",
                  legislature: 18,
                  titel: "Antrag",
                  drucksache: "18/1",
                  vorgangstyp: "Antrag",
                  datum: "2026-05-02",
                  urheber: "Fraktion",
                  ressort: "",
                  deskriptoren: "",
                  url: "https://www.landtag-bw.de/files/18_1.pdf",
                  deputies: [],
                },
              },
            ],
            total_count: 1,
            visible_count: 3,
            legislature_counts: [{ legislature: 18, count: 2 }],
            relation_counts: [{ relation_type: "antrag", count: 1 }],
            next_cursor: null,
            limit_cap: 50,
          },
        ],
        error: null,
      }),
  }));
  const client = queryClient();
  const { result, unmount } = renderHook(
    () =>
      useLawProceedingPage("law-1", {
        legislature: 18,
        relationType: "antrag",
        pageSize: 999,
      }),
    { wrapper: wrapperFor(client) },
  );

  await waitFor(() => expect(result.current.items).toHaveLength(1));
  expect(state.rpc).toHaveBeenCalledWith("law_proceeding_list", {
    p_tenant: "office-a",
    p_law: "law-1",
    p_legislature: 18,
    p_relation_type: "antrag",
    p_limit: 50,
    p_cursor: undefined,
  });
  expect(result.current.items[0].proceeding.drucksache).toBe("18/1");
  expect(result.current.visibleCount).toBe(3);
  expect(result.current.legislatureCounts).toEqual([
    { legislature: 18, count: 2 },
  ]);
  expect(result.current.relationCounts).toEqual([
    { relation_type: "antrag", count: 1 },
  ]);
  expect(result.current.hasNextPage).toBe(false);
  expect(result.current.pageSizeMax).toBe(50);
  expect(
    client.getQueryData(
      lawProceedingPageKey("user-a", "office-a", "law-1", 18, "antrag", 50),
    ),
  ).toBeDefined();
  unmount();
  client.clear();
});

it("reads the bounded change history of a law", async () => {
  const request = {
    select: vi.fn(),
    eq: vi.fn(),
    order: vi.fn(),
    limit: vi.fn(),
    abortSignal: vi.fn(),
  };
  request.select.mockReturnValue(request);
  request.eq.mockReturnValue(request);
  request.order.mockReturnValue(request);
  request.limit.mockReturnValue(request);
  request.abortSignal.mockResolvedValue({
    data: [
      {
        id: "event-1",
        tenant_id: "office-a",
        link_id: "link-1",
        legal_act_id: "law-1",
        event_type: "created",
        revision: 1,
        snapshot: {},
      },
    ],
    error: null,
  });
  state.from.mockReturnValue(request);
  const client = queryClient();
  const { result, unmount } = renderHook(() => useLawProceedingHistory("law-1"), {
    wrapper: wrapperFor(client),
  });

  await waitFor(() => expect(result.current.data).toHaveLength(1));
  expect(state.from).toHaveBeenCalledWith("law_proceeding_events");
  expect(request.eq).toHaveBeenCalledWith("tenant_id", "office-a");
  expect(request.eq).toHaveBeenCalledWith("legal_act_id", "law-1");
  expect(request.limit).toHaveBeenCalledWith(100);
  expect(
    client.getQueryData(
      lawProceedingHistoryKey("user-a", "office-a", "law-1"),
    ),
  ).toBeDefined();
  unmount();
  client.clear();
});

it("creates, updates and removes proceedings through the RPCs", async () => {
  const created = { id: "link-1", revision: 1 };
  state.rpc.mockImplementation(() => ({
    single: () => Promise.resolve({ data: created, error: null }),
  }));
  const client = queryClient();
  const { result } = renderHook(() => useLawProceedingMutations(), {
    wrapper: wrapperFor(client),
  });

  await act(async () => {
    await result.current.mutateAsync({
      name: "law_proceeding_link_create",
      args: {
        p_law: "law-1",
        p_legislature: 18,
        p_vorgangs_id: "V-1",
        p_relation_type: "gesetzentwurf",
      },
    });
  });
  expect(state.rpc).toHaveBeenCalledWith("law_proceeding_link_create", {
    p_law: "law-1",
    p_legislature: 18,
    p_vorgangs_id: "V-1",
    p_relation_type: "gesetzentwurf",
    p_tenant: "office-a",
  });

  await act(async () => {
    await result.current.mutateAsync({
      name: "law_proceeding_link_update",
      args: {
        p_link: "link-1",
        p_expected_revision: 1,
        p_relation_type: "stellungnahme",
      },
    });
  });
  expect(state.rpc).toHaveBeenCalledWith("law_proceeding_link_update", {
    p_link: "link-1",
    p_expected_revision: 1,
    p_relation_type: "stellungnahme",
  });

  state.rpc.mockImplementation(() => ({
    single: () => Promise.resolve({ data: null, error: null }),
  }));
  await act(async () => {
    await result.current.mutateAsync({
      name: "law_proceeding_link_remove",
      args: { p_link: "link-1", p_expected_revision: 1 },
    });
  });
  expect(state.rpc).toHaveBeenCalledWith("law_proceeding_link_remove", {
    p_link: "link-1",
    p_expected_revision: 1,
  });
  client.clear();
});

it("refetches visible law links after update and remove through root invalidation", async () => {
  let targetLinks = [
    {
      id: "link-1",
      legal_act_id: "law-1",
      legislature: 18,
      vorgangs_id: "V-1",
      relation_type: "antrag",
      provision_reference: null,
      note: null,
      revision: 1,
      legal_act: {
        id: "law-1",
        title: "Schulgesetz",
        short_title: "SchulG",
        archived_at: null,
      },
    },
  ];
  state.rpc.mockImplementation((name: string) => {
    if (name === "law_proceeding_targets") {
      return {
        abortSignal: () =>
          Promise.resolve({ data: targetLinks, error: null }),
      };
    }
    return {
      single: () => Promise.resolve({ data: { id: "link-1" }, error: null }),
      error: null,
    };
  });
  const client = queryClient();
  const { result } = renderHook(
    () => ({
      targets: useLawProceedingTargets([
        { legislature: 18, vorgangs_id: "V-1" },
      ]),
      mutations: useLawProceedingMutations(),
    }),
    { wrapper: wrapperFor(client) },
  );

  await waitFor(() =>
    expect(result.current.targets.byTarget.get("18:V-1")?.[0].revision).toBe(
      1,
    ),
  );

  targetLinks = [{ ...targetLinks[0], revision: 2 }];
  await act(async () => {
    await result.current.mutations.mutateAsync({
      name: "law_proceeding_link_update",
      args: {
        p_link: "link-1",
        p_expected_revision: 1,
        p_relation_type: "antrag",
      },
    });
  });
  await waitFor(() =>
    expect(result.current.targets.byTarget.get("18:V-1")?.[0].revision).toBe(
      2,
    ),
  );

  targetLinks = [];
  await act(async () => {
    await result.current.mutations.mutateAsync({
      name: "law_proceeding_link_remove",
      args: { p_link: "link-1", p_expected_revision: 2 },
    });
  });
  await waitFor(() =>
    expect(result.current.targets.byTarget.get("18:V-1")).toBeUndefined(),
  );
  client.clear();
});

it("loads the law links of visible proceedings in blocks, not per card", async () => {
  state.rpc.mockImplementation(
    (name: string, args: Record<string, unknown>) => ({
      abortSignal: () =>
        Promise.resolve(
          name !== "law_proceeding_targets"
            ? { data: null, error: null }
            : {
                data: (args.p_targets as Array<Record<string, unknown>>).map(
                  (target) => ({
                    id: `link-${target.legislature}-${target.vorgangs_id}`,
                    legal_act_id: "law-1",
                    legislature: target.legislature,
                    vorgangs_id: target.vorgangs_id,
                    relation_type: "antrag",
                    provision_reference: null,
                    note: null,
                    revision: 1,
                    law: {
                      id: "law-1",
                      title: "Schulgesetz",
                      short_title: "SchulG",
                      archived_at: null,
                    },
                  }),
                ),
                error: null,
              },
        ),
    }),
  );
  const targets = Array.from({ length: 205 }, (_, index) => ({
    legislature: 18,
    vorgangs_id: `V-${index + 1}`,
  }));
  const client = queryClient();
  const { result } = renderHook(() => useLawProceedingTargets(targets), {
    wrapper: wrapperFor(client),
  });

  await waitFor(() => expect(result.current.byTarget.size).toBe(205));
  const calls = state.rpc.mock.calls.filter(
    ([name]) => name === "law_proceeding_targets",
  );
  expect(calls).toHaveLength(3);
  expect(
    calls.every(
      ([, args]) => (args.p_targets as unknown[]).length <= 100,
    ),
  ).toBe(true);
  expect(calls[0][1].p_tenant).toBe("office-a");
  expect(result.current.isPending).toBe(false);
  expect(result.current.byTarget.get("18:V-1")?.[0].law.short_title).toBe(
    "SchulG",
  );
  client.clear();
});
