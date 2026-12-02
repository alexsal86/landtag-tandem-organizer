import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  mutateAsync: vi.fn(),
  onCreated: vi.fn(),
  onClose: vi.fn(),
}));

vi.mock("../hooks/useKnowledgeQuestions", () => ({
  useKnowledgeScope: () => ({ tenantId: "office-1", userId: "user-1" }),
  useKnowledgePeople: () => ({ assignable: [] }),
  useKnowledgeWrite: () => ({
    mutateAsync: state.mutateAsync,
    isPending: false,
  }),
  useSimilarKnowledgeQuestions: () => ({
    data: [],
    isError: false,
  }),
}));

import { AskQuestionDialog } from "./AskQuestionDialog";

const lawContext = {
  id: "law-1",
  title: "Schulgesetz Baden-Württemberg",
  shortTitle: "SchulG BW",
};

beforeEach(() => {
  state.mutateAsync.mockReset();
  state.onCreated.mockReset();
  state.onClose.mockReset();
  state.mutateAsync.mockResolvedValue({ id: "question-1" });
});

it("stellt eine Wissensfrage atomar mit Gesetz, Norm und Rechtsstand", async () => {
  render(
    <AskQuestionDialog
      initialQuestion=""
      lawContext={lawContext}
      onClose={state.onClose}
      onCreated={state.onCreated}
    />,
  );

  expect(screen.getByText("Schulgesetz Baden-Württemberg")).toBeInTheDocument();
  expect(screen.getByText("SchulG BW")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Frage"), {
    target: { value: "Wer entscheidet über die Aufnahme?" },
  });
  fireEvent.change(screen.getByLabelText("Paragraph oder Norm (optional)"), {
    target: { value: "§ 23 Abs. 2" },
  });
  fireEvent.change(screen.getByLabelText("Rechtsstand (optional)"), {
    target: { value: "2026-01-01" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Frage stellen" }));

  await waitFor(() =>
    expect(state.mutateAsync).toHaveBeenCalledWith({
      name: "knowledge_qa_create_question_with_law",
      args: {
        p_tenant: "office-1",
        p_title: "Wer entscheidet über die Aufnahme?",
        p_description: "",
        p_assigned_to: undefined,
        p_law: "law-1",
        p_provision_reference: "§ 23 Abs. 2",
        p_legal_as_of: "2026-01-01",
      },
    }),
  );
  expect(state.onCreated).toHaveBeenCalledWith("question-1");
});

it("behält den bisherigen Fragepfad ohne Gesetzeskontext bei", async () => {
  render(
    <AskQuestionDialog
      initialQuestion=""
      onClose={state.onClose}
      onCreated={state.onCreated}
    />,
  );

  expect(
    screen.queryByLabelText("Paragraph oder Norm (optional)"),
  ).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Frage"), {
    target: { value: "Eine Frage ohne Gesetz" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Frage stellen" }));

  await waitFor(() =>
    expect(state.mutateAsync).toHaveBeenCalledWith({
      name: "knowledge_qa_create_question",
      args: {
        p_tenant: "office-1",
        p_title: "Eine Frage ohne Gesetz",
        p_description: "",
        p_assigned_to: undefined,
      },
    }),
  );
});
