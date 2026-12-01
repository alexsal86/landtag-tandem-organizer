import { describe, expect, it } from "vitest";
import {
  isOfficePreparationRelevant,
  officePreparationHorizonDays,
  officePreparationStatusLabel,
  officePreparationWindow,
} from "./officePreparation";

const now = new Date("2026-12-01T10:00:00Z");

describe("officePreparationWindow", () => {
  it("umfasst genau sieben Tage ab jetzt", () => {
    const window = officePreparationWindow(now);
    expect(officePreparationHorizonDays).toBe(7);
    expect(window.from).toBe(now.toISOString());
    expect(window.to).toBe(new Date(now.getTime() + 7 * 86_400_000).toISOString());
  });
});

describe("isOfficePreparationRelevant", () => {
  it("nimmt künftige Termine mit Briefingbedarf auf", () => {
    expect(isOfficePreparationRelevant({
      start_time: "2026-12-02T09:00:00Z", end_time: "2026-12-02T10:00:00Z", briefing_status: "assigned",
    }, now)).toBe(true);
    expect(isOfficePreparationRelevant({
      start_time: "2026-12-01T09:30:00Z", end_time: "2026-12-01T10:30:00Z", briefing_status: "in_review",
    }, now)).toBe(true);
  });

  it("lässt beendete, zu ferne und bewusst briefingfreie Termine weg", () => {
    expect(isOfficePreparationRelevant({
      start_time: "2026-12-01T08:00:00Z", end_time: "2026-12-01T09:00:00Z", briefing_status: "assigned",
    }, now)).toBe(false);
    expect(isOfficePreparationRelevant({
      start_time: "2026-12-09T09:00:00Z", end_time: "2026-12-09T10:00:00Z", briefing_status: "assigned",
    }, now)).toBe(false);
    expect(isOfficePreparationRelevant({
      start_time: "2026-12-03T09:00:00Z", end_time: "2026-12-03T10:00:00Z", briefing_status: "none",
    }, now)).toBe(false);
  });
});

describe("officePreparationStatusLabel", () => {
  it("benennt den Briefingstatus verständlich", () => {
    expect(officePreparationStatusLabel("undecided")).toBe("Nicht beauftragt");
    expect(officePreparationStatusLabel("assigned")).toBe("In Zuarbeit");
    expect(officePreparationStatusLabel("in_review")).toBe("Zur Freigabe");
    expect(officePreparationStatusLabel("approved")).toBe("Freigegeben");
    expect(officePreparationStatusLabel(null)).toBe("Nicht beauftragt");
  });
});
