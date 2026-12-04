import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import type { LawProceedingTargetLink } from "@/features/knowledge/laws/proceedings";

const state = vi.hoisted(() => ({
  calls: 0,
  targets: [] as unknown[],
  byTarget: new Map<string, LawProceedingTargetLink[]>(),
  mutateAsync: vi.fn(async () => undefined),
  refetch: vi.fn(async () => []),
  allowed: true,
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
  useActionPermission: () => ({ allowed: state.allowed, isLoading: false }),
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
      refetch: state.refetch,
    };
  },
  useLawProceedingMutations: () => ({
    mutateAsync: state.mutateAsync,
    isPending: false,
  }),
}));

import ParlisView from "./ParlisView";

beforeEach(() => {
  state.calls = 0;
  state.targets = [];
  state.mutateAsync.mockReset();
  state.mutateAsync.mockResolvedValue(undefined);
  state.refetch.mockReset();
  state.refetch.mockResolvedValue([]);
  state.allowed = true;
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

function renderParlis() {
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
  return client;
}

it("lädt Gesetzesbezüge gebündelt und zeigt sie je Vorgang", async () => {
  const client = renderParlis();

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

it("bearbeitet einen Gesetzesbezug direkt am PARLIS-Vorgang", async () => {
  const client = renderParlis();
  await screen.findByText("Gesetzentwurf Schulgesetz");

  fireEvent.click(
    screen.getByRole("button", {
      name: "Gesetzesbezug SchulG BW (Gesetzentwurf, 18/1) bearbeiten",
    }),
  );

  const dialog = await screen.findByRole("dialog");
  expect(
    within(dialog).getByRole("heading", {
      name: "Vorgangszuordnung bearbeiten",
    }),
  ).toBeInTheDocument();
  expect(within(dialog).getByText("Gesetzentwurf Schulgesetz")).toBeInTheDocument();
  expect(within(dialog).getByText(/18\. Wahlperiode · 18\/1 · V-1/)).toBeInTheDocument();

  fireEvent.click(
    within(dialog).getByRole("button", { name: "Änderungen speichern" }),
  );

  await waitFor(() => expect(state.mutateAsync).toHaveBeenCalledTimes(1));
  expect(state.mutateAsync).toHaveBeenCalledWith({
    name: "law_proceeding_link_update",
    args: {
      p_link: "link-1",
      p_expected_revision: 1,
      p_relation_type: "gesetzentwurf",
      p_provision_reference: "Art. 1",
      p_note: "Intern",
    },
  });
  await waitFor(() =>
    expect(screen.getByText("Der Gesetzesbezug wurde aktualisiert.")).toHaveFocus(),
  );
  client.clear();
});

it("entfernt einen Gesetzesbezug direkt am PARLIS-Vorgang", async () => {
  const client = renderParlis();
  await screen.findByText("Gesetzentwurf Schulgesetz");

  fireEvent.click(
    screen.getByRole("button", {
      name: "Gesetzesbezug SchulG BW (Gesetzentwurf, 18/1) entfernen",
    }),
  );

  const dialog = await screen.findByRole("alertdialog", {
    name: "Vorgangszuordnung entfernen?",
  });
  expect(within(dialog).getByText(/Gesetzentwurf Schulgesetz/)).toHaveTextContent(
    "Gesetzentwurf Schulgesetz",
  );

  fireEvent.click(within(dialog).getByRole("button", { name: "Entfernen" }));

  await waitFor(() => expect(state.mutateAsync).toHaveBeenCalledTimes(1));
  expect(state.mutateAsync).toHaveBeenCalledWith({
    name: "law_proceeding_link_remove",
    args: { p_link: "link-1", p_expected_revision: 1 },
  });
  await waitFor(() =>
    expect(screen.getByText("Der Gesetzesbezug wurde entfernt.")).toHaveFocus(),
  );
  client.clear();
});

it("schließt bei einem Revisionskonflikt und fokussiert die Rückmeldung", async () => {
  state.mutateAsync.mockRejectedValueOnce(
    new Error("Die Vorgangszuordnung wurde inzwischen geändert."),
  );
  const client = renderParlis();
  await screen.findByText("Gesetzentwurf Schulgesetz");

  fireEvent.click(
    screen.getByRole("button", {
      name: "Gesetzesbezug SchulG BW (Gesetzentwurf, 18/1) bearbeiten",
    }),
  );
  fireEvent.click(
    within(await screen.findByRole("dialog")).getByRole("button", {
      name: "Änderungen speichern",
    }),
  );

  await waitFor(() =>
    expect(screen.getByText(/inzwischen geändert/)).toHaveFocus(),
  );
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(state.mutateAsync).toHaveBeenCalledTimes(1);
  client.clear();
});

it("gibt den Fokus beim Abbrechen an die auslösende Aktion zurück", async () => {
  const client = renderParlis();
  await screen.findByText("Gesetzentwurf Schulgesetz");

  const edit = screen.getByRole("button", {
    name: "Gesetzesbezug SchulG BW (Gesetzentwurf, 18/1) bearbeiten",
  });
  fireEvent.click(edit);
  fireEvent.click(
    within(await screen.findByRole("dialog")).getByRole("button", {
      name: "Abbrechen",
    }),
  );
  await waitFor(() => expect(edit).toHaveFocus());

  const remove = screen.getByRole("button", {
    name: "Gesetzesbezug SchulG BW (Gesetzentwurf, 18/1) entfernen",
  });
  fireEvent.click(remove);
  await screen.findByRole("alertdialog", {
    name: "Vorgangszuordnung entfernen?",
  });
  fireEvent.keyDown(document, { key: "Escape", code: "Escape" });
  await waitFor(() =>
    expect(
      screen.queryByRole("alertdialog", {
        name: "Vorgangszuordnung entfernen?",
      }),
    ).not.toBeInTheDocument(),
  );
  await waitFor(() => expect(remove).toHaveFocus());
  client.clear();
});

it("unterscheidet gleichnamige Aktionen über die Drucksache", async () => {
  const first = state.byTarget.get("18:V-1")?.[0];
  if (!first) throw new Error("Testfixture fehlt.");
  state.byTarget.set("18:V-2", [
    { ...first, id: "link-2", vorgangs_id: "V-2", revision: 2 },
  ]);
  const client = renderParlis();
  await screen.findByText("Gesetzentwurf Schulgesetz");

  expect(
    screen.getByRole("button", {
      name: "Gesetzesbezug SchulG BW (Gesetzentwurf, 18/1) bearbeiten",
    }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("button", {
      name: "Gesetzesbezug SchulG BW (Gesetzentwurf, 18/2) bearbeiten",
    }),
  ).toBeInTheDocument();
  client.clear();
});

it("blendet Pflege- und Zuordnungsaktionen ohne Schreibrecht aus", async () => {
  state.allowed = false;
  const client = renderParlis();
  await screen.findByText("Gesetzentwurf Schulgesetz");

  expect(
    screen.queryByRole("button", { name: /Gesetzesbezug/ }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: /Gesetz zuordnen:/ }),
  ).not.toBeInTheDocument();
  client.clear();
});
