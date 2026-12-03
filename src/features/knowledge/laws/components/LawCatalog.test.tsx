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
  useLawPin: () => ({
    mutate: state.pin,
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
    official_abbreviation: "BauO",
    jurisdiction: "land",
    official_url: null,
    official_reference: null,
    description: "",
    archived_at: null,
    legal_act_id: "law-1",
    revision: 4,
    created_at: "2026-01-01T10:00:00Z",
    updated_at: "2026-01-02T10:00:00Z",
    knowledge_count: 2,
    open_count: 1,
    catalog_kind: "central",
    pinned: false,
    ...overrides,
  };
}

beforeEach(() => {
  state.laws = [makeLaw()];
  state.setParams.mockReset();
  state.pin.mockReset();
  HTMLElement.prototype.scrollIntoView = vi.fn();
});

it("verlinkt den Gesetzestitel auf die direkt erreichbare Detailansicht", () => {
  render(<LawCatalog />);

  expect(
    screen.getByRole("link", { name: "Bauordnung öffnen" }),
  ).toHaveAttribute("href", "/wissen/gesetze/law-1");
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
