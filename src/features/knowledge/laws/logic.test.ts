import { describe, expect, it } from "vitest";
import {
  LAW_KNOWLEDGE_ASSIGN_CAP,
  LAW_LIST_PAGE_CAP,
  LAW_QUESTION_LINK_CAP,
} from "./limits";
import {
  clampLawPageSize,
  isKnowledgeCalendarDate,
  knowledgeLawLinkActions,
  knowledgeLawLinkLabel,
  knowledgeLawLinkPayload,
  knowledgeLawLinkRemoveArgs,
  knowledgeLawLinkRemoveLabel,
  lawKnowledgeAssignPayload,
  lawDetailPath,
  lawJurisdictionLabel,
  lawProvisionLabel,
  MAX_LAW_ASSIGNMENTS,
  MAX_LAW_PAGE_SIZE,
  MAX_QUESTION_LAW_LINKS,
  MAX_LAW_SEARCH_LENGTH,
  normalizeLawKnowledgeStatus,
  normalizeLawProvisionMode,
  normalizeLawQuestionIds,
  normalizeLawSearch,
  validateKnowledgeLawLinkDraft,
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

  it("keeps the page-size cap and the disclosed limits in sync", () => {
    expect(MAX_LAW_PAGE_SIZE).toBe(LAW_LIST_PAGE_CAP);
    expect(MAX_QUESTION_LAW_LINKS).toBe(LAW_QUESTION_LINK_CAP);
    expect(MAX_LAW_ASSIGNMENTS).toBe(LAW_KNOWLEDGE_ASSIGN_CAP);
  });

  it("labels all stored jurisdictions, including legacy communal values", () => {
    expect(lawJurisdictionLabel("land")).toBe("Baden-Württemberg");
    expect(lawJurisdictionLabel("bund")).toBe("Bund");
    expect(lawJurisdictionLabel("eu")).toBe("Europäische Union");
    expect(lawJurisdictionLabel("sonstige")).toBe("Sonstige");
    expect(lawJurisdictionLabel("kommune")).toBe("Kommunal");
    expect(lawJurisdictionLabel("unbekannt")).toBe("unbekannt");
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
    expect(
      validateKnowledgeLawLinkDraft({
        ...draft,
        legalAsOf: "2026-01-01",
        legalProvisionId: "11111111-1111-4111-8111-111111111111",
      }).legalProvisionVersionId,
    ).toMatch(/Rechtsstand muss eine konkrete Normfassung/);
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

describe("structured provision references", () => {
  it("sendet dauerhafte Norm und konkrete Fassung nur nach expliziter Auswahl", () => {
    const draft = {
      lawId: "law-1",
      provisionReference: "",
      legalAsOf: "",
      legalProvisionId: "11111111-1111-4111-8111-111111111111",
      legalProvisionVersionId: "22222222-2222-4222-8222-222222222222",
    };
    expect(validateKnowledgeLawLinkDraft(draft)).toEqual({});
    expect(knowledgeLawLinkPayload(draft)).toEqual({
      p_law: "law-1",
      p_legal_provision: "11111111-1111-4111-8111-111111111111",
      p_legal_provision_version: "22222222-2222-4222-8222-222222222222",
    });
    expect(
      validateKnowledgeLawLinkDraft({
        ...draft,
        legalProvisionId: "",
      }).legalProvisionId,
    ).toMatch(/Fassung setzt eine ausgewählte Norm/);
    expect(
      validateKnowledgeLawLinkDraft({
        ...draft,
        legalProvisionId: "keine-uuid",
      }).legalProvisionId,
    ).toMatch(/gültige Norm/);
  });

  it("erhält Freitext, wenn keine strukturierte Norm bestätigt ist", () => {
    expect(
      knowledgeLawLinkPayload({
        lawId: "law-1",
        provisionReference: "  § 23 Abs. 2  ",
        legalAsOf: "2026-01-01",
      }),
    ).toEqual({
      p_law: "law-1",
      p_provision_reference: "§ 23 Abs. 2",
      p_legal_as_of: "2026-01-01",
    });
    expect(
      lawKnowledgeAssignPayload(
        "law-1",
        ["question-1"],
        "",
        "",
        "11111111-1111-4111-8111-111111111111",
        "22222222-2222-4222-8222-222222222222",
      ),
    ).toEqual({
      p_law: "law-1",
      p_question_ids: ["question-1"],
      p_legal_provision: "11111111-1111-4111-8111-111111111111",
      p_legal_provision_version: "22222222-2222-4222-8222-222222222222",
    });
  });

  it("behält Freitext und Rechtsstand neben bestätigten IDs", () => {
    expect(
      knowledgeLawLinkPayload({
        lawId: "law-1",
        provisionReference: " § 23 Abs. 2 ",
        legalAsOf: "2026-01-01",
        legalProvisionId: "11111111-1111-4111-8111-111111111111",
        legalProvisionVersionId: "22222222-2222-4222-8222-222222222222",
      }),
    ).toEqual({
      p_law: "law-1",
      p_provision_reference: "§ 23 Abs. 2",
      p_legal_as_of: "2026-01-01",
      p_legal_provision: "11111111-1111-4111-8111-111111111111",
      p_legal_provision_version: "22222222-2222-4222-8222-222222222222",
    });
  });

  it("bevorzugt die konkrete Fassung im Anzeigelabel, ohne Text zu erfinden", () => {
    expect(
      knowledgeLawLinkLabel({
        provisionReference: "§ 23",
        legalProvisionId: "prov-1",
        provisionLabel: "§ 23 – Schule",
        versionLabel: "Lesefassung 2025",
      }),
    ).toBe("Lesefassung 2025");
    expect(
      knowledgeLawLinkLabel({
        provisionReference: "§ 23",
        legalProvisionId: "prov-1",
        provisionLabel: "§ 23 – Schule",
      }),
    ).toBe("§ 23 – Schule");
    expect(
      knowledgeLawLinkLabel({
        provisionReference: "§ 23 Abs. 2",
        legalProvisionId: null,
      }),
    ).toBe("§ 23 Abs. 2");
    expect(
      knowledgeLawLinkLabel({
        provisionReference: "",
        legalProvisionId: null,
      }),
    ).toBe("Allgemeiner Gesetzesbezug ohne Paragraph");
  });
});

describe("law link actions", () => {
  it("benennt den Entfernen-Button mit Rechtsakt über dessen Titel", () => {
    expect(
      knowledgeLawLinkRemoveLabel({
        legalActTitle: "Schulgesetz Baden-Württemberg",
        provisionLabel: "§ 23 Abs. 2",
        linkId: "link-1",
      }),
    ).toBe("Gesetzesbezug Schulgesetz Baden-Württemberg entfernen");
  });

  it("unterscheidet Bezüge ohne Rechtsakt über Normangabe und Link-ID", () => {
    expect(
      knowledgeLawLinkRemoveLabel({
        legalActTitle: null,
        provisionLabel: "§ 23 Abs. 2",
        linkId: "link-1",
      }),
    ).toBe("Gesetzesbezug § 23 Abs. 2 (Link link-1) entfernen");
    expect(
      knowledgeLawLinkRemoveLabel({
        legalActTitle: " ",
        provisionLabel: " § 23 Abs. 2 ",
        linkId: " link-2 ",
      }),
    ).toBe("Gesetzesbezug § 23 Abs. 2 (Link link-2) entfernen");
    expect(
      knowledgeLawLinkRemoveLabel({
        legalActTitle: null,
        provisionLabel: "Allgemeiner Gesetzesbezug ohne Paragraph",
        linkId: "link-3",
      }),
    ).toBe(
      "Gesetzesbezug Allgemeiner Gesetzesbezug ohne Paragraph (Link link-3) entfernen",
    );
    expect(
      knowledgeLawLinkRemoveLabel({
        legalActTitle: null,
        provisionLabel: " ",
        linkId: " link-4 ",
      }),
    ).toBe("Gesetzesbezug Link link-4 entfernen");
  });

  it("entfernt über die stabile Link-ID, auch ohne eingebetteten Rechtsakt", () => {
    expect(knowledgeLawLinkRemoveArgs(" link-1 ", 7)).toEqual({
      p_link: "link-1",
      p_expected_revision: 7,
    });
  });

  it("trennt Anlegen, Bearbeiten und Entfernen nach Frage und Rechtsakt", () => {
    expect(
      knowledgeLawLinkActions({ canWrite: true, legalActAvailable: true }),
    ).toEqual({ canCreate: true, canEdit: true, canRemove: true });
    expect(
      knowledgeLawLinkActions({ canWrite: true, legalActAvailable: false }),
    ).toEqual({ canCreate: true, canEdit: false, canRemove: true });
    expect(
      knowledgeLawLinkActions({
        canWrite: true,
        isArchived: true,
        legalActAvailable: true,
      }),
    ).toEqual({ canCreate: false, canEdit: false, canRemove: true });
    expect(
      knowledgeLawLinkActions({
        canWrite: true,
        isSuperseded: true,
        legalActAvailable: true,
      }),
    ).toEqual({ canCreate: true, canEdit: true, canRemove: false });
    expect(
      knowledgeLawLinkActions({
        canWrite: true,
        isMerged: true,
        legalActAvailable: true,
      }),
    ).toEqual({ canCreate: false, canEdit: false, canRemove: false });
    expect(
      knowledgeLawLinkActions({ canWrite: false, legalActAvailable: true }),
    ).toEqual({ canCreate: false, canEdit: false, canRemove: false });
  });
});
