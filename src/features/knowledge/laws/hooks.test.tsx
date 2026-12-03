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

import { knowledgeKey } from "../hooks/useKnowledgeQuestions";
import {
  knowledgeLawLinksKey,
  lawKey,
  lawKnowledgeKey,
  lawsKey,
  lawsListKey,
  legalActVersionKey,
  legalActVersionsKey,
  useKnowledgeLawBulkAssign,
  useKnowledgeLawLinks,
  useKnowledgeLawMutations,
  useLawKnowledgeExistingLinks,
  useLaw,
  useLawKnowledge,
  useLawMutations,
  useLaws,
  useLegalAct,
  useLegalActSearch,
  useLegalActVersion,
  useLegalActVersions,
} from "./hooks";

const wrapperFor = (client: QueryClient) =>
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
  };

it("requests a bounded law page with the active tenant, search and archive filter", async () => {
  state.rpc.mockImplementation(() => ({
    abortSignal: () =>
      Promise.resolve({
        data: [
          {
            items: [{ id: "law-1", tenant_id: "office-a" }],
            total_count: 1,
          },
        ],
        error: null,
      }),
  }));
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const { result, unmount } = renderHook(
    () => useLaws({ search: "Bau", archived: "archived", pageSize: 999 }),
    { wrapper: wrapperFor(client) },
  );

  await waitFor(() => expect(result.current.items).toHaveLength(1));
  expect(state.rpc).toHaveBeenCalledWith(
    "laws_list",
    expect.objectContaining({
      p_tenant: "office-a",
      p_query: "Bau",
      p_archived: "archived",
      p_limit: 50,
      p_offset: 0,
      p_scope: "tenant",
    }),
  );
  expect(result.current.totalCount).toBe(1);
  expect(
    client.getQueryData(
      lawsListKey("user-a", "office-a", "Bau", "archived", 50),
    ),
  ).toBeDefined();
  unmount();
  client.clear();
});

it("loads a single law only inside the active tenant scope", async () => {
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
    data: { id: "law-1", tenant_id: "office-a" },
    error: null,
  });
  state.from.mockReturnValue(request);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const { result, unmount } = renderHook(() => useLaw("law-1"), {
    wrapper: wrapperFor(client),
  });

  await waitFor(() => expect(result.current.data?.id).toBe("law-1"));
  expect(state.from).toHaveBeenCalledWith("laws");
  expect(request.eq).toHaveBeenCalledWith("tenant_id", "office-a");
  expect(request.eq).toHaveBeenCalledWith("id", "law-1");
  expect(client.getQueryData(lawKey("user-a", "office-a", "law-1"))).toBeDefined();
  unmount();
  client.clear();
});

it("searches the public legal corpus with the active tenant and a bounded query", async () => {
  state.rpc.mockImplementation(() => ({
    abortSignal: () =>
      Promise.resolve({
        data: [
          {
            items: [
              {
                id: "legal-act-1",
                title: "Landesbauordnung",
                short_title: "LBO",
                official_abbreviation: "LBauO",
                jurisdiction: "land",
                linked_law_id: null,
              },
            ],
            total_count: 1,
          },
        ],
        error: null,
      }),
  }));
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const { result, unmount } = renderHook(
    () => useLegalActSearch("Bau", { pageSize: 10 }),
    { wrapper: wrapperFor(client) },
  );

  await waitFor(() => expect(result.current.items).toHaveLength(1));
  expect(state.rpc).toHaveBeenCalledWith("laws_legal_act_search", {
    p_tenant: "office-a",
    p_query: "Bau",
    p_limit: 10,
  });
  expect(result.current.items[0].short_title).toBe("LBO");
  unmount();
  client.clear();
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
        laws: {
          id: "law-1",
          title: "Bauordnung",
          short_title: "BauO",
          archived_at: null,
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
  expect(result.current.data?.[0].law?.short_title).toBe("BauO");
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
      p_offset: 0,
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
      p_offset: 0,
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
  expect(request.eq).toHaveBeenCalledWith("law_id", "law-1");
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

it("injects the active tenant into law creation and invalidates both roots", async () => {
  state.rpc.mockImplementation(() => ({
    single: () =>
      Promise.resolve({ data: { id: "law-new" }, error: null }),
  }));
  const client = new QueryClient();
  const invalidate = vi.spyOn(client, "invalidateQueries");
  const { result, unmount } = renderHook(() => useLawMutations(), {
    wrapper: wrapperFor(client),
  });

  await act(async () => {
    await result.current.mutateAsync({
      name: "laws_create",
      args: {
        p_title: "Bauordnung",
        p_short_title: "BauO",
        p_jurisdiction: "land",
      },
    });
  });
  expect(state.rpc).toHaveBeenCalledWith(
    "laws_create",
    expect.objectContaining({ p_tenant: "office-a", p_title: "Bauordnung" }),
  );
  expect(invalidate).toHaveBeenCalledWith({
    queryKey: lawsKey("user-a", "office-a"),
  });
  expect(invalidate).toHaveBeenCalledWith({
    queryKey: knowledgeKey("user-a", "office-a"),
  });
  unmount();
  client.clear();
});

it("creates and updates the central legal-act link through the linked RPCs", async () => {
  state.rpc.mockImplementation(() => ({
    single: () =>
      Promise.resolve({
        data: { id: "law-1", legal_act_id: "legal-act-1" },
        error: null,
      }),
  }));
  const client = new QueryClient();
  const { result, unmount } = renderHook(() => useLawMutations(), {
    wrapper: wrapperFor(client),
  });

  await act(async () => {
    await result.current.mutateAsync({
      name: "laws_create_linked",
      args: {
        p_title: "Bauordnung",
        p_short_title: "BauO",
        p_jurisdiction: "land",
        p_legal_act: "legal-act-1",
      },
    });
  });
  expect(state.rpc).toHaveBeenCalledWith("laws_create_linked", {
    p_title: "Bauordnung",
    p_short_title: "BauO",
    p_jurisdiction: "land",
    p_legal_act: "legal-act-1",
    p_tenant: "office-a",
  });

  await act(async () => {
    await result.current.mutateAsync({
      name: "laws_update_linked",
      args: {
        p_law: "law-1",
        p_expected_revision: 4,
        p_title: "Bauordnung",
        p_short_title: "BauO",
        p_jurisdiction: "land",
        p_legal_act: null,
      },
    });
  });
  expect(state.rpc).toHaveBeenCalledWith("laws_update_linked", {
    p_law: "law-1",
    p_expected_revision: 4,
    p_title: "Bauordnung",
    p_short_title: "BauO",
    p_jurisdiction: "land",
    p_legal_act: null,
  });
  unmount();
  client.clear();
});

it("restores an archived law through the revision-checked RPC", async () => {
  state.rpc.mockImplementation(() => ({
    single: () =>
      Promise.resolve({
        data: { id: "law-1", archived_at: null },
        error: null,
      }),
  }));
  const client = new QueryClient();
  const invalidate = vi.spyOn(client, "invalidateQueries");
  const { result, unmount } = renderHook(() => useLawMutations(), {
    wrapper: wrapperFor(client),
  });

  await act(async () => {
    await result.current.mutateAsync({
      name: "laws_restore",
      args: { p_law: "law-1", p_expected_revision: 4 },
    });
  });
  expect(state.rpc).toHaveBeenCalledWith("laws_restore", {
    p_law: "law-1",
    p_expected_revision: 4,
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

it("removes a knowledge-law link and invalidates link and law caches", async () => {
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
