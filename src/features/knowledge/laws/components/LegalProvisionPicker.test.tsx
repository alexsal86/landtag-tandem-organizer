import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import type {
  LegalActVersionDocument,
  LegalActVersionSummary,
  LegalProvisionVersion,
} from "../types";

const state = vi.hoisted(() => ({
  versions: [] as LegalActVersionSummary[],
  document: null as LegalActVersionDocument | null,
}));

vi.mock("../hooks", () => ({
  useLegalActVersions: () => ({
    data: state.versions,
    isPending: false,
    isError: false,
  }),
  useLegalActVersion: () => ({
    data: state.document,
    isPending: false,
    isError: false,
  }),
}));

import { LegalProvisionPicker } from "./LegalProvisionPicker";

const provision = (
  overrides: Partial<LegalProvisionVersion>,
): LegalProvisionVersion =>
  ({
    id: "pv-1",
    act_id: "act-1",
    act_version_id: "version-1",
    provision_id: "prov-1",
    parent_provision_id: null,
    label: "§ 1",
    heading: "Anwendungsbereich",
    text_content: "",
    paragraphs: [],
    sort_order: 0,
    status: "in_force",
    change_type: "original",
    completeness: "complete",
    valid_from: "2026-01-01",
    valid_to: null,
    canonical_key: "de-bw/test/paragraph-1",
    provision_type: "paragraph",
    ...overrides,
  }) as LegalProvisionVersion;

beforeEach(() => {
  state.versions = [
    {
      id: "version-1",
      act_id: "act-1",
      version_kind: "consolidated",
      version_label: "Lesefassung 2026",
      status: "in_force",
      completeness: "complete",
      valid_from: "2026-01-01",
      valid_to: null,
      promulgated_on: "2025-12-15",
      official_reference: null,
      source_url: null,
      source_document_id: null,
      verification_status: "verified",
      verified_at: null,
      is_published: true,
      published_at: null,
      notes: null,
    },
  ];
  state.document = {
    act: {
      id: "act-1",
      title: "Testgesetz",
      short_title: "TestG",
      official_abbreviation: "TestG",
      jurisdiction: "land",
      official_reference: null,
      source_url: null,
    },
    version: {
      id: "version-1",
      act_id: "act-1",
      version_kind: "consolidated",
      version_label: "Lesefassung 2026",
      status: "in_force",
      completeness: "complete",
      valid_from: "2026-01-01",
      valid_to: null,
      promulgated_on: "2025-12-15",
      official_reference: null,
      source_url: null,
      source_document_id: null,
      verification_status: "verified",
      verified_at: null,
      is_published: true,
      published_at: null,
      notes: null,
    },
    is_complete: true,
    completeness_notice: null,
    provisions: [
      provision({}),
      provision({
        id: "pv-2",
        provision_id: "prov-2",
        parent_provision_id: "prov-1",
        label: "§ 1a",
        heading: "Untergliederung",
        canonical_key: "de-bw/test/paragraph-1a",
        sort_order: 1,
      }),
    ],
  } as unknown as LegalActVersionDocument;
});

function PickerHarness({
  onChange,
  reference = "",
}: {
  onChange: (value: unknown) => void;
  reference?: string;
}) {
  const [selection, setSelection] = useState({
    legalProvisionId: "",
    legalProvisionVersionId: "",
  });
  return (
    <LegalProvisionPicker
      legalActId="act-1"
      provisionId={selection.legalProvisionId}
      versionId={selection.legalProvisionVersionId}
      reference={reference}
      idPrefix="test-picker"
      onChange={(next) => {
        setSelection(next);
        onChange(next);
      }}
    />
  );
}

it("zeigt die Normhierarchie und sendet ausschließlich explizit gewählte IDs", () => {
  const onChange = vi.fn();
  render(<PickerHarness onChange={onChange} />);

  const provisionSelect = screen.getByLabelText("Norm (optional)");
  expect(provisionSelect).toHaveDisplayValue(
    "Gesetz insgesamt (ohne Norm)",
  );
  expect(
    screen.getByRole("option", { name: "§ 1 – Anwendungsbereich" }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("option", { name: "— § 1a – Untergliederung" }),
  ).toBeInTheDocument();
  expect(screen.getByLabelText("Konkrete Normfassung (bei Rechtsstand erforderlich)")).toBeDisabled();

  fireEvent.change(provisionSelect, { target: { value: "prov-1" } });
  expect(onChange).toHaveBeenCalledWith({
    legalProvisionId: "prov-1",
    legalProvisionVersionId: "",
  });

  fireEvent.change(
    screen.getByLabelText("Konkrete Normfassung (bei Rechtsstand erforderlich)"),
    { target: { value: "version-1" } },
  );
  expect(onChange).toHaveBeenLastCalledWith({
    legalProvisionId: "prov-1",
    legalProvisionVersionId: "version-1",
  });
});

it("übernimmt einen Freitexttreffer erst nach ausdrücklicher Bestätigung", () => {
  const onChange = vi.fn();
  render(<PickerHarness onChange={onChange} reference="§ 1a" />);

  expect(
    screen.getByRole("button", { name: "Norm bestätigen" }),
  ).toBeInTheDocument();
  expect(onChange).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Norm bestätigen" }));
  expect(onChange).toHaveBeenCalledWith({
    legalProvisionId: "prov-2",
    legalProvisionVersionId: "",
  });
});

it("bietet ohne verknüpften Rechtsakt nur den Freitextweg an", () => {
  render(
    <LegalProvisionPicker
      legalActId={null}
      provisionId=""
      versionId=""
      idPrefix="test-picker"
      onChange={vi.fn()}
    />,
  );

  expect(
    screen.getByText(/keine öffentliche Rechtsvorschrift verknüpft/),
  ).toBeInTheDocument();
  expect(screen.queryByLabelText("Norm (optional)")).not.toBeInTheDocument();
});
