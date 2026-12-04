import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import type { LegalNormHit, LegalSearchHistoryEntry, LegalSearchSuggestion } from "../search";

const state = vi.hoisted(() => ({
  navigate: vi.fn(),
  record: vi.fn(),
  remove: vi.fn(),
  clear: vi.fn(),
  normHits: [] as unknown[],
  suggestions: [] as unknown[],
  history: [] as unknown[],
  normFetching: false,
  suggestionFetching: false,
}));

vi.mock("react-router-dom", () => ({
  useNavigate: () => state.navigate,
}));

vi.mock("../hooks", () => ({
  useLegalNormLookup: () => ({
    items: state.normHits,
    data: state.normHits,
    isFetching: state.normFetching,
  }),
  useLegalSearchSuggestions: () => ({
    items: state.suggestions,
    data: state.suggestions,
    isFetching: state.suggestionFetching,
    debouncing: false,
  }),
  useLegalSearchHistory: () => ({ data: state.history }),
  useLegalSearchHistoryMutations: () => ({
    record: { mutate: state.record, isError: false },
    remove: { mutate: state.remove, isPending: false, isError: false },
    clear: { mutate: state.clear, isPending: false, isError: false },
  }),
}));

import { LawSearchBar } from "./LawSearchBar";

const hit: LegalNormHit = {
  label: "§ 90",
  heading: "Schulpflicht",
  detail: "Schulgesetz · Lesefassung 2026",
  query: "§ 90 SchG",
  score: 1,
  actId: "act-1",
  actTitle: "Schulgesetz",
  actShortTitle: "SchG",
  actAbbreviation: "SchG",
  versionId: "version-1",
  versionLabel: "Lesefassung 2026",
  validFrom: "2026-01-01",
  validTo: null,
  provisionId: "provision-90",
  canonicalKey: "de-bw/schg/paragraph-90",
  absatz: null,
  absatzAvailable: false,
};

const historyEntry: LegalSearchHistoryEntry = {
  id: "history-1",
  query: "§ 91 SchG",
  kind: "norm",
  resultCount: 1,
  useCount: 2,
  lastUsedAt: "2026-12-04T10:00:00Z",
};

const actSuggestion: LegalSearchSuggestion = {
  kind: "act",
  label: "Schulgesetz für Baden-Württemberg",
  detail: "SchG · SchG · Baden-Württemberg",
  query: "SchG",
  score: 1,
  actId: "act-1",
  actTitle: "Schulgesetz für Baden-Württemberg",
  actShortTitle: "SchG",
  versionId: null,
  versionLabel: null,
  provisionId: null,
  canonicalKey: null,
  absatz: null,
  absatzAvailable: false,
};

beforeEach(() => {
  state.navigate.mockReset();
  state.record.mockReset();
  state.remove.mockReset();
  state.clear.mockReset();
  state.normHits = [];
  state.suggestions = [];
  state.history = [];
});

it("öffnet eine eindeutige Normangabe mit der Eingabetaste", () => {
  state.normHits = [hit];
  const onQueryChange = vi.fn();
  render(<LawSearchBar query="§ 90 SchG" onQueryChange={onQueryChange} />);
  fireEvent.keyDown(screen.getByRole("combobox"), { key: "Enter" });
  expect(state.navigate).toHaveBeenCalledTimes(1);
  expect(String(state.navigate.mock.calls[0][0])).toContain(
    "norm=de-bw%2Fschg%2Fparagraph-90",
  );
  expect(state.record).toHaveBeenCalledWith({
    query: "§ 90 SchG",
    kind: "norm",
    resultCount: 1,
  });
});

it("zeigt die persönliche Historie und führt einen Eintrag erneut aus", () => {
  state.history = [historyEntry];
  const onQueryChange = vi.fn();
  render(<LawSearchBar query="" onQueryChange={onQueryChange} />);
  const input = screen.getByRole("combobox");
  fireEvent.focus(input);
  expect(
    screen.getByRole("listbox", { name: "Zuletzt gesucht" }),
  ).toBeTruthy();
  fireEvent.click(screen.getByRole("option", { name: /§ 91 SchG/ }));
  expect(onQueryChange).toHaveBeenCalledWith("§ 91 SchG");
  expect(state.record).toHaveBeenCalledWith({
    query: "§ 91 SchG",
    kind: "norm",
    resultCount: 1,
  });
});

it("öffnet ein vorgeschlagenes Gesetz und entfernt Verlaufseinträge", () => {
  state.suggestions = [actSuggestion];
  const onQueryChange = vi.fn();
  const { unmount } = render(
    <LawSearchBar query="SchG" onQueryChange={onQueryChange} />,
  );
  fireEvent.focus(screen.getByRole("combobox"));
  fireEvent.click(
    screen.getByRole("option", { name: /Schulgesetz für Baden-Württemberg/ }),
  );
  expect(state.navigate).toHaveBeenCalledWith("/wissen/gesetze/act-1");
  unmount();

  state.suggestions = [];
  state.history = [historyEntry];
  render(<LawSearchBar query="" onQueryChange={onQueryChange} />);
  fireEvent.focus(screen.getByRole("combobox"));
  fireEvent.click(
    screen.getByRole("button", { name: /aus dem Verlauf entfernen/ }),
  );
  expect(state.remove).toHaveBeenCalledWith("history-1");
});
