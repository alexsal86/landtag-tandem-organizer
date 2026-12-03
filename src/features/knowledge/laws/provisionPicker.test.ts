import { describe, expect, it } from "vitest";
import {
  groupLawProvisionKnowledge,
  lawProvisionPickerIndent,
  lawProvisionPickerOptionExists,
  lawProvisionPickerOptions,
  lawProvisionPickerSelectionLabel,
  lawProvisionPickerSelectionStillValid,
  lawProvisionPickerSuggestion,
  lawProvisionPickerVersion,
  lawProvisionKnowledgeRelationLabel,
} from "./provisionPicker";
import { buildLawTextTree } from "./reader";
import type {
  LegalActVersionSummary,
  LegalProvisionVersion,
} from "./types";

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
    text_format: "plain",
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

const tree = buildLawTextTree([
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
]);

const versions = [
  {
    id: "version-2",
    version_label: "Lesefassung 2026",
    valid_from: "2026-01-01",
    valid_to: null,
    status: "in_force",
  },
  {
    id: "version-1",
    version_label: "Lesefassung 2025",
    valid_from: "2025-01-01",
    valid_to: "2026-01-01",
    status: "repealed",
  },
] as LegalActVersionSummary[];

describe("hierarchische Normauswahl", () => {
  it("erhält Reihenfolge und Tiefe des Normbaums", () => {
    const options = lawProvisionPickerOptions(tree);
    expect(options.map((option) => option.provisionId)).toEqual([
      "prov-1",
      "prov-2",
    ]);
    expect(options.map((option) => option.depth)).toEqual([0, 1]);
    expect(options[0].label).toBe("§ 1 – Anwendungsbereich");
    expect(lawProvisionPickerIndent(2)).toBe("— — ");
    expect(lawProvisionPickerOptionExists(options, "prov-2")).toBe(true);
    expect(lawProvisionPickerOptionExists(options, "prov-3")).toBe(false);
  });

  it("schlägt einen eindeutigen Freitexttreffer nur zur Bestätigung vor", () => {
    const options = lawProvisionPickerOptions(tree);
    expect(lawProvisionPickerSuggestion(options, " § 1 ")?.provisionId).toBe(
      "prov-1",
    );
    expect(lawProvisionPickerSuggestion(options, "§ 2")).toBeNull();
    const ambiguous = lawProvisionPickerOptions(
      buildLawTextTree([
        provision({}),
        provision({
          id: "pv-2",
          provision_id: "prov-2",
          label: "§ 1",
          canonical_key: "de-bw/test/paragraph-1b",
        }),
      ]),
    );
    expect(lawProvisionPickerSuggestion(ambiguous, "§ 1")).toBeNull();
    expect(lawProvisionPickerSuggestion(options, "")).toBeNull();
  });

  it("wählt nur eine ausdrücklich gewählte Fassung oder die erste", () => {
    expect(lawProvisionPickerVersion(versions, "version-1")?.id).toBe(
      "version-1",
    );
    expect(lawProvisionPickerVersion(versions, "unbekannt")?.id).toBe(
      "version-2",
    );
    expect(lawProvisionPickerVersion([], "version-1")).toBeNull();
  });

  it("verwirft einen Fassungsbezug, wenn die Norm dort nicht vorkommt", () => {
    expect(lawProvisionPickerSelectionStillValid(tree, "prov-2")).toBe(true);
    expect(lawProvisionPickerSelectionStillValid(tree, "prov-3")).toBe(false);
    expect(lawProvisionPickerSelectionStillValid(tree, "")).toBe(true);
  });

  it("beschriftet Auswahl und Wissensgruppen ohne automatische Identität", () => {
    const options = lawProvisionPickerOptions(tree);
    expect(
      lawProvisionPickerSelectionLabel(options, "prov-1", "Lesefassung 2025"),
    ).toBe("§ 1 – Anwendungsbereich · Lesefassung 2025");
    expect(lawProvisionPickerSelectionLabel(options, "", "")).toBe(
      "Keine Norm ausgewählt",
    );
    expect(
      lawProvisionKnowledgeRelationLabel("selected_version"),
    ).toContain("ausgewählten");
    expect(lawProvisionKnowledgeRelationLabel("other_version")).toContain(
      "anderen",
    );
    expect(lawProvisionKnowledgeRelationLabel("no_version")).toContain(
      "Fassungsbezug",
    );
  });

  it("gruppiert nur vorhandene Wissensbeiträge in fester Reihenfolge", () => {
    const groups = groupLawProvisionKnowledge([
      { relation: "no_version" as const, id: "c" },
      { relation: "selected_version" as const, id: "a" },
      { relation: "other_version" as const, id: "b" },
      { relation: "selected_version" as const, id: "d" },
    ]);
    expect(groups.map((group) => group.relation)).toEqual([
      "selected_version",
      "other_version",
      "no_version",
    ]);
    expect(groups[0].items.map((item) => item.id)).toEqual(["a", "d"]);
    expect(groupLawProvisionKnowledge([])).toEqual([]);
  });
});
