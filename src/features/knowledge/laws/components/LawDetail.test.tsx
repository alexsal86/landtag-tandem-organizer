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
  params: new URLSearchParams(),
  setParams: vi.fn(),
  proceedingPanel: null as unknown,
  chronologyPanel: null as unknown,
  legalAct: null as unknown,
}));

vi.mock("react-router-dom", () => ({
  useNavigate: () => state.navigate,
  useSearchParams: () => [state.params, state.setParams],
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
  useLegalAct: () => ({
    data: state.legalAct,
    isPending: false,
    isError: false,
  }),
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

vi.mock("./LawTextReader", () => ({
  LawTextReader: () => <div role="tabpanel" id="law-panel-gesetzestext">Gesetzestext-Panel</div>,
}));

vi.mock("./LawChronologyPanel", () => ({
  LawChronologyPanel: ({
    filters,
    onFiltersChange,
  }: {
    filters: unknown;
    onFiltersChange: (next: unknown) => void;
  }) => {
    state.chronologyPanel = { filters };
    return (
      <div role="tabpanel" id="law-panel-chronik">
        Chronik-Panel
        <button
          type="button"
          onClick={() =>
            onFiltersChange({
              kind: "event",
              from: "2025-01-01",
              to: "2026-12-31",
              provision: "§ 7",
            })
          }
        >
          Chronik-Filter setzen
        </button>
      </div>
    );
  },
}));

vi.mock("./LawProceedingsPanel", () => ({
  LawProceedingsPanel: ({
    filters,
    canWrite,
    onFiltersChange,
  }: {
    filters: unknown;
    canWrite: boolean;
    onFiltersChange: (next: unknown) => void;
  }) => {
    state.proceedingPanel = { filters, canWrite };
    return (
      <div role="tabpanel" id="law-panel-vorgaenge">
        Vorgänge-Panel
        <button
          type="button"
          onClick={() =>
            onFiltersChange({ legislature: 17, relationType: "antrag" })
          }
        >
          Filter setzen
        </button>
      </div>
    );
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
  legal_act_id: null,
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
  state.params = new URLSearchParams();
  state.setParams.mockReset();
  state.proceedingPanel = null;
  state.chronologyPanel = null;
  state.legalAct = null;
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

it("zeigt eine verknüpfte öffentliche Rechtsvorschrift getrennt von den internen Daten", () => {
  state.law = lawState({ data: { ...law, legal_act_id: "legal-act-1" } });
  state.legalAct = {
    id: "legal-act-1",
    title: "Landesbauordnung",
    short_title: "LBO",
    official_abbreviation: "LBauO",
    jurisdiction: "land",
    official_reference: "GBl. 2026, S. 1",
    source_url: "https://example.test/lbauo",
  };
  render(<LawDetail lawId="law-1" />);

  expect(
    screen.getByText("Verknüpfte öffentliche Rechtsvorschrift"),
  ).toBeInTheDocument();
  expect(screen.getByText("Landesbauordnung")).toBeInTheDocument();
  expect(screen.getByText(/LBO · LBauO · Baden-Württemberg/)).toBeInTheDocument();
  expect(
    screen.getByRole("link", { name: /Zentralen Gesetzestext öffnen/ }),
  ).toHaveAttribute("href", "https://example.test/lbauo");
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

it("öffnet Fachwissen und wechselt über den URL-State zu den Vorgängen", () => {
  render(<LawDetail lawId="law-1" />);

  const fachwissen = screen.getByRole("tab", { name: "Fachwissen" });
  const vorgaenge = screen.getByRole("tab", {
    name: "Parlamentarische Vorgänge",
  });
  const chronik = screen.getByRole("tab", { name: "Chronik" });
  expect(fachwissen).toHaveAttribute("aria-selected", "true");
  expect(vorgaenge).toHaveAttribute("aria-selected", "false");
  expect(chronik).toHaveAttribute("aria-selected", "false");
  expect(
    screen.getByRole("tab", { name: "Gesetzestext" }),
  ).toHaveAttribute("aria-selected", "false");
  expect(screen.queryByText("Vorgänge-Panel")).not.toBeInTheDocument();
  expect(screen.queryByText("Chronik-Panel")).not.toBeInTheDocument();
  expect(
    document.getElementById("law-panel-fachwissen")?.hasAttribute("hidden"),
  ).toBe(false);

  fireEvent.click(vorgaenge);
  const params = state.setParams.mock.calls[0][0] as URLSearchParams;
  expect(params.get("reiter")).toBe("vorgaenge");

  fireEvent.click(chronik);
  const chronologyParams = state.setParams.mock.calls[1][0] as URLSearchParams;
  expect(chronologyParams.get("reiter")).toBe("chronik");
});

it("liest die Chronik und ihre Filter aus einem teilbaren Link", () => {
  state.params = new URLSearchParams(
    "reiter=chronik&chronik_art=knowledge&chronik_von=2025-01-01&chronik_bis=2026-12-31&chronik_norm=%C2%A7%207",
  );
  render(<LawDetail lawId="law-1" />);

  expect(screen.getByRole("tab", { name: "Chronik" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  expect(state.chronologyPanel).toEqual({
    filters: {
      kind: "knowledge",
      from: "2025-01-01",
      to: "2026-12-31",
      provision: "§ 7",
    },
  });
  expect(screen.getByText("Chronik-Panel")).toBeInTheDocument();
  expect(
    document.getElementById("law-panel-fachwissen")?.hasAttribute("hidden"),
  ).toBe(true);
});

it("verwirft ungültige Chronikfilter und schreibt gültige Filter in die URL", () => {
  state.params = new URLSearchParams(
    "reiter=chronik&chronik_art=erfunden&chronik_von=2026-02-30&chronik_bis=2025-02-30&chronik_norm=%01",
  );
  render(<LawDetail lawId="law-1" />);

  expect(state.chronologyPanel).toEqual({
    filters: { kind: "all", from: "", to: "", provision: "" },
  });

  fireEvent.click(
    screen.getByRole("button", { name: "Chronik-Filter setzen" }),
  );
  const params = state.setParams.mock.calls[0][0] as URLSearchParams;
  expect(params.get("reiter")).toBe("chronik");
  expect(params.get("chronik_art")).toBe("event");
  expect(params.get("chronik_von")).toBe("2025-01-01");
  expect(params.get("chronik_bis")).toBe("2026-12-31");
  expect(params.get("chronik_norm")).toBe("§ 7");
});

it("liest Reiter und Filter aus einem teilbaren Link", () => {
  state.params = new URLSearchParams(
    "reiter=vorgaenge&wahlperiode=18&beziehung=antrag",
  );
  render(<LawDetail lawId="law-1" />);

  expect(
    screen.getByRole("tab", { name: "Parlamentarische Vorgänge" }),
  ).toHaveAttribute("aria-selected", "true");
  expect(state.proceedingPanel).toEqual({
    filters: { legislature: 18, relationType: "antrag" },
    canWrite: true,
  });
  expect(screen.getByText("Vorgänge-Panel")).toBeInTheDocument();
  expect(
    document.getElementById("law-panel-fachwissen")?.hasAttribute("hidden"),
  ).toBe(true);
});

it("verwirft ungültige Filterwerte und schreibt Filter in die URL", () => {
  state.params = new URLSearchParams(
    "reiter=vorgaenge&wahlperiode=0&beziehung=erfunden",
  );
  render(<LawDetail lawId="law-1" />);

  expect(state.proceedingPanel).toEqual({
    filters: { legislature: null, relationType: null },
    canWrite: true,
  });

  fireEvent.click(screen.getByRole("button", { name: "Filter setzen" }));
  const params = state.setParams.mock.calls[0][0] as URLSearchParams;
  expect(params.get("wahlperiode")).toBe("17");
  expect(params.get("beziehung")).toBe("antrag");
  expect(params.get("reiter")).toBe("vorgaenge");
});

it("öffnet den Gesetzestext-Reiter über den URL-State", () => {
  render(<LawDetail lawId="law-1" />);

  fireEvent.click(screen.getByRole("tab", { name: "Gesetzestext" }));
  const params = state.setParams.mock.calls[0][0] as URLSearchParams;
  expect(params.get("reiter")).toBe("gesetzestext");
});

it("rendert den Gesetzestext-Reiter aus einem teilbaren Link", () => {
  state.params = new URLSearchParams("reiter=gesetzestext");
  render(<LawDetail lawId="law-1" />);

  expect(screen.getByRole("tab", { name: "Gesetzestext" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  expect(screen.getByText("Gesetzestext-Panel")).toBeInTheDocument();
  expect(
    document.getElementById("law-panel-fachwissen")?.hasAttribute("hidden"),
  ).toBe(true);
});

it("entfernt den Reiterparameter beim Zurückwechseln", () => {
  state.params = new URLSearchParams("reiter=vorgaenge");
  render(<LawDetail lawId="law-1" />);

  fireEvent.click(screen.getByRole("tab", { name: "Fachwissen" }));
  const params = state.setParams.mock.calls[0][0] as URLSearchParams;
  expect(params.has("reiter")).toBe(false);
});

it("zeigt eine zentrale Vorschrift ohne lokale Akte schreibgeschützt", () => {
  state.law = lawState({ data: null });
  state.legalAct = {
    id: "legal-act-1",
    title: "Landesbauordnung",
    short_title: "LBO",
    official_abbreviation: "LBauO",
    jurisdiction: "land",
    official_reference: "GBl. 2026, S. 1",
    source_url: "https://example.test/lbauo",
    description: "Bauordnungsrecht.",
  };
  render(<LawDetail lawId="legal-act-1" />);

  expect(
    screen.getByRole("heading", { name: "Landesbauordnung" }),
  ).toBeInTheDocument();
  expect(
    screen.getByText(/stammt aus dem zentralen Rechtsbestand/),
  ).toBeInTheDocument();
  expect(screen.getByText("Gesetzestext-Panel")).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Bearbeiten" }),
  ).not.toBeInTheDocument();
});

it("bietet zentralen Gesetzen Wissensfragen, Zuordnung und Chronik", () => {
  state.law = lawState({ data: null });
  state.legalAct = {
    id: "legal-act-1",
    title: "Landesbauordnung",
    short_title: "LBO",
    official_abbreviation: "LBauO",
    jurisdiction: "land",
    official_reference: "GBl. 2026, S. 1",
    source_url: "https://example.test/lbauo",
    description: "Bauordnungsrecht.",
  };
  state.params = new URLSearchParams();
  render(<LawDetail lawId="legal-act-1" />);

  expect(screen.getByRole("tab", { name: "Fachwissen" })).toBeInTheDocument();
  expect(screen.getByRole("tab", { name: "Chronik" })).toBeInTheDocument();

  fireEvent.click(
    screen.getByRole("button", { name: "Wissensfrage stellen" }),
  );
  expect(state.askContext).toMatchObject({
    id: "legal-act-1",
    title: "Landesbauordnung",
    shortTitle: "LBauO",
  });

  fireEvent.click(
    screen.getByRole("button", { name: "Bestehendes Wissen zuordnen" }),
  );
  expect(state.assignedLaw).toMatchObject({
    id: "legal-act-1",
    legal_act_id: "legal-act-1",
  });

  fireEvent.click(screen.getByRole("tab", { name: "Chronik" }));
  const chronologyParams = state.setParams.mock.calls.at(-1)?.[0] as URLSearchParams;
  expect(chronologyParams.get("reiter")).toBe("chronik");
});
