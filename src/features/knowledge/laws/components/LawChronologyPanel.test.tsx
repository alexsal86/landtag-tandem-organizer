import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import type { AnchorHTMLAttributes, ReactNode } from "react";
import type { Law } from "../types";
import type {
  LawChronologyFilters,
  LawChronologyItem,
} from "../chronology";

const state = vi.hoisted(() => ({
  page: null as unknown,
  filters: { kind: "all", from: "", to: "", provision: "" } as LawChronologyFilters,
  changes: [] as LawChronologyFilters[],
}));

vi.mock("../chronologyHooks", () => ({
  useLawChronology: () => state.page,
}));

vi.mock("react-router-dom", () => ({
  Link: ({
    to,
    children,
    ...props
  }: { to: string; children: ReactNode } & AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a href={String(to)} {...props}>
      {children}
    </a>
  ),
}));

import { LawChronologyPanel } from "./LawChronologyPanel";

const law = {
  id: "law-1",
  tenant_id: "office-1",
  title: "Bauordnung",
  short_title: "BauO",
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

const baseItem = {
  event_at: "2026-06-10T09:00:00Z",
  knowledge_as_of: "2026-06-10T09:00:00Z",
  legal_as_of: "2025-12-31",
  recorded_at: "2026-07-01T09:00:00Z",
  legislature: null,
  relation_type: null,
  provision_reference: "Art. 1",
  note: null,
  drucksache: null,
  vorgangs_id: null,
  vorgangstyp: null,
  source_url: null,
  question_id: null,
  event_type: null,
  answer_short: null,
  law: { id: "law-1", title: "Bauordnung", short_title: "BauO" },
} satisfies Partial<LawChronologyItem>;

const proceeding: LawChronologyItem = {
  ...baseItem,
  kind: "proceeding",
  id: "link-1",
  event_at: "2026-05-02T00:00:00Z",
  event_date: "2026-05-02",
  knowledge_as_of: null,
  legal_as_of: null,
  recorded_at: "2026-05-03T10:00:00Z",
  legislature: 18,
  relation_type: "gesetzentwurf",
  title: "Gesetzentwurf Bauordnung",
  drucksache: "Drucksache 18/1",
  vorgangs_id: "V-1",
  vorgangstyp: "Gesetzentwurf",
  source_url: "https://www.landtag-bw.de/files/18_1.pdf",
};

const knowledge: LawChronologyItem = {
  ...baseItem,
  kind: "knowledge",
  id: "link-2",
  event_date: "2026-04-15",
  title: "Welche Fristen gelten?",
  question_id: "question-1",
  answer_short: "Die Frist beträgt drei Monate.",
  note: "Nur intern",
};

const event: LawChronologyItem = {
  ...baseItem,
  kind: "event",
  id: "event-1",
  event_at: "2026-06-11T09:00:00Z",
  event_date: "2026-06-11",
  title: "Welche Fristen gelten?",
  question_id: "question-1",
  event_type: "verified",
};

const oldKnowledge: LawChronologyItem = {
  ...baseItem,
  kind: "knowledge",
  id: "link-3",
  event_at: "2025-01-10T09:00:00Z",
  event_date: "2025-01-10",
  knowledge_as_of: "2025-02-01T09:00:00Z",
  legal_as_of: "2024-10-01",
  recorded_at: "2026-08-01T09:00:00Z",
  provision_reference: "§ 7",
  title: "Alter Sachverhalt",
  question_id: "question-2",
};

function pageState(overrides: Record<string, unknown> = {}) {
  return {
    data: { pages: [{ items: [event, proceeding, knowledge, oldKnowledge], total_count: 4 }] },
    isPending: false,
    isError: false,
    isFetching: false,
    hasNextPage: false,
    refetch: vi.fn(),
    fetchNextPage: vi.fn(),
    ...overrides,
  };
}

function renderPanel(filters = state.filters) {
  return render(
    <LawChronologyPanel
      law={law}
      filters={filters}
      onFiltersChange={(next) => state.changes.push(next)}
    />,
  );
}

beforeEach(() => {
  state.page = pageState();
  state.filters = { kind: "all", from: "", to: "", provision: "" };
  state.changes = [];
});

it("zeigt öffentliche Vorgänge und internes Wissen optisch getrennt und chronologisch gruppiert", () => {
  renderPanel();

  expect(screen.getByRole("heading", { name: "Chronik" })).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "2026" })).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "2025" })).toBeInTheDocument();
  expect(screen.getAllByText("18. Wahlperiode").length).toBeGreaterThan(0);
  expect(
    screen.getByText("Interne Einträge ohne Wahlperiode"),
  ).toBeInTheDocument();
  expect(screen.getByText("Öffentlicher Vorgang")).toBeInTheDocument();
  expect(screen.getAllByText("Internes Wissen")).toHaveLength(3);
  expect(screen.getByText("Wissensereignis")).toBeInTheDocument();
  expect(screen.getByText("Gesetzentwurf Bauordnung")).toBeInTheDocument();
  expect(screen.getByText("Die Frist beträgt drei Monate.")).toBeInTheDocument();
  expect(screen.getByText(/Nur intern/)).toBeInTheDocument();
  expect(screen.getAllByText("Dokumentiert am").length).toBe(2);
  expect(screen.getAllByText("Wissensstand").length).toBeGreaterThan(0);
  expect(screen.getAllByText("Rechtsstand").length).toBeGreaterThan(0);
  expect(screen.getAllByText("Erfasst").length).toBeGreaterThan(0);
  expect(screen.getByText("Zuordnung erfasst")).toBeInTheDocument();
  expect(screen.getByText("Wissensstand als geprüft markiert")).toBeInTheDocument();
  expect(
    screen.getByRole("link", { name: /Originaldokument öffnen/ }),
  ).toHaveAttribute("href", "https://www.landtag-bw.de/files/18_1.pdf");
  expect(
    screen.getAllByRole("link", { name: /Wissenseintrag öffnen/ })[0],
  ).toHaveAttribute("href", "/wissen?frage=question-1");
});

it("schreibt Art, Zeitraum und Paragraphenbezug in die Filter", () => {
  const { rerender } = renderPanel();

  fireEvent.change(screen.getByLabelText("Nach Informationsart filtern"), {
    target: { value: "knowledge" },
  });
  expect(state.changes.at(-1)).toEqual({
    kind: "knowledge",
    from: "",
    to: "",
    provision: "",
  });

  fireEvent.change(screen.getByLabelText("Zeitraum von"), {
    target: { value: "2025-01-01" },
  });
  expect(state.changes.at(-1)).toMatchObject({ from: "2025-01-01" });
  fireEvent.change(screen.getByLabelText("Zeitraum bis"), {
    target: { value: "2026-12-31" },
  });
  expect(state.changes.at(-1)).toMatchObject({ to: "2026-12-31" });

  vi.useFakeTimers();
  fireEvent.change(screen.getByLabelText("Nach Paragraphenbezug filtern"), {
    target: { value: "  § 7  " },
  });
  act(() => vi.advanceTimersByTime(400));
  expect(state.changes.at(-1)).toMatchObject({ provision: "§ 7" });
  vi.useRealTimers();

  rerender(
    <LawChronologyPanel
      law={law}
      filters={{ kind: "knowledge", from: "2025-01-01", to: "2026-12-31", provision: "§ 7" }}
      onFiltersChange={(next) => state.changes.push(next)}
    />,
  );
  expect(screen.getByLabelText("Nach Informationsart filtern")).toHaveValue(
    "knowledge",
  );
});

it("lädt weitere Einträge serverseitig nach", () => {
  const fetchNextPage = vi.fn();
  state.page = pageState({ hasNextPage: true, fetchNextPage });
  renderPanel();

  fireEvent.click(screen.getByRole("button", { name: /Mehr laden/ }));
  expect(fetchNextPage).toHaveBeenCalled();
});

it("zeigt bei leeren Filtern einen zurücksetzbaren Leerzustand", () => {
  state.page = pageState({
    data: { pages: [{ items: [], total_count: 0 }] },
  });
  state.filters = { kind: "proceeding", from: "", to: "", provision: "§ 99" };
  renderPanel();

  expect(
    screen.getByRole("heading", { name: "Keine Einträge für diese Filter" }),
  ).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Filter zurücksetzen" }));
  expect(state.changes.at(-1)).toEqual({
    kind: "all",
    from: "",
    to: "",
    provision: "",
  });
});

it("bietet bei Ladefehlern eine Wiederholung", () => {
  const refetch = vi.fn();
  state.page = pageState({ data: undefined, isError: true, refetch });
  renderPanel();

  expect(screen.getByRole("alert")).toHaveTextContent(
    "Die Chronik konnte nicht geladen werden.",
  );
  fireEvent.click(screen.getByRole("button", { name: "Erneut versuchen" }));
  expect(refetch).toHaveBeenCalled();
});
