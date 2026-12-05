import type { CSSProperties } from "react";
import { inferOptionOutcome, type ResponseOption } from "@/features/decisions/model";

type RecommendationStyle = CSSProperties & {
  "--recommendation-background": string;
  "--recommendation-text": string;
  "--recommendation-border": string;
};

/** Zusage-Farbe der empfohlenen Entscheidung – Hintergrund erst beim Hover,
 * damit nur eine tatsächlich empfohlene Antwort den Ring trägt. */
export const DECISION_APPROVAL_BUTTON_CLASS =
  "border-(--recommendation-border) text-(color:--recommendation-text) hover:bg-(--recommendation-background) hover:text-(color:--recommendation-text) focus-visible:ring-2 focus-visible:ring-(--recommendation-border)";

/** Ring nur für die ausdrücklich empfohlene Antwort, unabhängig von ihrem
 * Beschlusswert. */
export const DECISION_RECOMMENDATION_BUTTON_CLASS =
  "border-(--recommendation-border) text-(color:--recommendation-text) ring-4 ring-(--recommendation-background) hover:bg-(--recommendation-background) hover:text-(color:--recommendation-text) focus-visible:ring-2 focus-visible:ring-(--recommendation-border)";

const greenRecommendation: RecommendationStyle = {
  "--recommendation-background": "#eaf5df",
  "--recommendation-text": "#397d16",
  "--recommendation-border": "#55ad21",
};

const darkTextByColor = new Map([
  ["red", "#b91c1c"],
  ["orange", "#c2410c"],
  ["yellow", "#a16207"],
  ["blue", "#1d4ed8"],
  ["purple", "#7e22ce"],
  ["lime", "#4d7c0f"],
  ["gray", "#374151"],
]);

export function getDecisionRecommendationStyle(color?: string): RecommendationStyle {
  const text = color ? darkTextByColor.get(color) : undefined;
  if (!text) return greenRecommendation;

  return {
    "--recommendation-background": `hsl(var(--palette-${color}) / 0.1)`,
    "--recommendation-text": text,
    "--recommendation-border": text,
  };
}

type DecisionButtonOption = Pick<ResponseOption, "key" | "color" | "outcome" | "recommended">;

export function isAcceptingDecisionOption(option?: DecisionButtonOption | null): boolean {
  return !!option && inferOptionOutcome(option.key, option) === "accept";
}

/**
 * Zustimmende Optionen tragen überall dieselbe grüne Zusage-Farbe wie die
 * empfohlene Entscheidung auf dem Dashboard. Eine ausdrücklich empfohlene
 * Ablehnung oder Rückfrage behält dagegen ihre eigene Antwortfarbe.
 */
export function getDecisionButtonStyle(option?: DecisionButtonOption | null): RecommendationStyle | undefined {
  if (!option) return undefined;
  if (isAcceptingDecisionOption(option)) return greenRecommendation;
  if (option.recommended) return getDecisionRecommendationStyle(option.color);
  return undefined;
}

/** Der Ring gehört ausschließlich zur empfohlenen Antwort; zustimmende Buttons
 * ohne Empfehlung tragen Schrift- und Borderfarbe, der Hintergrund erscheint
 * erst beim Hover. */
export function getDecisionButtonClasses(option?: DecisionButtonOption | null): string | undefined {
  if (!option) return undefined;
  if (option.recommended) {
    return isAcceptingDecisionOption(option)
      ? `${DECISION_APPROVAL_BUTTON_CLASS} ring-4 ring-(--recommendation-background)`
      : DECISION_RECOMMENDATION_BUTTON_CLASS;
  }
  return isAcceptingDecisionOption(option) ? DECISION_APPROVAL_BUTTON_CLASS : undefined;
}
