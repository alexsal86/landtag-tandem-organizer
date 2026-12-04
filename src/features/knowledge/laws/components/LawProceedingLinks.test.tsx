import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";
import type { ComponentProps } from "react";
import type { LawProceedingTargetLink } from "../proceedings";
import { LawProceedingLinks } from "./LawProceedingLinks";

const link: LawProceedingTargetLink = {
  id: "link-1",
  legal_act_id: "law-1",
  legislature: 18,
  vorgangs_id: "V-1",
  relation_type: "gesetzentwurf",
  provision_reference: "Art. 1",
  note: "Nur intern",
  revision: 1,
  legal_act: {
    id: "law-1",
    title: "Schulgesetz Baden-Württemberg",
    short_title: "SchulG BW",
    archived_at: null,
  },
};

function renderLinks(
  overrides: Partial<ComponentProps<typeof LawProceedingLinks>> = {},
) {
  const onAssign = vi.fn();
  const onEdit = vi.fn();
  const onRemove = vi.fn();
  const onRetry = vi.fn();
  render(
    <MemoryRouter>
      <LawProceedingLinks
        proceedingTitle="Gesetzentwurf Schulgesetz"
        proceedingDrucksache="18/1"
        links={[link]}
        isPending={false}
        isError={false}
        canWrite
        onAssign={onAssign}
        onEdit={onEdit}
        onRemove={onRemove}
        onRetry={onRetry}
        {...overrides}
      />
    </MemoryRouter>,
  );
  return { onAssign, onEdit, onRemove, onRetry };
}

it("zeigt Gesetz, Einordnung, Norm und interne Anmerkung kompakt", () => {
  renderLinks();

  const row = within(
    screen.getByRole("region", {
      name: "Gesetzesbezüge zu Gesetzentwurf Schulgesetz",
    }),
  );
  expect(row.getByText("SchulG BW")).toBeInTheDocument();
  expect(row.getByText("Gesetzentwurf")).toBeInTheDocument();
  expect(row.getByText("Art. 1")).toBeInTheDocument();
  expect(row.getByText("Nur intern")).toBeInTheDocument();

  const target = row.getByRole("link", { name: /SchulG BW/ });
  expect(target).toHaveAttribute(
    "title",
    "SchulG BW in der Gesetzesakte öffnen",
  );
  expect(target).toHaveAttribute(
    "href",
    "/wissen/gesetze/law-1?reiter=vorgaenge&wahlperiode=18&beziehung=gesetzentwurf#vorgang-link-1",
  );
});

it("markiert archivierte Gesetze und erlaubt den Sprung in die Akte", () => {
  renderLinks({
    links: [{ ...link, legal_act: { ...link.legal_act, archived_at: "2026-01-01" } }],
  });
  expect(screen.getByText("archiviert")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: /SchulG BW/ })).toBeInTheDocument();
});

it("öffnet die Zuordnung mit Schreibrecht", () => {
  const { onAssign } = renderLinks();
  fireEvent.click(
    screen.getByRole("button", {
      name: "Gesetz zuordnen: Gesetzentwurf Schulgesetz",
    }),
  );
  expect(onAssign).toHaveBeenCalled();
});

it("öffnet Bearbeiten und Entfernen für einen Gesetzesbezug", () => {
  const { onEdit, onRemove } = renderLinks();
  const edit = screen.getByRole("button", {
    name: "Gesetzesbezug SchulG BW (Gesetzentwurf, 18/1) bearbeiten",
  });
  fireEvent.click(edit);
  expect(onEdit).toHaveBeenCalledWith(
    expect.objectContaining({
      id: "link-1",
      revision: 1,
      proceeding: { titel: "Gesetzentwurf Schulgesetz", drucksache: "18/1" },
    }),
    edit,
  );

  const remove = screen.getByRole("button", {
    name: "Gesetzesbezug SchulG BW (Gesetzentwurf, 18/1) entfernen",
  });
  fireEvent.click(remove);
  expect(onRemove).toHaveBeenCalledWith(
    expect.objectContaining({ id: "link-1", revision: 1 }),
    remove,
  );
});

it("blendet Zuordnung, Bearbeiten und Entfernen ohne Schreibrecht aus", () => {
  renderLinks({ canWrite: false });
  expect(
    screen.queryByRole("button", { name: /Gesetz zuordnen:/ }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: /bearbeiten$/ }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: /entfernen$/ }),
  ).not.toBeInTheDocument();
});

it("zeigt den Ladezustand", () => {
  renderLinks({ links: [], isPending: true });
  expect(
    screen.getByText("Gesetzesbezüge werden geladen …"),
  ).toBeInTheDocument();
});

it("zeigt den Leerzustand", () => {
  renderLinks({ links: [] });
  expect(screen.getByText("Noch kein Gesetzesbezug.")).toBeInTheDocument();
});

it("bietet im Fehlerfall ein erneutes Laden an", () => {
  const { onRetry } = renderLinks({ isError: true });
  fireEvent.click(screen.getByRole("button", { name: "Erneut laden" }));
  expect(onRetry).toHaveBeenCalled();
});
