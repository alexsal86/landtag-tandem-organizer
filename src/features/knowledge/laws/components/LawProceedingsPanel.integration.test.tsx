import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import type { Law } from "../types";
import type { LawProceedingListItem } from "../proceedings";

const state = vi.hoisted(() => ({
  page: null as unknown,
  write: vi.fn(),
}));

vi.mock("../proceedingsHooks", () => ({
  useLawProceedingPage: () => state.page,
  useLawProceedingMutations: () => ({
    mutateAsync: state.write,
    isPending: false,
  }),
}));

vi.mock("@/features/parlis/DocumentCard", () => ({
  DocumentCard: ({ row }: { row: { titel: string; drucksache: string } }) => (
    <article>
      {row.titel} · {row.drucksache}
    </article>
  ),
}));

import { LawProceedingsPanel } from "./LawProceedingsPanel";

const law = {
  id: "law-1",
  title: "Schulgesetz Baden-Württemberg",
  short_title: "SchulG BW",
  jurisdiction: "land",
  description: "",
  created_at: "2026-01-01T10:00:00Z",
  updated_at: "2026-01-02T10:00:00Z",
  archived_at: null,
  revision: 1,
} as Law;

const item = {
  id: "link-1",
  tenant_id: "office-1",
  legal_act_id: "law-1",
  legislature: 18,
  vorgangs_id: "V-1",
  relation_type: "antrag",
  provision_reference: "§ 7",
  note: "Nur intern",
  revision: 2,
  created_by: "user-1",
  updated_by: "user-1",
  created_at: "2026-05-02T10:00:00Z",
  updated_at: "2026-05-02T10:00:00Z",
  proceeding: {
    vorgangs_id: "V-1",
    legislature: 18,
    titel: "Antrag zur Bauordnung",
    drucksache: "18/1",
    vorgangstyp: "Antrag",
    datum: "2026-05-02",
    urheber: "",
    ressort: "",
    deskriptoren: "",
    url: null,
    deputies: [] as [string, string][],
  },
} as LawProceedingListItem;

function pageState(overrides: Record<string, unknown> = {}) {
  return {
    items: [item],
    totalCount: 1,
    visibleCount: 1,
    legislatureCounts: [{ legislature: 18, count: 1 }],
    relationCounts: [{ relation_type: "antrag", count: 1 }],
    isPending: false,
    isError: false,
    isFetching: false,
    hasNextPage: false,
    refetch: vi.fn(),
    fetchNextPage: vi.fn(),
    ...overrides,
  };
}

function renderPanel(archivedAt: string | null = null) {
  return render(
    <LawProceedingsPanel
      law={{ ...law, archived_at: archivedAt }}
      canWrite
      filters={{ legislature: null, relationType: null }}
      onFiltersChange={() => undefined}
    />,
  );
}

beforeEach(() => {
  state.page = pageState();
  state.write.mockReset();
  state.write.mockResolvedValue(null);
});

it("bearbeitet und entfernt eine archivierte Zuordnung über die echten Dialoge", async () => {
  renderPanel("2026-06-01T10:00:00Z");

  expect(
    screen.queryByRole("button", {
      name: "Parlamentarischen Vorgang zuordnen",
    }),
  ).not.toBeInTheDocument();

  fireEvent.click(
    screen.getByRole("button", {
      name: "Vorgangszuordnung 18/1 (18. Wahlperiode) bearbeiten",
    }),
  );
  expect(
    screen.getByRole("heading", { name: "Vorgangszuordnung bearbeiten" }),
  ).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Interne Anmerkung (optional)"), {
    target: { value: "Nach Archivierung gepflegt" },
  });
  fireEvent.click(
    screen.getByRole("button", { name: "Änderungen speichern" }),
  );

  await waitFor(() =>
    expect(state.write).toHaveBeenCalledWith({
      name: "law_proceeding_link_update",
      args: {
        p_link: "link-1",
        p_expected_revision: 2,
        p_relation_type: "antrag",
        p_provision_reference: "§ 7",
        p_note: "Nach Archivierung gepflegt",
      },
    }),
  );
  expect(
    screen.getByText("Die Vorgangszuordnung wurde aktualisiert."),
  ).toBeInTheDocument();
  await waitFor(() =>
    expect(document.activeElement).toBe(
      screen.getByText("Die Vorgangszuordnung wurde aktualisiert."),
    ),
  );

  fireEvent.click(
    screen.getByRole("button", {
      name: "Vorgangszuordnung 18/1 (18. Wahlperiode) entfernen",
    }),
  );
  expect(
    screen.getByRole("alertdialog", { name: "Vorgangszuordnung entfernen?" }),
  ).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Entfernen" }));

  await waitFor(() =>
    expect(state.write).toHaveBeenCalledWith({
      name: "law_proceeding_link_remove",
      args: {
        p_link: "link-1",
        p_expected_revision: 2,
      },
    }),
  );
  expect(
    screen.getByText("Die Vorgangszuordnung wurde entfernt."),
  ).toBeInTheDocument();
  await waitFor(() =>
    expect(document.activeElement).toBe(
      screen.getByText("Die Vorgangszuordnung wurde entfernt."),
    ),
  );
});

it("fokussiert auch bei einer nach dem Bearbeiten verschwindenden Zeile die Erfolgsmeldung", async () => {
  state.write.mockImplementation(async () => {
    state.page = pageState({ items: [], totalCount: 0, visibleCount: 1 });
    return null;
  });
  renderPanel();

  fireEvent.click(
    screen.getByRole("button", {
      name: "Vorgangszuordnung 18/1 (18. Wahlperiode) bearbeiten",
    }),
  );
  fireEvent.change(
    screen.getByRole("combobox", { name: "Fachliche Beziehung" }),
    {
      target: { value: "stellungnahme" },
    },
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Änderungen speichern" }),
  );

  await waitFor(() =>
    expect(document.activeElement).toBe(
      screen.getByText("Die Vorgangszuordnung wurde aktualisiert."),
    ),
  );
});

it("schließt den echten Dialog bei PT409 und lädt die Liste neu", async () => {
  const refetch = vi.fn();
  state.page = pageState({ refetch });
  state.write.mockRejectedValue(
    new Error("Die Vorgangszuordnung wurde inzwischen geändert."),
  );
  renderPanel();

  fireEvent.click(
    screen.getByRole("button", {
      name: "Vorgangszuordnung 18/1 (18. Wahlperiode) bearbeiten",
    }),
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Änderungen speichern" }),
  );

  await waitFor(() => expect(refetch).toHaveBeenCalled());
  expect(
    screen.queryByRole("heading", { name: "Vorgangszuordnung bearbeiten" }),
  ).not.toBeInTheDocument();
  expect(screen.getByText(/inzwischen geändert/)).toHaveTextContent(
    "Die Liste wurde neu geladen",
  );
});
