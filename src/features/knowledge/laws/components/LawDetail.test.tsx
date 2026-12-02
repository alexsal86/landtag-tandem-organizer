import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import type { AnchorHTMLAttributes, ReactNode } from "react";
import type { Law, LawKnowledgeItem } from "../types";

const state = vi.hoisted(() => ({
  navigate: vi.fn(),
  canManage: true,
  law: null as unknown,
  knowledge: null as unknown,
  options: null as unknown,
  askContext: null as unknown,
  assignedLaw: null as unknown,
}));

vi.mock("react-router-dom", () => ({
  useNavigate: () => state.navigate,
  Link: ({
    to,
    children,
    ...props
  }: { to: string; children: ReactNode } & AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a href={String(to)} {...props}>
      {children}
    </a>
  ),
}));

vi.mock("../hooks", () => ({
  useLaw: () => state.law,
  useLawKnowledge: (_lawId: string, options: unknown) => {
    state.options = options;
    return state.knowledge;
  },
}));

vi.mock("@/hooks/useActionPermission", () => ({
  useActionPermission: () => ({
    allowed: state.canManage,
    isLoading: false,
  }),
}));

vi.mock("../../components/AskQuestionDialog", () => ({
  AskQuestionDialog: ({ lawContext }: { lawContext: unknown }) => {
    state.askContext = lawContext;
    return <div role="dialog">Wissensfrage zum Gesetz stellen</div>;
  },
}));

vi.mock("./LawKnowledgeAssignDialog", () => ({
  LawKnowledgeAssignDialog: ({ law }: { law: unknown }) => {
    state.assignedLaw = law;
    return <div role="dialog">Bestehendes Wissen zuordnen</div>;
  },
}));

vi.mock("../../components/KnowledgeQuestionRow", () => ({
  KnowledgeQuestionRow: ({
    question,
    onOpen,
  }: {
    question: { id: string; title: string };
    onOpen: (element: HTMLButtonElement) => void;
  }) => (
    <button type="button" onClick={() => onOpen(document.createElement("button"))}>
      {question.title}
    </button>
  ),
}));

import { LawDetail } from "./LawDetail";

const law: Law = {
  id: "law-1",
  tenant_id: "office-1",
  title: "Schulgesetz Baden-Württemberg",
  short_title: "SchulG BW",
  jurisdiction: "land",
  official_url: "https://example.test/schulgesetz",
  description: "Regelt das Schulwesen im Land.",
  created_by: "user-1",
  updated_by: "user-1",
  created_at: "2026-01-01T10:00:00Z",
  updated_at: "2026-01-02T10:00:00Z",
  archived_at: null,
  archived_by: null,
  revision: 3,
};

const item = {
  id: "question-1",
  tenant_id: "office-1",
  title: "Wer entscheidet über die Aufnahme?",
  description: "",
  answer_excerpt: "Die Schulleitung entscheidet.",
  answer_short: "Die Schulleitung entscheidet.",
  answered_at: "2026-01-02T10:00:00Z",
  review_status: "verified",
  effective_review_status: "verified",
  review_due_at: null,
  assigned_to: null,
  created_by: "user-1",
  created_at: "2026-01-01T10:00:00Z",
  updated_at: "2026-01-02T10:00:00Z",
  answer_updated_at: "2026-01-02T10:00:00Z",
  revision: 2,
  server_now: "2026-01-03T10:00:00Z",
  verified_at: "2026-01-02T10:00:00Z",
  created_by_person: {
    user_id: "user-1",
    display_name: "Alice",
    avatar_url: null,
  },
  assigned_to_person: null,
  verified_by_person: null,
  tags: [],
  topics: [],
  links: [
    {
      id: "link-1",
      law_id: "law-1",
      provision_reference: "§ 23 Abs. 2",
      legal_as_of: "2026-01-01",
    },
  ],
} as unknown as LawKnowledgeItem;

function lawState(overrides: Record<string, unknown> = {}) {
  return {
    data: law,
    isPending: false,
    isError: false,
    refetch: vi.fn(),
    ...overrides,
  };
}

function knowledgeState(overrides: Record<string, unknown> = {}) {
  return {
    items: [item],
    totalCount: 1,
    visibleCount: 1,
    openCount: 0,
    verifiedCount: 1,
    needsReviewCount: 0,
    provisions: ["§ 23 Abs. 2"],
    isPending: false,
    isError: false,
    isFetching: false,
    hasNextPage: false,
    refetch: vi.fn(),
    fetchNextPage: vi.fn(),
    ...overrides,
  };
}

beforeEach(() => {
  state.navigate.mockReset();
  state.canManage = true;
  state.law = lawState();
  state.knowledge = knowledgeState();
  state.options = null;
  state.askContext = null;
  state.assignedLaw = null;
});

it("zeigt Kopfdaten, amtlichen Link, Kennzahlen und den fachlichen Prüfhinweis", () => {
  render(<LawDetail lawId="law-1" />);

  expect(
    screen.getByRole("heading", {
      name: "Schulgesetz Baden-Württemberg",
    }),
  ).toBeInTheDocument();
  expect(screen.getByText("SchulG BW")).toBeInTheDocument();
  expect(screen.getByText(/Geltungsbereich: Baden-Württemberg/)).toBeInTheDocument();
  expect(
    screen.getByRole("link", { name: /Amtlichen Gesetzestext öffnen/ }),
  ).toHaveAttribute("href", "https://example.test/schulgesetz");
  expect(screen.getByText("Regelt das Schulwesen im Land.")).toBeInTheDocument();
  expect(screen.getByText("Sichtbare Wissenseinträge")).toBeInTheDocument();
  expect(screen.getByText("Aktuell geprüfte Wissenseinträge")).toBeInTheDocument();
  expect(screen.getByText("Offene Fragen")).toBeInTheDocument();
  expect(
    screen.getByText("Antwort prüfen oder erneut bestätigen"),
  ).toBeInTheDocument();
  expect(screen.getByText(/Wichtig zur Einordnung/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Bearbeiten" })).toBeInTheDocument();
});

it("zeigt den hinterlegten Rechtsstand und öffnet den ursprünglichen Wissenseintrag", () => {
  render(<LawDetail lawId="law-1" />);

  expect(screen.getAllByText(/§ 23 Abs\. 2/).length).toBeGreaterThan(0);
  expect(screen.getByText(/Rechtsstand:/)).toHaveTextContent("2026");

  fireEvent.click(
    screen.getByRole("button", { name: "Wer entscheidet über die Aufnahme?" }),
  );
  expect(state.navigate).toHaveBeenCalledWith("/wissen?frage=question-1");
});

it("übergibt Norm- und Statusfilter an die serverseitige Abfrage", () => {
  render(<LawDetail lawId="law-1" />);

  fireEvent.change(screen.getByLabelText("Nach Norm filtern"), {
    target: { value: "provision:§ 23 Abs. 2" },
  });
  expect(state.options).toEqual(
    expect.objectContaining({
      provisionMode: "exact",
      provision: "§ 23 Abs. 2",
      status: "",
    }),
  );

  fireEvent.change(screen.getByLabelText("Nach Wissensstatus filtern"), {
    target: { value: "needs_review" },
  });
  expect(state.options).toEqual(
    expect.objectContaining({
      provisionMode: "exact",
      provision: "§ 23 Abs. 2",
      status: "needs_review",
    }),
  );
});

it("lädt weitere Wissenseinträge über die Pagination nach", () => {
  const fetchNextPage = vi.fn();
  state.knowledge = knowledgeState({
    totalCount: 21,
    visibleCount: 21,
    hasNextPage: true,
    fetchNextPage,
  });
  render(<LawDetail lawId="law-1" />);

  fireEvent.click(screen.getByRole("button", { name: /Mehr laden/ }));
  expect(fetchNextPage).toHaveBeenCalled();
});

it("zeigt bei einem leeren Filterergebnis einen zurücksetzbaren Leerzustand", () => {
  state.knowledge = knowledgeState({
    items: [],
    totalCount: 0,
    visibleCount: 1,
  });
  render(<LawDetail lawId="law-1" />);

  fireEvent.change(screen.getByLabelText("Nach Norm filtern"), {
    target: { value: "provision:§ 99" },
  });
  expect(
    screen.getByRole("heading", {
      name: "Keine Wissenseinträge für diese Filter",
    }),
  ).toBeInTheDocument();

  fireEvent.click(
    screen.getByRole("button", { name: "Filter zurücksetzen" }),
  );
  expect(screen.getByLabelText("Nach Norm filtern")).toHaveValue("all");
});

it("öffnet Frage- und Zuordnungsdialog mit dem geöffneten Gesetz", () => {
  render(<LawDetail lawId="law-1" />);

  fireEvent.click(
    screen.getByRole("button", { name: "Wissensfrage stellen" }),
  );
  expect(state.askContext).toEqual({
    id: "law-1",
    title: "Schulgesetz Baden-Württemberg",
    shortTitle: "SchulG BW",
  });

  fireEvent.click(
    screen.getByRole("button", { name: "Bestehendes Wissen zuordnen" }),
  );
  expect(state.assignedLaw).toEqual(law);
});

it("blendet Frage-, Zuordnungs- und Bearbeitungsaktionen ohne Berechtigung aus", () => {
  state.canManage = false;
  render(<LawDetail lawId="law-1" />);

  expect(
    screen.queryByRole("button", { name: "Bearbeiten" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Wissensfrage stellen" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Bestehendes Wissen zuordnen" }),
  ).not.toBeInTheDocument();
  expect(screen.getByText("Sichtbare Wissenseinträge")).toBeInTheDocument();
});

it("zeigt einen Fehlerzustand der Gesetzesakte mit Wiederholung", () => {
  const refetch = vi.fn();
  state.law = lawState({ data: null, isError: true, refetch });
  render(<LawDetail lawId="law-1" />);

  expect(screen.getByRole("alert")).toHaveTextContent(
    "Das Gesetz konnte nicht geladen werden.",
  );
  fireEvent.click(screen.getByRole("button", { name: "Erneut versuchen" }));
  expect(refetch).toHaveBeenCalled();
});
