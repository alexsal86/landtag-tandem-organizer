import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import type { LawProceedingListItem } from "../proceedings";

const state = vi.hoisted(() => ({
  remove: vi.fn(),
  onRemoved: vi.fn(),
  onConflict: vi.fn(),
  onClose: vi.fn(),
}));

vi.mock("../proceedingsHooks", () => ({
  useLawProceedingMutations: () => ({
    mutateAsync: state.remove,
    isPending: false,
  }),
}));

import { LawProceedingRemoveDialog } from "./LawProceedingRemoveDialog";

const law = {
  id: "law-1",
  title: "Schulgesetz Baden-Württemberg",
  short_title: "SchulG BW",
};

const link = {
  id: "link-1",
  tenant_id: "office-1",
  legal_act_id: "law-1",
  legislature: 18,
  vorgangs_id: "V-1",
  relation_type: "antrag",
  provision_reference: "§ 7",
  note: "Nur intern",
  revision: 4,
  created_by: "user-1",
  updated_by: "user-1",
  created_at: "2026-05-02T10:00:00Z",
  updated_at: "2026-05-02T10:00:00Z",
  proceeding: {
    vorgangs_id: "V-1",
    legislature: 18,
    titel: "Antrag zur Bauordnung",
    drucksache: "18/1",
    vorgangstyp: "Antrag",
    datum: "2026-05-02",
    urheber: "",
    ressort: "",
    deskriptoren: "",
    url: null,
    deputies: [] as [string, string][],
  },
} as LawProceedingListItem;

function renderDialog() {
  return render(
    <LawProceedingRemoveDialog
      law={law}
      link={link}
      onClose={state.onClose}
      onRemoved={state.onRemoved}
      onConflict={state.onConflict}
    />,
  );
}

beforeEach(() => {
  state.remove.mockReset();
  state.onRemoved.mockReset();
  state.onConflict.mockReset();
  state.onClose.mockReset();
  state.remove.mockResolvedValue(null);
});

it("bestätigt die Zuordnung mit Vorgang, Wahlperiode und Einordnung und entfernt sie", async () => {
  renderDialog();

  expect(
    screen.getByRole("alertdialog", { name: "Vorgangszuordnung entfernen?" }),
  ).toBeInTheDocument();
  expect(screen.getByText(/Antrag zur Bauordnung/)).toHaveTextContent(
    "Antrag zur Bauordnung",
  );
  expect(screen.getByText(/18\. Wahlperiode/)).toHaveTextContent(
    "18. Wahlperiode",
  );
  expect(screen.getByText(/PARLIS-Originaldaten bleiben unverändert/)).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Entfernen" }));

  await waitFor(() => expect(state.remove).toHaveBeenCalled());
  expect(state.remove).toHaveBeenCalledWith({
    name: "law_proceeding_link_remove",
    args: {
      p_link: "link-1",
      p_expected_revision: 4,
    },
  });
  expect(state.onRemoved).toHaveBeenCalled();
});

it("meldet eine veraltete Revision an die Liste, damit sie neu laden kann", async () => {
  state.remove.mockRejectedValue(
    new Error("Die Vorgangszuordnung wurde inzwischen geändert."),
  );
  renderDialog();

  fireEvent.click(screen.getByRole("button", { name: "Entfernen" }));

  await waitFor(() => expect(state.onConflict).toHaveBeenCalled());
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(state.onRemoved).not.toHaveBeenCalled();
});

it("erklärt andere Serverfehler im Dialog", async () => {
  state.remove.mockRejectedValue(
    new Error("Keine Schreibberechtigung für Gesetzeszuordnungen."),
  );
  renderDialog();

  fireEvent.click(screen.getByRole("button", { name: "Entfernen" }));

  await waitFor(() =>
    expect(screen.getByRole("alert")).toHaveTextContent("keine Berechtigung"),
  );
  expect(state.onConflict).not.toHaveBeenCalled();
  expect(state.onRemoved).not.toHaveBeenCalled();
});

it("schließt ohne Löschaufruf über Abbrechen", () => {
  renderDialog();
  fireEvent.click(screen.getByRole("button", { name: "Abbrechen" }));

  expect(state.remove).not.toHaveBeenCalled();
  expect(state.onClose).toHaveBeenCalled();
});
