import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  lawItems: [] as unknown[],
  lawSearch: "",
  countsArgs: [] as boolean[],
}));

vi.mock("../hooks/useKnowledgeQuestions", () => ({
  useKnowledgeQuestions: () => ({
    items: [],
    totalCount: 0,
    counts: undefined,
    topics: [],
    isPending: false,
    isError: false,
    isFetching: false,
    debouncing: false,
    hasNextPage: false,
    refetch: vi.fn(),
    fetchNextPage: vi.fn(),
  }),
  useKnowledgeCounts: (enabled = true) => {
    state.countsArgs.push(enabled);
    return {
      data: { answers: 1, open: 0, mine: 0, assigned: 0, review: 0 },
      isPending: false,
    };
  },
  useKnowledgeQuestion: () => ({
    data: null,
    isLoading: false,
    isError: false,
  }),
  useKnowledgePeople: () => ({
    data: [],
    assignable: [],
    error: null,
  }),
  useKnowledgeScope: () => ({ tenantId: "tenant-1", userId: "user-1" }),
}));

vi.mock("@/features/topics/useTopicModuleSettings", () => ({
  useTopicModuleSettings: () => ({ isEnabled: false, showFilter: false }),
}));

vi.mock("@/hooks/useActionPermission", () => ({
  useActionPermission: () => ({ allowed: true, isLoading: false }),
}));

vi.mock("../laws/hooks", () => ({
  useLawFullTextSearch: (query: string) => ({
    query,
    debouncing: false,
    enabled: query.length >= 2,
    isPending: false,
    isFetching: false,
    isError: false,
    items: query.length >= 2 ? state.lawItems : [],
    totalCount: query.length >= 2 ? state.lawItems.length : 0,
    hasNextPage: false,
    isFetchingNextPage: false,
    fetchNextPage: vi.fn(),
    refetch: vi.fn(),
  }),
  useLaws: (options?: { search?: string }) => {
    state.lawSearch = options?.search ?? "";
    return {
      items: [],
      totalCount: 0,
      isPending: false,
      isError: false,
      isFetching: false,
      debouncing: false,
      hasNextPage: false,
      refetch: vi.fn(),
      fetchNextPage: vi.fn(),
    };
  },
  useLegalAct: () => ({ data: null, isPending: false, isError: false }),
  useLawPin: () => ({
    mutate: vi.fn(),
    isPending: false,
    isError: false,
  }),
  useLawKnowledge: () => ({
    items: [],
    totalCount: 0,
    isPending: false,
    isError: false,
    isFetching: false,
    hasNextPage: false,
    refetch: vi.fn(),
    fetchNextPage: vi.fn(),
  }),
  useLegalNormLookup: () => ({
    items: [],
    data: [],
    isFetching: false,
    isError: false,
    norm: null,
  }),
  useLegalSearchSuggestions: () => ({
    items: [],
    data: [],
    isFetching: false,
    isError: false,
    debouncing: false,
  }),
  useLegalSearchHistory: () => ({ data: [], isError: false }),
  useLegalSearchHistoryMutations: () => ({
    record: { mutate: vi.fn(), isError: false },
    remove: { mutate: vi.fn(), isPending: false, isError: false },
    clear: { mutate: vi.fn(), isPending: false, isError: false },
  }),
}));

vi.mock("./AskQuestionDialog", () => ({
  AskQuestionDialog: ({ initialQuestion }: { initialQuestion: string }) => (
    <div role="dialog" aria-label="Frage">
      {initialQuestion}
    </div>
  ),
}));

import { KnowledgeWorkspace } from "./KnowledgeWorkspace";

/** Gibt die tatsächliche URL der Wissensansicht im Test aus. */
function LocationProbe() {
  const location = useLocation();
  return <output data-testid="suchzustand">{location.search}</output>;
}

function renderWorkspace() {
  render(
    <MemoryRouter initialEntries={["/wissen?ansicht=gesetze"]}>
      <KnowledgeWorkspace />
    </MemoryRouter>,
  );
}

it("stellt die Wortlautsuche über die Reiter und entfernt die Katalogsuche", () => {
  renderWorkspace();

  const search = screen.getByRole("combobox", {
    name: "Gesetzeswortlaut oder Norm durchsuchen",
  });
  const tabs = screen.getByRole("navigation", { name: "Wissensansichten" });

  expect(
    search.compareDocumentPosition(tabs) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(
    screen.queryByRole("textbox", { name: "Gesetze durchsuchen" }),
  ).not.toBeInTheDocument();
  expect(
    screen.getAllByRole("combobox", {
      name: "Gesetzeswortlaut oder Norm durchsuchen",
    }),
  ).toHaveLength(1);
  expect(document.querySelectorAll('[aria-autocomplete="list"]')).toHaveLength(
    1,
  );
});

it("erklärt bei einem einzelnen Zeichen die Mindestlänge", () => {
  renderWorkspace();
  const search = screen.getByRole("combobox", {
    name: "Gesetzeswortlaut oder Norm durchsuchen",
  });

  fireEvent.change(search, { target: { value: "S" } });

  expect(screen.getByText("Mindestens 2 Zeichen eingeben.")).toBeVisible();
  expect(search).toHaveAttribute("aria-describedby", "law-search-min-hint");
});

it("fokussiert die Wortlautsuche mit der Tastenkombination /", () => {
  renderWorkspace();
  const search = screen.getByRole("combobox", {
    name: "Gesetzeswortlaut oder Norm durchsuchen",
  });

  expect(search).not.toHaveFocus();
  fireEvent.keyDown(document, { key: "/" });

  expect(search).toHaveFocus();
});

it("bietet im Gesetze-Reiter eine eigene Frage-Aktion im Kopfbereich", () => {
  renderWorkspace();

  fireEvent.click(screen.getByRole("button", { name: "Frage stellen" }));

  expect(screen.getByRole("dialog", { name: "Frage" })).toBeInTheDocument();
});

it("öffnet die Frage aus der Wortlautsuche vorausgefüllt", () => {
  renderWorkspace();

  fireEvent.change(
    screen.getByRole("combobox", {
      name: "Gesetzeswortlaut oder Norm durchsuchen",
    }),
    { target: { value: "Schul" } },
  );
  expect(state.lawSearch).toBe("Schul");
  fireEvent.click(
    screen.getByRole("button", { name: "„Schul“ als Frage stellen" }),
  );

  expect(screen.getByRole("dialog", { name: "Frage" })).toHaveTextContent(
    "Schul",
  );
});

it("hält den Suchbegriff in der URL und stellt ihn nach dem Laden wieder her", () => {
  render(
    <MemoryRouter initialEntries={["/wissen?ansicht=gesetze&suche=Schulgesetz"]}>
      <KnowledgeWorkspace />
      <LocationProbe />
    </MemoryRouter>,
  );

  const search = screen.getByRole("combobox", {
    name: "Gesetzeswortlaut oder Norm durchsuchen",
  });
  expect(search).toHaveValue("Schulgesetz");
  expect(state.lawSearch).toBe("Schulgesetz");

  fireEvent.change(search, { target: { value: "Schulpflicht" } });

  expect(screen.getByTestId("suchzustand")).toHaveTextContent(
    "suche=Schulpflicht",
  );
  expect(state.lawSearch).toBe("Schulpflicht");
});

it("nimmt den Suchbegriff beim Wechsel in die Fragenansichten aus der URL", () => {
  render(
    <MemoryRouter initialEntries={["/wissen?ansicht=gesetze&suche=Schulgesetz"]}>
      <KnowledgeWorkspace />
      <LocationProbe />
    </MemoryRouter>,
  );

  fireEvent.click(screen.getByRole("button", { name: /^Antworten/ }));

  expect(screen.getByTestId("suchzustand")).not.toHaveTextContent(
    "suche=",
  );
});

it("lädt die Tab-Zähler in den Wissensansichten, nicht im Gesetzeskatalog", () => {
  state.countsArgs.length = 0;
  renderWorkspace();

  expect(state.countsArgs.at(-1)).toBe(false);

  fireEvent.click(screen.getByRole("button", { name: /^Antworten/ }));

  expect(state.countsArgs.at(-1)).toBe(true);
});
