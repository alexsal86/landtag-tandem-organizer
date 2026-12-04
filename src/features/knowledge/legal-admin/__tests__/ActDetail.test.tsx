import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("../hooks", () => {
  const act = {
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
    archived_at: null,
    archived_by: null,
    archive_reason: null,
    ever_published: false,
    revision: 1,
    versions: [],
  };
  const usage = {
    links: 0,
    tenants: 0,
    questions: 0,
    comments: 0,
    proceedings: 0,
    provision_notes: 1,
    faction_notes: 0,
  };
  const mutation = () => ({
    mutateAsync: vi.fn(),
    isPending: false,
    error: null,
    reset: vi.fn(),
  });

  return {
    useAdminAct: () => ({
      data: act,
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    }),
    useAdminActUsage: () => ({
      data: usage,
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    }),
    useArchiveAdminAct: mutation,
    useRestoreAdminAct: mutation,
    usePurgeAdminAct: mutation,
    useUpdateAdminAct: mutation,
  };
});

import { ActDetail } from "../components/ActDetail";

describe("ActDetail purge warning", () => {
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
  });
});
