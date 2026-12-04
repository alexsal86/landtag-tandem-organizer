import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import type { LawProceedingListItem } from "../proceedings";

const state = vi.hoisted(() => ({
  update: vi.fn(),
  onUpdated: vi.fn(),
  onConflict: vi.fn(),
  onClose: vi.fn(),
}));

vi.mock("../proceedingsHooks", () => ({
  useLawProceedingMutations: () => ({
    mutateAsync: state.update,
    isPending: false,
  }),
}));

import { LawProceedingEditDialog } from "./LawProceedingEditDialog";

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
    <LawProceedingEditDialog
      law={law}
      link={link}
      onClose={state.onClose}
      onUpdated={state.onUpdated}
      onConflict={state.onConflict}
    />,
  );
}

beforeEach(() => {
  state.update.mockReset();
  state.onUpdated.mockReset();
  state.onConflict.mockReset();
  state.onClose.mockReset();
  state.update.mockResolvedValue({ ...link, revision: 5 });
});

it("zeigt die bestehende Zuordnung vorausgefüllt und speichert die Änderung mit Revision", async () => {
  renderDialog();

  expect(
    screen.getByRole("heading", { name: "Vorgangszuordnung bearbeiten" }),
  ).toBeInTheDocument();
  expect(screen.getByText("Antrag zur Bauordnung")).toBeInTheDocument();
  expect(screen.getByText(/18\. Wahlperiode · 18\/1 · V-1/)).toBeInTheDocument();
  expect(screen.getByLabelText("Fachliche Beziehung")).toHaveValue("antrag");
  expect(screen.getByLabelText("Paragraphenreferenz (optional)")).toHaveValue(
    "§ 7",
  );
  expect(screen.getByLabelText("Interne Anmerkung (optional)")).toHaveValue(
    "Nur intern",
  );

  fireEvent.change(screen.getByLabelText("Fachliche Beziehung"), {
    target: { value: "stellungnahme" },
  });
  fireEvent.change(screen.getByLabelText("Paragraphenreferenz (optional)"), {
    target: { value: "  § 9  " },
  });
  fireEvent.change(screen.getByLabelText("Interne Anmerkung (optional)"), {
    target: { value: "  Neu bewertet  " },
  });
  fireEvent.click(
    screen.getByRole("button", { name: "Änderungen speichern" }),
  );

  await waitFor(() => expect(state.update).toHaveBeenCalled());
  expect(state.update).toHaveBeenCalledWith({
    name: "law_proceeding_link_update",
    args: {
      p_link: "link-1",
      p_expected_revision: 4,
      p_relation_type: "stellungnahme",
      p_provision_reference: "§ 9",
      p_note: "Neu bewertet",
    },
  });
  expect(state.onUpdated).toHaveBeenCalled();
});

it("leert optionale Angaben, indem der RPC sie ohne Wert zurücksetzt", async () => {
  renderDialog();

  fireEvent.change(screen.getByLabelText("Paragraphenreferenz (optional)"), {
    target: { value: "   " },
  });
  fireEvent.change(screen.getByLabelText("Interne Anmerkung (optional)"), {
    target: { value: "" },
  });
  fireEvent.click(
    screen.getByRole("button", { name: "Änderungen speichern" }),
  );

  await waitFor(() => expect(state.update).toHaveBeenCalled());
  expect(state.update).toHaveBeenCalledWith({
    name: "law_proceeding_link_update",
    args: {
      p_link: "link-1",
      p_expected_revision: 4,
      p_relation_type: "antrag",
    },
  });
});

it("meldet eine veraltete Revision an die Liste, damit sie neu laden kann", async () => {
  state.update.mockRejectedValue(
    new Error("Die Vorgangszuordnung wurde inzwischen geändert."),
  );
  renderDialog();

  fireEvent.click(
    screen.getByRole("button", { name: "Änderungen speichern" }),
  );

  await waitFor(() => expect(state.onConflict).toHaveBeenCalled());
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(state.onUpdated).not.toHaveBeenCalled();
});

it("erklärt andere Serverfehler im Dialog", async () => {
  state.update.mockRejectedValue(
    new Error("Keine Schreibberechtigung für Gesetzeszuordnungen."),
  );
  renderDialog();

  fireEvent.click(
    screen.getByRole("button", { name: "Änderungen speichern" }),
  );

  await waitFor(() =>
    expect(screen.getByRole("alert")).toHaveTextContent("keine Berechtigung"),
  );
  expect(state.onConflict).not.toHaveBeenCalled();
  expect(state.onUpdated).not.toHaveBeenCalled();
});
