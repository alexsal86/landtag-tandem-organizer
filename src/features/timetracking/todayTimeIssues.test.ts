import { describe, expect, it } from "vitest";
import { timeTrackingIssues, type TimeEntryLike } from "./todayTimeIssues";

const today = new Date("2026-11-26T10:00:00+01:00");
const entry = (fields: Partial<TimeEntryLike> = {}): TimeEntryLike => ({
  id: "e", work_date: "2026-11-25", minutes: 0, started_at: null, ended_at: null, pause_minutes: 0, ...fields,
});
const hours = (start: string, end: string, worked: number, pause = 0) => ({
  started_at: `${start}+01:00`, ended_at: `${end}+01:00`, minutes: worked, pause_minutes: pause,
});

describe("klärungsbedürftige Arbeitszeiten", () => {
  it("erkennt offene Einträge, fehlende Ruhepausen und unklare Zeiten je Tag einmal", () => {
    const issues = timeTrackingIssues([
      entry({ id: "offen", work_date: "2026-11-25", ...hours("2026-11-25T08:00", "2026-11-25T12:00", 240) }),
      entry({ id: "offen2", work_date: "2026-11-25", started_at: "2026-11-25T13:00+01:00", ended_at: null, minutes: 0 }),
      entry({ id: "pause", work_date: "2026-11-24", ...hours("2026-11-24T08:00", "2026-11-24T15:00", 420) }),
      entry({ id: "null", work_date: "2026-11-23", ...hours("2026-11-23T08:00", "2026-11-23T09:00", 0) }),
      entry({ id: "sauber", work_date: "2026-11-20", ...hours("2026-11-20T08:00", "2026-11-20T12:00", 240) }),
    ], { today, lookbackDays: 3 });
    expect(issues).toEqual([
      { date: "2026-11-23", kind: "zero" },
      { date: "2026-11-24", kind: "pause", missingPauseMinutes: 30 },
      { date: "2026-11-25", kind: "open", openCount: 1 },
    ]);
  });

  it("meldet fehlende Tage erst ab der Schwelle und dann als einen Sammelhinweis", () => {
    const twoDays = timeTrackingIssues([entry({ work_date: "2026-11-26" })], { today, lookbackDays: 3, holidays: new Set(["2026-11-25"]) });
    expect(twoDays).toEqual([]);
    const threeDays = timeTrackingIssues([], { today, lookbackDays: 3 });
    expect(threeDays).toEqual([{ date: "2026-11-23", kind: "gap", missingDays: 3 }]);
  });

  it("ignoriert heute, Wochenenden, Feiertage, Abwesenheiten und Tage vor dem Eintritt", () => {
    const issues = timeTrackingIssues([
      entry({ id: "heute", work_date: "2026-11-26", started_at: "2026-11-26T08:00+01:00" }),
      entry({ id: "wochenende", work_date: "2026-11-22", started_at: "2026-11-22T08:00+01:00" }),
      entry({ id: "feiertag", work_date: "2026-11-23", started_at: "2026-11-23T08:00+01:00" }),
      entry({ id: "urlaub", work_date: "2026-11-24", started_at: "2026-11-24T08:00+01:00" }),
    ], {
      today,
      holidays: new Set(["2026-11-23"]),
      absences: new Set(["2026-11-24"]),
      employmentStartDate: "2026-11-24",
      lookbackDays: 3,
    });
    expect(issues).toEqual([]);
    const noWeekendWork = timeTrackingIssues([], { today, workdays: [true, true, true, true, true, true, false], lookbackDays: 4 });
    expect(noWeekendWork).toEqual([{ date: "2026-11-23", kind: "gap", missingDays: 3 }]);
  });
});
