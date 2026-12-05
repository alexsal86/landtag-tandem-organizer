import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import type { LawProvisionKnowledgeItem, LawProvisionNote } from "../types";

const state = vi.hoisted(() => ({
  items: [] as LawProvisionKnowledgeItem[],
  notes: [] as LawProvisionNote[],
  isPending: false,
  isError: false,
  refetch: vi.fn(),
}));

vi.mock("../hooks", () => ({
  useLawProvisionKnowledge: () => ({
    data: {
      items: state.items,
      selected_count: state.items.filter(
        (item) => item.relation === "selected_version",
      ).length,
      other_count: state.items.filter(
        (item) => item.relation === "other_version",
      ).length,
      no_version_count: state.items.filter(
        (item) => item.relation === "no_version",
      ).length,
    },
    isPending: state.isPending,
    isError: state.isError,
    refetch: state.refetch,
  }),
  useLawProvisionNotes: () => ({
    data: { items: state.notes, total: state.notes.length },
    isPending: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useKnowledgeQuestionOptions: () => ({ data: [] }),
  useLawProvisionNoteMutations: () => ({
    save: { mutateAsync: vi.fn(), isPending: false },
    remove: { mutateAsync: vi.fn(), isPending: false },
  }),
  useLawProvisionNoteHistory: () => ({
    data: [],
    isPending: false,
    isError: false,
  }),
}));

vi.mock("@/hooks/useTenantProfiles", () => ({
  useTenantProfiles: () => ({ data: [], isLoading: false, error: null }),
}));

import { LawProvisionKnowledge } from "./LawProvisionKnowledge";

const item = (
  overrides: Partial<LawProvisionKnowledgeItem>,
): LawProvisionKnowledgeItem =>
  ({
    id: "knowledge-1",
    title: "Sichtbares Wissen",
    answer_short: "Kurze Antwort.",
    answer_excerpt: "Kurze Antwort.",
    answered_at: "2026-01-02T10:00:00Z",
    review_status: "verified",
    relation: "selected_version",
    links: [
      {
        id: "link-1",
        question_id: "knowledge-1",
        provision_reference: null,
        legal_as_of: null,
        legal_provision_id: "prov-1",
        legal_provision_version_id: "version-1",
        provision_label: "§ 1",
        provision_heading: "Anwendungsbereich",
        version_label: "Lesefassung 2026",
        version_valid_from: "2026-01-01",
        version_valid_to: null,
      },
    ],
    ...overrides,
  }) as LawProvisionKnowledgeItem;

beforeEach(() => {
  state.items = [];
  state.notes = [];
  state.isPending = false;
  state.isError = false;
  state.refetch.mockReset();
});

it("zeigt die drei Fassungsgruppen nur mit vorhandenen Beiträgen", () => {
  state.items = [
    item({ id: "selected", title: "Wissen zur gelesenen Fassung" }),
    item({
      id: "other",
      title: "Wissen zur früheren Fassung",
      relation: "other_version",
      links: [
        {
          ...item({}).links[0],
          legal_provision_version_id: "version-old",
          version_label: "Lesefassung 2025",
        },
      ],
    }),
    item({
      id: "no-version",
      title: "Wissen ohne Fassung",
      relation: "no_version",
      answer_short: null,
      links: [
        {
          ...item({}).links[0],
          legal_provision_version_id: null,
          version_label: null,
        },
      ],
    }),
  ];
  render(
    <MemoryRouter>
      <LawProvisionKnowledge
        lawId="law-1"
        provisionId="prov-1"
        versionId="version-1"
      />
    </MemoryRouter>,
  );

  expect(
    screen.getByRole("region", { name: "Fachwissen zur ausgewählten Norm" }),
  ).toBeInTheDocument();
  expect(screen.getByText("Wissen zur gelesenen Fassung")).toBeInTheDocument();
  expect(screen.getByText("Wissen zur früheren Fassung")).toBeInTheDocument();
  expect(screen.getByText("Wissen ohne Fassung")).toBeInTheDocument();
  expect(screen.getByText("Zur ausgewählten Fassung (1)")).toBeInTheDocument();
  expect(screen.getByText("Zu anderen Fassungen (1)")).toBeInTheDocument();
  expect(
    screen.getByText("Ohne eindeutigen Fassungsbezug (1)"),
  ).toBeInTheDocument();
  expect(
    screen.getByText(/Bezug auf die ausgewählte Fassung · Lesefassung 2026/),
  ).toBeInTheDocument();
});

it("verlinkt eine Büronotiz mit ihrem exakten Absatz-Anker", () => {
  state.notes = [
    {
      id: "note-1",
      provision_id: "prov-1",
      version_id: "version-1",
      paragraph_label: "(2)",
      paragraph_anchor: "law-abs-2~2",
      question_id: null,
      body: "Hinweis zum zweiten Absatz.",
      revision: 1,
      created_by: "user-1",
      created_at: "2026-01-02T10:00:00Z",
      updated_at: "2026-01-02T10:00:00Z",
      author_name: "Clara Beispiel",
      version_label: "Lesefassung 2026",
      question_title: null,
      can_edit: false,
      can_delete: false,
    },
  ];
  render(
    <MemoryRouter>
      <LawProvisionKnowledge
        lawId="law-1"
        provisionId="prov-1"
        versionId="version-1"
      />
    </MemoryRouter>,
  );

  const link = screen.getByRole("link", {
    name: "Hinweis zum zweiten Absatz.",
  });
  expect(link).toHaveAttribute("href", "#law-abs-2~2");
});

it("zeigt ohne bestätigte Norm keinen Wissensbereich", () => {
  render(
    <MemoryRouter>
      <LawProvisionKnowledge lawId="law-1" provisionId={null} versionId={null} />
    </MemoryRouter>,
  );
  expect(
    screen.queryByRole("region", { name: "Fachwissen zur ausgewählten Norm" }),
  ).not.toBeInTheDocument();
});

it("erhält den Normtext bei einem Ladefehler und bietet einen erneuten Versuch", () => {
  state.isError = true;
  render(
    <MemoryRouter>
      <LawProvisionKnowledge
        lawId="law-1"
        provisionId="prov-1"
        versionId="version-1"
      />
    </MemoryRouter>,
  );
  expect(screen.getByRole("alert")).toHaveTextContent(
    "Fachwissen konnte nicht geladen werden",
  );
  expect(
    screen.getByRole("button", { name: "Erneut versuchen" }),
  ).toBeInTheDocument();
});
