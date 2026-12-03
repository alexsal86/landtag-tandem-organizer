import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import type { LawListItem } from "../types";
import type { LawProceedingTargetLink } from "../proceedings";

const state = vi.hoisted(() => ({
  assign: vi.fn(),
  onAssigned: vi.fn(),
  onClose: vi.fn(),
  items: [] as unknown[],
  search: "",
}));

vi.mock("../hooks", () => ({
  useLaws: (options: { search?: string } = {}) => {
    state.search = options.search ?? "";
    return {
      items: state.items,
      totalCount: state.items.length,
      hasNextPage: false,
      fetchNextPage: vi.fn(),
      isPending: false,
      isError: false,
      isFetching: false,
      isFetchingNextPage: false,
      refetch: vi.fn(),
      debouncing: false,
    };
  },
}));

vi.mock("../proceedingsHooks", () => ({
  useLawProceedingMutations: () => ({
    mutateAsync: state.assign,
    isPending: false,
  }),
}));

import { LawProceedingLawAssignDialog } from "./LawProceedingLawAssignDialog";

function law(id: string, title: string, shortTitle: string): LawListItem {
  return {
    id,
    tenant_id: "office-1",
    title,
    short_title: shortTitle,
    jurisdiction: "land",
    legal_act_id: null,
    official_url: null,
    description: "",
    created_by: "user-1",
    updated_by: "user-1",
    created_at: "2026-01-01T10:00:00Z",
    updated_at: "2026-01-02T10:00:00Z",
    archived_at: null,
    archived_by: null,
    revision: 1,
    knowledge_count: 0,
    open_count: 0,
  } as LawListItem;
}

const existing: LawProceedingTargetLink = {
  id: "link-1",
  legal_act_id: "law-1",
  legislature: 18,
  vorgangs_id: "V-1",
  relation_type: "gesetzentwurf",
  provision_reference: "Art. 1",
  note: null,
  revision: 1,
  legal_act: {
    id: "law-1",
    title: "Schulgesetz Baden-Württemberg",
    short_title: "SchulG BW",
    archived_at: null,
  },
};

function renderDialog(existingLinks: LawProceedingTargetLink[] = []) {
  render(
    <MemoryRouter>
      <LawProceedingLawAssignDialog
        legislature={18}
        vorgangsId="V-1"
        proceedingTitle="Gesetzentwurf Schulgesetz"
        existingLinks={existingLinks}
        onClose={state.onClose}
        onAssigned={state.onAssigned}
      />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  state.assign.mockReset();
  state.onAssigned.mockReset();
  state.onClose.mockReset();
  state.assign.mockResolvedValue({ id: "link-new" });
  state.items = [
    law("law-1", "Schulgesetz Baden-Württemberg", "SchulG BW"),
    law("law-2", "Landesplanungsgesetz", "LPlG"),
  ];
  state.search = "";
});

it("ordnet mehrere Gesetze mit gemeinsamer Einordnung zu", async () => {
  renderDialog();
  fireEvent.click(
    screen.getByRole("checkbox", { name: /Schulgesetz Baden-Württemberg/ }),
  );
  fireEvent.click(
    screen.getByRole("checkbox", { name: /Landesplanungsgesetz/ }),
  );
  fireEvent.change(screen.getByLabelText("Art des Gesetzesbezugs"), {
    target: { value: "gesetzentwurf" },
  });
  fireEvent.change(screen.getByLabelText("Paragraphenreferenz (optional)"), {
    target: { value: "  Art. 2  " },
  });
  fireEvent.change(screen.getByLabelText("Fachliche Anmerkung (optional)"), {
    target: { value: "  Erstberatung  " },
  });
  fireEvent.click(screen.getByRole("button", { name: "Zuordnen (2)" }));

  await waitFor(() => expect(state.onAssigned).toHaveBeenCalled());
  expect(state.assign).toHaveBeenCalledTimes(2);
  expect(state.assign).toHaveBeenCalledWith({
    name: "law_proceeding_link_create",
    args: {
      p_law: "law-1",
      p_legislature: 18,
      p_vorgangs_id: "V-1",
      p_relation_type: "gesetzentwurf",
      p_provision_reference: "Art. 2",
      p_note: "Erstberatung",
    },
  });
  expect(state.onAssigned).toHaveBeenCalledWith({
    created: 2,
    failed: [],
  });
});

it("sperrt eine bereits vorhandene Einordnung je Gesetz", () => {
  renderDialog([existing]);
  fireEvent.change(screen.getByLabelText("Art des Gesetzesbezugs"), {
    target: { value: "gesetzentwurf" },
  });

  expect(
    screen.getByRole("checkbox", { name: /Schulgesetz Baden-Württemberg/ }),
  ).toBeDisabled();
  expect(screen.getByText(/mit dieser Einordnung bereits zugeordnet/)).toBeInTheDocument();
  expect(
    screen.getByRole("link", { name: "SchulG BW" }),
  ).toHaveAttribute(
    "href",
    "/wissen/gesetze/law-1?reiter=vorgaenge&wahlperiode=18&beziehung=gesetzentwurf#vorgang-link-1",
  );
});

it("meldet Teilerfolge mit den nicht zugeordneten Gesetzen", async () => {
  state.assign
    .mockResolvedValueOnce({ id: "link-1" })
    .mockRejectedValueOnce(
      new Error(
        "Dieser Vorgang ist dem Gesetz bereits mit diesem Beziehungstyp zugeordnet.",
      ),
    );
  renderDialog();
  fireEvent.click(
    screen.getByRole("checkbox", { name: /Schulgesetz Baden-Württemberg/ }),
  );
  fireEvent.click(
    screen.getByRole("checkbox", { name: /Landesplanungsgesetz/ }),
  );
  fireEvent.change(screen.getByLabelText("Art des Gesetzesbezugs"), {
    target: { value: "antrag" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Zuordnen (2)" }));

  await waitFor(() => expect(state.onAssigned).toHaveBeenCalled());
  expect(state.onAssigned).toHaveBeenCalledWith({
    created: 1,
    failed: [
      {
        law: "LPlG",
        message:
          "Dieser Vorgang ist dem Gesetz mit dieser fachlichen Einordnung bereits zugeordnet.",
      },
    ],
  });
});

it("zeigt bei vollständigem Fehlschlag eine Erklärung im Dialog", async () => {
  state.assign.mockRejectedValue(
    new Error("Keine Schreibberechtigung für Gesetzeszuordnungen."),
  );
  renderDialog();
  fireEvent.click(
    screen.getByRole("checkbox", { name: /Schulgesetz Baden-Württemberg/ }),
  );
  fireEvent.change(screen.getByLabelText("Art des Gesetzesbezugs"), {
    target: { value: "gesetzentwurf" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Zuordnen (1)" }));

  await waitFor(() =>
    expect(screen.getByRole("alert")).toHaveTextContent("keine Berechtigung"),
  );
  expect(state.onAssigned).not.toHaveBeenCalled();
});
