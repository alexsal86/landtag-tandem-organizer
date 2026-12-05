import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NoteWrite } from "./storage";

const state = vi.hoisted(() => ({
  writes: [] as NoteWrite[],
  online: true,
  syncing: false,
  error: null as string | null,
  repository: { rescue: vi.fn(), discard: vi.fn(), retry: vi.fn(), serverSnapshot: vi.fn() },
}));

vi.mock("./useQuickNotesData", () => ({
  useQuickNotesData: () => ({
    sync: { writes: state.writes, online: state.online, syncing: state.syncing },
    error: state.error,
    repository: state.repository,
  }),
}));

import { QuickNotesSyncStatus } from "./QuickNotesSyncStatus";

const failedMetadata: NoteWrite = {
  id: "write",
  scope: "user:tenant",
  noteId: "note",
  kind: "patch",
  title: "Titel",
  content: "Text",
  color: "#ffffff",
  baseRevision: 4,
  createdAt: "2026-12-04T10:00:00Z",
  // Altbestand: Vor QN-04 konnten Metadaten als Konflikt gespeichert werden.
  status: "conflict",
  error: "Die Eigenschaften wurden an anderer Stelle geändert.",
};

describe("QuickNotesSyncStatus", () => {
  beforeEach(() => {
    state.writes = [];
    state.error = null;
  });

  it("bietet auch bei gespeicherten Metadatenkonflikten nur Wiederholen und Verwerfen an", () => {
    state.writes = [failedMetadata];

    render(<QuickNotesSyncStatus />);

    expect(screen.getByText(/Nicht übertragen:/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Erneut versuchen" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Änderung verwerfen" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Konflikt lösen")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Kopie sichern/ })).not.toBeInTheDocument();
  });

  it("zeigt den Konfliktbanner weiterhin für Textkonflikte", () => {
    state.writes = [{ ...failedMetadata, kind: "edit", status: "conflict" }];

    render(<QuickNotesSyncStatus />);

    expect(screen.getByLabelText("Konflikt lösen")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Kopie sichern/ })).toBeInTheDocument();
  });
});
