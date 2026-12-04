import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";
import type { LawFullTextHit } from "../fullTextSearch";
import { LawFullTextSearch } from "./LawFullTextSearch";
import type { LawFullTextSearchView } from "./LawFullTextSearch";

type SearchState = LawFullTextSearchView;

const hit: LawFullTextHit = {
  actId: "act-1",
  actTitle: "Schulgesetz",
  actShortTitle: "SchG",
  actAbbreviation: "SchG",
  jurisdiction: "land",
  versionId: "version-1",
  versionLabel: "Lesefassung 2026",
  validFrom: "2026-01-01",
  validTo: null,
  provisionId: "prov-1",
  canonicalKey: "paragraph-1",
  provisionType: "paragraph",
  label: "§ 1",
  heading: "Schulpflicht",
  snippet: "Die [[[Schulpflicht]]] beginnt.",
};

function makeSearch(overrides: Partial<SearchState> = {}) {
  return {
    query: "Schul",
    debouncing: false,
    enabled: true,
    isPending: false,
    isFetching: false,
    isError: false,
    items: [hit],
    totalCount: 2,
    hasNextPage: true,
    isFetchingNextPage: false,
    fetchNextPage: vi.fn(),
    refetch: vi.fn(),
    ...overrides,
  } satisfies SearchState;
}

function renderSearch(
  search: SearchState,
  {
    canAsk = true,
    onAskQuestion = vi.fn(),
  }: { canAsk?: boolean; onAskQuestion?: (query: string) => void } = {},
) {
  render(
    <MemoryRouter>
      <LawFullTextSearch
        search={search}
        canAsk={canAsk}
        onAskQuestion={onAskQuestion}
      />
    </MemoryRouter>,
  );
  return onAskQuestion;
}

it("zeigt Treffer, lädt die nächste Seite und bietet die Frage zum Suchbegriff an", () => {
  const search = makeSearch();
  const onAskQuestion = renderSearch(search);

  expect(screen.getByText(/2 Treffer · 1 von 2 geladen/)).toBeVisible();
  expect(
    screen.getByRole("link", {
      name: "§ 1 – Schulpflicht in Schulgesetz öffnen",
    }),
  ).toBeVisible();

  fireEvent.click(
    screen.getByRole("button", { name: "Weitere Treffer laden (1)" }),
  );
  expect(search.fetchNextPage).toHaveBeenCalledOnce();

  fireEvent.click(
    screen.getByRole("button", { name: "„Schul“ als Frage stellen" }),
  );
  expect(onAskQuestion).toHaveBeenCalledWith("Schul");
});

it("behält geladene Treffer bei einem Fehler der Folgeseite sichtbar", () => {
  renderSearch(makeSearch({ isError: true }));

  expect(screen.getByRole("alert")).toHaveTextContent(
    "Die Volltextsuche konnte nicht ausgeführt werden.",
  );
  expect(
    screen.getByRole("link", {
      name: "§ 1 – Schulpflicht in Schulgesetz öffnen",
    }),
  ).toBeVisible();
  expect(screen.getByText(/2 Treffer · 1 von 2 geladen/)).toBeVisible();
});

it("blendet den Nachlade-Button auf der letzten Seite aus", () => {
  renderSearch(makeSearch({ hasNextPage: false }));

  expect(
    screen.queryByRole("button", { name: /Weitere Treffer laden/ }),
  ).not.toBeInTheDocument();
});

it("zeigt während des Debounce keine alten Treffer und keine Frage-Aktion", () => {
  renderSearch(makeSearch({ debouncing: true, isFetching: true }));

  expect(screen.getByRole("status")).toHaveTextContent(
    "Wortlaut wird durchsucht …",
  );
  expect(
    screen.queryByRole("link", {
      name: "§ 1 – Schulpflicht in Schulgesetz öffnen",
    }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "„Schul“ als Frage stellen" }),
  ).not.toBeInTheDocument();
});

it("zeigt bei einer deaktivierten Abfrage keinen dauerhaften Ladezustand", () => {
  renderSearch(
    makeSearch({
      enabled: false,
      isPending: true,
      items: [],
      totalCount: 0,
      hasNextPage: false,
    }),
  );

  expect(screen.queryByText("Wortlaut wird durchsucht …")).not.toBeInTheDocument();
  expect(
    screen.getByText(/Keine Treffer im geltenden Wortlaut/),
  ).toBeVisible();
});

it("bietet die Frage auch ohne Treffer an und lässt sie ohne Schreibrecht weg", () => {
  const onAskQuestion = renderSearch(
    makeSearch({ items: [], totalCount: 0, hasNextPage: false }),
  );

  expect(
    screen.getByText(/Keine Treffer im geltenden Wortlaut/),
  ).toBeVisible();
  fireEvent.click(
    screen.getByRole("button", { name: "„Schul“ als Frage stellen" }),
  );
  expect(onAskQuestion).toHaveBeenCalledWith("Schul");
});

it("zeigt beim Debounce eines einzelnen Zeichens keinen Ladezustand", () => {
  const { container } = render(
    <MemoryRouter>
      <LawFullTextSearch
        search={makeSearch({
          query: "",
          debouncing: true,
          enabled: false,
          items: [],
        })}
      />
    </MemoryRouter>,
  );

  expect(container).toBeEmptyDOMElement();
});

it("zeigt unter zwei Zeichen keine Trefferanzeige", () => {
  const { container } = render(
    <MemoryRouter>
      <LawFullTextSearch
        search={makeSearch({ query: "S", enabled: false, items: [] })}
      />
    </MemoryRouter>,
  );

  expect(container).toBeEmptyDOMElement();
});

it("zeigt ohne Schreibrecht keine Frage-Aktion", () => {
  renderSearch(makeSearch(), { canAsk: false });

  expect(
    screen.queryByRole("button", { name: /als Frage stellen/ }),
  ).not.toBeInTheDocument();
});
