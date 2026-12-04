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
  legalProvisionId: "11111111-1111-4111-8111-111111111111",
  legalProvisionVersionId: "22222222-2222-4222-8222-222222222222",
  provisionLabel: "§ 23 – Schulpflicht",
  versionLabel: "Lesefassung 2025",
  legalAsOf: "2025-08-01",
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
  expect(screen.getByText("§ 23 – Schulpflicht")).toBeInTheDocument();
  expect(screen.getByText("Lesefassung 2025")).toBeInTheDocument();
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
        p_legal_provision: "11111111-1111-4111-8111-111111111111",
        p_legal_provision_version: "22222222-2222-4222-8222-222222222222",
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

it("übernimmt einen vorausgefüllten Suchbegriff und legt die Frage erst nach Bestätigung an", async () => {
  render(
    <AskQuestionDialog
      initialQuestion="Schulpflicht"
      onClose={state.onClose}
      onCreated={state.onCreated}
    />,
  );

  expect(screen.getByLabelText("Frage")).toHaveValue("Schulpflicht");
  expect(state.mutateAsync).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole("button", { name: "Frage stellen" }));

  await waitFor(() =>
    expect(state.mutateAsync).toHaveBeenCalledWith({
      name: "knowledge_qa_create_question",
      args: {
        p_tenant: "office-1",
        p_title: "Schulpflicht",
        p_description: "",
        p_assigned_to: undefined,
      },
    }),
  );
  expect(state.onCreated).toHaveBeenCalledWith("question-1");
});

it("übernimmt den eindeutigen Rechtsstand einer historischen Fassung vorausgefüllt", async () => {
  render(
    <AskQuestionDialog
      initialQuestion=""
      lawContext={{
        ...lawContext,
        legalAsOf: "2024-05-01",
        versionLabel: "Lesefassung 2024",
      }}
      onClose={state.onClose}
      onCreated={state.onCreated}
    />,
  );

  expect(screen.getByLabelText("Rechtsstand (optional)")).toHaveValue(
    "2024-05-01",
  );
  fireEvent.change(screen.getByLabelText("Frage"), {
    target: { value: "Welche Fassung gilt?" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Frage stellen" }));

  await waitFor(() =>
    expect(state.mutateAsync).toHaveBeenCalledWith({
      name: "knowledge_qa_create_question_with_law",
      args: {
        p_tenant: "office-1",
        p_title: "Welche Fassung gilt?",
        p_description: "",
        p_assigned_to: undefined,
        p_law: "law-1",
        p_provision_reference: undefined,
        p_legal_as_of: "2024-05-01",
        p_legal_provision: "11111111-1111-4111-8111-111111111111",
        p_legal_provision_version: "22222222-2222-4222-8222-222222222222",
      },
    }),
  );
});
