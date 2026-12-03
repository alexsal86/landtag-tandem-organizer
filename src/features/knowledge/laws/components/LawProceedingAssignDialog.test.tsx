import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, expect, it, vi } from "vitest";
import type { Law } from "../types";

const state = vi.hoisted(() => ({
  loadPage: vi.fn(),
  assign: vi.fn(),
  onAssigned: vi.fn(),
  onClose: vi.fn(),
}));

vi.mock("@/features/parlis/page", () => ({
  pageSize: 20,
  loadPage: state.loadPage,
}));

vi.mock("../proceedingsHooks", () => ({
  useLawProceedingMutations: () => ({
    mutateAsync: state.assign,
    isPending: false,
  }),
}));

vi.mock("@/features/parlis/ProceedingDetails", () => ({
  default: ({ vorgangsId }: { vorgangsId: string }) => (
    <p>Details zu {vorgangsId}</p>
  ),
}));

import { LawProceedingAssignDialog } from "./LawProceedingAssignDialog";

const law = {
  id: "law-1",
  tenant_id: "office-1",
  title: "Schulgesetz Baden-Württemberg",
  short_title: "SchulG BW",
  jurisdiction: "land",
  legal_act_id: null,
  official_url: null,
  description: "",
  created_by: "user-1",
  updated_by: "user-1",
  created_at: "2026-01-01T10:00:00Z",
  updated_at: "2026-01-02T10:00:00Z",
  archived_at: null,
  archived_by: null,
  revision: 1,
} as Law;

function row(vorgangsId: string, titel: string, drucksache: string) {
  return {
    vorgangs_id: vorgangsId,
    drucksache,
    titel,
    vorgangstyp: "Antrag",
    datum: "2026-05-02",
    urheber: "Fraktion",
    ressort: "",
    deskriptoren: "",
    url: null,
    deputies: [] as [string, string][],
  };
}

function renderDialog() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <LawProceedingAssignDialog
        law={law}
        defaultLegislature={18}
        onClose={state.onClose}
        onAssigned={state.onAssigned}
      />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  state.loadPage.mockReset();
  state.assign.mockReset();
  state.onAssigned.mockReset();
  state.onClose.mockReset();
  state.loadPage.mockResolvedValue({
    rows: [
      row("V-1", "Antrag zur Bauordnung", "18/1"),
      row("V-2", "Änderungsantrag zum Schulgesetz", "18/2"),
    ],
    count: 2,
    total: 2,
    groups: [],
  });
  state.assign.mockResolvedValue({ id: "link-1" });
});

it("sucht über die vorhandene PARLIS-Seite und ordnet den gewählten Vorgang zu", async () => {
  renderDialog();

  expect(
    screen.getByRole("heading", { name: "Parlamentarischen Vorgang zuordnen" }),
  ).toBeInTheDocument();
  await waitFor(() =>
    expect(screen.getByText("Antrag zur Bauordnung")).toBeInTheDocument(),
  );
  expect(state.loadPage).toHaveBeenCalledWith(
    { period: 18, search_text: "", page_offset: 0 },
    expect.any(AbortSignal),
  );
  expect(
    screen.getByRole("button", { name: "Zuordnen" }),
  ).toBeDisabled();

  fireEvent.click(screen.getByText("Antrag zur Bauordnung"));
  fireEvent.change(screen.getByLabelText("Fachliche Beziehung"), {
    target: { value: "antrag" },
  });
  fireEvent.change(screen.getByLabelText("Paragraphenreferenz (optional)"), {
    target: { value: "  § 7  " },
  });
  fireEvent.change(screen.getByLabelText("Interne Anmerkung (optional)"), {
    target: { value: "  Nur intern  " },
  });
  fireEvent.click(screen.getByRole("button", { name: "Zuordnen" }));

  await waitFor(() => expect(state.assign).toHaveBeenCalled());
  expect(state.assign).toHaveBeenCalledWith({
    name: "law_proceeding_link_create",
    args: {
      p_law: "law-1",
      p_legislature: 18,
      p_vorgangs_id: "V-1",
      p_relation_type: "antrag",
      p_provision_reference: "§ 7",
      p_note: "Nur intern",
    },
  });
  expect(state.onAssigned).toHaveBeenCalledWith({ id: "link-1" });
});

it("erklärt ein vorhandenes Duplikat ohne rohen Fehlertext", async () => {
  state.assign.mockRejectedValue(
    new Error(
      "Dieser Vorgang ist dem Gesetz bereits mit diesem Beziehungstyp zugeordnet.",
    ),
  );
  renderDialog();
  await waitFor(() =>
    expect(screen.getByText("Antrag zur Bauordnung")).toBeInTheDocument(),
  );

  fireEvent.click(screen.getByText("Antrag zur Bauordnung"));
  fireEvent.change(screen.getByLabelText("Fachliche Beziehung"), {
    target: { value: "antrag" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Zuordnen" }));

  await waitFor(() =>
    expect(screen.getByRole("alert")).toHaveTextContent(
      "bereits zugeordnet",
    ),
  );
  expect(state.onAssigned).not.toHaveBeenCalled();
});

it("ermöglicht die manuelle Zuordnung per Vorgangs-ID", async () => {
  renderDialog();
  await waitFor(() =>
    expect(screen.getByText("Antrag zur Bauordnung")).toBeInTheDocument(),
  );

  fireEvent.click(screen.getByLabelText("Vorgangs-ID manuell eingeben"));
  fireEvent.change(screen.getByLabelText("Fachliche Beziehung"), {
    target: { value: "stellungnahme" },
  });
  fireEvent.change(screen.getByLabelText("Vorgangs-ID"), {
    target: { value: " V-246382" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Zuordnen" }));

  await waitFor(() =>
    expect(screen.getByRole("alert")).toHaveTextContent("Leerzeichen"),
  );
  expect(state.assign).not.toHaveBeenCalled();

  fireEvent.change(screen.getByLabelText("Vorgangs-ID"), {
    target: { value: "V-246382" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Zuordnen" }));

  await waitFor(() => expect(state.assign).toHaveBeenCalled());
  expect(state.assign).toHaveBeenCalledWith({
    name: "law_proceeding_link_create",
    args: {
      p_law: "law-1",
      p_legislature: 18,
      p_vorgangs_id: "V-246382",
      p_relation_type: "stellungnahme",
    },
  });
});

it("verlangt eine fachliche Einordnung, bevor zugeordnet werden kann", async () => {
  renderDialog();
  await waitFor(() =>
    expect(screen.getByText("Antrag zur Bauordnung")).toBeInTheDocument(),
  );

  fireEvent.click(screen.getByText("Antrag zur Bauordnung"));
  expect(
    screen.getByRole("button", { name: "Zuordnen" }),
  ).toBeDisabled();
  expect(
    screen.getByText(/Die Einordnung beschreibt den fachlichen Bezug/),
  ).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Fachliche Beziehung"), {
    target: { value: "gesetzentwurf" },
  });
  expect(
    screen.getByRole("button", { name: "Zuordnen" }),
  ).toBeEnabled();
});
