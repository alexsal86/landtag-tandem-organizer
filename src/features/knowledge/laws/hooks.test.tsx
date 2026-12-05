import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { expect, it, vi } from "vitest";
import type { ReactNode } from "react";

const state = vi.hoisted(() => ({
  tenant: {
    id: "office-a",
    name: "Büro A",
    tenant_type: "buero" as "buero" | "fraktion",
    is_active: true,
  },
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

import { knowledgeKey } from "../hooks/useKnowledgeQuestions";
import {
  knowledgeLawLinksKey,
  lawFactionContextKey,
  lawFactionNoteKey,
  lawKnowledgeKey,
  lawsKey,
  lawsListKey,
  legalActVersionKey,
  legalActVersionsKey,
  useKnowledgeLawBulkAssign,
  useKnowledgeLawLinks,
  useKnowledgeLawMutations,
  useLawFactionNote,
  useLawChangeImpacts,
  useLawFactionNoteMutations,
  useLawKnowledgeExistingLinks,
  useLawKnowledge,
  useLawFullTextSearch,
  useLawPin,
  useLaws,
  useLegalAct,
  useLegalWatch,
  useLegalActVersion,
  useLegalActVersions,
} from "./hooks";

const wrapperFor = (client: QueryClient) =>
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
  };

it("requests a bounded central catalog page with the active tenant and search", async () => {
  state.rpc.mockImplementation(() => ({
    abortSignal: () =>
      Promise.resolve({
        data: [
          {
            items: [{ id: "legal-act-1", tenant_id: "office-a" }],
            total_count: 1,
            next_cursor: null,
            limit_cap: 50,
          },
        ],
        error: null,
      }),
  }));
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const { result, unmount } = renderHook(
    () => useLaws({ search: "Bau", pinned: true, watched: true, pageSize: 999 }),
    { wrapper: wrapperFor(client) },
  );

  await waitFor(() => expect(result.current.items).toHaveLength(1));
  expect(state.rpc).toHaveBeenCalledWith(
    "law_catalog_list",
    expect.objectContaining({
      p_tenant: "office-a",
      p_query: "Bau",
      p_pinned: true,
      p_watched: true,
      p_limit: 50,
      p_cursor: undefined,
    }),
  );
  expect(result.current.totalCount).toBe(1);
  expect(result.current.pageSizeMax).toBe(50);
  expect(
    client.getQueryData(
      lawsListKey("user-a", "office-a", "Bau", true, true, 50),
    ),
  ).toBeDefined();
  unmount();
  client.clear();
});

it("pages the catalog with the opaque cursor of the previous page", async () => {
  const cursor = {
    pinned: false,
    title: "bauordnung",
    id: "11111111-1111-4111-8111-111111111111",
  };
  state.rpc
    .mockImplementationOnce(() => ({
      abortSignal: () =>
        Promise.resolve({
          data: [
            {
              items: [
                { id: "11111111-1111-4111-8111-111111111111" },
                { id: "22222222-2222-4222-8222-222222222222" },
              ],
              total_count: 3,
              next_cursor: cursor,
              limit_cap: 50,
            },
          ],
          error: null,
        }),
    }))
    .mockImplementationOnce(() => ({
      abortSignal: () =>
        Promise.resolve({
          data: [
            {
              items: [{ id: "33333333-3333-4333-8333-333333333333" }],
              total_count: 3,
              next_cursor: null,
              limit_cap: 50,
            },
          ],
          error: null,
        }),
    }));
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const { result, unmount } = renderHook(() => useLaws({ pageSize: 2 }), {
    wrapper: wrapperFor(client),
  });

  await waitFor(() => expect(result.current.items).toHaveLength(2));
  expect(result.current.hasNextPage).toBe(true);
  expect(result.current.pageSizeMax).toBe(50);
  expect(state.rpc).toHaveBeenCalledWith(
    "law_catalog_list",
    expect.objectContaining({ p_limit: 2, p_cursor: undefined }),
  );

  await result.current.fetchNextPage();
  await waitFor(() => expect(result.current.items).toHaveLength(3));
  expect(state.rpc).toHaveBeenLastCalledWith(
    "law_catalog_list",
    expect.objectContaining({ p_limit: 2, p_cursor: cursor }),
  );
  const ids = result.current.items.map((item) => item.id);
  expect(new Set(ids).size).toBe(ids.length);
  expect(result.current.hasNextPage).toBe(false);
  unmount();
  client.clear();
});

it("starts no legal query without an active office or a valid legal-act id", async () => {
  state.from.mockClear();
  state.tenant.is_active = false;
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const { unmount } = renderHook(() => useLegalAct("legal-act-1"), {
    wrapper: wrapperFor(client),
  });
  await Promise.resolve();
  expect(state.from).not.toHaveBeenCalled();
  unmount();
  client.clear();

  state.tenant.is_active = true;
  const invalidClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const invalid = renderHook(() => useLegalAct("   "), {
    wrapper: wrapperFor(invalidClient),
  });
  await Promise.resolve();
  expect(state.from).not.toHaveBeenCalled();
  invalid.unmount();
  invalidClient.clear();
});

it("loads one public legal act by id for the linked detail view", async () => {
  const request = {
    select: vi.fn(),
    eq: vi.fn(),
    abortSignal: vi.fn(),
    maybeSingle: vi.fn(),
  };
  request.select.mockReturnValue(request);
  request.eq.mockReturnValue(request);
  request.abortSignal.mockReturnValue(request);
  request.maybeSingle.mockResolvedValue({
    data: { id: "legal-act-1", title: "Landesbauordnung" },
    error: null,
  });
  state.from.mockReturnValue(request);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const { result, unmount } = renderHook(() => useLegalAct("legal-act-1"), {
    wrapper: wrapperFor(client),
  });

  await waitFor(() =>
    expect(result.current.data?.title).toBe("Landesbauordnung"),
  );
  expect(state.from).toHaveBeenCalledWith("legal_acts");
  expect(request.eq).toHaveBeenCalledWith("id", "legal-act-1");
  unmount();
  client.clear();
});

it("loads only published legal-act versions in one bounded query", async () => {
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
        id: "version-1",
        act_id: "legal-act-1",
        version_label: "Gesamtausgabe 2026",
        is_published: true,
      },
    ],
    error: null,
  });
  state.from.mockReturnValue(request);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const { result, unmount } = renderHook(
    () => useLegalActVersions("legal-act-1"),
    { wrapper: wrapperFor(client) },
  );

  await waitFor(() => expect(result.current.data).toHaveLength(1));
  expect(state.from).toHaveBeenCalledWith("legal_act_versions");
  expect(request.eq).toHaveBeenCalledWith("act_id", "legal-act-1");
  expect(request.eq).toHaveBeenCalledWith("is_published", true);
  expect(request.order).toHaveBeenCalledWith("valid_from", {
    ascending: false,
  });
  expect(request.limit).toHaveBeenCalledWith(100);
  expect(
    client.getQueryData(
      legalActVersionsKey("user-a", "office-a", "legal-act-1"),
    ),
  ).toBeDefined();
  unmount();
  client.clear();
});

it("reads and parses one version through the legal-act read RPC", async () => {
  state.rpc.mockImplementation(() => ({
    abortSignal: () =>
      Promise.resolve({
        data: {
          act: { id: "legal-act-1", title: "Landesbauordnung" },
          version: {
            id: "version-1",
            act_id: "legal-act-1",
            version_kind: "consolidated",
            version_label: "Lesefassung 2026",
            status: "in_force",
            completeness: "partial",
            verification_status: "unverified",
            valid_from: "2026-01-01",
            is_published: true,
          },
          is_complete: false,
          completeness_notice: "Unvollständige Fassung",
          provisions: [
            {
              id: "pv-1",
              provision_id: "p-1",
              canonical_key: "de-bw/lbo/§-1",
              label: "§ 1",
              text_content: "",
            },
          ],
        },
        error: null,
      }),
  }));
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const { result, unmount } = renderHook(
    () => useLegalActVersion("version-1"),
    { wrapper: wrapperFor(client) },
  );

  await waitFor(() => expect(result.current.data?.version.id).toBe("version-1"));
  expect(state.rpc).toHaveBeenCalledWith("legal_act_version_read", {
    p_version: "version-1",
  });
  expect(result.current.data?.is_complete).toBe(false);
  expect(result.current.data?.provisions[0].canonical_key).toBe(
    "de-bw/lbo/§-1",
  );
  expect(
    client.getQueryData(
      legalActVersionKey("user-a", "office-a", "version-1"),
    ),
  ).toBeDefined();
  unmount();
  client.clear();
});

it("loads law links for one question with a hard limit", async () => {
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
        id: "link-1",
        legal_acts: {
          id: "legal-act-1",
          title: "Bauordnung",
          short_title: "BauO",
          official_abbreviation: "BauO",
        },
      },
    ],
    error: null,
  });
  state.from.mockReturnValue(request);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const { result, unmount } = renderHook(
    () => useKnowledgeLawLinks("question-1"),
    { wrapper: wrapperFor(client) },
  );

  await waitFor(() => expect(result.current.data).toHaveLength(1));
  expect(result.current.data?.[0].legal_act?.short_title).toBe("BauO");
  expect(request.select).toHaveBeenCalledWith(
    expect.not.stringContaining("laws("),
  );
  expect(state.from).toHaveBeenCalledWith("knowledge_law_links");
  expect(request.eq).toHaveBeenCalledWith("tenant_id", "office-a");
  expect(request.eq).toHaveBeenCalledWith("question_id", "question-1");
  expect(request.limit).toHaveBeenCalledWith(100);
  expect(
    client.getQueryData(
      knowledgeLawLinksKey("user-a", "office-a", "question-1"),
    ),
  ).toBeDefined();
  unmount();
  client.clear();
});

it("loads visible law knowledge and its distinct counters through the RPC", async () => {
  state.rpc.mockImplementation(() => ({
    abortSignal: () =>
      Promise.resolve({
        data: [
          {
            items: [
              {
                id: "question-1",
                title: "Frage",
                links: [{ id: "link-1", provision_reference: "§ 1" }],
              },
            ],
            total_count: 2,
            open_count: 1,
          },
        ],
        error: null,
      }),
  }));
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const { result, unmount } = renderHook(
    () => useLawKnowledge("law-1", { pageSize: 100 }),
    { wrapper: wrapperFor(client) },
  );

  await waitFor(() => expect(result.current.items).toHaveLength(1));
  expect(state.rpc).toHaveBeenCalledWith(
    "law_knowledge_list",
    expect.objectContaining({
      p_tenant: "office-a",
      p_law: "law-1",
      p_limit: 50,
      p_cursor: undefined,
    }),
  );
  expect(result.current.totalCount).toBe(2);
  expect(result.current.openCount).toBe(1);
  expect(result.current.items[0].links[0].provision_reference).toBe("§ 1");
  expect(
    client.getQueryData(lawKnowledgeKey("user-a", "office-a", "law-1", 50)),
  ).toBeDefined();
  unmount();
  client.clear();
});

it("passes detail filters and returns their distinct counters", async () => {
  state.rpc.mockImplementation(() => ({
    abortSignal: () =>
      Promise.resolve({
        data: [
          {
            items: [],
            total_count: 4,
            visible_count: 6,
            open_count: 1,
            verified_count: 2,
            needs_review_count: 1,
            provisions: ["§ 1"],
          },
        ],
        error: null,
      }),
  }));
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const { result, unmount } = renderHook(
    () =>
      useLawKnowledge("law-1", {
        pageSize: 10,
        provisionMode: "exact",
        provision: " § 1 ",
        status: "verified",
      }),
    { wrapper: wrapperFor(client) },
  );

  await waitFor(() => expect(result.current.visibleCount).toBe(6));
  expect(state.rpc).toHaveBeenCalledWith(
    "law_knowledge_list",
    expect.objectContaining({
      p_tenant: "office-a",
      p_law: "law-1",
      p_limit: 10,
      p_cursor: undefined,
      p_provision_mode: "exact",
      p_provision: "§ 1",
      p_status: "verified",
    }),
  );
  expect(result.current.verifiedCount).toBe(2);
  expect(result.current.needsReviewCount).toBe(1);
  expect(result.current.provisions).toEqual(["§ 1"]);
  unmount();
  client.clear();
});

it("checks exact existing assignments for the visible candidates and optional norm", async () => {
  const request = {
    select: vi.fn(),
    eq: vi.fn(),
    in: vi.fn(),
    is: vi.fn(),
    abortSignal: vi.fn(),
  };
  request.select.mockReturnValue(request);
  request.eq.mockReturnValue(request);
  request.in.mockReturnValue(request);
  request.is.mockReturnValue(request);
  request.abortSignal.mockResolvedValue({
    data: [{ question_id: "question-1" }],
    error: null,
  });
  state.from.mockReturnValue(request);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const { result, unmount } = renderHook(
    () => useLawKnowledgeExistingLinks("law-1", ["question-1", "question-2"], " § 23 ", ""),
    { wrapper: wrapperFor(client) },
  );

  await waitFor(() => expect(result.current.data?.size).toBe(1));
  expect(result.current.data?.has("question-1")).toBe(true);
  expect(request.eq).toHaveBeenCalledWith("tenant_id", "office-a");
  expect(request.eq).toHaveBeenCalledWith("legal_act_id", "law-1");
  expect(request.eq).toHaveBeenCalledWith("provision_reference", "§ 23");
  expect(request.is).toHaveBeenCalledWith("legal_as_of", null);
  unmount();
  client.clear();
});

it("assigns existing knowledge through the atomic bulk RPC", async () => {
  state.rpc.mockImplementation(() =>
    Promise.resolve({
      data: {
        requested: 2,
        assigned: ["question-1"],
        skipped: ["question-2"],
      },
      error: null,
    }),
  );
  const client = new QueryClient();
  const invalidate = vi.spyOn(client, "invalidateQueries");
  const { result, unmount } = renderHook(() => useKnowledgeLawBulkAssign(), {
    wrapper: wrapperFor(client),
  });

  let assigned:
    | { requested: number; assigned: string[]; skipped: string[] }
    | undefined;
  await act(async () => {
    assigned = await result.current.mutateAsync({
      p_law: "law-1",
      p_question_ids: ["question-1", "question-2"],
      p_provision_reference: "§ 23",
    });
  });
  expect(state.rpc).toHaveBeenCalledWith("knowledge_law_link_assign_many", {
    p_law: "law-1",
    p_question_ids: ["question-1", "question-2"],
    p_provision_reference: "§ 23",
  });
  expect(assigned).toEqual({
    requested: 2,
    assigned: ["question-1"],
    skipped: ["question-2"],
  });
  expect(invalidate).toHaveBeenCalledWith({
    queryKey: lawsKey("user-a", "office-a"),
  });
  expect(invalidate).toHaveBeenCalledWith({
    queryKey: knowledgeKey("user-a", "office-a"),
  });
  unmount();
  client.clear();
});

it("pins a central legal act for the active tenant", async () => {
  state.rpc.mockImplementation(() =>
    Promise.resolve({
      data: { pinned: true, legal_act_id: "legal-act-1" },
      error: null,
    }),
  );
  const client = new QueryClient();
  const invalidate = vi.spyOn(client, "invalidateQueries");
  const { result, unmount } = renderHook(() => useLawPin(), {
    wrapper: wrapperFor(client),
  });

  await act(async () => {
    await result.current.mutateAsync({
      legalActId: "legal-act-1",
      pinned: true,
    });
  });
  expect(state.rpc).toHaveBeenCalledWith("law_catalog_pin_set", {
    p_tenant: "office-a",
    p_legal_act: "legal-act-1",
    p_pinned: true,
  });
  expect(invalidate).toHaveBeenCalledWith({
    queryKey: lawsKey("user-a", "office-a"),
  });
  expect(invalidate).toHaveBeenCalledWith({
    queryKey: knowledgeKey("user-a", "office-a"),
  });
  unmount();
  client.clear();
});

it("hält nach dem Beobachten Katalog und Beobachtungsliste aktuell", async () => {
  state.rpc.mockImplementation(() =>
    Promise.resolve({ data: { watching: true }, error: null }),
  );
  const client = new QueryClient();
  const invalidate = vi.spyOn(client, "invalidateQueries");
  const { result, unmount } = renderHook(() => useLegalWatch(), {
    wrapper: wrapperFor(client),
  });

  await act(async () => {
    await result.current.mutateAsync({
      legalActId: "legal-act-1",
      watching: true,
    });
  });

  expect(state.rpc).toHaveBeenCalledWith("legal_watch_set", {
    p_tenant: "office-a",
    p_legal_act: "legal-act-1",
    p_topic: undefined,
    p_watch: true,
  });
  expect(invalidate).toHaveBeenCalledWith({
    queryKey: lawsKey("user-a", "office-a"),
  });
  expect(invalidate).toHaveBeenCalledWith({
    queryKey: knowledgeKey("user-a", "office-a"),
  });
  unmount();
  client.clear();
});

it("lässt den Beobachtet-Parameter bei inaktivem Filter weg", async () => {
  state.rpc.mockClear();
  state.rpc.mockImplementation(() => ({
    abortSignal: () =>
      Promise.resolve({ data: [{ items: [], total_count: 0 }], error: null }),
  }));
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const { unmount } = renderHook(() => useLaws(), {
    wrapper: wrapperFor(client),
  });

  await waitFor(() => expect(state.rpc).toHaveBeenCalled());
  const [, args] = state.rpc.mock.calls.at(-1)!;
  expect(args).not.toHaveProperty("p_watched");
  unmount();
  client.clear();
});

it("lädt die nächste Volltextseite über den opaken Cursor statt über einen Offset", async () => {
  const makeHit = (provisionId: string, label: string) => ({
    act_id: "act-1",
    act_title: "Schulgesetz",
    act_short_title: "SchG",
    act_abbreviation: "SchG",
    jurisdiction: "land",
    version_id: "version-1",
    version_label: "Lesefassung 2026",
    valid_from: "2026-01-01",
    valid_to: null,
    provision_id: provisionId,
    canonical_key: `paragraph-${label}`,
    provision_type: "paragraph",
    label,
    heading: "Schulpflicht",
    snippet: "Die [[[Schulpflicht]]] beginnt.",
  });
  state.rpc.mockImplementation((fn: string, args: Record<string, unknown>) => {
    if (fn !== "legal_fulltext_search") {
      return Promise.resolve({ data: null, error: null });
    }
    const page = args.p_cursor
      ? { items: [makeHit("prov-2", "§ 2")], total_count: 2, next_cursor: null }
      : { items: [makeHit("prov-1", "§ 1")], total_count: 2, next_cursor: "cursor-1" };
    return {
      abortSignal: () => Promise.resolve({ data: [page], error: null }),
    };
  });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const { result, unmount } = renderHook(
    () => useLawFullTextSearch("Schul", { pageSize: 5 }),
    { wrapper: wrapperFor(client) },
  );

  await waitFor(() => expect(result.current.items).toHaveLength(1));
  expect(state.rpc).toHaveBeenCalledWith("legal_fulltext_search", {
    p_query: "Schul",
    p_limit: 5,
    p_cursor: undefined,
  });
  expect(result.current.hasNextPage).toBe(true);

  await act(async () => {
    await result.current.fetchNextPage();
  });

  await waitFor(() => expect(result.current.items).toHaveLength(2));
  expect(state.rpc).toHaveBeenLastCalledWith("legal_fulltext_search", {
    p_query: "Schul",
    p_limit: 5,
    p_cursor: "cursor-1",
  });
  expect(result.current.items.map((hit) => hit.provisionId)).toEqual(["prov-1", "prov-2"]);
  expect(result.current.hasNextPage).toBe(false);
  unmount();
  client.clear();
});

it("setzt bei einer neuen Volltextsuche den alten Cursor zurück", async () => {
  const makeHit = (provisionId: string, actTitle: string, label: string) => ({
    act_id: actTitle === "Bauordnung" ? "act-2" : "act-1",
    act_title: actTitle,
    act_short_title: actTitle,
    act_abbreviation: actTitle,
    jurisdiction: "land",
    version_id: "version-1",
    version_label: "Lesefassung 2026",
    valid_from: "2026-01-01",
    valid_to: null,
    provision_id: provisionId,
    canonical_key: `paragraph-${label}`,
    provision_type: "paragraph",
    label,
    heading: "Anwendungsbereich",
    snippet: `Die [[[${label}]]] gilt.`,
  });
  state.rpc.mockImplementation((fn: string, args: Record<string, unknown>) => {
    if (fn !== "legal_fulltext_search") {
      return Promise.resolve({ data: null, error: null });
    }
    const page = args.p_query === "Bau"
      ? { items: [makeHit("prov-bau", "Bauordnung", "§ 1")], total_count: 1, next_cursor: null }
      : args.p_cursor === "schul-2"
        ? { items: [makeHit("prov-2", "Schulgesetz", "§ 2")], total_count: 2, next_cursor: null }
        : { items: [makeHit("prov-1", "Schulgesetz", "§ 1")], total_count: 2, next_cursor: "schul-2" };
    return {
      abortSignal: () => Promise.resolve({ data: [page], error: null }),
    };
  });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const { result, rerender, unmount } = renderHook(
    ({ query }: { query: string }) =>
      useLawFullTextSearch(query, { pageSize: 5, debounceMs: 0 }),
    { initialProps: { query: "Schul" }, wrapper: wrapperFor(client) },
  );

  await waitFor(() => expect(result.current.items).toHaveLength(1));
  await act(async () => {
    await result.current.fetchNextPage();
  });
  await waitFor(() => expect(result.current.items).toHaveLength(2));

  rerender({ query: "Bau" });

  await waitFor(() =>
    expect(result.current.items.map((hit) => hit.actTitle)).toEqual(["Bauordnung"]),
  );
  expect(state.rpc).toHaveBeenLastCalledWith("legal_fulltext_search", {
    p_query: "Bau",
    p_limit: 5,
    p_cursor: undefined,
  });
  expect(result.current.hasNextPage).toBe(false);
  unmount();
  client.clear();
});

it("fragt ohne sichtbare Fraktion nur den leichten Kontext ab und lädt keine Note", async () => {
  state.tenant = {
    id: "office-a",
    name: "Büro A",
    tenant_type: "buero",
    is_active: true,
  };
  state.rpc.mockImplementation((fn: string) => ({
    abortSignal: () =>
      Promise.resolve({
        data:
          fn === "law_fraktion_note_context"
            ? { faction_id: null, faction_name: null, can_write: false }
            : null,
        error: null,
      }),
  }));
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const { result, unmount } = renderHook(
    () => useLawFactionNote("act-1", "prov-1"),
    { wrapper: wrapperFor(client) },
  );

  await waitFor(() =>
    expect(state.rpc).toHaveBeenCalledWith("law_fraktion_note_context", {
      p_tenant: "office-a",
    }),
  );
  await waitFor(() => expect(result.current.data?.faction_id).toBeNull());
  expect(
    state.rpc.mock.calls.some(([fn]) => fn === "law_fraktion_note_get"),
  ).toBe(false);
  expect(
    client.getQueryData(lawFactionContextKey("user-a", "office-a")),
  ).toEqual({ faction_id: null, faction_name: null, can_write: false });
  unmount();
  client.clear();
});

it("nutzt im Fraktionsmandanten den bekannten Kontext ohne zusätzlichen RPC und ohne Polling", async () => {
  state.tenant = {
    id: "faction-a",
    name: "Fraktion A",
    tenant_type: "fraktion",
    is_active: true,
  };
  state.rpc.mockImplementation((fn: string) => ({
    abortSignal: () =>
      Promise.resolve({
        data:
          fn === "law_fraktion_note_get"
            ? {
                faction_id: "faction-a",
                faction_name: "Fraktion A",
                can_write: true,
                note: null,
              }
            : null,
        error: null,
      }),
  }));
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const { result, unmount } = renderHook(
    () => useLawFactionNote("act-1", "prov-1"),
    { wrapper: wrapperFor(client) },
  );

  await waitFor(() => expect(result.current.data?.faction_id).toBe("faction-a"));
  expect(state.rpc).toHaveBeenCalledTimes(1);
  expect(state.rpc).toHaveBeenCalledWith("law_fraktion_note_get", {
    p_tenant: "faction-a",
    p_act: "act-1",
    p_provision: "prov-1",
  });
  expect(
    state.rpc.mock.calls.some(([fn]) => fn === "law_fraktion_note_context"),
  ).toBe(false);
  const query = client
    .getQueryCache()
    .find({ queryKey: lawFactionNoteKey("user-a", "faction-a", "act-1", "prov-1") });
  expect(query?.options.refetchInterval).toBe(false);
  expect(query?.options.refetchOnMount).not.toBe("always");
  expect(query?.options.gcTime).toBe(300_000);
  unmount();
  client.clear();
});

it("invalidiert nach dem Speichern des Fraktionsvermerks nur den gezielten Eintrag", async () => {
  state.tenant = {
    id: "faction-a",
    name: "Fraktion A",
    tenant_type: "fraktion",
    is_active: true,
  };
  state.rpc.mockResolvedValue({
    data: { id: "note-1", revision: 1 },
    error: null,
  });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const invalidate = vi.spyOn(client, "invalidateQueries");
  const { result, unmount } = renderHook(
    () => useLawFactionNoteMutations(),
    { wrapper: wrapperFor(client) },
  );

  await act(async () => {
    await result.current.save.mutateAsync({
      lawId: "act-1",
      provisionId: "prov-1",
      body: "Aktualisierte Fraktionslinie.",
      expectedRevision: 1,
    });
  });

  expect(invalidate).toHaveBeenCalledWith({
    queryKey: lawFactionNoteKey(
      "user-a",
      "faction-a",
      "act-1",
      "prov-1",
    ),
  });
  expect(invalidate).not.toHaveBeenCalledWith({ queryKey: lawsKey("user-a", "faction-a") });
  expect(invalidate).not.toHaveBeenCalledWith({
    queryKey: knowledgeKey("user-a", "faction-a"),
  });
  unmount();
  client.clear();
});

it("removes a knowledge-law link and invalidates link and law caches", async () => {
  state.tenant = {
    id: "office-a",
    name: "Büro A",
    tenant_type: "buero",
    is_active: true,
  };
  state.rpc.mockImplementation(() =>
    Promise.resolve({ data: null, error: null }),
  );
  const client = new QueryClient();
  const invalidate = vi.spyOn(client, "invalidateQueries");
  const { result, unmount } = renderHook(() => useKnowledgeLawMutations(), {
    wrapper: wrapperFor(client),
  });

  await act(async () => {
    await result.current.mutateAsync({
      name: "knowledge_law_link_remove",
      args: { p_link: "link-1", p_expected_revision: 3 },
    });
  });
  expect(state.rpc).toHaveBeenCalledWith("knowledge_law_link_remove", {
    p_link: "link-1",
    p_expected_revision: 3,
  });
  expect(invalidate).toHaveBeenCalledWith({
    queryKey: lawsKey("user-a", "office-a"),
  });
  expect(invalidate).toHaveBeenCalledWith({
    queryKey: knowledgeKey("user-a", "office-a"),
  });
  unmount();
  client.clear();
});

it("reads the change impacts of a published version only from confirmed IDs", async () => {
  state.tenant = {
    id: "office-a",
    name: "Büro A",
    tenant_type: "buero",
    is_active: true,
  };
  state.rpc.mockImplementation(() => ({
    abortSignal: () =>
      Promise.resolve({
        data: {
          selected_version_id: "version-2",
      selected_version_label: "Fassung 2027",
      selected_valid_from: "2027-01-01",
      previous_version_id: "version-1",
      previous_version_label: "Fassung 2020",
      comparison_available: true,
      affected_norm_count: 1,
      knowledge_impact_count: 1,
      knowledge_link_count: 1,
      knowledge_impacts: [
        {
          link_id: "link-1",
          question_id: "question-1",
          question_title: "Frage zum Schulrecht",
          question_status: "verified",
          provision_id: "provision-1",
          canonical_key: "de-bw/schg/paragraph-1",
          provision_label: "§ 1",
          change: "changed",
          linked_version_id: null,
          linked_version_label: null,
          version_scope: "norm",
        },
      ],
          faction_note_impact_count: 0,
          faction_note_impacts: [],
        },
        error: null,
      }),
  }));
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const { result, unmount } = renderHook(
    () => useLawChangeImpacts("act-1", "version-2"),
    { wrapper: wrapperFor(client) },
  );

  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(state.rpc).toHaveBeenCalledWith("law_change_impact_list", {
    p_tenant: "office-a",
    p_law: "act-1",
    p_version: "version-2",
  });
  expect(result.current.data?.knowledge_impacts).toHaveLength(1);
  expect(result.current.data?.affected_norm_count).toBe(1);
  unmount();
  client.clear();
});

it("omits the optional version so the newest published version is compared", async () => {
  state.tenant = {
    id: "office-a",
    name: "Büro A",
    tenant_type: "buero",
    is_active: true,
  };
  state.rpc.mockImplementation(() => ({
    abortSignal: () =>
      Promise.resolve({
        data: {
          selected_version_id: "version-2",
      selected_version_label: "Fassung 2027",
      comparison_available: false,
      affected_norm_count: 0,
      knowledge_impact_count: 0,
      knowledge_link_count: 0,
      knowledge_impacts: [],
          faction_note_impact_count: 0,
          faction_note_impacts: [],
        },
        error: null,
      }),
  }));
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const { result, unmount } = renderHook(
    () => useLawChangeImpacts("act-1"),
    { wrapper: wrapperFor(client) },
  );

  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(state.rpc).toHaveBeenCalledWith("law_change_impact_list", {
    p_tenant: "office-a",
    p_law: "act-1",
  });
  expect(result.current.data?.comparison_available).toBe(false);
  unmount();
  client.clear();
});
