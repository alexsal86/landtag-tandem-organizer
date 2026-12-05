import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import type { LawPrivateNote, LawTextHighlight } from "../types";

const state = vi.hoisted(() => ({
  highlights: [] as LawTextHighlight[],
  notes: [] as LawPrivateNote[],
}));

function mutation() {
  return { mutateAsync: vi.fn(), isPending: false };
}

vi.mock("../hooks", () => ({
  useLawTextHighlights: () => ({
    data: state.highlights,
    isPending: false,
    isError: false,
  }),
  useLawPrivateNotes: () => ({
    data: state.notes,
    isPending: false,
    isError: false,
  }),
  useLawProvisionTasks: () => ({
    data: [],
    isPending: false,
    isError: false,
  }),
  useLawTextHighlightMutations: () => ({
    save: mutation(),
    remove: mutation(),
    carry: mutation(),
  }),
  useLawPrivateNoteMutations: () => ({
    save: mutation(),
    remove: mutation(),
    carry: mutation(),
  }),
}));

import { LawPersonalAnnotations } from "./LawPersonalAnnotations";

function makeHighlight(
  overrides: Partial<LawTextHighlight> = {},
): LawTextHighlight {
  return {
    id: "highlight-1",
    quote: "Erster Satz",
    quote_start: 0,
    quote_end: 12,
    context_before: "",
    context_after: "",
    paragraph_label: "(2)",
    paragraph_anchor: "law-abs-2",
    version_id: "version-1",
    version_label: "2026",
    version_valid_from: "2026-01-01",
    is_other_version: false,
    created_at: "2026-01-02T10:00:00Z",
    ...overrides,
  };
}

function makeNote(overrides: Partial<LawPrivateNote> = {}): LawPrivateNote {
  return {
    id: "note-1",
    body: "Notiz zum zweiten Absatz.",
    revision: 1,
    paragraph_label: "(2)",
    paragraph_anchor: "law-abs-2~2",
    version_id: "version-1",
    version_label: "2026",
    is_other_version: false,
    highlight_id: null,
    created_at: "2026-01-02T10:00:00Z",
    updated_at: "2026-01-02T10:00:00Z",
    ...overrides,
  };
}

function renderPanel() {
  return render(
    <MemoryRouter>
      <LawPersonalAnnotations
        lawId="law-1"
        provisionId="provision-1"
        versionId="version-1"
        versionLabel="2026"
      />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  state.highlights = [];
  state.notes = [];
});

it("verlinkt wiederholte Labels über den gespeicherten Absatz-Anker", () => {
  state.highlights = [
    makeHighlight(),
    makeHighlight({
      id: "highlight-2",
      quote: "Zweiter Satz",
      paragraph_anchor: "law-abs-2~2",
    }),
  ];
  renderPanel();

  expect(
    screen.getByRole("link", { name: "„Erster Satz“" }),
  ).toHaveAttribute("href", "#law-abs-2");
  expect(
    screen.getByRole("link", { name: "„Zweiter Satz“" }),
  ).toHaveAttribute("href", "#law-abs-2~2");
});

it("fällt bei alten Markierungen auf den labelbasierten Anker zurück", () => {
  state.highlights = [makeHighlight({ paragraph_anchor: null })];
  renderPanel();

  expect(
    screen.getByRole("link", { name: "„Erster Satz“" }),
  ).toHaveAttribute("href", "#law-abs-2");
});

it("verlinkt private Notizen mit ihrem gespeicherten Absatz-Anker", () => {
  state.notes = [
    makeNote(),
    makeNote({
      id: "note-2",
      body: "Notiz zum ersten Absatz.",
      paragraph_anchor: "law-abs-2",
    }),
  ];
  renderPanel();

  expect(
    screen.getByRole("link", { name: "Notiz zum zweiten Absatz." }),
  ).toHaveAttribute("href", "#law-abs-2~2");
  expect(
    screen.getByRole("link", { name: "Notiz zum ersten Absatz." }),
  ).toHaveAttribute("href", "#law-abs-2");
});

it("zeigt Notizen ohne Anker und ohne Label ohne Link", () => {
  state.notes = [
    makeNote({ paragraph_label: null, paragraph_anchor: null }),
  ];
  renderPanel();

  expect(
    screen.queryByRole("link", { name: "Notiz zum zweiten Absatz." }),
  ).not.toBeInTheDocument();
  expect(screen.getByText("Notiz zum zweiten Absatz.")).toBeInTheDocument();
});
