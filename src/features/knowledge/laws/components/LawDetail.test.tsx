import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import type { AnchorHTMLAttributes, ReactNode } from "react";

const state = vi.hoisted(() => ({
  navigate: vi.fn(),
  canWrite: true,
  canCreateTask: true,
  readerProps: null as unknown,
  act: null as unknown,
  params: new URLSearchParams(),
  setParams: vi.fn(),
  askContext: null as unknown,
  assignedAct: null as unknown,
  pending: false,
  error: false,
  refetch: vi.fn(),
  proceedingPanel: null as unknown,
  chronologyPanel: null as unknown,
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
  useLegalAct: () => ({
    data: state.act,
    isPending: state.pending,
    isError: state.error,
    refetch: state.refetch,
  }),
  useLegalActVersions: () => ({
    data: [],
    isPending: false,
    isError: false,
  }),
  useLegalWatchlist: () => ({
    data: { acts: [], topics: [] },
    isPending: false,
    isError: false,
  }),
  useLegalWatch: () => ({
    mutate: vi.fn(),
    isPending: false,
    isError: false,
  }),
}));

vi.mock("@/hooks/useActionPermission", () => ({
  useActionPermission: (action: string) => ({
    allowed:
      action === "tasks.create" ? state.canCreateTask : state.canWrite,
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
    state.assignedAct = law;
    return <div role="dialog">Bestehendes Wissen zuordnen</div>;
  },
}));

vi.mock("./LawKnowledgeOverview", () => ({
  LawKnowledgeOverview: ({ lawId }: { lawId: string }) => (
    <div role="tabpanel" id="law-panel-fachwissen">
      Fachwissen-Panel {lawId}
    </div>
  ),
}));

vi.mock("./LawTextReader", () => ({
  LawTextReader: ({
    legalActId,
    canCreateTask,
  }: {
    legalActId: string;
    canCreateTask: boolean;
  }) => {
    state.readerProps = { legalActId, canCreateTask };
    return (
      <div role="tabpanel" id="law-panel-gesetzestext">
        Gesetzestext-Panel {legalActId}
      </div>
    );
  },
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
    law,
    filters,
    canWrite,
    onFiltersChange,
  }: {
    law: { id: string };
    filters: unknown;
    canWrite: boolean;
    onFiltersChange: (next: unknown) => void;
  }) => {
    state.proceedingPanel = { law, filters, canWrite };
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

vi.mock("./LawTopicsPanel", () => ({ LawTopicsPanel: () => null }));

import { LawDetail } from "./LawDetail";

const act = {
  id: "legal-act-1",
  title: "Landesbauordnung",
  short_title: "LBO",
  official_abbreviation: "LBauO",
  jurisdiction: "land",
  official_reference: "GBl. 2026, S. 1",
  source_url: "https://example.test/lbauo",
};

beforeEach(() => {
  state.navigate.mockReset();
  state.canWrite = true;
  state.canCreateTask = true;
  state.readerProps = null;
  state.act = act;
  state.params = new URLSearchParams();
  state.setParams.mockReset();
  state.askContext = null;
  state.assignedAct = null;
  state.pending = false;
  state.error = false;
  state.proceedingPanel = null;
  state.chronologyPanel = null;
});

it("zeigt die zentrale Vorschrift schreibgeschützt ohne lokale Akte", () => {
  render(<LawDetail lawId="legal-act-1" />);

  expect(
    screen.getByRole("heading", { name: "Landesbauordnung" }),
  ).toBeInTheDocument();
  expect(screen.getByText("LBauO")).toBeInTheDocument();
  expect(screen.getByText("Zentral")).toBeInTheDocument();
  expect(screen.getByText(/Geltungsbereich: Baden-Württemberg/)).toBeInTheDocument();
  expect(
    screen.getByRole("link", { name: /Zentralen Gesetzestext öffnen/ }),
  ).toHaveAttribute("href", "https://example.test/lbauo");
  expect(
    screen.queryByText(/stammt aus dem zentralen Rechtsbestand/),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Bearbeiten" }),
  ).not.toBeInTheDocument();
  expect(screen.getByText("Gesetzestext-Panel legal-act-1")).toBeInTheDocument();
  expect(state.readerProps).toEqual({
    legalActId: "legal-act-1",
    canCreateTask: true,
  });
});

it("zeigt archivierte zentrale Akten lesbar, aber ohne Schreibaktionen", () => {
  state.act = { ...act, archived_at: "2026-01-01T00:00:00Z" };
  render(<LawDetail lawId="legal-act-1" />);

  expect(
    screen.getByText(/Diese Vorschrift ist archiviert/),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Wissensfrage stellen" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Bestehendes Wissen zuordnen" }),
  ).not.toBeInTheDocument();
});

it("zeigt Lade- und Fehlerzustand der zentralen Akte mit Wiederholung", () => {
  state.pending = true;
  const { unmount } = render(<LawDetail lawId="legal-act-1" />);
  expect(screen.getByText("Gesetz wird geladen …")).toBeInTheDocument();
  unmount();

  state.pending = false;
  state.error = true;
  state.refetch = vi.fn();
  state.act = null;
  render(<LawDetail lawId="legal-act-1" />);
  expect(screen.getByRole("alert")).toHaveTextContent(
    "Das Gesetz konnte nicht geladen werden.",
  );
  fireEvent.click(screen.getByRole("button", { name: "Erneut versuchen" }));
  expect(state.refetch).toHaveBeenCalled();
});

it("zeigt einen ruhigen Leerzustand für unbekannte oder unveröffentlichte Akten", () => {
  state.act = null;
  render(<LawDetail lawId="unknown" />);

  expect(
    screen.getByRole("heading", { name: "Gesetz nicht verfügbar" }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("link", { name: "Zum Gesetzeskatalog" }),
  ).toHaveAttribute("href", "/wissen?ansicht=gesetze");
});

it("bietet Wissensfragen, Zuordnung und Chronik am zentralen Rechtsakt", () => {
  render(<LawDetail lawId="legal-act-1" />);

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
  expect(state.assignedAct).toMatchObject({ id: "legal-act-1" });
});

it("wechselt über den URL-State zwischen Fachwissen, Gesetzestext, Vorgängen und Chronik", () => {
  render(<LawDetail lawId="legal-act-1" />);

  expect(screen.getByRole("tab", { name: "Gesetzestext" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  expect(
    screen.getByRole("tab", { name: "Parlamentarische Vorgänge" }),
  ).toHaveAttribute("aria-selected", "false");

  fireEvent.click(screen.getByRole("tab", { name: "Fachwissen" }));
  let params = state.setParams.mock.calls.at(-1)?.[0] as URLSearchParams;
  expect(params.get("reiter")).toBe("fachwissen");

  fireEvent.click(
    screen.getByRole("tab", { name: "Parlamentarische Vorgänge" }),
  );
  params = state.setParams.mock.calls.at(-1)?.[0] as URLSearchParams;
  expect(params.get("reiter")).toBe("vorgaenge");

  fireEvent.click(screen.getByRole("tab", { name: "Chronik" }));
  params = state.setParams.mock.calls.at(-1)?.[0] as URLSearchParams;
  expect(params.get("reiter")).toBe("chronik");

  fireEvent.click(screen.getByRole("tab", { name: "Gesetzestext" }));
  params = state.setParams.mock.calls.at(-1)?.[0] as URLSearchParams;
  expect(params.get("reiter")).toBe("gesetzestext");
});

it("liest Vorgangs- und Chronikfilter aus einem teilbaren Link", () => {
  state.params = new URLSearchParams(
    "reiter=vorgaenge&wahlperiode=18&beziehung=antrag",
  );
  const { unmount } = render(<LawDetail lawId="legal-act-1" />);
  expect(state.proceedingPanel).toEqual({
    law: expect.objectContaining({ id: "legal-act-1" }),
    filters: { legislature: 18, relationType: "antrag" },
    canWrite: true,
  });
  unmount();

  state.params = new URLSearchParams(
    "reiter=chronik&chronik_art=knowledge&chronik_von=2025-01-01&chronik_bis=2026-12-31&chronik_norm=%C2%A7%207",
  );
  render(<LawDetail lawId="legal-act-1" />);
  expect(state.chronologyPanel).toEqual({
    filters: {
      kind: "knowledge",
      from: "2025-01-01",
      to: "2026-12-31",
      provision: "§ 7",
    },
  });
});

it("hält bestehende Vorgangszuordnungen bei archivierter Akte bearbeitbar", () => {
  state.act = { ...act, archived_at: "2026-01-01T00:00:00Z" };
  state.params = new URLSearchParams("reiter=vorgaenge");
  render(<LawDetail lawId="legal-act-1" />);

  expect(state.proceedingPanel).toEqual(
    expect.objectContaining({
      canWrite: true,
      law: expect.objectContaining({
        id: "legal-act-1",
        archived_at: "2026-01-01T00:00:00Z",
      }),
    }),
  );
});

it("schreibt gültige Vorgangsfilter in die URL und verwirft ungültige", () => {
  state.params = new URLSearchParams(
    "reiter=vorgaenge&wahlperiode=0&beziehung=erfunden",
  );
  render(<LawDetail lawId="legal-act-1" />);

  expect(state.proceedingPanel).toEqual(
    expect.objectContaining({
      filters: { legislature: null, relationType: null },
    }),
  );

  fireEvent.click(screen.getByRole("button", { name: "Filter setzen" }));
  const params = state.setParams.mock.calls.at(-1)?.[0] as URLSearchParams;
  expect(params.get("wahlperiode")).toBe("17");
  expect(params.get("beziehung")).toBe("antrag");
  expect(params.get("reiter")).toBe("vorgaenge");
});

it("blendet Schreibaktionen ohne Berechtigung aus", () => {
  state.canWrite = false;
  render(<LawDetail lawId="legal-act-1" />);

  expect(
    screen.queryByRole("button", { name: "Wissensfrage stellen" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Bestehendes Wissen zuordnen" }),
  ).not.toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Landesbauordnung" })).toBeInTheDocument();
  expect(state.readerProps).toEqual({
    legalActId: "legal-act-1",
    canCreateTask: true,
  });
});

it("übergibt tasks.create unabhängig von knowledge.write an den Reader", () => {
  state.canWrite = false;
  state.canCreateTask = false;
  render(<LawDetail lawId="legal-act-1" />);

  expect(state.readerProps).toEqual({
    legalActId: "legal-act-1",
    canCreateTask: false,
  });
});
