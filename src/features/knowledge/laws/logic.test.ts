import { describe, expect, it } from "vitest";
import {
  clampLawPageSize,
  isKnowledgeCalendarDate,
  knowledgeLawLinkPayload,
  lawKnowledgeAssignPayload,
  LAW_JURISDICTIONS,
  lawDetailPath,
  lawDraftPayload,
  lawJurisdictionLabel,
  lawProvisionLabel,
  MAX_LAW_ASSIGNMENTS,
  MAX_LAW_PAGE_SIZE,
  MAX_LAW_SEARCH_LENGTH,
  nextLawOffset,
  normalizeLawArchiveFilter,
  normalizeLawKnowledgeStatus,
  normalizeLawProvisionMode,
  normalizeLawQuestionIds,
  normalizeLawSearch,
  validateKnowledgeLawLinkDraft,
  validateLawDraft,
} from "./logic";

describe("law data layer rules", () => {
  it("normalizes search input without letting filter syntax through", () => {
    expect(normalizeLawSearch("  Bau, (Ordnung) 100%_x*  ")).toBe(
      "Bau Ordnung 100%_x",
    );
    expect(normalizeLawSearch("Gesetz\nüber\u0000Bau")).toBe(
      "Gesetz über Bau",
    );
    expect(normalizeLawSearch("x".repeat(MAX_LAW_SEARCH_LENGTH + 20))).toHaveLength(
      MAX_LAW_SEARCH_LENGTH,
    );
  });

  it("clamps page sizes to a bounded server request", () => {
    expect(clampLawPageSize()).toBe(20);
    expect(clampLawPageSize(0)).toBe(1);
    expect(clampLawPageSize(999)).toBe(MAX_LAW_PAGE_SIZE);
    expect(clampLawPageSize(12.9)).toBe(12);
    expect(clampLawPageSize(Number.NaN)).toBe(20);
  });

  it("falls back to active laws for unknown archive filters", () => {
    expect(normalizeLawArchiveFilter()).toBe("active");
    expect(normalizeLawArchiveFilter("archived")).toBe("archived");
    expect(normalizeLawArchiveFilter("all")).toBe("all");
    expect(normalizeLawArchiveFilter("deleted")).toBe("active");
  });

  it("only exposes a next offset while visible rows remain", () => {
    expect(nextLawOffset(0, 20, 21)).toBe(20);
    expect(nextLawOffset(20, 1, 21)).toBeNull();
    expect(nextLawOffset(0, 20, 20)).toBeNull();
    expect(nextLawOffset(0, 0, 0)).toBeNull();
    expect(nextLawOffset(-5, 2, 10)).toBe(2);
  });

  it("offers the four initial jurisdictions and an existing communal value", () => {
    expect(LAW_JURISDICTIONS.map(option => option.label)).toEqual([
      "Baden-Württemberg",
      "Bund",
      "Europäische Union",
      "Sonstige",
    ]);
    expect(lawJurisdictionLabel("land")).toBe("Baden-Württemberg");
    expect(lawJurisdictionLabel("bund")).toBe("Bund");
    expect(lawJurisdictionLabel("eu")).toBe("Europäische Union");
    expect(lawJurisdictionLabel("sonstige")).toBe("Sonstige");
    expect(lawJurisdictionLabel("kommune")).toBe("Kommunal");
  });

  it("validates required fields, URL and jurisdiction before the RPC", () => {
    const valid = {
      title: "  Bauordnung  ",
      shortTitle: "  BauO  ",
      jurisdiction: "land",
      officialUrl: "  https://example.test/bauo  ",
      description: "  Regelt Bauvorhaben.  ",
    };
    expect(validateLawDraft(valid)).toEqual({});
    expect(lawDraftPayload(valid)).toEqual({
      p_title: "Bauordnung",
      p_short_title: "BauO",
      p_jurisdiction: "land",
      p_official_url: "https://example.test/bauo",
      p_description: "Regelt Bauvorhaben.",
    });

    const empty = validateLawDraft({ ...valid, title: "   ", shortTitle: " " });
    expect(empty.title).toMatch(/vollständigen Gesetzestitel/);
    expect(empty.shortTitle).toMatch(/Abkürzung/);
    expect(
      validateLawDraft({ ...valid, jurisdiction: "planet" }).jurisdiction,
    ).toMatch(/Geltungsbereich/);
    expect(
      validateLawDraft({ ...valid, officialUrl: "javascript:alert(1)" })
        .officialUrl,
    ).toMatch(/http:\/\/ oder https:\/\//);
    expect(
      validateLawDraft({ ...valid, title: "Titel\nmit Zeilenumbruch" }).title,
    ).toMatch(/Steuerzeichen/);
  });

  it("validates law links without inventing a legal-as-of date", () => {
    const draft = {
      lawId: " law-1 ",
      provisionReference: "  § 23 Abs. 2  ",
      legalAsOf: "",
    };
    expect(validateKnowledgeLawLinkDraft(draft)).toEqual({});
    expect(knowledgeLawLinkPayload(draft)).toEqual({
      p_law: "law-1",
      p_provision_reference: "§ 23 Abs. 2",
    });
    expect(isKnowledgeCalendarDate("2026-01-01")).toBe(true);
    expect(isKnowledgeCalendarDate("2026-02-30")).toBe(false);
    expect(
      validateKnowledgeLawLinkDraft({ ...draft, lawId: " " }).lawId,
    ).toMatch(/Gesetz auswählen/);
    expect(
      validateKnowledgeLawLinkDraft({ ...draft, legalAsOf: "2026-02-30" })
        .legalAsOf,
    ).toMatch(/gültiges Datum/);
  });

  it("deduplicates and bounds the existing-knowledge assignment payload", () => {
    expect(
      normalizeLawQuestionIds([
        " question-1 ",
        "question-2",
        "question-1",
        "",
      ]),
    ).toEqual(["question-1", "question-2"]);
    expect(
      normalizeLawQuestionIds(
        Array.from({ length: MAX_LAW_ASSIGNMENTS + 5 }, (_, index) =>
          `question-${index}`,
        ),
      ),
    ).toHaveLength(MAX_LAW_ASSIGNMENTS);
    expect(
      lawKnowledgeAssignPayload(
        " law-1 ",
        [" question-2 ", "question-1", "question-2"],
        "  § 23 Abs. 2  ",
        "",
      ),
    ).toEqual({
      p_law: "law-1",
      p_question_ids: ["question-2", "question-1"],
      p_provision_reference: "§ 23 Abs. 2",
    });
    expect(
      lawKnowledgeAssignPayload("law-1", ["question-1"], "", "2026-01-01"),
    ).toEqual({
      p_law: "law-1",
      p_question_ids: ["question-1"],
      p_legal_as_of: "2026-01-01",
    });
  });

  it("links directly to the detail page for a law file", () => {
    expect(lawDetailPath("law-1")).toBe("/wissen/gesetze/law-1");
  });

  it("normalizes detail filters and labels a missing paragraph explicitly", () => {
    expect(normalizeLawProvisionMode("none")).toBe("none");
    expect(normalizeLawProvisionMode("exact")).toBe("exact");
    expect(normalizeLawProvisionMode("unknown")).toBe("all");
    expect(normalizeLawKnowledgeStatus("needs_review")).toBe("needs_review");
    expect(normalizeLawKnowledgeStatus("deleted")).toBe("");
    expect(lawProvisionLabel("  ")).toBe(
      "Allgemeiner Gesetzesbezug ohne Paragraph",
    );
    expect(lawProvisionLabel("§ 23 Abs. 2")).toBe("§ 23 Abs. 2");
  });
});
