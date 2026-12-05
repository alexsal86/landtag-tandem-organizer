import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => ({ softDeleted: false, officeData: 1 }));

vi.mock("../hooks", () => {
  const buildAct = () => ({
    id: "act-1",
    canonical_key: "test.gesetz",
    title: "Testgesetz",
    short_title: "TestG",
    official_abbreviation: null,
    gliederungsnummer: null,
    official_reference: null,
    jurisdiction: "land",
    act_type: "gesetz",
    language: "de",
    source_url: null,
    description: "",
    external_identifiers: [],
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    archived_at: fixture.softDeleted ? "2026-02-01T00:00:00Z" : null,
    archived_by: fixture.softDeleted ? "owner-1" : null,
    archive_reason: fixture.softDeleted ? "Testausblendung" : null,
    deleted_at: fixture.softDeleted ? "2026-02-01T00:00:00Z" : null,
    deleted_by: fixture.softDeleted ? "owner-1" : null,
    delete_reason: fixture.softDeleted ? "Testausblendung" : null,
    ever_published: false,
    revision: 1,
    versions: [],
  });
  const buildUsage = () => ({
    links: 0,
    tenants: 0,
    questions: 0,
    comments: 0,
    proceedings: 0,
    provision_notes: 1,
    faction_notes: 0,
    text_highlights: fixture.officeData,
    private_notes: fixture.officeData,
    task_links: fixture.officeData,
    watchlist: fixture.officeData,
  });
  const mutation = () => ({
    mutateAsync: vi.fn(),
    isPending: false,
    error: null,
    reset: vi.fn(),
  });

  return {
    useAdminAct: () => ({
      data: buildAct(),
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    }),
    useAdminActUsage: () => ({
      data: buildUsage(),
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    }),
    useArchiveAdminAct: mutation,
    useRestoreAdminAct: mutation,
    usePurgeAdminAct: mutation,
    useSoftDeleteAdminAct: mutation,
    useRestoreSoftDeletedAdminAct: mutation,
    useUpdateAdminAct: mutation,
  };
});

import { ActDetail } from "../components/ActDetail";

describe("ActDetail purge warning", () => {
  beforeEach(() => {
    fixture.softDeleted = false;
    fixture.officeData = 1;
  });

  it("nennt nur vorhandene Notizen und verlangt die Bestätigung", () => {
    render(
      <ActDetail
        actId="act-1"
        onBack={vi.fn()}
        onPreview={vi.fn()}
        onImport={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Endgültig löschen" }));

    expect(
      screen.getByText(
        "1 private Norm-Notiz wird mit der Akte endgültig gelöscht.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/0 Fraktionsvermerke/),
    ).not.toBeInTheDocument();
    expect(
      screen.getByLabelText(/Ich habe die Warnung gelesen/),
    ).toBeInTheDocument();
    const purgeButton = screen.getByRole("button", { name: "Endgültig löschen" });
    expect(purgeButton).toBeDisabled();
    expect(
      screen.getByText(/Textmarkierungen, privaten Notizen, Aufgabenbezüge und Beobachtungen/),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText(/Ich habe die Warnung gelesen/));
    expect(purgeButton).toBeEnabled();
  });

  it("zeigt den Soft Delete und blendet die Akte wieder ein", () => {
    fixture.softDeleted = true;
    render(
      <ActDetail
        actId="act-1"
        onBack={vi.fn()}
        onPreview={vi.fn()}
        onImport={vi.fn()}
      />,
    );

    expect(screen.getByText(/Soft Delete am/)).toBeInTheDocument();
    expect(
      screen.getByText(/ohne dauerhafte\s+Archivierung aus Katalog und Suche ausgeblendet/),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Wieder einblenden" })).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Wiederherstellen" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Nur ausblenden" }),
    ).not.toBeInTheDocument();
  });
});
