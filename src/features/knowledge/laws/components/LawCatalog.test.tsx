import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import type { AnchorHTMLAttributes, ReactNode } from "react";
import type { LawListItem } from "../types";

const state = vi.hoisted(() => ({
  laws: [] as LawListItem[],
  knowledge: [] as Array<{ id: string; title: string }>,
  setParams: vi.fn(),
  pin: vi.fn(),
  lawSearch: "",
  params: "",
  lawOptions: {} as { pinned?: boolean; watched?: boolean },
}));

vi.mock("react-router-dom", () => ({
  useSearchParams: () => [new URLSearchParams(state.params), state.setParams],
  useNavigate: () => vi.fn(),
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

vi.mock("../hooks", () => ({
  useLaws: (options?: {
    search?: string;
    pinned?: boolean;
    watched?: boolean;
  }) => {
    state.lawSearch = options?.search ?? "";
    state.lawOptions = {
      pinned: options?.pinned,
      watched: options?.watched,
    };
    return {
      items: state.laws,
      totalCount: state.laws.length,
      isPending: false,
      isError: false,
      isFetching: false,
      debouncing: false,
      hasNextPage: false,
      refetch: vi.fn(),
      fetchNextPage: vi.fn(),
    };
  },
  useLawPin: () => ({
    mutate: state.pin,
    isPending: false,
    isError: false,
  }),
  useLawFullTextSearch: () => ({
    query: "",
    debouncing: false,
    enabled: false,
    isPending: false,
    isFetching: false,
    isError: false,
    data: { items: [], totalCount: 0 },
    refetch: vi.fn(),
  }),
  useLawKnowledge: () => ({
    items: state.knowledge,
    totalCount: state.knowledge.length,
    isPending: false,
    isError: false,
    isFetching: false,
    hasNextPage: false,
    refetch: vi.fn(),
    fetchNextPage: vi.fn(),
  }),
}));

vi.mock("../../components/KnowledgeQuestionRow", () => ({
  KnowledgeQuestionRow: ({ question }: { question: { title: string } }) => (
    <div>{question.title}</div>
  ),
}));

vi.mock("@/hooks/useActionPermission", () => ({
  useActionPermission: () => ({ allowed: true, isLoading: false }),
}));

import { LawCatalog } from "./LawCatalog";

function makeLaw(overrides: Partial<LawListItem> = {}): LawListItem {
  return {
    id: "law-1",
    title: "Bauordnung",
    short_title: "BauO",
    official_abbreviation: "BauO",
    jurisdiction: "land",
    official_url: null,
    official_reference: null,
    description: "",
    revision: 4,
    created_at: "2026-01-01T10:00:00Z",
    updated_at: "2026-01-02T10:00:00Z",
    knowledge_count: 2,
    open_count: 1,
    catalog_kind: "central",
    pinned: false,
    watched: false,
    ...overrides,
  };
}

beforeEach(() => {
  state.laws = [makeLaw()];
  state.knowledge = [];
  state.setParams.mockReset();
  state.pin.mockReset();
  state.lawSearch = "";
  state.params = "";
  state.lawOptions = {};
  HTMLElement.prototype.scrollIntoView = vi.fn();
});

it("verlinkt den Gesetzestitel auf die direkt erreichbare Detailansicht", () => {
  render(<LawCatalog />);

  expect(
    screen.getByRole("link", { name: "Bauordnung öffnen" }),
  ).toHaveAttribute("href", "/wissen/gesetze/law-1");
});

it("nutzt die gemeinsame Suchzeile auch für die Titelsuche", () => {
  render(<LawCatalog searchQuery="Bauordnung" />);

  expect(state.lawSearch).toBe("Bauordnung");
});

it("kennzeichnet jedes Gesetz als zentral und bietet keine lokale Bearbeitung an", () => {
  render(<LawCatalog />);

  expect(screen.getByText("Zentral")).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Bauordnung bearbeiten" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Bauordnung archivieren" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: /Gesetz hinzufügen/ }),
  ).not.toBeInTheDocument();
});

it("zeigt den mandantenbezogenen Wissensstand zum zentralen Gesetz", () => {
  render(<LawCatalog />);

  expect(screen.getByText("2")).toBeInTheDocument();
  expect(screen.getByText("Wissenseinträge")).toBeInTheDocument();
  expect(screen.getByText("1")).toBeInTheDocument();
  expect(screen.getByText("offene Frage")).toBeInTheDocument();
});

it("pinnt einen zentralen Rechtsakt über seine Rechtsakt-ID", () => {
  render(<LawCatalog />);

  fireEvent.click(
    screen.getByRole("button", { name: "Bauordnung anpinnen" }),
  );

  expect(state.pin).toHaveBeenCalledWith({
    legalActId: "law-1",
    pinned: true,
  });
});

it("kennzeichnet angepinnte Gesetze in der Zeile", () => {
  state.laws = [makeLaw({ pinned: true })];
  render(<LawCatalog />);

  expect(
    screen.getByText("Angepinnt", { selector: "span" }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "Bauordnung nicht mehr anpinnen" }),
  ).toHaveAttribute("aria-pressed", "true");
});

it("kennzeichnet beobachtete Gesetze in der Zeile", () => {
  state.laws = [makeLaw({ watched: true })];
  render(<LawCatalog />);

  expect(
    screen.getByText("Beobachtet", { selector: "span" }),
  ).toBeInTheDocument();
});

it("bietet Beobachtet als Katalogfilter neben Angepinnt an", () => {
  render(<LawCatalog />);

  const select = screen.getByRole("combobox", { name: "Katalogbereich" });
  expect(screen.getByRole("option", { name: "Angepinnt" })).toBeInTheDocument();
  expect(screen.getByRole("option", { name: "Beobachtet" })).toBeInTheDocument();

  fireEvent.change(select, { target: { value: "watched" } });

  expect(state.setParams).toHaveBeenCalledTimes(1);
  const update = state.setParams.mock.calls[0][0] as (
    previous: URLSearchParams,
  ) => URLSearchParams;
  expect(update(new URLSearchParams("")).get("gesetzansicht")).toBe("watched");
});

it("fragt bei aktivem Beobachtet-Filter nur beobachtete Akten ab", () => {
  state.params = "gesetzansicht=watched";
  render(<LawCatalog />);

  expect(state.lawOptions).toMatchObject({ pinned: false, watched: true });
});

it("klappt die Fragen und Antworten über den Pfeil auf und wieder ein", () => {
  state.knowledge = [
    { id: "q-1", title: "Neueste Frage" },
    { id: "q-2", title: "Ältere Frage" },
  ];
  render(<LawCatalog />);

  expect(screen.queryByText("Neueste Frage")).not.toBeInTheDocument();
  const show = screen.getByRole("button", {
    name: "Fragen und Antworten zu Bauordnung anzeigen",
  });
  expect(show).toHaveAttribute("aria-expanded", "false");

  fireEvent.click(show);

  const rows = screen.getAllByText(/^(Neueste|Ältere) Frage$/);
  expect(rows.map((row) => row.textContent)).toEqual([
    "Neueste Frage",
    "Ältere Frage",
  ]);
  expect(
    screen.getByRole("button", {
      name: "Fragen und Antworten zu Bauordnung ausblenden",
    }),
  ).toHaveAttribute("aria-expanded", "true");

  fireEvent.click(
    screen.getByRole("button", {
      name: "Fragen und Antworten zu Bauordnung ausblenden",
    }),
  );
  expect(screen.queryByText("Neueste Frage")).not.toBeInTheDocument();
});
