import { describe, expect, it } from "vitest";
import {
  lawHighlightTone,
  lawTextHighlightRanges,
  lawTextParagraphMatches,
  type LawTextHighlightLike,
} from "./lawTextHighlights";

function highlight(
  id: string,
  quote: string,
  overrides: Partial<LawTextHighlightLike> = {},
): LawTextHighlightLike {
  return {
    id,
    quote,
    context_before: "",
    context_after: "",
    paragraph_label: null,
    version_id: "version-1",
    quote_start: null,
    quote_end: null,
    ...overrides,
  };
}

const repeatedText = "Schulrecht gilt. Schulrecht gilt.";

describe("Persönliche Markierungen im Normtext", () => {
  it("trifft wiederholte Textstellen über exakte Offsets eindeutig", () => {
    const ranges = lawTextHighlightRanges({
      text: repeatedText,
      versionId: "version-1",
      paragraphLabel: null,
      highlights: [
        highlight("zweite", "Schulrecht", {
          quote_start: 17,
          quote_end: 27,
          context_before: "Schulrecht gilt. ",
          context_after: " gilt.",
        }),
      ],
    });

    expect(ranges).toHaveLength(1);
    expect(ranges[0].start).toBe(17);
    expect(ranges[0].end).toBe(27);
    expect(repeatedText.slice(ranges[0].start, ranges[0].end)).toBe(
      "Schulrecht",
    );
  });

  it("rät ohne Offsets nicht, wenn derselbe Wortlaut mehrdeutig ist", () => {
    expect(
      lawTextHighlightRanges({
        text: repeatedText,
        versionId: "version-1",
        paragraphLabel: null,
        highlights: [highlight("unklar", "Schulrecht")],
      }),
    ).toEqual([]);
  });

  it("nutzt einen eindeutigen Kontext für ältere Markierungen ohne Offsets", () => {
    const text = "Schulrecht gilt. Schulrecht wird.";
    const ranges = lawTextHighlightRanges({
      text,
      versionId: "version-1",
      paragraphLabel: null,
      highlights: [
        highlight("zweite", "Schulrecht", {
          context_after: " wird.",
        }),
      ],
    });

    expect(ranges).toHaveLength(1);
    expect(ranges[0].start).toBe(17);
  });

  it("mischt keine anderen Fassungen oder Absätze ein", () => {
    const ranges = lawTextHighlightRanges({
      text: repeatedText,
      versionId: "version-1",
      paragraphLabel: "(1)",
      highlights: [
        highlight("andere-fassung", "Schulrecht", {
          version_id: "version-2",
          quote_start: 0,
          quote_end: 10,
          paragraph_label: "(1)",
        }),
        highlight("anderer-absatz", "Schulrecht", {
          version_id: "version-1",
          quote_start: 0,
          quote_end: 10,
          paragraph_label: "(2)",
        }),
        highlight("richtig", "Schulrecht", {
          version_id: "version-1",
          quote_start: 17,
          quote_end: 27,
          paragraph_label: "(1)",
        }),
      ],
    });

    expect(ranges).toHaveLength(1);
    expect(ranges[0].highlightIds).toEqual(["richtig"]);
      });

  it("normalisiert Absatzlabels für die Fassungszuordnung", () => {
    expect(lawTextParagraphMatches("(1)", "Abs. 1")).toBe(true);
    expect(lawTextParagraphMatches(null, "")).toBe(true);
    expect(lawTextParagraphMatches("(1)", "(2)")).toBe(false);
  });

  it("fasst überlappende Bereiche zusammen und hält die Farbvariante stabil", () => {
    const ranges = lawTextHighlightRanges({
      text: "Schulrecht",
      versionId: "version-1",
      highlights: [
        highlight("eins", "Schulrecht", { quote_start: 0, quote_end: 10 }),
        highlight("zwei", "Schul", { quote_start: 0, quote_end: 5 }),
      ],
    });

    expect(ranges).toHaveLength(1);
    expect(ranges[0].highlightIds).toEqual(["eins", "zwei"]);
    expect(lawHighlightTone("eins")).toBe(lawHighlightTone("eins"));
    expect(lawHighlightTone("eins")).toBeGreaterThanOrEqual(0);
    expect(lawHighlightTone("eins")).toBeLessThan(4);
  });
});
