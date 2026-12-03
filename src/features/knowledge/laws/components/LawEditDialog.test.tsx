import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import type { LawListItem } from "../types";

const state = vi.hoisted(() => ({
  mutateAsync: vi.fn(),
  candidates: [] as Array<{
    id: string;
    title: string;
    short_title: string;
    official_abbreviation: string | null;
    jurisdiction: string;
    official_reference: string | null;
    source_url: string | null;
    published_version_count: number;
    linked_law_id: string | null;
    linked_law_title: string | null;
  }>,
}));

vi.mock("../hooks", () => ({
  useLawMutations: () => ({
    mutateAsync: state.mutateAsync,
    isPending: false,
  }),
  useLegalActSearch: () => ({
    items: state.candidates,
    totalCount: state.candidates.length,
    isPending: false,
    isError: false,
    isFetching: false,
    debouncing: false,
  }),
  useLegalAct: () => ({
    data: null,
    isPending: false,
    isError: false,
  }),
}));

import { LawEditDialog } from "./LawEditDialog";

const candidate = {
  id: "11111111-1111-4111-8111-111111111111",
  title: "Landesbauordnung",
  short_title: "LBO",
  official_abbreviation: "LBauO",
  jurisdiction: "land",
  official_reference: "GBl. 2026, S. 1",
  source_url: "https://example.test/lbauo",
  published_version_count: 1,
  linked_law_id: null,
  linked_law_title: null,
};

function makeLaw(overrides: Partial<LawListItem> = {}): LawListItem {
  return {
    id: "law-1",
    tenant_id: "office-1",
    title: "Bauordnung",
    short_title: "BauO",
    jurisdiction: "land",
    legal_act_id: null,
    official_url: "https://example.test/bauo",
    description: "Regelt Bauvorhaben.",
    created_by: "user-1",
    updated_by: "user-1",
    created_at: "2026-01-01T10:00:00Z",
    updated_at: "2026-01-02T10:00:00Z",
    archived_at: null,
    archived_by: null,
    revision: 4,
    knowledge_count: 2,
    open_count: 1,
    ...overrides,
  };
}

function renderDialog(
  mode: "create" | "edit" | "archive" | "restore",
  law?: LawListItem,
) {
  const onClose = vi.fn();
  const onSaved = vi.fn();
  render(
    <LawEditDialog
      mode={mode}
      law={law}
      onClose={onClose}
      onSaved={onSaved}
    />,
  );
  return { onClose, onSaved };
}

beforeEach(() => {
  state.mutateAsync.mockReset();
  state.mutateAsync.mockResolvedValue(makeLaw());
  state.candidates = [candidate];
  HTMLElement.prototype.scrollIntoView = vi.fn();
});

it("legt ein Gesetz mit bereinigten Feldern an", async () => {
  state.mutateAsync.mockResolvedValue(makeLaw({ id: "law-new" }));
  const { onSaved } = renderDialog("create");

  fireEvent.change(screen.getByLabelText("Vollständiger Gesetzestitel"), {
    target: { value: "  Bauordnung  " },
  });
  fireEvent.change(screen.getByLabelText("Abkürzung"), {
    target: { value: "  BauO  " },
  });
  fireEvent.change(screen.getByLabelText("Geltungsbereich"), {
    target: { value: "bund" },
  });
  fireEvent.change(
    screen.getByLabelText("Link zum amtlichen Gesetzestext (optional)"),
    { target: { value: "  https://example.test/bauo  " } },
  );
  fireEvent.change(screen.getByLabelText("Beschreibung (optional)"), {
    target: { value: "  Regelt Bauvorhaben.  " },
  });
  fireEvent.click(screen.getByRole("button", { name: "Gesetz speichern" }));

  await waitFor(() =>
    expect(state.mutateAsync).toHaveBeenCalledWith({
      name: "laws_create",
      args: {
        p_title: "Bauordnung",
        p_short_title: "BauO",
        p_jurisdiction: "bund",
        p_official_url: "https://example.test/bauo",
        p_description: "Regelt Bauvorhaben.",
      },
    }),
  );
  expect(onSaved).toHaveBeenCalledWith(makeLaw({ id: "law-new" }));
});

it("bearbeitet ein Gesetz mit der aktuellen Revision", async () => {
  const law = makeLaw();
  const { onSaved } = renderDialog("edit", law);

  expect(screen.getByLabelText("Vollständiger Gesetzestitel")).toHaveValue(
    "Bauordnung",
  );
  expect(screen.getByLabelText("Abkürzung")).toHaveValue("BauO");
  expect(screen.getByLabelText("Geltungsbereich")).toHaveValue("land");

  fireEvent.change(screen.getByLabelText("Vollständiger Gesetzestitel"), {
    target: { value: "Bauordnung neu" },
  });
  fireEvent.change(screen.getByLabelText("Beschreibung (optional)"), {
    target: { value: "Neue Beschreibung." },
  });
  fireEvent.click(
    screen.getByRole("button", { name: "Änderungen speichern" }),
  );

  await waitFor(() =>
    expect(state.mutateAsync).toHaveBeenCalledWith({
      name: "laws_update",
      args: {
        p_law: "law-1",
        p_expected_revision: 4,
        p_title: "Bauordnung neu",
        p_short_title: "BauO",
        p_jurisdiction: "land",
        p_official_url: "https://example.test/bauo",
        p_description: "Neue Beschreibung.",
      },
    }),
  );
  expect(onSaved).toHaveBeenCalledWith(makeLaw());
});

it("archiviert ein Gesetz und weist auf den Erhalt der Verknüpfungen hin", async () => {
  const law = makeLaw();
  const { onSaved } = renderDialog("archive", law);

  expect(
    screen.getByText(/Alle bisherigen Wissensverknüpfungen bleiben erhalten/),
  ).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Archivieren" }));

  await waitFor(() =>
    expect(state.mutateAsync).toHaveBeenCalledWith({
      name: "laws_archive",
      args: { p_law: "law-1", p_expected_revision: 4 },
    }),
  );
  expect(onSaved).toHaveBeenCalledWith(makeLaw());
});

it("stellt ein archiviertes Gesetz wieder her", async () => {
  const law = makeLaw({
    archived_at: "2026-01-03T10:00:00Z",
    archived_by: "user-1",
  });
  state.mutateAsync.mockResolvedValue(law);
  const { onSaved } = renderDialog("restore", law);

  expect(
    screen.getByText(/Alle bestehenden Wissensverknüpfungen bleiben erhalten/),
  ).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Wiederherstellen" }));

  await waitFor(() =>
    expect(state.mutateAsync).toHaveBeenCalledWith({
      name: "laws_restore",
      args: { p_law: "law-1", p_expected_revision: 4 },
    }),
  );
  expect(onSaved).toHaveBeenCalledWith(law);
});

it("verknüpft eine bestehende Akte erst nach expliziter Auswahl mit der zentralen Vorschrift", async () => {
  const law = makeLaw();
  const { onSaved } = renderDialog("edit", law);

  expect(
    screen.getByText(/Mögliche Übereinstimmungen aus Titel und Abkürzung/),
  ).toBeInTheDocument();
  expect(screen.getByText("Landesbauordnung")).toBeInTheDocument();
  expect(state.mutateAsync).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole("button", { name: /Landesbauordnung/ }));
  expect(screen.getByText("Ausgewählt")).toBeInTheDocument();
  fireEvent.click(
    screen.getByRole("button", { name: "Änderungen speichern" }),
  );

  await waitFor(() =>
    expect(state.mutateAsync).toHaveBeenCalledWith({
      name: "laws_update_linked",
      args: {
        p_law: "law-1",
        p_expected_revision: 4,
        p_title: "Bauordnung",
        p_short_title: "BauO",
        p_jurisdiction: "land",
        p_official_url: "https://example.test/bauo",
        p_description: "Regelt Bauvorhaben.",
        p_legal_act: candidate.id,
      },
    }),
  );
  expect(onSaved).toHaveBeenCalledWith(makeLaw());
});

it("sperrt eine zentrale Vorschrift, die bereits mit einer anderen Akte verknüpft ist", () => {
  state.candidates = [
    {
      ...candidate,
      linked_law_id: "law-2",
      linked_law_title: "Zweite Bauordnung",
    },
  ];
  renderDialog("edit", makeLaw());

  const option = screen.getByRole("button", { name: /Landesbauordnung/ });
  expect(option).toBeDisabled();
  expect(screen.getByText(/Bereits mit „Zweite Bauordnung“ verknüpft/)).toBeInTheDocument();
});

it("zeigt Pflichtfeldfehler statt eine ungültige Anlage zu senden", async () => {
  renderDialog("create");

  fireEvent.change(screen.getByLabelText("Vollständiger Gesetzestitel"), {
    target: { value: "   " },
  });
  fireEvent.change(screen.getByLabelText("Abkürzung"), {
    target: { value: " " },
  });
  fireEvent.click(screen.getByRole("button", { name: "Gesetz speichern" }));

  expect(
    await screen.findByText("Bitte einen vollständigen Gesetzestitel eingeben."),
  ).toBeInTheDocument();
  expect(screen.getByText("Bitte eine Abkürzung eingeben.")).toBeInTheDocument();
  expect(state.mutateAsync).not.toHaveBeenCalled();
});

it("zeigt eine verständliche Meldung bei einer doppelten Abkürzung", async () => {
  state.mutateAsync.mockRejectedValueOnce(
    new Error(
      "Für diese Kurzbezeichnung existiert im Büro bereits ein aktiver Gesetzeskatalog-Eintrag.",
    ),
  );
  const { onSaved } = renderDialog("create");

  fireEvent.change(screen.getByLabelText("Vollständiger Gesetzestitel"), {
    target: { value: "Bauordnung" },
  });
  fireEvent.change(screen.getByLabelText("Abkürzung"), {
    target: { value: "BauO" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Gesetz speichern" }));

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Für diese Kurzbezeichnung existiert im Büro bereits ein aktiver Gesetzeskatalog-Eintrag.",
  );
  expect(onSaved).not.toHaveBeenCalled();
});
