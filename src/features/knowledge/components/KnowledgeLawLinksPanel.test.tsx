import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import type { KnowledgeCard } from "../types";
import type { KnowledgeLawLinkWithLaw } from "../laws/types";

const state = vi.hoisted(() => ({
  links: [] as KnowledgeLawLinkWithLaw[],
  mutateAsync: vi.fn(),
}));

vi.mock("../laws/hooks", () => ({
  useKnowledgeLawLinks: () => ({
    data: state.links,
    isPending: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useKnowledgeLawMutations: () => ({
    mutateAsync: state.mutateAsync,
    isPending: false,
  }),
  useLegalActVersions: () => ({
    data: [],
    isPending: false,
    isError: false,
  }),
  useLegalActVersion: () => ({
    data: null,
    isPending: false,
    isError: false,
  }),
  useLaws: () => ({
    items: [
      {
        id: "law-1",
        title: "Schulgesetz Baden-Württemberg",
        short_title: "SchulG",
      },
      {
        id: "law-2",
        title: "Bauordnung",
        short_title: "BauO",
      },
    ],
    isPending: false,
    isError: false,
    isFetching: false,
    debouncing: false,
    hasNextPage: false,
  }),
}));

import { KnowledgeLawLinksPanel } from "./KnowledgeLawLinksPanel";

const question = {
  id: "question-1",
  revision: 7,
  answered_at: "2026-01-02T10:00:00Z",
  archived_at: null,
} as KnowledgeCard;

function makeLink(overrides: Partial<KnowledgeLawLinkWithLaw> = {}) {
  return {
    id: "link-1",
    tenant_id: "office-1",
    legal_act_id: "law-1",
    question_id: "question-1",
    provision_reference: "§ 23 Abs. 2",
    legal_as_of: "2026-01-01",
    created_by: "user-1",
    created_at: "2026-01-02T10:00:00Z",
    superseded_at: null,
    superseded_by_link_id: null,
    transferred_from_link_id: null,
    legal_act: {
      id: "law-1",
      title: "Schulgesetz Baden-Württemberg",
      short_title: "SchulG",
      official_abbreviation: "SchulG",
    },
    ...overrides,
  } as KnowledgeLawLinkWithLaw;
}

function renderPanel(
  canWrite = true,
  card: Partial<KnowledgeCard> = {},
) {
  return render(
    <MemoryRouter>
      <KnowledgeLawLinksPanel
        question={{ ...question, ...card } as KnowledgeCard}
        canWrite={canWrite}
      />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  state.links = [];
  state.mutateAsync.mockReset();
  state.mutateAsync.mockResolvedValue({});
  HTMLElement.prototype.scrollIntoView = vi.fn();
});

it("legt einen Gesetzesbezug mit Norm und bewusst gewähltem Rechtsstand an", async () => {
  renderPanel();

  expect(screen.getByText("Noch keine Gesetzesbezüge.")).toBeInTheDocument();
  fireEvent.click(
    screen.getByRole("button", { name: "Gesetzesbezug hinzufügen" }),
  );

  expect(screen.getByLabelText("Rechtsstand (optional)")).toHaveValue("");
  fireEvent.change(screen.getByLabelText("Gesetz suchen"), {
    target: { value: "Schulgesetz" },
  });
  fireEvent.change(screen.getByLabelText("Gesetz auswählen"), {
    target: { value: "law-1" },
  });
  fireEvent.change(screen.getByLabelText("Paragraph oder Norm (optional)"), {
    target: { value: "§ 23 Abs. 2" },
  });
  fireEvent.change(screen.getByLabelText("Rechtsstand (optional)"), {
    target: { value: "2026-01-01" },
  });
  fireEvent.click(
    screen.getByRole("button", { name: "Gesetzesbezug speichern" }),
  );

  await waitFor(() =>
    expect(state.mutateAsync).toHaveBeenCalledWith({
      name: "knowledge_law_link_create",
      args: {
        p_question: "question-1",
        p_law: "law-1",
        p_expected_revision: 7,
        p_provision_reference: "§ 23 Abs. 2",
        p_legal_as_of: "2026-01-01",
      },
    }),
  );
});

it("bearbeitet einen Gesetzesbezug mit der aktuellen Frage-Revision", async () => {
  state.links = [makeLink()];
  renderPanel();

  fireEvent.click(
    screen.getByRole("button", {
      name: "Gesetzesbezug Schulgesetz Baden-Württemberg bearbeiten",
    }),
  );
  expect(screen.getByLabelText("Gesetz auswählen")).toHaveValue("law-1");
  expect(screen.getByLabelText("Paragraph oder Norm (optional)")).toHaveValue(
    "§ 23 Abs. 2",
  );
  expect(screen.getByLabelText("Rechtsstand (optional)")).toHaveValue(
    "2026-01-01",
  );

  fireEvent.change(screen.getByLabelText("Paragraph oder Norm (optional)"), {
    target: { value: "§ 24" },
  });
  fireEvent.click(
    screen.getByRole("button", { name: "Änderungen speichern" }),
  );

  await waitFor(() =>
    expect(state.mutateAsync).toHaveBeenCalledWith({
      name: "knowledge_law_link_update",
      args: {
        p_link: "link-1",
        p_law: "law-1",
        p_expected_revision: 7,
        p_provision_reference: "§ 24",
        p_legal_as_of: "2026-01-01",
      },
    }),
  );
});

it("entfernt einen Gesetzesbezug und zeigt mehrere Bezüge an", async () => {
  state.links = [
    makeLink(),
    makeLink({
      id: "link-2",
      legal_act_id: "law-2",
      legal_act: {
        id: "law-2",
        title: "Bauordnung",
        short_title: "BauO",
        official_abbreviation: "BauO",
      },
    }),
  ];
  renderPanel();

  expect(screen.getByText("Schulgesetz Baden-Württemberg")).toBeInTheDocument();
  expect(screen.getByText("Bauordnung")).toBeInTheDocument();
  fireEvent.click(
    screen.getByRole("button", {
      name: "Gesetzesbezug Bauordnung entfernen",
    }),
  );

  await waitFor(() =>
    expect(state.mutateAsync).toHaveBeenCalledWith({
      name: "knowledge_law_link_remove",
      args: { p_link: "link-2", p_expected_revision: 7 },
    }),
  );
});

it("bietet Gesetzesbezüge auch für unbeantwortete aktive Fragen an", async () => {
  renderPanel(true, { answered_at: null });

  fireEvent.click(
    screen.getByRole("button", { name: "Gesetzesbezug hinzufügen" }),
  );
  fireEvent.change(screen.getByLabelText("Gesetz auswählen"), {
    target: { value: "law-1" },
  });
  fireEvent.click(
    screen.getByRole("button", { name: "Gesetzesbezug speichern" }),
  );

  await waitFor(() =>
    expect(state.mutateAsync).toHaveBeenCalledWith({
      name: "knowledge_law_link_create",
      args: {
        p_question: "question-1",
        p_law: "law-1",
        p_expected_revision: 7,
      },
    }),
  );
});

it("zeigt beim Zusammenführen übernommene Bezüge nur lesbar an", () => {
  state.links = [
    makeLink({
      superseded_at: "2026-02-01T10:00:00Z",
      superseded_by_link_id: "link-target",
    }),
  ];
  renderPanel();

  expect(screen.getByText("In Zielfrage übernommen")).toBeInTheDocument();
  expect(
    screen.queryByRole("button", {
      name: "Gesetzesbezug Schulgesetz Baden-Württemberg bearbeiten",
    }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", {
      name: "Gesetzesbezug Schulgesetz Baden-Württemberg entfernen",
    }),
  ).not.toBeInTheDocument();
});

it("zeigt für archivierte Fragen keine Verwaltungsaktionen", () => {
  state.links = [makeLink()];
  renderPanel(true, { archived_at: "2026-02-01T10:00:00Z" });

  expect(
    screen.queryByRole("button", { name: "Gesetzesbezug hinzufügen" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", {
      name: "Gesetzesbezug Schulgesetz Baden-Württemberg bearbeiten",
    }),
  ).not.toBeInTheDocument();
});

it("zeigt ohne Schreibberechtigung keine Verwaltungsaktionen", () => {
  state.links = [makeLink()];
  renderPanel(false);

  expect(screen.getByText("Schulgesetz Baden-Württemberg")).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Gesetzesbezug hinzufügen" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", {
      name: "Gesetzesbezug Schulgesetz Baden-Württemberg bearbeiten",
    }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", {
      name: "Gesetzesbezug Schulgesetz Baden-Württemberg entfernen",
    }),
  ).not.toBeInTheDocument();
});

it("zeigt einen Revisionskonflikt im Dialog und lässt die Eingaben stehen", async () => {
  state.mutateAsync.mockRejectedValueOnce(
    new Error("Die Frage wurde inzwischen geändert."),
  );
  renderPanel();

  fireEvent.click(
    screen.getByRole("button", { name: "Gesetzesbezug hinzufügen" }),
  );
  fireEvent.change(screen.getByLabelText("Gesetz auswählen"), {
    target: { value: "law-1" },
  });
  fireEvent.click(
    screen.getByRole("button", { name: "Gesetzesbezug speichern" }),
  );

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Die Frage wurde inzwischen geändert.",
  );
  expect(screen.getByRole("dialog")).toHaveTextContent(
    "Gesetzesbezug hinzufügen",
  );
});

it("hält Gesetzesbezüge an archivierten Fragen entfernbar", async () => {
  state.mutateAsync.mockResolvedValue(undefined);
  state.links = [makeLink()];
  renderPanel(true, {
    archived_at: "2026-02-01T00:00:00Z",
  } as Partial<KnowledgeCard>);

  expect(
    screen.queryByRole("button", { name: /Gesetzesbezug hinzufügen/ }),
  ).not.toBeInTheDocument();

  fireEvent.click(
    screen.getByRole("button", {
      name: "Gesetzesbezug Schulgesetz Baden-Württemberg entfernen",
    }),
  );

  await waitFor(() =>
    expect(state.mutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({ name: "knowledge_law_link_remove" }),
    ),
  );
});

it("hält einen Gesetzesbezug ohne eingebetteten Rechtsakt über die Link-ID entfernbar", async () => {
  state.links = [makeLink({ legal_act: null })];
  renderPanel();

  expect(screen.getByText("Gesetz nicht verfügbar")).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: /bearbeiten/ }),
  ).not.toBeInTheDocument();

  fireEvent.click(
    screen.getByRole("button", {
      name: "Gesetzesbezug § 23 Abs. 2 (Link link-1) entfernen",
    }),
  );

  await waitFor(() =>
    expect(state.mutateAsync).toHaveBeenCalledWith({
      name: "knowledge_law_link_remove",
      args: { p_link: "link-1", p_expected_revision: 7 },
    }),
  );
});

it("benennt mehrere Bezüge ohne Rechtsakt über Normangabe und Link-ID unterscheidbar", () => {
  state.links = [
    makeLink({ legal_act: null }),
    makeLink({
      id: "link-3",
      legal_act_id: "law-3",
      legal_act: null,
      provision_reference: "§ 24",
    }),
  ];
  renderPanel();

  expect(
    screen.getByRole("button", {
      name: "Gesetzesbezug § 23 Abs. 2 (Link link-1) entfernen",
    }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("button", {
      name: "Gesetzesbezug § 24 (Link link-3) entfernen",
    }),
  ).toBeInTheDocument();
  expect(
    screen.queryAllByRole("button", {
      name: "Gesetzesbezug ohne verfügbares Gesetz entfernen",
    }),
  ).toHaveLength(0);
});

it("entfernt ohne eingebetteten Rechtsakt genau den gewählten Bezug über seine Link-ID", async () => {
  state.links = [
    makeLink({ legal_act: null }),
    makeLink({
      id: "link-2",
      legal_act_id: "law-2",
      legal_act: {
        id: "law-2",
        title: "Bauordnung",
        short_title: "BauO",
        official_abbreviation: "BauO",
      },
    }),
  ];
  renderPanel();

  fireEvent.click(
    screen.getByRole("button", {
      name: "Gesetzesbezug § 23 Abs. 2 (Link link-1) entfernen",
    }),
  );

  await waitFor(() =>
    expect(state.mutateAsync).toHaveBeenCalledWith({
      name: "knowledge_law_link_remove",
      args: { p_link: "link-1", p_expected_revision: 7 },
    }),
  );
  expect(state.mutateAsync).toHaveBeenCalledTimes(1);
});

it("zeigt einen übernommenen Bezug ohne embedded Rechtsakt weiterhin nur lesbar", () => {
  state.links = [
    makeLink({
      legal_act: null,
      superseded_at: "2026-02-01T10:00:00Z",
    }),
  ];
  renderPanel();

  expect(screen.getByText("In Zielfrage übernommen")).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: /entfernen/ }),
  ).not.toBeInTheDocument();
});
