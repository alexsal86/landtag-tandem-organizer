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
  versions: [] as unknown[],
  versionDocument: null as unknown,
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
  useLegalActVersions: () => ({
    data: state.versions,
    isPending: false,
    isError: false,
  }),
  useLegalActVersion: () => ({
    data: state.versionDocument,
    isPending: false,
    isError: false,
  }),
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
  id: "act-1",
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
  state.versions = [
    {
      id: "22222222-2222-4222-8222-222222222222",
      version_label: "Lesefassung 2026",
      version_kind: "consolidated",
      status: "in_force",
      valid_from: "2026-01-01",
      valid_to: null,
    },
  ];
  state.versionDocument = {
    version: {
      id: "22222222-2222-4222-8222-222222222222",
      is_published: true,
      valid_from: "2026-01-01",
      valid_to: null,
    },
    provisions: [
      {
        id: "pv-1",
        provision_id: "11111111-1111-4111-8111-111111111111",
        parent_provision_id: null,
        label: "§ 23",
        heading: "Schulpflicht",
        text_content: "Synthetischer Normtext.",
        canonical_key: "de-bw/test/paragraph-23",
        sort_order: 0,
        status: "in_force",
      },
    ],
  };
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
      p_law: "act-1",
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
      p_law: "act-1",
      p_question_ids: ["question-new"],
    }),
  );
});

it("ordnet eine bestätigte dauerhafte Norm samt gewählter Fassung zu", async () => {
  render(
    <LawKnowledgeAssignDialog
      law={law}
      onClose={state.onClose}
      onAssigned={state.onAssigned}
    />,
  );

  fireEvent.click(screen.getByRole("checkbox", { name: /Neue Frage/ }));
  fireEvent.change(screen.getByLabelText("Norm (optional)"), {
    target: { value: "11111111-1111-4111-8111-111111111111" },
  });
  fireEvent.change(screen.getByLabelText("Konkrete Normfassung (bei Rechtsstand erforderlich)"), {
    target: { value: "22222222-2222-4222-8222-222222222222" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Zuordnen" }));

  await waitFor(() =>
    expect(state.assign).toHaveBeenCalledWith({
      p_law: "act-1",
      p_question_ids: ["question-new"],
      p_legal_provision: "11111111-1111-4111-8111-111111111111",
      p_legal_provision_version: "22222222-2222-4222-8222-222222222222",
    }),
  );
});

it("übernimmt Norm, Fassung und Rechtsstand aus dem Reader vorausgewählt", async () => {
  render(
    <LawKnowledgeAssignDialog
      law={law}
      initialProvisionId="11111111-1111-4111-8111-111111111111"
      initialProvisionVersionId="22222222-2222-4222-8222-222222222222"
      initialLegalAsOf="2026-01-01"
      initialProvisionLabel="§ 23 – Schulpflicht"
      initialVersionLabel="Lesefassung 2026"
      onClose={state.onClose}
      onAssigned={state.onAssigned}
    />,
  );

  expect(
    screen.getByLabelText("Norm (optional)"),
  ).toHaveValue("11111111-1111-4111-8111-111111111111");
  expect(
    screen.getByLabelText("Konkrete Normfassung (bei Rechtsstand erforderlich)"),
  ).toHaveValue("22222222-2222-4222-8222-222222222222");
  expect(screen.getByLabelText("Rechtsstand (optional)")).toHaveValue(
    "2026-01-01",
  );
  expect(screen.getByText(/Vorausgewählt: § 23 – Schulpflicht/)).toBeInTheDocument();

  fireEvent.click(screen.getByRole("checkbox", { name: /Neue Frage/ }));
  fireEvent.click(screen.getByRole("button", { name: "Zuordnen" }));

  await waitFor(() =>
    expect(state.assign).toHaveBeenCalledWith({
      p_law: "act-1",
      p_question_ids: ["question-new"],
      p_legal_as_of: "2026-01-01",
      p_legal_provision: "11111111-1111-4111-8111-111111111111",
      p_legal_provision_version: "22222222-2222-4222-8222-222222222222",
    }),
  );
});
