import { describe, expect, it } from "vitest";
import { buildDaySlipWeekReview } from "../daySlipWeekReview";
import type { DaySlipStore } from "../dayslipTypes";

const day = (text: string, overrides: Partial<DaySlipStore[string]> = {}): DaySlipStore[string] => ({
  html: `<p data-line-id="a">${text}</p><p data-line-id="b">Zweite Zeile</p>`,
  plainText: `${text}\nZweite Zeile`,
  struckLineIds: ["a"],
  ...overrides,
});

describe("buildDaySlipWeekReview", () => {
  it("zählt nur den Zeitraum und trennt erledigt, offen, verschoben und Wiedervorlagen", () => {
    const store: DaySlipStore = {
      "2026-11-25": day("zu alt"),
      "2026-12-01": day("erledigt", { completedAt: "2026-12-01T17:00:00.000Z", dayMood: 4 }),
      "2026-12-03": day("offen", {
        struckLineIds: [],
        carriedTo: { b: "2026-12-04" },
        resolved: [
          { lineId: "c", text: "später", target: "snoozed", snoozeUntil: "2026-12-09" },
          { lineId: "d", text: "Aufgabe", target: "task", persisted: true },
        ],
      }),
    };
    const review = buildDaySlipWeekReview(store, "2026-12-03");
    expect(review.fromKey).toBe("2026-11-27");
    expect(review.days).toBe(2);
    expect(review.completedDays).toBe(1);
    expect(review.lines).toBe(4);
    expect(review.done).toBe(1);
    expect(review.open).toBe(2);
    expect(review.carried).toBe(1);
    expect(review.snoozed).toBe(1);
    expect(review.created.task).toBe(1);
    expect(review.moodAverage).toBe(4);
  });

  it("lässt die Stimmung leer, wenn kein Tag eine hat", () => {
    const review = buildDaySlipWeekReview({ "2026-12-03": day("heute", { struckLineIds: [] }) }, "2026-12-03");
    expect(review.moodAverage).toBeNull();
    expect(review.days).toBe(1);
  });
});
