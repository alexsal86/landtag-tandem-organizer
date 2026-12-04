import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import type { LawProceedingTargetLink } from "@/features/knowledge/laws/proceedings";

const state = vi.hoisted(() => ({
  calls: 0,
  targets: [] as unknown[],
  byTarget: new Map<string, LawProceedingTargetLink[]>(),
}));

vi.mock("./page", () => ({
  pageSize: 20,
  loadPage: vi.fn(async () => ({
    rows: [
      {
        vorgangs_id: "V-1",
        titel: "Gesetzentwurf Schulgesetz",
        drucksache: "18/1",
        vorgangstyp: "Gesetzentwurf",
        datum: "2026-05-02",
        urheber: "",
        ressort: "",
        deskriptoren: "",
        url: null,
        deputies: [],
      },
      {
        vorgangs_id: "V-2",
        titel: "Änderungsantrag Schulgesetz",
        drucksache: "18/2",
        vorgangstyp: "Änderungsantrag",
        datum: "2026-05-03",
        urheber: "",
        ressort: "",
        deskriptoren: "",
        url: null,
        deputies: [],
      },
      {
        vorgangs_id: "V-3",
        titel: "Anfrage Schulgesetz",
        drucksache: "18/3",
        vorgangstyp: "Kleine Anfrage",
        datum: "2026-05-04",
        urheber: "",
        ressort: "",
        deskriptoren: "",
        url: null,
        deputies: [],
      },
    ],
    count: 3,
    total: 3,
    groups: [],
  })),
  loadOptions: vi.fn(async () => ({ kinds: [], parties: [] })),
  loadTopicSuggestions: vi.fn(async () => []),
}));

vi.mock("./DocumentCard", () => ({
  DocumentCard: ({ row }: { row: { titel: string } }) => (
    <article>
      <h3>{row.titel}</h3>
    </article>
  ),
}));

vi.mock("@/hooks/useActionPermission", () => ({
  useActionPermission: () => ({ allowed: true, isLoading: false }),
}));

vi.mock("@/features/knowledge/laws/proceedingsHooks", () => ({
  useLawProceedingTargets: (targets: unknown[]) => {
    state.calls += 1;
    state.targets = targets;
    return {
      byTarget: state.byTarget,
      isPending: false,
      isError: false,
      isFetching: false,
      refetch: vi.fn(),
    };
  },
  useLawProceedingMutations: () => ({
    mutateAsync: vi.fn(),
    isPending: false,
  }),
}));

import ParlisView from "./ParlisView";

beforeEach(() => {
  state.calls = 0;
  state.targets = [];
  state.byTarget = new Map([
    [
      "18:V-1",
      [
        {
          id: "link-1",
          legal_act_id: "law-1",
          legislature: 18,
          vorgangs_id: "V-1",
          relation_type: "gesetzentwurf",
          provision_reference: "Art. 1",
          note: "Intern",
          revision: 1,
          legal_act: {
            id: "law-1",
            title: "Schulgesetz Baden-Württemberg",
            short_title: "SchulG BW",
            archived_at: null,
          },
        },
      ],
    ],
  ]);
});

it("lädt Gesetzesbezüge gebündelt und zeigt sie je Vorgang", async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/parlis?wahlperiode=18"]}>
        <ParlisView />
      </MemoryRouter>
    </QueryClientProvider>,
  );

  expect(
    await screen.findByText("Gesetzentwurf Schulgesetz"),
  ).toBeInTheDocument();
  expect(screen.getByText("Änderungsantrag Schulgesetz")).toBeInTheDocument();

  expect(state.calls).toBeGreaterThanOrEqual(1);
  expect(state.targets).toEqual([
    { legislature: 18, vorgangs_id: "V-1" },
    { legislature: 18, vorgangs_id: "V-2" },
    { legislature: 18, vorgangs_id: "V-3" },
  ]);

  expect(screen.getByText("SchulG BW")).toBeInTheDocument();
  expect(screen.getAllByText("Noch kein Gesetzesbezug.")).toHaveLength(2);
  expect(
    screen.getAllByRole("button", { name: /Gesetz zuordnen:/ }),
  ).toHaveLength(3);
  expect(
    screen.getByRole("button", {
      name: "Gesetz zuordnen: Gesetzentwurf Schulgesetz",
    }),
  ).toBeInTheDocument();
  client.clear();
});
