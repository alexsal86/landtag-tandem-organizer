import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  privateSave: vi.fn(),
  officeSave: vi.fn(),
}));

vi.mock("../hooks", () => ({
  useLawPrivateNoteMutations: () => ({
    save: { mutateAsync: state.privateSave },
  }),
  useLawProvisionNoteMutations: () => ({
    save: { mutateAsync: state.officeSave },
  }),
}));

vi.mock("@/lib/notify", () => ({
  notify: { success: vi.fn(), error: vi.fn() },
}));

import { LawSelectionNoteDialog } from "./LawSelectionNoteDialog";

const renderDialog = () =>
  render(
    <LawSelectionNoteDialog
      lawId="law-1"
      provisionId="prov-1"
      versionId="version-1"
      paragraphLabel="(2)"
      paragraphAnchor="law-abs-2~2"
      quote="Schulrecht gilt."
      provisionReference="§ 2"
      canWriteShared
      onClose={vi.fn()}
    />,
  );

beforeEach(() => {
  state.privateSave.mockReset();
  state.officeSave.mockReset();
  state.privateSave.mockResolvedValue({});
  state.officeSave.mockResolvedValue({});
});

it("speichert bei einer gemeinsamen Büronotiz den Absatz-Anker der Auswahl mit", async () => {
  renderDialog();

  fireEvent.click(screen.getByRole("radio", { name: /Für das Büro/ }));
  fireEvent.change(screen.getByLabelText("Notiz"), {
    target: { value: "Gemeinsamer Hinweis" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Notiz speichern" }));

  await waitFor(() => expect(state.officeSave).toHaveBeenCalledTimes(1));
  expect(state.officeSave).toHaveBeenCalledWith({
    lawId: "law-1",
    provisionId: "prov-1",
    data: {
      noteId: null,
      versionId: "version-1",
      questionId: null,
      paragraphLabel: "(2)",
      paragraphAnchor: "law-abs-2~2",
      body: "Gemeinsamer Hinweis",
      expectedRevision: null,
    },
  });
  expect(state.privateSave).not.toHaveBeenCalled();
});

it("speichert bei einer privaten Notiz denselben Absatz-Anker", async () => {
  renderDialog();

  fireEvent.change(screen.getByLabelText("Notiz"), {
    target: { value: "Private Notiz" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Notiz speichern" }));

  await waitFor(() => expect(state.privateSave).toHaveBeenCalledTimes(1));
  expect(state.privateSave).toHaveBeenCalledWith({
    lawId: "law-1",
    provisionId: "prov-1",
    body: "Private Notiz",
    versionId: "version-1",
    paragraphLabel: "(2)",
    paragraphAnchor: "law-abs-2~2",
  });
  expect(state.officeSave).not.toHaveBeenCalled();
});
