import { describe, expect, it } from "vitest";
import { getDecisionButtonClasses, getDecisionButtonStyle, getDecisionRecommendationStyle } from "./recommendationStyle";

const greenStyle = {
  "--recommendation-background": "#eaf5df",
  "--recommendation-text": "#397d16",
  "--recommendation-border": "#55ad21",
};

describe("getDecisionButtonStyle", () => {
  it("gibt zustimmenden Optionen unabhängig von der Antwortfarbe die grüne Zusage-Farbe", () => {
    expect(getDecisionButtonStyle({ key: "yes", color: "green", outcome: "accept" })).toEqual(greenStyle);
    expect(getDecisionButtonStyle({ key: "approve", color: "blue", outcome: "accept" })).toEqual(greenStyle);
  });

  it("erkennt zustimmende Optionen auch ohne expliziten Beschlusswert am Schlüssel", () => {
    expect(getDecisionButtonStyle({ key: "zustimmung", color: "gray" })).toEqual(greenStyle);
  });

  it("lässt neutrale und ablehnende Optionen ohne Empfehlung unverändert", () => {
    expect(getDecisionButtonStyle({ key: "no", color: "red", outcome: "reject" })).toBeUndefined();
    expect(getDecisionButtonStyle({ key: "question", color: "orange", outcome: "neutral" })).toBeUndefined();
    expect(getDecisionButtonStyle(null)).toBeUndefined();
  });

  it("behält die Antwortfarbe einer ausdrücklich empfohlenen Ablehnung", () => {
    expect(getDecisionButtonStyle({ key: "no", color: "red", outcome: "reject", recommended: true }))
      .toEqual(getDecisionRecommendationStyle("red"));
  });

  it("nutzt für eine empfohlene Zusage dieselbe grüne Farbe", () => {
    expect(getDecisionButtonStyle({ key: "yes", color: "green", outcome: "accept", recommended: true }))
      .toEqual(getDecisionRecommendationStyle("green"));
  });
});

describe("getDecisionButtonClasses", () => {
  it("gibt zustimmenden Buttons ohne Empfehlung Hover-Hintergrund, aber keinen Ring", () => {
    const classes = getDecisionButtonClasses({ key: "yes", color: "green", outcome: "accept" });
    expect(classes).toContain("hover:bg-(--recommendation-background)");
    expect(classes).not.toMatch(/(^|\s)bg-\(--recommendation-background\)/);
    expect(classes).not.toContain("ring-4");
  });

  it("zeigt den Ring nur bei der empfohlenen Antwort – auch bei Ablehnung", () => {
    expect(getDecisionButtonClasses({ key: "yes", color: "green", outcome: "accept", recommended: true }))
      .toContain("ring-4");
    expect(getDecisionButtonClasses({ key: "no", color: "red", outcome: "reject", recommended: true }))
      .toContain("ring-4");
  });

  it("lässt neutrale und ablehnende Buttons ohne Empfehlung ohne Hervorhebung", () => {
    expect(getDecisionButtonClasses({ key: "no", color: "red", outcome: "reject" })).toBeUndefined();
    expect(getDecisionButtonClasses({ key: "question", color: "orange", outcome: "neutral" })).toBeUndefined();
  });
});
