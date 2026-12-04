import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { compareLawTextDocuments } from "../compare";
import type {
  LegalAct,
  LegalActVersion,
  LegalActVersionDocument,
  LegalProvisionVersion,
} from "../types";
import { LawTextComparison } from "./LawTextComparison";

const act = {
  id: "act-1",
  title: "Synthetisches Schulgesetz",
  short_title: "SynthSchG",
  official_abbreviation: "SynthSchG",
  jurisdiction: "land",
  official_reference: "GBl. 2026, S. 1",
  source_url: "https://example.test/act",
  description: "",
} as LegalAct;

const oldVersion = {
  id: "version-old",
  act_id: "act-1",
  version_kind: "consolidated",
  version_label: "Lesefassung 2025",
  status: "in_force",
  completeness: "complete",
  valid_from: "2025-01-01",
  valid_to: "2026-01-01",
  promulgated_on: "2024-12-15",
  official_reference: "GBl. 2024, S. 10",
  source_url: "https://example.test/old",
  verification_status: "verified",
  verified_at: "2025-01-02T10:00:00Z",
  is_published: true,
} as LegalActVersion;

const newVersion = {
  ...oldVersion,
  id: "version-new",
  version_label: "Lesefassung 2026",
  valid_from: "2026-01-01",
  valid_to: null,
  promulgated_on: "2025-12-15",
} as LegalActVersion;

function provision(
  overrides: Partial<LegalProvisionVersion> = {},
): LegalProvisionVersion {
  return {
    id: "pv-1",
    act_id: "act-1",
    act_version_id: "version-old",
    provision_id: "prov-1",
    parent_provision_id: null,
    label: "§ 1",
    heading: "Anwendungsbereich",
    text_content: "Das Schulrecht gilt für alle Schulen.",
    text_format: "plain",
    paragraphs: [{ label: "(1)", text: "Erster Absatz." }],
    sort_order: 0,
    status: "in_force",
    change_type: "original",
    completeness: "complete",
    valid_from: "2025-01-01",
    valid_to: "2026-01-01",
    canonical_key: "de-bw/synth/paragraph-1",
    provision_type: "paragraph",
    ...overrides,
  } as LegalProvisionVersion;
}

function document(
  version: LegalActVersion,
  provisions: LegalProvisionVersion[],
  isComplete = true,
): LegalActVersionDocument {
  return {
    act,
    version,
    is_complete: isComplete,
    completeness_notice: null,
    provisions,
  };
}

function renderComparison(
  comparison = compareLawTextDocuments(
    document(oldVersion, [provision()]),
    document(newVersion, [
      provision({
        act_version_id: "version-new",
        text_content: "Das Schulrecht gilt für alle allgemeinbildenden Schulen.",
        valid_from: "2026-01-01",
        valid_to: null,
      }),
    ]),
  ),
  selectedProvisionId: string | null = null,
) {
  const onSelectProvision = vi.fn();
  const view = render(
    <LawTextComparison
      comparison={comparison}
      selectedProvisionId={selectedProvisionId}
      onSelectProvision={onSelectProvision}
    />,
  );
  return { onSelectProvision, container: view.container };
}

it("shows the change overview, summary and highlighted side-by-side text", () => {
  renderComparison();

  expect(
    screen.getByRole("heading", { name: /Lesefassung 2025.*Lesefassung 2026/ }),
  ).toBeInTheDocument();
  expect(screen.getAllByText("Inhaltlich geändert").length).toBeGreaterThan(0);
  expect(screen.getByText("Paragraph")).toBeInTheDocument();
  expect(screen.getByText("allgemeinbildenden")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /§ 1/ })).toBeInTheDocument();
});

it("selects a norm from the overview and reports it to the reader", () => {
  const { onSelectProvision } = renderComparison();

  fireEvent.click(screen.getByRole("button", { name: /§ 1/ }));

  expect(onSelectProvision).toHaveBeenCalledWith("prov-1");
});

it("labels formatting-only changes without inventing text changes", () => {
  const comparison = compareLawTextDocuments(
    document(oldVersion, [provision()]),
    document(newVersion, [
      provision({
        act_version_id: "version-new",
        text_content: "Das Schulrecht gilt\u00a0für alle Schulen.",
        valid_from: "2026-01-01",
        valid_to: null,
      }),
    ]),
  );
  const { container } = renderComparison(comparison);

  expect(screen.getAllByText("Nur Formatierung").length).toBeGreaterThan(1);
  expect(container.querySelector("mark")).toBeNull();
});

it("shows an explicit data warning instead of claiming a missing norm was inserted", () => {
  const comparison = compareLawTextDocuments(
    document(oldVersion, [provision()], false),
    document(newVersion, [
      provision({ act_version_id: "version-new", valid_from: "2026-01-01" }),
      provision({
        id: "pv-2",
        act_version_id: "version-new",
        provision_id: "prov-2",
        label: "§ 2",
        heading: "Neue Pflicht",
        canonical_key: "de-bw/synth/paragraph-2",
        valid_from: "2026-01-01",
      }),
    ]),
  );
  renderComparison(comparison);

  expect(screen.getByText(/Mindestens eine Fassung ist unvollständig/)).toBeInTheDocument();
  expect(screen.getAllByText("Datenlage unklar").length).toBeGreaterThan(1);
  expect(screen.getAllByText("Neu eingefügt")).toHaveLength(1);
});
