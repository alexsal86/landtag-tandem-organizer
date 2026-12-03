import { describe, expect, it } from "vitest";
import {
  lawProvisionActionContext,
  lawProvisionKnowledgeCountLabel,
  lawProvisionLegalAsOf,
} from "./provisionActions";
import type { LegalActVersion, LegalProvisionVersion } from "./types";

const version = {
  id: "version-1",
  version_label: "Lesefassung 2026",
  status: "in_force",
  valid_from: "2026-01-01",
  valid_to: null,
} as LegalActVersion;

const provision = {
  id: "pv-1",
  provision_id: "prov-1",
  label: "§ 1",
  heading: "Anwendungsbereich",
} as LegalProvisionVersion;

describe("lawProvisionLegalAsOf", () => {
  it("lässt den Rechtsstand einer laufenden Fassung offen", () => {
    expect(lawProvisionLegalAsOf(version)).toBe("");
  });

  it("übernimmt bei einer abgeschlossenen Fassung das Gültigkeitsdatum", () => {
    expect(
      lawProvisionLegalAsOf({
        ...version,
        valid_to: "2026-06-30",
      }),
    ).toBe("2026-01-01");
  });

  it("übernimmt bei einer zukünftigen Fassung keinen Rechtsstand", () => {
    expect(
      lawProvisionLegalAsOf({
        ...version,
        status: "future",
        valid_from: "2027-01-01",
        valid_to: "2027-12-31",
      }),
    ).toBe("");
  });
});

describe("lawProvisionActionContext", () => {
  it("verbindet Gesetz, dauerhafte Norm und konkrete Fassung", () => {
    expect(lawProvisionActionContext("law-1", provision, version)).toEqual({
      lawId: "law-1",
      provisionId: "prov-1",
      provisionVersionId: "pv-1",
      provisionLabel: "§ 1 – Anwendungsbereich",
      versionLabel: "Lesefassung 2026",
      legalAsOf: "",
    });
  });
});

describe("lawProvisionKnowledgeCountLabel", () => {
  it("formatiert sichtbare und offene Einträge knapp", () => {
    expect(
      lawProvisionKnowledgeCountLabel({ visible_count: 2, open_count: 1 }),
    ).toBe("2 Wissenseinträge, 1 offen");
    expect(
      lawProvisionKnowledgeCountLabel({ visible_count: 1, open_count: 0 }),
    ).toBe("1 Wissenseintrag");
    expect(
      lawProvisionKnowledgeCountLabel({ visible_count: 0, open_count: 0 }),
    ).toBe("");
  });
});
