import { describe, expect, it } from "vitest";
import { DEFAULT_WORKFLOW_COLORS, parseWorkflowColors } from "./workflowColors";

describe("Workflow-Farben", () => {
  it("nutzt ohne Einstellung die Standardfarben", () => {
    expect(parseWorkflowColors(null)).toEqual(DEFAULT_WORKFLOW_COLORS);
    expect(parseWorkflowColors("")).toEqual(DEFAULT_WORKFLOW_COLORS);
  });

  it("übernimmt gültige Farben und ersetzt ungültige je Typ", () => {
    expect(parseWorkflowColors(JSON.stringify({ task: "green", note: "rosa", case: "red" }))).toEqual({
      task: "green",
      note: DEFAULT_WORKFLOW_COLORS.note,
      case: "red",
      decision: DEFAULT_WORKFLOW_COLORS.decision,
    });
  });

  it("fällt bei beschädigter Einstellung auf die Standardfarben zurück", () => {
    expect(parseWorkflowColors("{kaputt")).toEqual(DEFAULT_WORKFLOW_COLORS);
    expect(parseWorkflowColors("null")).toEqual(DEFAULT_WORKFLOW_COLORS);
  });
});
