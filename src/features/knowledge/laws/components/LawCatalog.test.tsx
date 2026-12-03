import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import type { AnchorHTMLAttributes, ReactNode } from "react";
import type { LawListItem } from "../types";

const state = vi.hoisted(() => ({
  laws: [] as LawListItem[],
  setParams: vi.fn(),
  pin: vi.fn(),
}));

vi.mock("react-router-dom", () => ({
  useSearchParams: () => [new URLSearchParams(""), state.setParams],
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
  useLaws: () => ({
    items: state.laws,
    totalCount: state.laws.length,
    isPending: false,
    isError: false,
    isFetching: false,
    debouncing: false,
    hasNextPage: false,
    refetch: vi.fn(),
    fetchNextPage: vi.fn(),
  }),
  useLawMutations: () => ({
    mutateAsync: vi.fn(),
    isPending: false,
  }),
  useLawPin: () => ({
    mutate: state.pin,
    isPending: false,
    isError: false,
  }),
  useLegalActSearch: () => ({
    items: [],
    totalCount: 0,
    isPending: false,
    isError: false,
    isFetching: false,
    debouncing: false,
  }),
  useLegalAct: () => ({
    data: null,
    isPending: false,
    isError: false,
  }),
}));

vi.mock("@/hooks/useActionPermission", () => ({
  useActionPermission: () => ({ allowed: true, isLoading: false }),
}));

import { LawCatalog } from "./LawCatalog";

function makeLaw(overrides: Partial<LawListItem> = {}): LawListItem {
  return {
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
    revision: 4,
    knowledge_count: 2,
    open_count: 1,
    ...overrides,
  };
}

beforeEach(() => {
  state.laws = [makeLaw()];
  state.setParams.mockReset();
  state.pin.mockReset();
  HTMLElement.prototype.scrollIntoView = vi.fn();
});

it("öffnet die Bearbeitung aus der Gesetzeszeile", async () => {
  render(<LawCatalog />);

  fireEvent.click(
    screen.getByRole("button", { name: "Bauordnung bearbeiten" }),
  );

  expect(await screen.findByRole("dialog")).toHaveTextContent(
    "Gesetz bearbeiten",
  );
});

it("bietet für archivierte Gesetze die Wiederherstellung statt Bearbeiten an", async () => {
  state.laws = [
    makeLaw({
      archived_at: "2026-01-03T10:00:00Z",
      archived_by: "user-1",
    }),
  ];
  render(<LawCatalog />);

  expect(
    screen.queryByRole("button", { name: "Bauordnung bearbeiten" }),
  ).not.toBeInTheDocument();
  fireEvent.click(
    screen.getByRole("button", { name: "Bauordnung wiederherstellen" }),
  );

  expect(await screen.findByRole("dialog")).toHaveTextContent(
    "Gesetz wiederherstellen",
  );
});

it("kennzeichnet eine zentral verknüpfte Akte in der Liste", () => {
  state.laws = [
    makeLaw({ legal_act_id: "11111111-1111-4111-8111-111111111111" }),
  ];
  render(<LawCatalog />);

  expect(screen.getByText("Zentraler Text")).toBeInTheDocument();
});

it("verlinkt den Gesetzestitel auf die direkt erreichbare Detailansicht", () => {
  render(<LawCatalog />);

  expect(
    screen.getByRole("link", { name: "Bauordnung öffnen" }),
  ).toHaveAttribute("href", "/wissen/gesetze/law-1");
});

it("öffnet die Archivierungsbestätigung aus der Gesetzeszeile", async () => {
  render(<LawCatalog />);

  fireEvent.click(
    screen.getByRole("button", { name: "Bauordnung archivieren" }),
  );

  expect(await screen.findByRole("dialog")).toHaveTextContent(
    "Gesetz archivieren",
  );
});

it("zeigt zentrale Gesetze schreibgeschützt und pinnt sie ohne lokale Akte", () => {
  state.laws = [
    makeLaw({
      id: "11111111-1111-4111-8111-111111111111",
      catalog_kind: "central",
      legal_act_id: null,
      knowledge_count: 0,
      open_count: 0,
    }),
  ];
  render(<LawCatalog />);

  expect(screen.getByText("Zentral")).toBeInTheDocument();
  expect(
    screen.getByText("Zentraler Bestand · schreibgeschützt"),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Bauordnung bearbeiten" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Bauordnung archivieren" }),
  ).not.toBeInTheDocument();

  fireEvent.click(
    screen.getByRole("button", { name: "Bauordnung anpinnen" }),
  );

  expect(state.pin).toHaveBeenCalledWith({
    lawId: null,
    legalActId: "11111111-1111-4111-8111-111111111111",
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
