import { describe, expect, it, vi } from "vitest";
import { buildTeamWorkStatus, calculateBusinessDaysSince, getMeetingStatus, getWorkIndicatorMeta } from "@/components/my-work/hooks/useMyWorkTeamData";

const weeklyTarget = { targetMinutes: 2400, dailyMinutes: 480, workDaysPerWeek: 5, workdays: [true, true, true, true, true], workDaysElapsed: 1, holidayDays: 0, absenceDays: 0 };

describe("useMyWorkTeamData helpers", () => {
  it("counts only business days since the last entry", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-23T12:00:00Z"));

    expect(calculateBusinessDaysSince("2026-03-20")).toBe(1);
    expect(calculateBusinessDaysSince("2026-03-19")).toBe(2);
    // Ohne Eintrag gibt es keine Werktagszahl (die Oberfläche zeigt „Noch kein Zeiteintrag“),
    // die Aufgabe bleibt aber anmahnungspflichtig wie zuvor.
    expect(calculateBusinessDaysSince(null)).toBeNull();
    expect(buildTeamWorkStatus(0, weeklyTarget, null, new Date("2026-03-23T12:00:00Z"))).toMatchObject({
      daysWithoutEntry: null,
      needsAttention: true,
    });

    vi.useRealTimers();
  });

  it("marks overdue and soon due meetings", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-23T12:00:00Z"));

    expect(getMeetingStatus("2026-03-20T00:00:00.000Z")).toEqual({
      label: "Überfällig",
      variant: "destructive",
    });
    expect(getMeetingStatus("2026-04-01T00:00:00.000Z")).toEqual({
      label: "Bald fällig",
      variant: "secondary",
    });
    expect(getMeetingStatus("2026-05-15T00:00:00.000Z")).toBeNull();

    vi.useRealTimers();
  });

  it("returns UI indicator metadata based on progress", () => {
    expect(getWorkIndicatorMeta(0, 1200)).toMatchObject({ variant: "empty", label: "Keine Einträge" });
    expect(getWorkIndicatorMeta(120, 1200)).toMatchObject({ variant: "critical", label: "Wenig erfasst" });
    expect(getWorkIndicatorMeta(400, 1200)).toMatchObject({ variant: "warning", label: "Untererfasst" });
    expect(getWorkIndicatorMeta(800, 1200)).toMatchObject({ variant: "progress", label: "In Arbeit" });
    expect(getWorkIndicatorMeta(1100, 1200)).toMatchObject({ variant: "good", label: "Gut erfasst" });
    expect(getWorkIndicatorMeta(1300, 1200)).toMatchObject({ variant: "overtime", label: "Überstunden" });
  });
});
