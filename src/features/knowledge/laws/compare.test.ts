import { describe, expect, it } from "vitest";
import type {
  LegalAct,
  LegalActVersion,
  LegalActVersionDocument,
  LegalProvisionVersion,
} from "./types";
import {
  compareLawTextDocuments,
  diffLawText,
  lawTextProvisionBody,
  normalizeLawTextForComparison,
  orderLawTextDocuments,
} from "./compare";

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

function version(
  overrides: Partial<LegalActVersion> = {},
): LegalActVersion {
  return {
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
    ...overrides,
  } as LegalActVersion;
}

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
    text_content: "Diese Vorschrift gilt für das ganze Land.",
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
  overrides: Partial<LegalActVersionDocument> = {},
): LegalActVersionDocument {
  return {
    act,
    version: version(),
    is_complete: true,
    completeness_notice: null,
    provisions: [provision()],
    ...overrides,
  };
}

describe("historical law text comparison", () => {
  it("matches only confirmed provision identity and never renumbers by label", () => {
    const before = document();
    const after = document({
      version: version({
        id: "version-new",
        version_label: "Lesefassung 2026",
        valid_from: "2026-01-01",
        valid_to: null,
        promulgated_on: "2025-12-15",
      }),
      provisions: [
        provision({
          id: "pv-2",
          provision_id: "prov-new",
          label: "§ 2",
          heading: "Neue Pflicht",
          text_content: "Neu eingefügt.",
        }),
      ],
    });

    const comparison = compareLawTextDocuments(before, after);
    expect(comparison.comparable).toBe(true);
    expect(comparison.summary.renumbered).toBe(0);
    expect(comparison.summary.inserted).toBe(1);
    expect(comparison.summary.removed).toBe(1);
    expect(comparison.changedEntries.map((entry) => entry.kind)).toEqual([
      "inserted",
      "removed",
    ]);
  });

  it("marks a label change as renumbered only for the same provision id", () => {
    const before = document();
    const after = document({
      version: version({
        id: "version-new",
        version_label: "Lesefassung 2026",
        valid_from: "2026-01-01",
        valid_to: null,
      }),
      provisions: [
        provision({
          id: "pv-new",
          label: "§ 2",
          canonical_key: "de-bw/synth/paragraph-2",
          text_content: "Diese Vorschrift gilt für das ganze Land.",
        }),
      ],
    });

    const comparison = compareLawTextDocuments(before, after);
    expect(comparison.changedEntries).toHaveLength(1);
    expect(comparison.changedEntries[0].kind).toBe("renumbered");
    expect(comparison.changedEntries[0].labelChanged).toBe(true);
    expect(comparison.changedEntries[0].contentChanged).toBe(false);
    expect(comparison.changedEntries[0].kinds).toContain("renumbered");
    expect(comparison.summary.renumbered).toBe(1);
  });

  it("keeps renumbering and a simultaneous text change as separate signals", () => {
    const before = document();
    const after = document({
      version: version({
        id: "version-new",
        valid_from: "2026-01-01",
        valid_to: null,
      }),
      provisions: [
        provision({
          id: "pv-new",
          label: "§ 1a",
          text_content: "Diese Vorschrift gilt für das ganze Land und alle Schulen.",
        }),
      ],
    });

    const entry = compareLawTextDocuments(before, after).changedEntries[0];
    expect(entry.kind).toBe("renumbered");
    expect(entry.kinds).toContain("changed");
    expect(entry.contentChanged).toBe(true);
    expect(entry.previousLabel).toBe("§ 1");
    expect(entry.nextLabel).toBe("§ 1a");
  });

  it("distinguishes formatting-only Unicode and whitespace changes", () => {
    const before = document({
      provisions: [
        provision({
          text_content:
            "Diese Vorschrift gilt für das ganze Land. Es bleibt bei é.",
        }),
      ],
    });
    const after = document({
      version: version({
        id: "version-new",
        valid_from: "2026-01-01",
        valid_to: null,
      }),
      provisions: [
        provision({
          text_content:
            "Diese Vorschrift gilt für das ganze Land.\u00a0 Es bleibt bei e\u0301.",
        }),
      ],
    });

    const comparison = compareLawTextDocuments(before, after);
    expect(comparison.changedEntries[0].kind).toBe("formatting");
    expect(comparison.changedEntries[0].contentChanged).toBe(false);
    expect(comparison.changedEntries[0].formattingOnly).toBe(true);
    expect(comparison.summary.formatting).toBe(1);
    expect(comparison.summary.changed).toBe(0);
  });

  it("detects added, removed and changed passages including paragraph numbers", () => {
    const before = document();
    const after = document({
      provisions: [
        provision({
          text_content: "Diese Vorschrift gilt für das ganze Land.",
          paragraphs: [{ label: "(2)", text: "Erster Absatz mit Schulrecht." }],
        }),
      ],
    });
    const entry = compareLawTextDocuments(before, after).changedEntries[0];

    expect(entry.kind).toBe("changed");
    expect(entry.previousParts.some((part) => part.type === "removed")).toBe(
      true,
    );
    expect(entry.nextParts.some((part) => part.type === "added")).toBe(true);
    expect(entry.previousParts.map((part) => part.text).join("")).toContain(
      "(1)",
    );
    expect(entry.nextParts.map((part) => part.text).join("")).toContain("(2)");
    expect(
      entry.nextParts
        .filter((part) => part.type === "added")
        .map((part) => part.text)
        .join(""),
    ).toContain("Schulrecht");
  });

  it("uses word-level Unicode diff and preserves paragraph signs", () => {
    const diff = diffLawText(
      "§ 1 Abs. 2 – „Änderung“",
      "§ 1 Abs. 2 – „Neue Änderung“",
    );
    expect(
      diff.next
        .filter((part) => part.type === "added")
        .map((part) => part.text)
        .join(""),
    ).toContain("Neue");
    expect(
      diff.previous
        .filter((part) => part.type === "removed")
        .map((part) => part.text)
        .join(""),
    ).toBe("");
    expect(normalizeLawTextForComparison("A\u00a0B\u00a0C")).toBe("A B C");
    expect(lawTextProvisionBody(provision())).toContain("(1) Erster Absatz.");
  });

  it("classifies a norm that remains in the new version as repealed", () => {
    const before = document();
    const after = document({
      provisions: [
        provision({
          status: "repealed",
          change_type: "repealed",
          valid_to: "2026-01-01",
          text_content: "",
          paragraphs: [],
        }),
      ],
    });
    const comparison = compareLawTextDocuments(before, after);
    expect(comparison.changedEntries[0].kind).toBe("repealed");
    expect(comparison.summary.repealed).toBe(1);
    expect(comparison.summary.removed).toBe(0);
  });

  it("does not claim insertions or removals from an incomplete historical side", () => {
    const incompleteBefore = document({ is_complete: false });
    const after = document({
      version: version({
        id: "version-new",
        valid_from: "2026-01-01",
        valid_to: null,
      }),
      provisions: [
        provision({ id: "pv-1", provision_id: "prov-1" }),
        provision({ id: "pv-2", provision_id: "prov-2", label: "§ 2" }),
      ],
    });
    const inserted = compareLawTextDocuments(incompleteBefore, after);
    expect(inserted.changedEntries[0].kind).toBe("uncertain");
    expect(inserted.changedEntries[0].warning).toContain("unvollständig");
    expect(inserted.summary.inserted).toBe(0);
    expect(inserted.summary.uncertain).toBe(1);
    expect(inserted.dataWarning).toContain("unvollständig");

    const incompleteAfter = document({ is_complete: false });
    const removed = compareLawTextDocuments(after, incompleteAfter);
    expect(removed.changedEntries[0].kind).toBe("uncertain");
    expect(removed.summary.removed).toBe(0);
  });

  it("orders documents chronologically and leaves the inputs untouched", () => {
    const before = document();
    const after = document({
      version: version({
        id: "version-new",
        version_label: "Lesefassung 2026",
        valid_from: "2026-01-01",
        valid_to: null,
      }),
    });
    const beforeSnapshot = structuredClone(before);
    const afterSnapshot = structuredClone(after);

    expect(
      orderLawTextDocuments(after, before).map((entry) => entry.version.id),
    ).toEqual(["version-old", "version-new"]);
    expect(
      compareLawTextDocuments(after, before).before.version.id,
    ).toBe("version-old");
    expect(before).toEqual(beforeSnapshot);
    expect(after).toEqual(afterSnapshot);
  });
});
