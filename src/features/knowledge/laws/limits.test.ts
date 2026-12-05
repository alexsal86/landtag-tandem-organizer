import { describe, expect, it } from "vitest";
import {
  LAW_LIST_LIMITS,
  LAW_LIST_PAGE_CAP,
  lawListLimit,
  lawListLimitHint,
} from "./limits";

describe("law list limits", () => {
  it("names every limit once and keeps pages at the server cap", () => {
    expect(LAW_LIST_PAGE_CAP).toBe(50);
    for (const [key, limit] of Object.entries(LAW_LIST_LIMITS)) {
      expect(key.trim()).not.toBe("");
      expect(limit.value).toBeGreaterThan(0);
      expect(limit.label.trim()).not.toBe("");
      expect(lawListLimit(key as keyof typeof LAW_LIST_LIMITS)).toBe(limit);
    }
    for (const key of [
      "catalog.page",
      "knowledge.page",
      "chronology.page",
      "proceedings.page",
    ] as const) {
      expect(lawListLimit(key).value).toBe(LAW_LIST_PAGE_CAP);
      expect(lawListLimit(key).scope).toBe("page");
    }
  });

  it("formulates page and total limits as visible hints", () => {
    expect(lawListLimitHint("catalog.page")).toBe(
      "Gesetzeskatalog: höchstens 50 Einträge je Seite.",
    );
    expect(lawListLimitHint("chronology.page", 50)).toBe(
      "Gesetzeschronik: höchstens 50 Einträge je Seite.",
    );
    // Die vom Server gemeldete Grenze ersetzt den lokalen Wert.
    expect(lawListLimitHint("proceedings.page", 25)).toBe(
      "Vorgänge zum Gesetz: höchstens 25 Einträge je Seite.",
    );
    expect(lawListLimitHint("text.versions")).toBe(
      "Angezeigte Fassungen je Gesetz: höchstens 100.",
    );
    expect(lawListLimitHint("question.links")).toBe(
      "Gesetzesbezüge je Wissenseintrag: höchstens 100.",
    );
  });

  it("ignores unusable server caps instead of hiding the limit", () => {
    expect(lawListLimitHint("knowledge.page", Number.NaN)).toBe(
      "Wissen zum Gesetz: höchstens 50 Einträge je Seite.",
    );
    expect(lawListLimitHint("knowledge.page", 0)).toBe(
      "Wissen zum Gesetz: höchstens 50 Einträge je Seite.",
    );
    expect(lawListLimitHint("knowledge.page", -3)).toBe(
      "Wissen zum Gesetz: höchstens 50 Einträge je Seite.",
    );
  });
});
