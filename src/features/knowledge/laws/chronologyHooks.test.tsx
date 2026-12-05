import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { expect, it, vi } from "vitest";
import type { ReactNode } from "react";

const state = vi.hoisted(() => ({
  tenant: { id: "office-a" },
  user: { id: "user-a" },
  rpc: vi.fn(),
}));

vi.mock("@/hooks/useTenant", () => ({
  useTenant: () => ({ currentTenant: state.tenant }),
}));
vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: state.user }),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { rpc: state.rpc },
}));

import { lawChronologyKey, useLawChronology } from "./chronologyHooks";

const wrapperFor = (client: QueryClient) =>
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
  };

const queryClient = () =>
  new QueryClient({ defaultOptions: { queries: { retry: false } } });

const entry = {
  kind: "knowledge",
  id: "link-1",
  event_at: "2026-06-10T09:00:00Z",
  event_date: "2026-06-10",
  knowledge_as_of: "2026-06-10T09:00:00Z",
  legal_as_of: "2025-12-31",
  recorded_at: "2026-07-01T09:00:00Z",
  legislature: null,
  relation_type: null,
  provision_reference: "Art. 1",
  note: null,
  title: "Welche Fristen gelten?",
  drucksache: null,
  vorgangs_id: null,
  vorgangstyp: null,
  source_url: null,
  question_id: "question-1",
  event_type: null,
  answer_short: "Drei Monate.",
  law: { id: "law-1", title: "Bauordnung", short_title: "BauO" },
};

it("fragt eine begrenzte, gefilterte Chronikseite ab und hängt weitere Seiten über den Cursor an", async () => {
  const cursor = {
    at: "2026-07-01T09:00:00+00:00",
    kind: "knowledge",
    id: "link-1",
  };
  state.rpc
    .mockImplementationOnce(() => ({
      abortSignal: () =>
        Promise.resolve({
          data: [
            {
              items: [entry],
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
              items: [{ ...entry, id: "link-2", kind: "proceeding" }],
              total_count: 3,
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
      useLawChronology(
        "law-1",
        {
          kind: "knowledge",
          from: "2025-01-01",
          to: "2026-12-31",
          provision: "Art. 1",
        },
        999,
      ),
    { wrapper: wrapperFor(client) },
  );

  await waitFor(() =>
    expect(result.current.data?.pages[0].items).toHaveLength(1),
  );
  expect(state.rpc).toHaveBeenCalledWith("law_chronology", {
    p_tenant: "office-a",
    p_law: "law-1",
    p_kind: "knowledge",
    p_from: "2025-01-01",
    p_to: "2026-12-31",
    p_provision: "Art. 1",
    p_limit: 50,
    p_cursor: undefined,
  });
  expect(result.current.data?.pages[0].total_count).toBe(3);
  expect(result.current.hasNextPage).toBe(true);

  await result.current.fetchNextPage();
  await waitFor(() =>
    expect(
      result.current.data?.pages.flatMap((page) => page.items),
    ).toHaveLength(2),
  );
  expect(state.rpc).toHaveBeenLastCalledWith(
    "law_chronology",
    expect.objectContaining({ p_limit: 50, p_cursor: cursor }),
  );
  expect(result.current.pageSizeMax).toBe(50);
  expect(
    client.getQueryData(
      lawChronologyKey(
        "user-a",
        "office-a",
        "law-1",
        {
          kind: "knowledge",
          from: "2025-01-01",
          to: "2026-12-31",
          provision: "Art. 1",
        },
        50,
      ),
    ),
  ).toBeDefined();
  unmount();
  client.clear();
});

it("übergibt leere Filter als NULL und übersetzt RPC-Fehler", async () => {
  state.rpc.mockImplementationOnce(() => ({
    abortSignal: () =>
      Promise.resolve({ data: null, error: { message: "Keine Chronik" } }),
  }));
  const client = queryClient();
  const { result, unmount } = renderHook(
    () =>
      useLawChronology("law-1", {
        kind: "all",
        from: "",
        to: "",
        provision: "",
      }),
    { wrapper: wrapperFor(client) },
  );

  await waitFor(() => expect(result.current.isError).toBe(true));
  expect(result.current.error?.message).toBe("Keine Chronik");
  expect(state.rpc).toHaveBeenCalledWith(
    "law_chronology",
    expect.objectContaining({
      p_kind: "all",
      p_from: undefined,
      p_to: undefined,
      p_provision: undefined,
    }),
  );
  unmount();
  client.clear();
});
