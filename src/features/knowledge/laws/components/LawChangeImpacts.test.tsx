import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import type { LawChangeImpactPage } from "../types";

const state = vi.hoisted(() => ({
  page: null as LawChangeImpactPage | null,
  isPending: false,
  isError: false,
  refetch: vi.fn(),
}));

vi.mock("../hooks", () => ({
  useLawChangeImpacts: () => ({
    data: state.page,
    isPending: state.isPending,
    isError: state.isError,
    refetch: state.refetch,
  }),
}));

import { LawChangeImpacts } from "./LawChangeImpacts";

const page = (overrides: Partial<LawChangeImpactPage> = {}): LawChangeImpactPage => ({
  selected_version_id: "version-2",
  selected_version_label: "Fassung 2027",
  selected_valid_from: "2027-01-01",
  previous_version_id: "version-1",
  previous_version_label: "Fassung 2020",
  comparison_available: true,
  affected_norm_count: 1,
  knowledge_impact_count: 1,
  knowledge_link_count: 1,
  knowledge_impacts: [
    {
      link_id: "link-1",
      question_id: "question-1",
      question_title: "Frage zum Schulrecht",
      question_status: "verified",
      provision_id: "provision-1",
      canonical_key: "de-bw/schg/paragraph-1",
      provision_label: "§ 1",
      change: "geänderter Wortlaut",
      linked_version_id: null,
      linked_version_label: null,
      version_scope: "previous",
    },
  ],
  faction_note_impact_count: 1,
  faction_note_impacts: [
    {
      note_id: "note-1",
      faction_id: "faction-1",
      faction_name: "Testfraktion",
      provision_id: "provision-1",
      canonical_key: "de-bw/schg/paragraph-1",
      provision_label: "§ 1",
      change: "geänderter Wortlaut",
      revision: 2,
      updated_at: "2026-12-05T10:00:00+00:00",
      author_name: "Beraterin Beispiel",
      body_excerpt: "Der Wortlaut ist angepasst.",
      body_length: 29,
    },
  ],
  ...overrides,
});

const renderPanel = () =>
  render(
    <MemoryRouter>
      <LawChangeImpacts lawId="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" />
    </MemoryRouter>,
  );

beforeEach(() => {
  state.page = null;
  state.isPending = false;
  state.isError = false;
  state.refetch.mockReset();
});

it("zeigt betroffene Wissenseinträge und Fraktionsvermerke als Prüfhinweis", () => {
  state.page = page();
  renderPanel();

  expect(
    screen.getByRole("region", { name: "Normänderungen und Auswirkungen" }),
  ).toBeInTheDocument();
  expect(screen.getByText(/1 betroffene Norm/)).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "Frage zum Schulrecht" }),
  ).toBeInTheDocument();
  expect(screen.getByText(/Verglichen: Fassung 2020 → Fassung 2027/)).toBeInTheDocument();
  expect(
    screen.getByRole("region", {
      name: "Betroffene Fraktions-Fachvermerke",
    }),
  ).toBeInTheDocument();
  expect(screen.getByText(/Testfraktion/)).toBeInTheDocument();
  expect(screen.getByText(/Der Wortlaut ist angepasst\./)).toBeInTheDocument();
  const normLink = screen.getByRole("button", { name: /§ 1 · geänderter Wortlaut/ });
  expect(normLink).toBeInTheDocument();
});

it("kennzeichnet eine Fassung ohne Vorgänger ausdrücklich", () => {
  state.page = page({
    previous_version_id: null,
    previous_version_label: null,
    comparison_available: false,
    affected_norm_count: 0,
    knowledge_impacts: [],
    faction_note_impacts: [],
  });
  renderPanel();

  expect(screen.getByText(/Kein Fassungsvergleich möglich/)).toBeInTheDocument();
  expect(
    screen.getByText(/keine vorherige veröffentlichte Fassung/),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("region", { name: "Betroffene Wissenseinträge" }),
  ).not.toBeInTheDocument();
});

it("zeigt Fehler und lädt sonst den Prüfhinweis", () => {
  state.isError = true;
  const { rerender } = renderPanel();
  expect(
    screen.getByText(/Die Auswirkungen der Fassung konnten nicht geladen werden/),
  ).toBeInTheDocument();

  state.isError = false;
  state.isPending = true;
  rerender(
    <MemoryRouter>
      <LawChangeImpacts lawId="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" />
    </MemoryRouter>,
  );
  expect(screen.getByText(/Auswirkungen werden geprüft/)).toBeInTheDocument();
});
