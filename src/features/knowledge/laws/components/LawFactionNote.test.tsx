import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import type { LawFactionNotePage } from "../types";

const state = vi.hoisted(() => ({
  page: null as LawFactionNotePage | null,
  scopeKey: "user-1/office-a",
  isPending: false,
  isError: false,
  refetch: vi.fn(),
  save: vi.fn(),
  remove: vi.fn(),
  savePending: false,
  removePending: false,
}));

vi.mock("../hooks", () => ({
  useLawFactionNote: () => ({
    data: state.page,
    scopeKey: state.scopeKey,
    isPending: state.isPending,
    isError: state.isError,
    isFetching: false,
    refetch: state.refetch,
  }),
  useLawFactionNoteMutations: () => ({
    save: { mutateAsync: state.save, isPending: state.savePending },
    remove: { mutateAsync: state.remove, isPending: state.removePending },
  }),
}));

import { LawFactionNote } from "./LawFactionNote";

const note = {
  id: "faction-note-1",
  faction_id: "faction-1",
  act_id: "act-1",
  provision_id: "prov-1",
  body:
    "Achtung: § 8 Abs. 2 wird im kommenden Haushaltsbegleitgesetz geändert; " +
    "Streitpunkt: Kita-Finanzierung; Fraktionslinie: Ablehnung der Deckelung.",
  revision: 3,
  created_at: "2026-12-01T09:00:00Z",
  updated_at: "2026-12-02T10:30:00Z",
  author_name: "Beraterin Beispiel",
};

const page = (overrides: Partial<LawFactionNotePage> = {}): LawFactionNotePage => ({
  faction_id: "faction-1",
  faction_name: "Testfraktion",
  can_write: false,
  note: null,
  ...overrides,
});

beforeEach(() => {
  state.page = null;
  state.scopeKey = "user-1/office-a";
  state.isPending = false;
  state.isError = false;
  state.refetch.mockReset();
  state.save.mockReset();
  state.remove.mockReset();
  state.savePending = false;
  state.removePending = false;
  vi.restoreAllMocks();
});

it("zeigt den offiziellen Fraktionsvermerk prominent mit Herkunft und Autor", () => {
  state.page = page({ note, can_write: true });
  render(<LawFactionNote lawId="act-1" provisionId="prov-1" />);

  expect(
    screen.getByRole("region", {
      name: "Fraktions-Fachvermerk zur ausgewählten Norm",
    }),
  ).toBeInTheDocument();
  expect(screen.getByText(/Fraktionswissen · Testfraktion/)).toBeInTheDocument();
  expect(screen.getByText(/Kita-Finanzierung/)).toBeInTheDocument();
  expect(screen.getByText(/Beraterin Beispiel/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Bearbeiten" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Entfernen" })).toBeInTheDocument();
});

it("blendet die Ebene ohne Fraktionszuordnung vollständig aus", () => {
  state.page = page({ faction_id: null, faction_name: null });
  render(<LawFactionNote lawId="act-1" provisionId="prov-1" />);

  expect(
    screen.queryByRole("region", {
      name: "Fraktions-Fachvermerk zur ausgewählten Norm",
    }),
  ).not.toBeInTheDocument();
  expect(screen.queryByText("Fraktions-Fachvermerk")).not.toBeInTheDocument();
});

it("zeigt Lesenden ohne Schreibrolle keinen Bearbeitungsweg", () => {
  state.page = page({ note, can_write: false });
  render(<LawFactionNote lawId="act-1" provisionId="prov-1" />);

  expect(screen.queryByRole("button", { name: "Bearbeiten" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Entfernen" })).not.toBeInTheDocument();
  expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
});

it("legt für den parlamentarischen Berater einen neuen Vermerk mit Revisionsbezug an", async () => {
  state.page = page({ can_write: true });
  state.save.mockResolvedValue({});
  render(<LawFactionNote lawId="act-1" provisionId="prov-1" />);

  fireEvent.change(
    screen.getByLabelText("Fraktions-Fachvermerk hinterlegen"),
    { target: { value: "Neue Fraktionslinie zur Kita-Finanzierung." } },
  );
  fireEvent.click(screen.getByRole("button", { name: "Vermerk speichern" }));

  await waitFor(() =>
    expect(state.save).toHaveBeenCalledWith({
      lawId: "act-1",
      provisionId: "prov-1",
      body: "Neue Fraktionslinie zur Kita-Finanzierung.",
      expectedRevision: null,
    }),
  );
});

it("speichert eine Änderung mit der geladenen Revision und entfernt den Vermerk nach Bestätigung", async () => {
  state.page = page({ note, can_write: true });
  state.save.mockResolvedValue({});
  state.remove.mockResolvedValue(true);
  vi.spyOn(window, "confirm").mockReturnValue(true);
  render(<LawFactionNote lawId="act-1" provisionId="prov-1" />);

  fireEvent.click(screen.getByRole("button", { name: "Bearbeiten" }));
  fireEvent.change(screen.getByLabelText("Fraktions-Fachvermerk bearbeiten"), {
    target: { value: "Aktualisierte Fraktionslinie." },
  });
  fireEvent.click(screen.getByRole("button", { name: "Vermerk speichern" }));

  await waitFor(() =>
    expect(state.save).toHaveBeenCalledWith({
      lawId: "act-1",
      provisionId: "prov-1",
      body: "Aktualisierte Fraktionslinie.",
      expectedRevision: 3,
    }),
  );

  fireEvent.click(screen.getByRole("button", { name: "Entfernen" }));
  await waitFor(() =>
    expect(state.remove).toHaveBeenCalledWith({
      lawId: "act-1",
      provisionId: "prov-1",
    }),
  );
});

it("verwirft den Entwurf beim Wechsel in ein anderes Büro", () => {
  state.page = page({ note, can_write: true });
  const view = render(<LawFactionNote lawId="act-1" provisionId="prov-1" />);
  fireEvent.click(screen.getByRole("button", { name: "Bearbeiten" }));
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Entwurf aus Büro A" } });

  state.scopeKey = "user-1/office-b";
  view.rerender(<LawFactionNote lawId="act-1" provisionId="prov-1" />);
  expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
});

it("behält beim Speichern die beim Öffnen bestätigte Revision", () => {
  state.page = page({ note, can_write: true });
  state.save.mockResolvedValue({});
  const view = render(<LawFactionNote lawId="act-1" provisionId="prov-1" />);
  fireEvent.click(screen.getByRole("button", { name: "Bearbeiten" }));
  state.page = page({ note: { ...note, revision: 4 }, can_write: true });
  view.rerender(<LawFactionNote lawId="act-1" provisionId="prov-1" />);
  fireEvent.click(screen.getByRole("button", { name: "Vermerk speichern" }));
  expect(state.save).toHaveBeenCalledWith(expect.objectContaining({ expectedRevision: 3 }));
});
