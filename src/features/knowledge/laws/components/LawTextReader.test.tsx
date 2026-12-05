import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import type { AnchorHTMLAttributes, ReactNode } from "react";
import type {
  LawTextHighlight,
  LegalAct,
  LegalActVersion,
  LegalActVersionDocument,
  LegalProvisionVersion,
} from "../types";

const state = vi.hoisted(() => ({
  versions: null as unknown,
  version: null as unknown,
  docs: {} as Record<string, unknown>,
  provisionKnowledge: [] as unknown[],
  knowledgeCounts: [] as unknown[],
  highlights: [] as unknown[],
  refetchCounts: vi.fn(),
  askProps: null as unknown,
  assignProps: null as unknown,
  taskProps: null as unknown,
  navigate: vi.fn(),
  onParamsChange: vi.fn(),
}));

vi.mock("@/hooks/useTenantProfiles", () => ({
  useTenantProfiles: () => ({ data: [], isLoading: false, error: null }),
}));

vi.mock("react-router-dom", () => ({
  useNavigate: () => state.navigate,
  Link: ({
    to,
    children,
    ...props
  }: {
    to: string;
    children: ReactNode;
  } & AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a href={String(to)} {...props}>
      {children}
    </a>
  ),
}));

vi.mock("../hooks", () => ({
  useLegalActVersions: () => state.versions,
  useLegalActVersion: (id: string | null) =>
    (id && state.docs[id]) || state.version,
  useLawProvisionKnowledgeCounts: () => ({
    data: state.knowledgeCounts,
    refetch: state.refetchCounts,
  }),
  useLawProvisionKnowledge: () => {
    const items = state.provisionKnowledge as Array<{ relation: string }>;
    return {
      data: {
        items,
        selected_count: items.filter(
          (item) => item.relation === "selected_version",
        ).length,
        other_count: items.filter((item) => item.relation === "other_version")
          .length,
        no_version_count: items.filter(
          (item) => item.relation === "no_version",
        ).length,
      },
      isPending: false,
      isError: false,
      refetch: vi.fn(),
    };
  },
  useLawProvisionNotes: () => ({
    data: { items: [], total: 0 },
    isPending: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useKnowledgeQuestionOptions: () => ({ data: [] }),
  useLawProvisionNoteMutations: () => ({
    save: { mutateAsync: vi.fn(), isPending: false },
    remove: { mutateAsync: vi.fn(), isPending: false },
  }),
  useLawFactionNote: () => ({
    data: {
      faction_id: null,
      faction_name: null,
      can_write: false,
      note: null,
    },
    isPending: false,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  }),
  useLawFactionNoteMutations: () => ({
    save: { mutateAsync: vi.fn(), isPending: false },
    remove: { mutateAsync: vi.fn(), isPending: false },
  }),
  useLawTextHighlights: () => ({
    data: state.highlights,
    isPending: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useLawTextHighlightMutations: () => ({
    save: { mutateAsync: vi.fn(), isPending: false },
    remove: { mutateAsync: vi.fn(), isPending: false },
    carry: { mutateAsync: vi.fn(), isPending: false },
  }),
  useLawPrivateNotes: () => ({
    data: [],
    isPending: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useLawPrivateNoteMutations: () => ({
    save: { mutateAsync: vi.fn(), isPending: false },
    remove: { mutateAsync: vi.fn(), isPending: false },
    carry: { mutateAsync: vi.fn(), isPending: false },
  }),
  useLawProvisionTasks: () => ({
    data: [],
    isPending: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useLawProvisionNoteHistory: () => ({
    data: [],
    isPending: false,
    isError: false,
  }),
  useLawTaskLink: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

vi.mock("../../components/AskQuestionDialog", () => ({
  AskQuestionDialog: (props: unknown) => {
    state.askProps = props;
    return <div role="dialog" aria-label="Wissensfrage" />;
  },
}));

vi.mock("./LawKnowledgeAssignDialog", () => ({
  LawKnowledgeAssignDialog: (props: unknown) => {
    state.assignProps = props;
    return <div role="dialog" aria-label="Wissen zuordnen" />;
  },
}));

vi.mock("./LawSelectionTaskDialog", () => ({
  LawSelectionTaskDialog: (props: unknown) => {
    state.taskProps = props;
    return <div role="dialog" aria-label="Aufgabe aus Auswahl" />;
  },
}));

import { LawTextReader } from "./LawTextReader";

const act = {
  id: "act-1",
  title: "Synthetisches Schulgesetz",
  short_title: "SynthSchG",
  official_abbreviation: "SynthSchG",
  jurisdiction: "land",
  gliederungsnummer: "2200",
  official_reference: "GBl. 2026, S. 1",
  source_url: "https://example.test/act",
  description: "",
} as LegalAct;

const version = {
  id: "version-1",
  act_id: "act-1",
  version_kind: "consolidated",
  version_label: "Synthetische Gesamtausgabe 2026",
  status: "in_force",
  completeness: "complete",
  valid_from: "2026-01-01",
  valid_to: null,
  promulgated_on: "2025-12-15",
  official_reference: "GBl. 2025, S. 42",
  source_url: "https://example.test/version",
  source_document_id: "SYNTH-2026-001",
  verification_status: "verified",
  verified_at: "2026-01-02T10:00:00Z",
  is_published: true,
  published_at: "2026-01-02T10:00:00Z",
  notes: "Synthetischer Importdatensatz.",
} as LegalActVersion;

const root = {
  id: "pv-root",
  act_id: "act-1",
  act_version_id: "version-1",
  provision_id: "prov-root",
  parent_provision_id: null,
  label: "Teil 1",
  heading: "Allgemeine Vorschriften",
  text_content: "",
  text_format: "plain",
  paragraphs: [],
  sort_order: 0,
  status: "in_force",
  change_type: "original",
  completeness: "complete",
  valid_from: "2026-01-01",
  valid_to: null,
  canonical_key: "de-bw/test/teil-1",
  provision_type: "part",
} as LegalProvisionVersion;

const paragraph = {
  ...root,
  id: "pv-1",
  provision_id: "prov-1",
  parent_provision_id: "prov-root",
  label: "§ 1",
  heading: "Anwendungsbereich",
  text_content: "Diese Vorschrift gilt für das ganze Land.",
  paragraphs: [
    { label: "(1)", text: "Erster Absatz mit Schulrecht." },
    { label: "(2)", text: "Zweiter Absatz." },
  ],
  sort_order: 0,
  canonical_key: "de-bw/test/paragraph-1",
  provision_type: "paragraph",
} as LegalProvisionVersion;

const article = {
  ...root,
  id: "pv-2",
  provision_id: "prov-2",
  label: "§ 2",
  heading: "Synthetische Pflicht",
  text_content: "Die synthetische Pflicht gilt ausschließlich im Test.",
  paragraphs: [{ label: "(1)", text: "Synthetische Pflicht." }],
  sort_order: 1,
  canonical_key: "de-bw/test/paragraph-2",
  provision_type: "paragraph",
} as LegalProvisionVersion;

function document(
  overrides: Partial<LegalActVersionDocument> = {},
): LegalActVersionDocument {
  return {
    act,
    version,
    is_complete: true,
    completeness_notice: null,
    provisions: [root, paragraph, article],
    ...overrides,
  };
}

function versionsState(overrides: Record<string, unknown> = {}) {
  return {
    data: [version],
    isPending: false,
    isError: false,
    refetch: vi.fn(),
    ...overrides,
  };
}

function versionState(overrides: Record<string, unknown> = {}) {
  return {
    data: document(),
    isPending: false,
    isError: false,
    refetch: vi.fn(),
    ...overrides,
  };
}

function renderReader(overrides: {
  legalActId?: string | null;
  params?: URLSearchParams;
  legalAct?: LegalAct | null;
  canWrite?: boolean;
  canCreateTask?: boolean;
} = {}) {
  return render(
    <LawTextReader
      lawId="law-1"
      lawTitle="Schulgesetz Baden-Württemberg"
      lawShortTitle="SchulG BW"
      canWrite={overrides.canWrite ?? true}
      canCreateTask={overrides.canCreateTask ?? true}
      legalActId={overrides.legalActId === undefined ? "act-1" : overrides.legalActId}
      legalAct={overrides.legalAct === undefined ? act : overrides.legalAct}
      officialUrl="https://example.test/internal-law"
      params={overrides.params ?? new URLSearchParams()}
      onParamsChange={state.onParamsChange}
    />,
  );
}

function markText(
  target: HTMLElement,
  pointer: { clientX: number; clientY: number } = { clientX: 240, clientY: 320 },
) {
  const range = {
    commonAncestorContainer: target,
    startContainer: target,
    startOffset: 0,
    endContainer: target,
    endOffset: 8,
    cloneRange: () => range,
    selectNodeContents: () => undefined,
    setEnd: () => undefined,
    setStart: () => undefined,
    toString: () => "Erster Absatz mit Schulrecht.",
  };
  const selectionSpy = vi.spyOn(window, "getSelection").mockReturnValue({
    isCollapsed: false,
    rangeCount: 1,
    getRangeAt: () => range,
    toString: () => "Erster Absatz mit Schulrecht.",
  } as unknown as Selection);
  fireEvent.mouseUp(target, pointer);
  return selectionSpy;
}

function expandVersionDetails() {
  fireEvent.click(
    screen.getByRole("button", { name: /Fassungsdetails anzeigen/ }),
  );
}

beforeEach(() => {
  state.versions = versionsState();
  state.version = versionState();
  state.docs = {};
  state.provisionKnowledge = [];
  state.knowledgeCounts = [];
  state.highlights = [];
  state.refetchCounts.mockReset();
  state.askProps = null;
  state.assignProps = null;
  state.taskProps = null;
  state.navigate.mockReset();
  state.onParamsChange.mockReset();
});

it("renders title, fassung, validity, official reference and the complete selected norm", () => {
  renderReader();

  const detailsToggle = screen.getByRole("button", {
    name: /Fassungsdetails anzeigen/,
  });
  expect(detailsToggle).toHaveAttribute("aria-expanded", "false");
  expect(screen.queryByText("GBl. 2025, S. 42")).not.toBeInTheDocument();
  expect(
    screen.queryByText(/Digitale Lesefassung, keine amtliche Verkündung/),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByText("Synthetischer Importdatensatz."),
  ).not.toBeInTheDocument();

  fireEvent.click(detailsToggle);
  expect(
    screen.getByRole("button", { name: /Fassungsdetails ausblenden/ }),
  ).toHaveAttribute("aria-expanded", "true");

  expect(screen.getAllByText(/01\.01\.2026/).length).toBeGreaterThan(0);
  expect(screen.getByText("Paragraph")).toBeInTheDocument();
  expect(screen.getByText("GBl. 2025, S. 42")).toBeInTheDocument();
  expect(
    screen.getByRole("link", { name: /Quelle öffnen/ }),
  ).toHaveAttribute("href", "https://example.test/version");
  expect(screen.getByText("Fachlich verifiziert")).toBeInTheDocument();
  expect(screen.getByText("Vollständig ausgewiesen")).toBeInTheDocument();
  expect(screen.queryByText("Vollständig")).not.toBeInTheDocument();
  expect(screen.getByText("Diese Vorschrift gilt für das ganze Land.")).toBeInTheDocument();
  expect(screen.getByText("Erster Absatz mit Schulrecht.")).toBeInTheDocument();
  expect(screen.getByText("Zweiter Absatz.")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: /§ 2/ })).toHaveAttribute(
    "href",
    expect.stringContaining("norm=de-bw%2Ftest%2Fparagraph-2"),
  );
});

it("zeigt an einer Textmarkierung ein Popup mit Frage und Aufgabe neben der Maus", () => {
  renderReader();
  const selectionSpy = markText(
    screen.getByText("Erster Absatz mit Schulrecht."),
  );

  const toolbar = screen.getByRole("toolbar", {
    name: "Aktionen für den markierten Text",
  });
  expect(toolbar.getAttribute("style")).toContain("top: 330px");
  expect(toolbar.getAttribute("style")).toContain("left: 250px");
  const questionButton = within(toolbar).getByRole("button", {
    name: "Frage stellen",
  });
  expect(
    within(toolbar).getByRole("button", { name: "Aufgabe erstellen" }),
  ).toBeInTheDocument();

  fireEvent.click(questionButton);

  expect(
    screen.queryByRole("toolbar", {
      name: "Aktionen für den markierten Text",
    }),
  ).not.toBeInTheDocument();
  expect(state.askProps).toMatchObject({
    initialProvisionReference: "§ 1 Abs. 1",
    initialDescription: expect.stringContaining(
      "[Erster Absatz mit Schulrecht.]",
    ),
    lawContext: {
      legalProvisionId: "prov-1",
      provisionLabel: "§ 1 Abs. 1",
    },
  });
  selectionSpy.mockRestore();
});

it("hält das Markierungsmenü mit beiden Aktionen am rechten Fensterrand im Viewport", () => {
  renderReader();
  const selectionSpy = markText(
    screen.getByText("Erster Absatz mit Schulrecht."),
    { clientX: 1000, clientY: 320 },
  );

  const toolbar = screen.getByRole("toolbar", {
    name: "Aktionen für den markierten Text",
  });
  expect(toolbar.getAttribute("style")).toContain(
    `left: ${window.innerWidth - 280}px`,
  );
  selectionSpy.mockRestore();
});

it("übergibt eine Textmarkierung als vorbereitete Aufgabe", () => {
  renderReader();
  const selectionSpy = markText(
    screen.getByText("Erster Absatz mit Schulrecht."),
  );

  fireEvent.click(screen.getByRole("button", { name: "Aufgabe erstellen" }));

  expect(state.taskProps).toMatchObject({
    text: "Erster Absatz mit Schulrecht.",
    provisionReference: "§ 1 Abs. 1",
    lawTitle: "Schulgesetz Baden-Württemberg",
    lawShortTitle: "SchulG BW",
  });
  expect((state.taskProps as { lawUrl: string }).lawUrl).toContain(
    "norm=de-bw%2Ftest%2Fparagraph-1",
  );
  selectionSpy.mockRestore();
});

it("zeigt die Aufgabenaktion auch ohne knowledge.write", () => {
  renderReader({ canWrite: false, canCreateTask: true });
  const selectionSpy = markText(
    screen.getByText("Erster Absatz mit Schulrecht."),
  );

  const toolbar = screen.getByRole("toolbar", {
    name: "Aktionen für den markierten Text",
  });
  expect(
    within(toolbar).queryByRole("button", { name: "Frage stellen" }),
  ).not.toBeInTheDocument();
  expect(
    within(toolbar).getByRole("button", { name: "Aufgabe erstellen" }),
  ).toBeInTheDocument();
  selectionSpy.mockRestore();
});

it("blendet die Aufgabenaktion ohne tasks.create aus, lässt die Frage aber stehen", () => {
  renderReader({ canCreateTask: false });
  const selectionSpy = markText(
    screen.getByText("Erster Absatz mit Schulrecht."),
  );

  const toolbar = screen.getByRole("toolbar", {
    name: "Aktionen für den markierten Text",
  });
  expect(
    within(toolbar).getByRole("button", { name: "Frage stellen" }),
  ).toBeInTheDocument();
  expect(
    within(toolbar).queryByRole("button", { name: "Aufgabe erstellen" }),
  ).not.toBeInTheDocument();
  selectionSpy.mockRestore();
});

it("uses the shared URL state for norm links", () => {
  renderReader();

  fireEvent.click(screen.getByRole("link", { name: /§ 2/ }));
  expect(screen.getByRole("link", { name: /§ 2/ })).toHaveAttribute(
    "href",
    expect.stringContaining("fassung=version-1"),
  );
});

it("searches the whole loaded wording and navigates to a matching norm", () => {
  renderReader();

  fireEvent.change(screen.getByLabelText("Im Gesetz suchen"), {
    target: { value: "Schulrecht" },
  });
  expect(screen.getByText("1 Treffer im Wortlaut")).toBeInTheDocument();
  expect(screen.getByText("Absatz")).toBeInTheDocument();
  expect(screen.getAllByText(/Erster Absatz mit Schulrecht/).length).toBeGreaterThan(0);
  expect(
    screen.getByRole("link", { name: /§ 1/ }),
  ).toHaveAttribute(
    "href",
    expect.stringContaining("norm=de-bw%2Ftest%2Fparagraph-1"),
  );

  fireEvent.click(screen.getByRole("button", { name: "Suche löschen" }));
  expect(screen.getByLabelText("Im Gesetz suchen")).toHaveValue("");
});

it("marks incomplete and historical data clearly", () => {
  state.version = versionState({
    data: document({
      is_complete: false,
      completeness_notice:
        "Unvollständige Fassung: Mindestens eine Normfassung ist unvollständig.",
      version: {
        ...version,
        valid_to: "2026-06-30",
        completeness: "complete",
      },
      provisions: [
        { ...root, completeness: "partial" },
        { ...paragraph, completeness: "partial" },
      ],
    }),
  });
  renderReader({
    params: new URLSearchParams(
      "reiter=gesetzestext&fassung=version-1&norm=de-bw%2Ftest%2Fparagraph-1",
    ),
  });
  expandVersionDetails();

  expect(
    screen.getByText(/Diese Fassung ist historisch/),
  ).toBeInTheDocument();
  expect(
    screen.getByText(/Mindestens eine Normfassung ist unvollständig/),
  ).toBeInTheDocument();
  expect(screen.getAllByText("Unvollständig").length).toBeGreaterThan(0);
});

it("shows a missing historical version instead of silently presenting another one", () => {
  state.version = versionState({ data: null });
  renderReader({
    params: new URLSearchParams(
      "reiter=gesetzestext&fassung=11111111-1111-4111-8111-111111111111",
    ),
  });

  expect(
    screen.getByRole("heading", {
      name: "Diese Fassung ist nicht mehr verfügbar",
    }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("link", { name: /Amtlichen Gesetzestext der Akte öffnen/ }),
  ).toHaveAttribute("href", "https://example.test/internal-law");
});

it("keeps the official link when the selected version cannot be loaded", () => {
  state.version = versionState({ data: null, isError: true });
  renderReader();

  expect(
    screen.getByRole("heading", {
      name: "Gesetzestext konnte nicht geladen werden",
    }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("link", { name: /Amtlichen Gesetzestext der Akte öffnen/ }),
  ).toHaveAttribute("href", "https://example.test/internal-law");
});

it("shows the empty state when only unpublished fassungen exist", () => {
  state.versions = versionsState({ data: [] });
  renderReader();

  expect(
    screen.getByRole("heading", {
      name: "Noch keine veröffentlichte Fassung",
    }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("link", { name: /Quelle der öffentlichen Vorschrift öffnen/ }),
  ).toHaveAttribute("href", "https://example.test/act");
});

it("warns when a norm from a shared link is not part of the selected fassung", () => {
  renderReader({
    params: new URLSearchParams(
      "reiter=gesetzestext&fassung=version-1&norm=de-bw%2Ftest%2Fmissing",
    ),
  });

  expect(
    screen.getByText(/ist in dieser Fassung nicht enthalten/),
  ).toBeInTheDocument();
  expect(screen.getByText("Diese Vorschrift gilt für das ganze Land.")).toBeInTheDocument();
});

it("shows promulgated future versions and can open them explicitly", () => {
  const futureVersion = {
    ...version,
    id: "version-future",
    version_label: "Lesefassung 2027",
    status: "future",
    valid_from: "2027-01-01",
    valid_to: null,
    promulgated_on: "2026-06-01",
  } as LegalActVersion;
  state.versions = versionsState({ data: [futureVersion, version] });
  renderReader({
    params: new URLSearchParams("norm=de-bw/test/paragraph-1"),
  });

  expect(
    screen.getByText("Bereits verkündet, noch nicht in Kraft:"),
  ).toBeInTheDocument();
  fireEvent.click(
    screen.getByRole("button", { name: /Lesefassung 2027/ }),
  );
  const params = state.onParamsChange.mock.calls.at(-1)?.[0] as URLSearchParams;
  expect(params.get("fassung")).toBe("version-future");
  expect(params.get("norm")).toBe("de-bw/test/paragraph-1");
});

it("opens a two-version comparison from explicitly loaded documents", () => {
  const oldVersion = {
    ...version,
    id: "version-old",
    version_label: "Lesefassung 2025",
    valid_from: "2025-01-01",
    valid_to: "2026-01-01",
  } as LegalActVersion;
  const newVersion = {
    ...version,
    id: "version-new",
    version_label: "Lesefassung 2026",
    valid_from: "2026-01-01",
    valid_to: null,
  } as LegalActVersion;
  state.versions = versionsState({ data: [newVersion, oldVersion] });
  state.version = versionState({
    data: document({
      version: newVersion,
      provisions: [
        {
          ...paragraph,
          act_version_id: "version-new",
          text_content: "Das Schulrecht gilt für alle allgemeinbildenden Schulen.",
        },
      ],
    }),
  });
  state.docs = {
    "version-new": state.version,
    "version-old": versionState({
      data: document({ version: oldVersion }),
    }),
  };
  renderReader();
  expandVersionDetails();

  fireEvent.click(
    screen.getByRole("button", { name: "Fassungen vergleichen" }),
  );

  expect(screen.getByText("Änderungsvergleich")).toBeInTheDocument();
  expect(screen.getAllByText("Inhaltlich geändert").length).toBeGreaterThan(0);
  expect(screen.getByText("allgemeinbildenden")).toBeInTheDocument();

  const lockedDetails = screen.getByRole("button", {
    name: "Fassungsdetails für den Vergleich geöffnet",
  });
  expect(lockedDetails).toBeDisabled();
  expect(lockedDetails).toHaveAttribute("aria-expanded", "true");
});

it("opens the comparison directly from a notification deep link", async () => {
  const oldVersion = {
    ...version,
    id: "22222222-2222-4222-8222-222222222222",
    version_label: "Lesefassung 2025",
    valid_from: "2025-01-01",
    valid_to: "2026-01-01",
  } as LegalActVersion;
  const newVersion = {
    ...version,
    id: "11111111-1111-4111-8111-111111111111",
    version_label: "Lesefassung 2026",
    valid_from: "2026-01-01",
    valid_to: null,
  } as LegalActVersion;
  state.versions = versionsState({ data: [newVersion, oldVersion] });
  state.version = versionState({
    data: document({
      version: newVersion,
      provisions: [
        {
          ...paragraph,
          act_version_id: newVersion.id,
          text_content: "Das Schulrecht gilt für alle allgemeinbildenden Schulen.",
        },
      ],
    }),
  });
  state.docs = {
    [newVersion.id]: state.version,
    [oldVersion.id]: versionState({
      data: document({ version: oldVersion }),
    }),
  };

  renderReader({
    params: new URLSearchParams(
      `reiter=gesetzestext&fassung=${newVersion.id}&vergleich=${oldVersion.id}&norm=de-bw%2Ftest%2Fparagraph-1`,
    ),
  });

  expect(await screen.findByText("Änderungsvergleich")).toBeInTheDocument();
  expect(screen.getByText("allgemeinbildenden")).toBeInTheDocument();

  const before = state.onParamsChange.mock.calls.length;
  fireEvent.keyDown(window, { key: "j" });
  expect(state.onParamsChange).toHaveBeenCalledTimes(before);
});

it("offers a collapsible table of contents for mobile navigation", () => {
  renderReader();

  const toggle = screen.getByRole("button", {
    name: /Inhaltsverzeichnis anzeigen/,
  });
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  fireEvent.click(toggle);
  expect(
    screen.getByRole("button", { name: /Inhaltsverzeichnis ausblenden/ }),
  ).toHaveAttribute("aria-expanded", "true");
  expect(screen.getByText("Teil 1")).toBeInTheDocument();
});

it("navigiert mit klebender Leiste, Tastatur und erhält die Normidentität in der URL", () => {
  renderReader({
    params: new URLSearchParams("norm=de-bw/test/paragraph-1"),
  });

  expect(screen.getByLabelText("Normnavigation")).toBeInTheDocument();
  const previous = screen.getByRole("button", {
    name: "Vorherige Norm",
  });
  const next = screen.getByRole("button", { name: "Nächste Norm" });
  expect(previous).toBeDisabled();
  expect(next).toBeEnabled();
  expect(screen.getByText(/Norm 1 von 2 · J\/K/)).toBeInTheDocument();

  fireEvent.keyDown(window, { key: "j" });
  const keyed = state.onParamsChange.mock.calls.at(-1)?.[0] as URLSearchParams;
  expect(keyed.get("norm")).toBe("de-bw/test/paragraph-2");
  expect(keyed.get("fassung")).toBe("version-1");

  fireEvent.click(next);
  const clicked = state.onParamsChange.mock.calls.at(-1)?.[0] as URLSearchParams;
  expect(clicked.get("norm")).toBe("de-bw/test/paragraph-2");
  expect(clicked.get("fassung")).toBe("version-1");
});

it("startet und beendet den Lesemodus per Alt+L und ignoriert Eingabefelder", () => {
  renderReader({
    params: new URLSearchParams("norm=de-bw/test/paragraph-1"),
  });

  fireEvent.keyDown(window, { key: "l", altKey: true });
  expect(
    screen.queryByLabelText("Inhaltsverzeichnis und Suche"),
  ).not.toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "Lesemodus beenden" }),
  ).toBeInTheDocument();

  fireEvent.keyDown(window, { key: "l", altKey: true });
  expect(
    screen.getByLabelText("Inhaltsverzeichnis und Suche"),
  ).toBeInTheDocument();

  fireEvent.keyDown(screen.getByLabelText("Im Gesetz suchen"), {
    key: "j",
  });
  expect(state.onParamsChange).not.toHaveBeenCalled();
});

it("ignoriert Normtasten bei offenem Dialog", () => {
  renderReader({
    params: new URLSearchParams("norm=de-bw/test/paragraph-1"),
  });

  fireEvent.click(
    screen.getByRole("button", { name: /Wissensfrage stellen/ }),
  );
  const before = state.onParamsChange.mock.calls.length;
  fireEvent.keyDown(window, { key: "j" });
  expect(state.onParamsChange).toHaveBeenCalledTimes(before);
});

it("zeichnet gespeicherte persönliche Markierungen an der exakten wiederholten Textstelle und nur in ihrer Fassung", () => {
  const repeated = {
    ...paragraph,
    id: "pv-3",
    provision_id: "prov-3",
    label: "§ 3",
    heading: "Wiederholung",
    canonical_key: "de-bw/test/paragraph-3",
    text_content: "Schulrecht gilt. Schulrecht gilt.",
    paragraphs: [],
    sort_order: 2,
  } as LegalProvisionVersion;
  state.version = versionState({
    data: document({ provisions: [repeated] }),
  });
  state.highlights = [
    {
      id: "eins",
      quote: "Schulrecht",
      context_before: "Schulrecht gilt. ",
      context_after: " gilt.",
      paragraph_label: null,
      version_id: "version-1",
      version_label: version.version_label,
      version_valid_from: version.valid_from,
      is_other_version: false,
      quote_start: 17,
      quote_end: 27,
      created_at: "2026-02-01T10:00:00Z",
    },
    {
      id: "andere-fassung",
      quote: "Schulrecht",
      context_before: "",
      context_after: " gilt.",
      paragraph_label: null,
      version_id: "version-2",
      version_label: "Andere Fassung",
      version_valid_from: "2025-01-01",
      is_other_version: true,
      quote_start: 0,
      quote_end: 10,
      created_at: "2026-02-01T10:00:00Z",
    },
  ] as LawTextHighlight[];

  const { container } = renderReader({
    params: new URLSearchParams("norm=de-bw/test/paragraph-3"),
  });

  const marks = container.querySelectorAll("mark[data-highlight-id]");
  expect(marks).toHaveLength(1);
  expect(marks[0]).toHaveAttribute("data-highlight-id", "eins");
  expect(marks[0]).toHaveTextContent("Schulrecht");
  expect(marks[0]?.previousSibling?.textContent).toBe("Schulrecht gilt. ");
  expect(marks[0]?.nextSibling?.textContent).toBe(" gilt.");
});

it("blendet im ablenkungsfreien Lesemodus die Seitenspalte aus und macht die Typografie einstellbar", () => {
  renderReader();

  expect(
    screen.getByLabelText("Inhaltsverzeichnis und Suche"),
  ).toBeInTheDocument();
  fireEvent.click(
    screen.getByRole("button", { name: "Ablenkungsfreier Lesemodus" }),
  );
  expect(
    screen.queryByLabelText("Inhaltsverzeichnis und Suche"),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: /Inhaltsverzeichnis anzeigen/ }),
  ).not.toBeInTheDocument();

  const panel = screen.getByLabelText("Gesetzestext");
  expect(panel).toHaveAttribute("data-reading", "true");
  expect(panel?.style.getPropertyValue("--law-reading-font-size")).toBe(
    "17px",
  );
  expect(panel?.style.getPropertyValue("--law-reading-width")).toBe("74ch");

  fireEvent.change(screen.getByRole("slider", { name: /Schriftgröße/ }), {
    target: { value: "21" },
  });
  expect(panel?.style.getPropertyValue("--law-reading-font-size")).toBe(
    "21px",
  );
  fireEvent.change(screen.getByRole("slider", { name: /Schriftgröße/ }), {
    target: { value: "99" },
  });
  expect(panel?.style.getPropertyValue("--law-reading-font-size")).toBe(
    "24px",
  );

  fireEvent.change(screen.getByRole("slider", { name: /Zeilenabstand/ }), {
    target: { value: "200" },
  });
  expect(panel?.style.getPropertyValue("--law-reading-line-height")).toBe(
    "2",
  );

  fireEvent.change(screen.getByLabelText("Textbreite"), {
    target: { value: "wide" },
  });
  expect(panel?.style.getPropertyValue("--law-reading-width")).toBe("88ch");

  fireEvent.click(screen.getByRole("button", { name: "Lesemodus beenden" }));
  expect(
    screen.getByLabelText("Inhaltsverzeichnis und Suche"),
  ).toBeInTheDocument();
});

it("klappt Gesetzesteile und Untergliederungen im Inhaltsverzeichnis ein", () => {
  const section = {
    ...paragraph,
    id: "pv-section",
    provision_id: "prov-section",
    parent_provision_id: "prov-root",
    label: "Abschnitt 1",
    heading: "Gemeinsame Bestimmungen",
    text_content: "",
    paragraphs: [],
    canonical_key: "de-bw/test/abschnitt-1",
    provision_type: "section",
  } as LegalProvisionVersion;
  const nestedParagraph = {
    ...paragraph,
    parent_provision_id: "prov-section",
  } as LegalProvisionVersion;
  state.version = versionState({
    data: document({ provisions: [root, section, nestedParagraph] }),
  });
  renderReader({
    params: new URLSearchParams(
      "reiter=gesetzestext&fassung=version-1&norm=de-bw%2Ftest%2Fteil-1",
    ),
  });

  const partToggle = screen.getByRole("button", {
    name: /Teil 1.*einklappen/i,
  });
  expect(partToggle).toHaveAttribute("aria-expanded", "true");
  fireEvent.click(partToggle);
  expect(
    screen.getByRole("button", { name: /Teil 1.*ausklappen/i }),
  ).toHaveAttribute("aria-expanded", "false");
  expect(
    screen.queryByRole("button", { name: /Abschnitt 1/ }),
  ).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: /Teil 1.*ausklappen/i }));
  const sectionToggle = screen.getByRole("button", {
    name: /Abschnitt 1.*ausklappen/i,
  });
  expect(sectionToggle).toHaveAttribute("aria-expanded", "false");
  expect(screen.queryByRole("link", { name: /§ 1/ })).not.toBeInTheDocument();

  fireEvent.click(sectionToggle);
  expect(
    screen.getByRole("button", { name: /Abschnitt 1.*einklappen/i }),
  ).toHaveAttribute("aria-expanded", "true");
  expect(screen.getByRole("link", { name: /§ 1/ })).toBeInTheDocument();
});

it("trennt sichtbares Fachwissen nach ausgewählter, anderer und fassungsloser Norm", () => {
  state.provisionKnowledge = [
    {
      id: "knowledge-selected",
      title: "Wissen zur gelesenen Fassung",
      answer_short: "Gilt für die ausgewählte Fassung.",
      answer_excerpt: "",
      answered_at: "2026-01-02T10:00:00Z",
      review_status: "verified",
      relation: "selected_version",
      links: [
        {
          id: "link-selected",
          provision_reference: null,
          legal_as_of: null,
          legal_provision_id: "prov-1",
          legal_provision_version_id: "version-1",
          provision_label: "§ 1",
          provision_heading: "Anwendungsbereich",
          version_label: "Synthetische Gesamtausgabe 2026",
          version_valid_from: "2026-01-01",
          version_valid_to: null,
        },
      ],
    },
    {
      id: "knowledge-other",
      title: "Wissen zur früheren Fassung",
      answer_short: "Gilt für eine andere Fassung.",
      answer_excerpt: "",
      answered_at: "2026-01-02T10:00:00Z",
      review_status: "verified",
      relation: "other_version",
      links: [
        {
          id: "link-other",
          provision_reference: null,
          legal_as_of: null,
          legal_provision_id: "prov-1",
          legal_provision_version_id: "version-old",
          provision_label: "§ 1",
          provision_heading: "Anwendungsbereich",
          version_label: "Lesefassung 2025",
          version_valid_from: "2025-01-01",
          version_valid_to: "2026-01-01",
        },
      ],
    },
    {
      id: "knowledge-no-version",
      title: "Wissen ohne Fassungsbezug",
      answer_short: "Gilt für die dauerhafte Norm.",
      answer_excerpt: "",
      answered_at: "2026-01-02T10:00:00Z",
      review_status: "unverified",
      relation: "no_version",
      links: [
        {
          id: "link-no-version",
          provision_reference: null,
          legal_as_of: null,
          legal_provision_id: "prov-1",
          legal_provision_version_id: null,
          provision_label: "§ 1",
          provision_heading: "Anwendungsbereich",
          version_label: null,
          version_valid_from: null,
          version_valid_to: null,
        },
      ],
    },
  ];
  renderReader();

  expect(
    screen.getByRole("region", { name: "Fachwissen zur ausgewählten Norm" }),
  ).toBeInTheDocument();
  expect(screen.getByText("Wissen zur gelesenen Fassung")).toBeInTheDocument();
  expect(screen.getByText("Wissen zur früheren Fassung")).toBeInTheDocument();
  expect(screen.getByText("Wissen ohne Fassungsbezug")).toBeInTheDocument();
  expect(
    screen.getByText("Zur ausgewählten Fassung (1)"),
  ).toBeInTheDocument();
  expect(screen.getByText("Zu anderen Fassungen (1)")).toBeInTheDocument();
  expect(
    screen.getByText("Ohne eindeutigen Fassungsbezug (1)"),
  ).toBeInTheDocument();
});

it("zeigt Wissenszähler und stellt eine Frage mit Norm und Fassung vor", () => {
  state.knowledgeCounts = [
    { provision_id: "prov-1", visible_count: 2, open_count: 1 },
  ];
  renderReader();

  expect(screen.getByText("2 Wissen")).toBeInTheDocument();
  expect(screen.getByText("1 offen")).toBeInTheDocument();

  fireEvent.click(
    screen.getByRole("button", { name: "Wissensfrage stellen" }),
  );

  expect(state.askProps).toMatchObject({
    lawContext: {
      id: "law-1",
      legalProvisionId: "prov-1",
      legalProvisionVersionId: "pv-1",
      provisionLabel: "§ 1 – Anwendungsbereich",
      versionLabel: "Synthetische Gesamtausgabe 2026",
      legalAsOf: "",
    },
  });
});

it("füllt beim Lesen einer historischen Fassung den eindeutigen Rechtsstand vor", () => {
  state.version = versionState({
    data: document({
      version: {
        ...version,
        valid_to: "2026-06-30",
      },
    }),
  });
  renderReader();

  fireEvent.click(
    screen.getByRole("button", { name: "Wissensfrage stellen" }),
  );

  expect(state.askProps).toMatchObject({
    lawContext: {
      legalAsOf: "2026-01-01",
      legalProvisionVersionId: "pv-1",
    },
  });
});

it("ordnet bestehendes Wissen mit derselben Norm und Fassung vor", () => {
  state.version = versionState({
    data: document({
      version: {
        ...version,
        valid_to: "2026-06-30",
      },
    }),
  });
  renderReader();

  fireEvent.click(
    screen.getByRole("button", { name: "Bestehendes Wissen zuordnen" }),
  );

  expect(state.assignProps).toMatchObject({
    initialProvisionId: "prov-1",
    initialProvisionVersionId: "pv-1",
    initialLegalAsOf: "2026-01-01",
    initialProvisionLabel: "§ 1 – Anwendungsbereich",
  });
});

it("belegt den Suchbegriff eines geöffneten Volltexttreffers vor", () => {
  const { container } = renderReader({
    params: new URLSearchParams("suche=Schulrecht"),
  });

  expect(container.querySelector("#law-text-search")).toHaveValue("Schulrecht");
  expect(screen.getByText("1 Treffer im Wortlaut")).toBeInTheDocument();
});

it("vergibt bei wiederholten Absatzlabels eindeutige Anker und springt den exakten Deep-Link an", () => {
  const scrollIntoView = vi.fn();
  const original = HTMLElement.prototype.scrollIntoView;
  HTMLElement.prototype.scrollIntoView = scrollIntoView;
  const duplicate = {
    ...paragraph,
    paragraphs: [
      { label: "(2)", text: "Erster synthetischer Absatz." },
      { label: "(2)", text: "Zweiter synthetischer Absatz." },
    ],
  } as LegalProvisionVersion;
  state.version = versionState({
    data: document({ provisions: [root, duplicate] }),
  });
  window.location.hash = "#law-abs-2~2";

  try {
    renderReader({
      params: new URLSearchParams("norm=de-bw%2Ftest%2Fparagraph-1"),
    });

    const targets = scrollIntoView.mock.contexts.map(
      (node) => (node as HTMLElement).id,
    );
    expect(targets).toContain("law-abs-2~2");
  } finally {
    window.location.hash = "";
    if (original) HTMLElement.prototype.scrollIntoView = original;
    else Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
  }
});

it("springt alte Absatz-Anker über den Kompatibilitätsalias an", () => {
  const scrollIntoView = vi.fn();
  const original = HTMLElement.prototype.scrollIntoView;
  HTMLElement.prototype.scrollIntoView = scrollIntoView;
  const legacy = {
    ...paragraph,
    paragraphs: [{ label: "§ 2", text: "Synthetischer Absatz mit altem Anker." }],
  } as LegalProvisionVersion;
  state.version = versionState({
    data: document({ provisions: [root, legacy] }),
  });
  window.location.hash = "#law-abs-C2A7202";

  try {
    renderReader({
      params: new URLSearchParams("norm=de-bw%2Ftest%2Fparagraph-1"),
    });

    const targets = scrollIntoView.mock.contexts.map(
      (node) => (node as HTMLElement).id,
    );
    expect(targets).toContain("law-abs-~0000a7~0000202");
  } finally {
    window.location.hash = "";
    if (original) HTMLElement.prototype.scrollIntoView = original;
    else Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
  }
});

it("springt den Absatz-Anker einer Fundstelle beim Laden an", () => {
  const scrollIntoView = vi.fn();
  const original = HTMLElement.prototype.scrollIntoView;
  HTMLElement.prototype.scrollIntoView = scrollIntoView;
  window.location.hash = "#law-abs-2";

  try {
    renderReader({
      params: new URLSearchParams("norm=de-bw%2Ftest%2Fparagraph-1"),
    });

    const targets = scrollIntoView.mock.contexts.map(
      (node) => (node as HTMLElement).id,
    );
    expect(targets).toContain("law-abs-2");
  } finally {
    window.location.hash = "";
    if (original) HTMLElement.prototype.scrollIntoView = original;
    else Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
  }
});

it("öffnet das vorhandene Wissen und blendet Schreibaktionen ohne Berechtigung aus", () => {
  renderReader({ canWrite: false });

  expect(
    screen.queryByRole("button", { name: "Wissensfrage stellen" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Bestehendes Wissen zuordnen" }),
  ).not.toBeInTheDocument();

  const section = screen.getByRole("region", {
    name: "Fachwissen zur ausgewählten Norm",
  });
  expect(section).toHaveAttribute("id", "law-provision-knowledge");

  fireEvent.click(
    screen.getByRole("button", { name: /Zugeordnetes Wissen öffnen/ }),
  );
  expect(section).toHaveFocus();
});
