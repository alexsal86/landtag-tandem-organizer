import { describe, expect, it } from "vitest";
import { appointmentTypeLabelsForDay } from "../appointmentTypes";

const start = new Date("2026-12-01T00:00:00");
const end = new Date("2026-12-01T23:59:59");
const categories = [
  { name: "ausschuss", label: "Ausschuss" },
  { name: "meeting", label: "Besprechung" },
];

const labelsFor = (appointments: Parameters<typeof appointmentTypeLabelsForDay>[0]) =>
  appointmentTypeLabelsForDay(appointments, categories, start, end);

describe("Terminarten des Tages", () => {
  it("nennt nur Kategorie und Bezeichnung, nie den freien Titel", () => {
    const meeting = {
      id: "meeting",
      category: "meeting",
      start_time: "2026-12-01T09:00:00",
      end_time: "2026-12-01T10:00:00",
      title: "Rücksprache Ausschuss",
    };
    expect(labelsFor([meeting])).toEqual(["meeting", "Besprechung"]);
  });

  it("erkennt wiederkehrende Termine, die heute stattfinden", () => {
    const weekly = {
      id: "weekly",
      category: "ausschuss",
      start_time: "2026-11-03T14:00:00",
      end_time: "2026-11-03T16:00:00",
      recurrence_rule: "FREQ=WEEKLY;BYDAY=TU",
    };
    expect(labelsFor([weekly])).toContain("Ausschuss");
  });

  it("ignoriert Termine anderer Tage", () => {
    const tomorrow = {
      id: "tomorrow",
      category: "ausschuss",
      start_time: "2026-12-02T14:00:00",
      end_time: "2026-12-02T16:00:00",
    };
    expect(labelsFor([tomorrow])).toEqual([]);
  });

  it("fällt ohne Kategorie-Bezeichnung auf den Schlüssel zurück", () => {
    const single = {
      id: "single",
      category: "ausschuss",
      start_time: "2026-12-01T14:00:00",
      end_time: "2026-12-01T16:00:00",
    };
    expect(appointmentTypeLabelsForDay([single], [{ name: "ausschuss" }], start, end))
      .toEqual(["ausschuss"]);
  });
});
