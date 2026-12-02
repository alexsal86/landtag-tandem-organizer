import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import type { KnowledgeSummary } from "../../types";
import type { Law } from "../types";

const state = vi.hoisted(() => ({
  assign: vi.fn(),
  onAssigned: vi.fn(),
  onClose: vi.fn(),
  candidates: [] as KnowledgeSummary[],
  duplicates: new Set<string>(),
  search: "",
}));

vi.mock("../../hooks/useKnowledgeQuestions", () => ({
  useKnowledgeQuestions: (search: string) => {
    state.search = search;
    return {
      data: state.candidates,
      totalCount: state.candidates.length,
      isPending: false,
      isError: false,
      isFetching: false,
      debouncing: false,
      hasNextPage: false,
      fetchNextPage: vi.fn(),
      refetch: vi.fn(),
    };
  },
}));

vi.mock("../hooks", () => ({
  useLawKnowledgeExistingLinks: () => ({
    data: state.duplicates,
    isPending: false,
    isError: false,
  }),
  useKnowledgeLawBulkAssign: () => ({
    mutateAsync: state.assign,
    isPending: false,
  }),
}));

import { LawKnowledgeAssignDialog } from "./LawKnowledgeAssignDialog";

const law = {
  id: "law-1",
  title: "Schulgesetz Baden-Württemberg",
  short_title: "SchulG BW",
  archived_at: null,
} as Law;

function candidate(id: string, title: string): KnowledgeSummary {
  return {
    id,
    title,
    answer_short: `${title} – Kurzantwort`,
    answer_excerpt: `${title} – Antwort`,
    description: "",
    answered_at: "2026-01-02T10:00:00Z",
    revision: 4,
    created_at: "2026-01-01T10:00:00Z",
    updated_at: "2026-01-02T10:00:00Z",
  } as KnowledgeSummary;
}

beforeEach(() => {
  state.assign.mockReset();
  state.onAssigned.mockReset();
  state.onClose.mockReset();
  state.duplicates = new Set(["question-duplicate"]);
  state.candidates = [
    candidate("question-duplicate", "Bereits zugeordnete Frage"),
    candidate("question-new", "Neue Frage"),
  ];
  state.search = "";
  state.assign.mockResolvedValue({
    requested: 1,
    assigned: ["question-new"],
    skipped: [],
  });
});

it("zeigt sichtbares Wissen, sperrt identische Zuordnungen und ordnet atomar zu", async () => {
  render(
    <LawKnowledgeAssignDialog
      law={law}
      onClose={state.onClose}
      onAssigned={state.onAssigned}
    />,
  );

  expect(
    screen.getAllByText("Schulgesetz Baden-Württemberg").length,
  ).toBeGreaterThan(0);
  expect(
    screen.getByRole("checkbox", {
      name: /Bereits zugeordnete Frage/,
    }),
  ).toBeDisabled();
  expect(
    screen.getByRole("checkbox", { name: /Neue Frage/ }),
  ).not.toBeDisabled();

  fireEvent.change(screen.getByLabelText("Wissen durchsuchen"), {
    target: { value: "Neue" },
  });
  expect(state.search).toBe("Neue");
  fireEvent.click(screen.getByRole("checkbox", { name: /Neue Frage/ }));
  fireEvent.change(screen.getByLabelText("Paragraph oder Norm (optional)"), {
    target: { value: "  § 23 Abs. 2  " },
  });
  fireEvent.change(screen.getByLabelText("Rechtsstand (optional)"), {
    target: { value: "2026-01-01" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Zuordnen" }));

  await waitFor(() =>
    expect(state.assign).toHaveBeenCalledWith({
      p_law: "law-1",
      p_question_ids: ["question-new"],
      p_provision_reference: "§ 23 Abs. 2",
      p_legal_as_of: "2026-01-01",
    }),
  );
  expect(state.onAssigned).toHaveBeenCalledWith({
    requested: 1,
    assigned: ["question-new"],
    skipped: [],
  });
});

it("sendet bei fehlenden optionalen Angaben nur Gesetz und Auswahl", async () => {
  render(
    <LawKnowledgeAssignDialog
      law={law}
      onClose={state.onClose}
      onAssigned={state.onAssigned}
    />,
  );

  const submit = screen.getByRole("button", { name: "Zuordnen" });
  expect(submit).toBeDisabled();
  fireEvent.click(screen.getByRole("checkbox", { name: /Neue Frage/ }));
  fireEvent.click(submit);
  await waitFor(() =>
    expect(state.assign).toHaveBeenCalledWith({
      p_law: "law-1",
      p_question_ids: ["question-new"],
    }),
  );
});
