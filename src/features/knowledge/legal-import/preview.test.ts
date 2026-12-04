import { describe, expect, it } from "vitest";
import { analyzeImportPreview, importPreviewPhaseLabel } from "./preview";
import type { LegalActImportDocument } from "./contract";

const document = (overrides: Partial<LegalActImportDocument["version"]> = {}): LegalActImportDocument =>
  ({
    schema_version: "legal-act-import/v1",
    act: {
      canonical_key: "de-test/gesetz",
      jurisdiction: "bund",
      title: "Testgesetz",
      short_title: "TestG",
      official_abbreviation: null,
      official_reference: null,
      external_identifiers: [],
    },
    version: {
      version_kind: "consolidated",
      version_label: "Fassung vom 1. Januar 2026",
      status: "in_force",
      completeness: "complete",
      valid_from: "2026-01-01",
      valid_to: null,
      promulgated_on: null,
      official_reference: null,
      source_key: "manual/upload",
      source_url: "https://example.org/gesetz",
      source_document_id: null,
      verification_status: "unverified",
      content_hash: "a".repeat(64),
      provenance: {},
      ...overrides,
    },
    source: {
      source_key: "manual/upload",
      publisher: "Testverlag",
      source_url: "https://example.org/gesetz",
      retrieved_at: "2026-01-02T10:00:00+00:00",
      usage_basis: "manual",
      provenance: {},
    },
    provisions: [
      {
        canonical_key: "de-test/gesetz/paragraph-1",
        provision_type: "paragraph",
        label: "§ 1",
        text: "Text",
        paragraphs: [],
        children: [
          {
            canonical_key: "de-test/gesetz/paragraph-1/absatz-1",
            provision_type: "paragraph",
            label: "§ 1",
            text: "Absatz",
            paragraphs: [],
            children: [],
            page: null,
            sort_order: 0,
          },
        ],
        page: null,
        sort_order: 0,
      },
    ],
  }) as LegalActImportDocument;

const outline = [
  { label: "§ 1", heading: "Zweck", type: "paragraph", depth: 1, page: null },
  { label: "§ 3", heading: "Geltung", type: "paragraph", depth: 1, page: null },
  { label: "§ 3", heading: "Geltung", type: "paragraph", depth: 1, page: null },
];

describe("Importvorschau", () => {
  it("zählt Normen, Absätze und ausgeschlossene Begleittexte", () => {
    const analysis = analyzeImportPreview({
      document: document(),
      outline,
      annotations: [
        { kind: "toc", text: "Inhalt", page: 1 },
        { kind: "commentary", text: "Anmerkung", page: 2 },
      ],
      identity: { kind: "new", confidence: 0.9, matchedCanonicalKey: null, reasons: [], requiresConfirmation: false },
      status: "ready",
      today: "2026-03-01",
    });
    expect(analysis.structure.provisions).toBe(2);
    expect(analysis.structure.paragraphs).toBe(2);
    expect(analysis.structure.maxDepth).toBe(2);
    expect(analysis.structure.excludedAnnotations).toBe(2);
    expect(analysis.version.phase).toBe("current");
    expect(importPreviewPhaseLabel(analysis.version.phase)).toBe("Geltende Fassung");
  });

  it("meldet Lücken und doppelte Bezeichnungen, ohne etwas zu ergänzen", () => {
    const analysis = analyzeImportPreview({
      document: document(),
      outline,
      annotations: [],
      identity: null,
      status: "ready",
      today: "2026-03-01",
    });
    const codes = analysis.structure.findings.map((finding) => finding.code);
    expect(codes).toContain("numbering_gap");
    expect(codes).toContain("duplicate_labels");
    expect(analysis.deviations.map((entry) => entry.code)).toContain("identity_unchecked");
    expect(analysis.structure.findings.some((finding) => finding.severity === "error")).toBe(false);
  });

  it("erkennt Fassungsdaten und blockiert nur echte Fehler", () => {
    const analysis = analyzeImportPreview({
      document: document({
        valid_from: "2026-05-01",
        valid_to: "2026-04-01",
        promulgated_on: "2026-06-01",
        completeness: "partial",
        version_kind: "official_promulgation",
      }),
      outline: [{ label: "§ 1", heading: null, type: "paragraph", depth: 1, page: null }],
      annotations: [],
      identity: {
        kind: "potential_duplicate",
        confidence: 0.85,
        matchedCanonicalKey: "de-test/gesetz",
        reasons: ["Gemeinsamer Identifikator."],
        requiresConfirmation: true,
      },
      status: "ready",
      today: "2026-03-01",
    });
    const versionCodes = analysis.version.findings.map((finding) => finding.code);
    expect(versionCodes).toContain("invalid_interval");
    expect(versionCodes).toContain("official_reference_missing");
    expect(versionCodes).toContain("version_incomplete");
    expect(analysis.blocking).toBe(true);
    expect(analysis.version.phase).toBe("future");
    expect(analysis.deviations.map((entry) => entry.code)).toContain("potential_duplicate");
  });

  it("kennzeichnet eine Fassung ohne Normen als blockierend", () => {
    const analysis = analyzeImportPreview({
      document: null,
      outline: [],
      annotations: [],
      identity: null,
      status: "ready",
      today: "2026-03-01",
    });
    expect(analysis.structure.findings[0]).toMatchObject({
      code: "no_provisions",
      severity: "error",
    });
    expect(analysis.blocking).toBe(true);
  });
});
