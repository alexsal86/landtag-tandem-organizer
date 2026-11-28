import { describe, expect, it } from "vitest";

import {
  CASE_INTAKE_PII_KEYS,
  CASE_INTERACTION_PII_FIELDS,
  CASE_ITEM_PII_FIELDS,
  GDPR_REDACTED,
  caseInteractionAnonymizationPatch,
  caseItemAnonymizationPatch,
  stripCaseIntakePii,
} from "./anonymization";

describe("DSGVO-Anonymisierung", () => {
  it("überschreibt jedes Vorgangsfeld mit Personenbezug", () => {
    const patch = caseItemAnonymizationPatch();

    expect(Object.keys(patch).sort()).toEqual([...CASE_ITEM_PII_FIELDS].sort());
    for (const value of Object.values(patch)) expect(value).toBe(GDPR_REDACTED);
    for (const field of ["subject", "summary", "resolution_summary", "reporter_name", "reporter_contact"]) {
      expect(CASE_ITEM_PII_FIELDS).toContain(field);
    }
  });

  it("leert Interaktionstexte an den vorhandenen Spalten", () => {
    const patch = caseInteractionAnonymizationPatch();

    expect(Object.keys(patch).sort()).toEqual([...CASE_INTERACTION_PII_FIELDS].sort());
    // Die frühere Feldliste zielte auf eine Spalte, die es nicht gibt.
    expect(patch).not.toHaveProperty("content");
    expect(patch.details).toBe(GDPR_REDACTED);
    expect(patch.summary).toBe(GDPR_REDACTED);
  });

  it("entfernt nur den Personenbezug aus dem Intake-Payload", () => {
    const { payload, removed } = stripCaseIntakePii({
      category: "Bürgeranfrage",
      assignee_ids: ["person-a"],
      timeline_events: [{ title: "Eingang" }],
      contact_name: "Erika Muster",
      contact_detail: "erika@example.org",
      contact_email: "erika@example.org",
      matched_contact_id: "contact-1",
      custom_field: "bleibt",
    });

    expect(removed.sort()).toEqual(["contact_detail", "contact_email", "contact_name", "matched_contact_id"]);
    expect(payload).toEqual({
      category: "Bürgeranfrage",
      assignee_ids: ["person-a"],
      timeline_events: [{ title: "Eingang" }],
      custom_field: "bleibt",
    });
  });

  it("ist gegenüber leerem oder fremdem Payload robust", () => {
    expect(stripCaseIntakePii(null)).toEqual({ payload: {}, removed: [] });
    expect(stripCaseIntakePii("text")).toEqual({ payload: {}, removed: [] });
    expect(CASE_INTAKE_PII_KEYS).toContain("matched_contact_id");
  });
});
