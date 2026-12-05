import { describe, expect, it } from "vitest";
import {
  formatDuration,
  formatEventDisplay,
  formatTimeRange,
  getEventDays,
  isMultiDayEvent,
} from "./timeUtils";
import type { CalendarEvent } from "@/components/calendar/types";

const localDate = (day: number, hours: number, minutes: number) =>
  new Date(2026, 0, day, hours, minutes, 0, 0);

describe("formatTimeRange", () => {
  it("gibt die Startzeit unverändert zurück, wenn weder Ende noch Dauer gesetzt sind", () => {
    expect(formatTimeRange("09:00")).toBe("09:00");
  });

  it("nutzt eine Endzeit als Date-Objekt", () => {
    expect(formatTimeRange("09:00", localDate(5, 10, 45))).toBe("09:00 bis 10:45");
  });

  it("nutzt eine Endzeit als ISO-Zeichenkette", () => {
    expect(formatTimeRange("09:00", localDate(5, 11, 5).toISOString())).toBe("09:00 bis 11:05");
  });

  it("rechnet eine Dauer in Minuten auf die Startzeit", () => {
    expect(formatTimeRange("09:00", undefined, "45 min")).toBe("09:00 bis 09:45");
    expect(formatTimeRange("09:45", undefined, "90 Minuten")).toBe("09:45 bis 11:15");
  });

  it("behält den Mitternachtsüberlauf als fortlaufende Stunde bei", () => {
    expect(formatTimeRange("23:30", undefined, "90 min")).toBe("23:30 bis 25:00");
    expect(formatTimeRange("23:59", undefined, "1 min")).toBe("23:59 bis 24:00");
  });

  it("bevorzugt die Endzeit gegenüber einer zusätzlich gesetzten Dauer", () => {
    expect(formatTimeRange("09:00", localDate(5, 10, 0), "120 min")).toBe("09:00 bis 10:00");
  });
});

describe("formatDuration", () => {
  it("liefert reine Minuten unter einer Stunde", () => {
    expect(formatDuration("09:00", localDate(5, 9, 45))).toBe("45 Min.");
  });

  it("liefert volle Stunden ohne Minutenrest", () => {
    expect(formatDuration("09:00", localDate(5, 11, 0))).toBe("2 Std.");
  });

  it("kombiniert Stunden und Minuten", () => {
    expect(formatDuration("14:30", localDate(5, 16, 0))).toBe("1 Std. 30 Min.");
    expect(formatDuration("09:05", localDate(5, 10, 20))).toBe("1 Std. 15 Min.");
  });

  it("akzeptiert die Endzeit auch als Zeichenkette", () => {
    expect(formatDuration("08:00", localDate(5, 8, 30).toISOString())).toBe("30 Min.");
  });

  it("rechnet eine Dauer ohne Endzeit", () => {
    expect(formatDuration("09:00", undefined, "90 min")).toBe("1 Std. 30 Min.");
    expect(formatDuration("09:00", undefined, "120 Minuten")).toBe("2 Std.");
    expect(formatDuration("09:00", undefined, "30 min")).toBe("30 Min.");
  });

  it("meldet ohne Ende und ohne Dauer null Minuten", () => {
    expect(formatDuration("09:00")).toBe("0 Min.");
    expect(formatDuration("09:00", undefined, "")).toBe("0 Min.");
  });
});

describe("formatEventDisplay", () => {
  it("verbindet Zeitraum und Dauer", () => {
    const event = { time: "09:00", endTime: localDate(5, 10, 30) } as CalendarEvent;
    expect(formatEventDisplay(event)).toBe("09:00 bis 10:30 (1 Std. 30 Min.)");
  });

  it("nutzt die Dauer, wenn kein Ende gesetzt ist", () => {
    const event = { time: "09:00", duration: "60 min" } as CalendarEvent;
    expect(formatEventDisplay(event)).toBe("09:00 bis 10:00 (1 Std.)");
  });
});

describe("isMultiDayEvent", () => {
  it("erkennt Termine über mehrere Kalendertage", () => {
    expect(isMultiDayEvent(localDate(5, 23, 0), localDate(6, 1, 0))).toBe(true);
    expect(isMultiDayEvent(localDate(5, 8, 0), localDate(5, 18, 0))).toBe(false);
  });
});

describe("getEventDays", () => {
  it("liefert einen Tag für einen eintägigen Termin", () => {
    const days = getEventDays(localDate(5, 8, 0), localDate(5, 18, 0));
    expect(days).toHaveLength(1);
    expect(days[0].getDate()).toBe(5);
  });

  it("liefert jeden Kalendertag zwischen Start und Ende, auch über Monatsgrenzen", () => {
    const days = getEventDays(new Date(2026, 0, 30, 18, 0), new Date(2026, 1, 2, 9, 0));
    expect(days.map((day) => day.getDate())).toEqual([30, 31, 1, 2]);
    expect(days[0].getHours()).toBe(0);
  });

  it("liefert keine Tage, wenn das Ende vor dem Start liegt", () => {
    expect(getEventDays(localDate(6, 8, 0), localDate(5, 8, 0))).toEqual([]);
  });
});
