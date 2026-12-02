import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  laws: [] as Array<{
    id: string;
    title: string;
    short_title: string;
    archived_at: string | null;
  }>,
  selected: null as {
    id: string;
    title: string;
    short_title: string;
    archived_at: string | null;
  } | null,
  isPending: false,
  isError: false,
  isFetching: false,
  debouncing: false,
  hasNextPage: false,
  fetchNextPage: vi.fn(),
}));

vi.mock("../laws/hooks", () => ({
  useLaws: () => ({ ...state, items: state.laws }),
  useLaw: () => ({ data: state.selected }),
}));

import { KnowledgeLawFilter } from "./KnowledgeLawFilter";

const schulgesetz = {
  id: "law-1",
  title: "Schulgesetz Baden-Württemberg",
  short_title: "SchulG",
  archived_at: null,
};
const bauordnung = {
  id: "law-2",
  title: "Bauordnung",
  short_title: "BauO",
  archived_at: null,
};

beforeEach(() => {
  state.laws = [schulgesetz, bauordnung];
  state.selected = null;
  state.isPending = false;
  state.isError = false;
  state.isFetching = false;
  state.debouncing = false;
  state.hasNextPage = false;
  state.fetchNextPage.mockReset();
});

it("durchsucht aktive Gesetze und übernimmt die Auswahl", () => {
  const onChange = vi.fn();
  render(<KnowledgeLawFilter value="" onChange={onChange} />);

  const input = screen.getByRole("combobox", { name: "Gesetz suchen" });
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: "Schul" } });

  expect(screen.getByRole("listbox", { name: "Gesetz auswählen" })).toBeTruthy();
  fireEvent.click(
    screen.getByRole("option", { name: /Schulgesetz Baden-Württemberg/ }),
  );

  expect(onChange).toHaveBeenCalledWith("law-1");
  expect(input).toHaveProperty("value", "");
});

it("zeigt den gewählten Gesetzesfilter und entfernt ihn wieder", () => {
  state.selected = schulgesetz;
  const onChange = vi.fn();
  render(<KnowledgeLawFilter value="law-1" onChange={onChange} />);

  expect(
    screen.getByText("Schulgesetz Baden-Württemberg (SchulG)"),
  ).toBeTruthy();
  fireEvent.click(
    screen.getByRole("button", { name: "Gesetzesfilter entfernen" }),
  );

  expect(onChange).toHaveBeenCalledWith("");
});

it("erklärt einen leeren aktiven Katalog", () => {
  state.laws = [];
  render(<KnowledgeLawFilter value="" onChange={vi.fn()} />);

  fireEvent.focus(screen.getByRole("combobox", { name: "Gesetz suchen" }));
  expect(
    screen.getByText("Noch keine aktiven Gesetze im Katalog."),
  ).toBeTruthy();
});
