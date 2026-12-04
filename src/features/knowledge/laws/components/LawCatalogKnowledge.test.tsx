import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  result: {} as Record<string, unknown>,
  refetch: vi.fn(),
  fetchNextPage: vi.fn(),
}));

vi.mock("react-router-dom", () => ({
  useNavigate: () => vi.fn(),
}));

vi.mock("../hooks", () => ({
  useLawKnowledge: () => state.result,
}));

vi.mock("../../components/KnowledgeQuestionRow", () => ({
  KnowledgeQuestionRow: ({ question }: { question: { title: string } }) => (
    <div>{question.title}</div>
  ),
}));

import { LawCatalogKnowledge } from "./LawCatalogKnowledge";

function result(overrides: Record<string, unknown> = {}) {
  return {
    items: [] as Array<{ id: string; title: string }>,
    totalCount: 0,
    isPending: false,
    isError: false,
    isFetching: false,
    hasNextPage: false,
    refetch: state.refetch,
    fetchNextPage: state.fetchNextPage,
    ...overrides,
  };
}

beforeEach(() => {
  state.result = result();
  state.refetch.mockReset();
  state.fetchNextPage.mockReset();
});

it("zeigt einen leeren Hinweis ohne Einträge", () => {
  render(<LawCatalogKnowledge lawId="law-1" title="Bauordnung" />);

  expect(
    screen.getByText("Noch keine Fragen und Antworten zu diesem Gesetz."),
  ).toBeInTheDocument();
  expect(screen.queryByText(/Neueste Frage/)).not.toBeInTheDocument();
});

it("zeigt den Ladezustand", () => {
  state.result = result({ isPending: true });
  render(<LawCatalogKnowledge lawId="law-1" title="Bauordnung" />);

  expect(
    screen.getByText(/Fragen und Antworten werden geladen/),
  ).toBeInTheDocument();
});

it("meldet Ladefehler und lädt auf Wunsch erneut", () => {
  state.result = result({ isError: true });
  render(<LawCatalogKnowledge lawId="law-1" title="Bauordnung" />);

  expect(
    screen.getByText("Fragen und Antworten konnten nicht geladen werden."),
  ).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Erneut versuchen" }));
  expect(state.refetch).toHaveBeenCalledTimes(1);
});

it("listet Einträge, nennt die Sortierung und lädt weitere Seiten nach", () => {
  state.result = result({
    items: [
      { id: "q-1", title: "Neueste Frage" },
      { id: "q-2", title: "Ältere Frage" },
    ],
    totalCount: 13,
    hasNextPage: true,
  });
  render(<LawCatalogKnowledge lawId="law-1" title="Bauordnung" />);

  expect(screen.getByText("Neueste Frage")).toBeInTheDocument();
  expect(screen.getByText("Ältere Frage")).toBeInTheDocument();
  expect(
    screen.getByText("Neueste Frage bzw. Antwort zuerst."),
  ).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Mehr laden (11 weitere)" }));
  expect(state.fetchNextPage).toHaveBeenCalledTimes(1);
});
