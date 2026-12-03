import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import type { Law } from "../types";
import type { LawProceedingFilters } from "../proceedings";

const state = vi.hoisted(() => ({
  page: null as unknown,
  filters: { legislature: null, relationType: null } as LawProceedingFilters,
  changes: [] as LawProceedingFilters[],
}));

vi.mock("../proceedingsHooks", () => ({
  useLawProceedingPage: () => state.page,
}));

vi.mock("@/features/parlis/DocumentCard", () => ({
  DocumentCard: ({
    row,
  }: {
    row: { drucksache: string; titel: string; vorgangstyp: string };
  }) => (
    <article>
      <h3>{row.titel}</h3>
      <p>
        {row.vorgangstyp} · {row.drucksache}
      </p>
    </article>
  ),
}));

vi.mock("./LawProceedingAssignDialog", () => ({
  LawProceedingAssignDialog: ({
    law,
    defaultLegislature,
    onAssigned,
  }: {
    law: { short_title: string };
    defaultLegislature?: number | null;
    onAssigned: (created: unknown) => void;
  }) => (
    <div role="dialog">
      Zuordnungsdialog für {law.short_title} ·{" "}
      {defaultLegislature ?? "alle Wahlperioden"}
      <button type="button" onClick={() => onAssigned({})}>
        Zuordnung abschließen
      </button>
    </div>
  ),
}));

import { LawProceedingsPanel } from "./LawProceedingsPanel";

const law = {
  id: "law-1",
  tenant_id: "office-1",
  title: "Schulgesetz Baden-Württemberg",
  short_title: "SchulG BW",
  jurisdiction: "land",
  legal_act_id: null,
  official_url: null,
  description: "",
  created_by: "user-1",
  updated_by: "user-1",
  created_at: "2026-01-01T10:00:00Z",
  updated_at: "2026-01-02T10:00:00Z",
  archived_at: null,
  archived_by: null,
  revision: 1,
} as Law;

const item = {
  id: "link-1",
  tenant_id: "office-1",
  law_id: "law-1",
  legislature: 18,
  vorgangs_id: "V-1",
  relation_type: "antrag",
  provision_reference: "§ 7",
  note: "Nur intern",
  created_by: "user-1",
  updated_by: "user-1",
  created_at: "2026-05-02T10:00:00Z",
  updated_at: "2026-05-02T10:00:00Z",
  revision: 1,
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
    deputies: [],
  },
};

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

function renderPanel({
  canWrite = true,
  filters = state.filters,
}: { canWrite?: boolean; filters?: LawProceedingFilters } = {}) {
  return render(
    <LawProceedingsPanel
      law={law}
      canWrite={canWrite}
      filters={filters}
      onFiltersChange={(next) => state.changes.push(next)}
    />,
  );
}

beforeEach(() => {
  state.page = pageState();
  state.filters = { legislature: null, relationType: null };
  state.changes = [];
});

it("zeigt Vorgang, Einordnung, Wahlperiode, Norm und interne Anmerkung", () => {
  renderPanel();

  const row = within(screen.getByRole("listitem"));
  expect(row.getByText("Antrag zur Bauordnung")).toBeInTheDocument();
  expect(row.getByText("Antrag · 18/1")).toBeInTheDocument();
  expect(row.getByText("Antrag")).toBeInTheDocument();
  expect(row.getByText("18. Wahlperiode")).toBeInTheDocument();
  expect(row.getByText("§ 7")).toBeInTheDocument();
  expect(row.getByText(/Nur intern/)).toHaveTextContent(
    "Interne Anmerkung: Nur intern",
  );
  expect(document.getElementById("vorgang-link-1")).not.toBeNull();
});

it("übergibt Filteränderungen als URL-fähige Werte", () => {
  state.page = pageState({
    legislatureCounts: [
      { legislature: 18, count: 1 },
      { legislature: 17, count: 2 },
    ],
  });
  renderPanel();

  fireEvent.change(screen.getByLabelText("Nach Wahlperiode filtern"), {
    target: { value: "17" },
  });
  expect(state.changes[state.changes.length - 1]).toEqual({
    legislature: 17,
    relationType: null,
  });

  fireEvent.change(screen.getByLabelText("Nach Beziehungstyp filtern"), {
    target: { value: "gesetzentwurf" },
  });
  expect(state.changes[state.changes.length - 1]).toEqual({
    legislature: null,
    relationType: "gesetzentwurf",
  });

  fireEvent.change(screen.getByLabelText("Nach Wahlperiode filtern"), {
    target: { value: "all" },
  });
  expect(state.changes[state.changes.length - 1]).toEqual({
    legislature: null,
    relationType: null,
  });
});

it("lädt weitere Vorgänge nach", () => {
  const fetchNextPage = vi.fn();
  state.page = pageState({
    totalCount: 21,
    visibleCount: 21,
    hasNextPage: true,
    fetchNextPage,
  });
  renderPanel();

  fireEvent.click(screen.getByRole("button", { name: /Mehr laden/ }));
  expect(fetchNextPage).toHaveBeenCalled();
});

it("zeigt einen zurücksetzbaren Leerzustand für Filter", () => {
  state.page = pageState({
    items: [],
    totalCount: 0,
    visibleCount: 2,
  });
  renderPanel({
    filters: { legislature: 17, relationType: "antrag" },
  });

  expect(
    screen.getByRole("heading", { name: "Keine Vorgänge für diese Filter" }),
  ).toBeInTheDocument();
  fireEvent.click(
    screen.getByRole("button", { name: "Filter zurücksetzen" }),
  );
  expect(state.changes[state.changes.length - 1]).toEqual({
    legislature: null,
    relationType: null,
  });
});

it("öffnet den Zuordnungsdialog nur mit Schreibrecht und meldet Erfolg", () => {
  renderPanel();
  fireEvent.click(
    screen.getByRole("button", {
      name: "Parlamentarischen Vorgang zuordnen",
    }),
  );
  expect(screen.getByRole("dialog")).toHaveTextContent(
    "Zuordnungsdialog für SchulG BW",
  );

  fireEvent.click(
    screen.getByRole("button", { name: "Zuordnung abschließen" }),
  );
  expect(
    screen.getByText("Der parlamentarische Vorgang wurde dem Gesetz zugeordnet."),
  ).toBeInTheDocument();
});

it("blendet die Aktion ohne Schreibrecht oder bei archiviertem Gesetz aus", () => {
  const { unmount } = renderPanel({ canWrite: false });
  expect(
    screen.queryByRole("button", {
      name: "Parlamentarischen Vorgang zuordnen",
    }),
  ).not.toBeInTheDocument();
  unmount();

  render(
    <LawProceedingsPanel
      law={{ ...law, archived_at: "2026-06-01T10:00:00Z" }}
      canWrite
      filters={{ legislature: null, relationType: null }}
      onFiltersChange={() => undefined}
    />,
  );
  expect(
    screen.queryByRole("button", {
      name: "Parlamentarischen Vorgang zuordnen",
    }),
  ).not.toBeInTheDocument();
});

it("zeigt einen ladenden und einen fehlerhaften Zustand", () => {
  state.page = pageState({ isPending: true, items: [] });
  const { unmount } = renderPanel();
  expect(
    screen.getByText("Parlamentarische Vorgänge werden geladen …"),
  ).toBeInTheDocument();
  unmount();

  const refetch = vi.fn();
  state.page = pageState({
    isError: true,
    isPending: false,
    items: [],
    refetch,
  });
  renderPanel();
  expect(screen.getByRole("alert")).toHaveTextContent(
    "Die parlamentarischen Vorgänge konnten nicht geladen werden.",
  );
  fireEvent.click(screen.getByRole("button", { name: "Erneut versuchen" }));
  expect(refetch).toHaveBeenCalled();
});
