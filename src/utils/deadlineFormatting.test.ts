import { describe, expect, it } from "vitest";
import { isPersonalEventDeadline } from "./deadlineFormatting";

describe("Veranstaltungsfristen als persönliche Aktion", () => {
  it("zählt für die Person, die die Planung führt", () => {
    expect(isPersonalEventDeadline({ id: "plan", user_id: "me" }, new Set(), "me")).toBe(true);
  });

  it("zählt für Mitwirkende mit Bearbeitungsrecht", () => {
    expect(isPersonalEventDeadline({ id: "plan", user_id: "author" }, new Set(["plan"]), "me")).toBe(true);
  });

  it("zählt nicht für fremde Planungen, fehlende Planungen oder fehlendes Bearbeitungsrecht", () => {
    expect(isPersonalEventDeadline({ id: "plan", user_id: "author" }, new Set(), "me")).toBe(false);
    expect(isPersonalEventDeadline({ id: "plan", user_id: "author" }, new Set(["other"]), "me")).toBe(false);
    expect(isPersonalEventDeadline(null, new Set(["plan"]), "me")).toBe(false);
    expect(isPersonalEventDeadline(undefined, new Set(["plan"]), "me")).toBe(false);
  });
});
