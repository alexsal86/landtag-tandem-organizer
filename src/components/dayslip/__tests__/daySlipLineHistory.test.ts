import { describe, expect, it } from "vitest";
import { daySlipLineHistory } from "../daySlipLineHistory";
import type { DaySlipDayData } from "../dayslipTypes";

const day = (overrides: Partial<DaySlipDayData> = {}): DaySlipDayData => ({
  html: '<p data-line-id="line-1">Antwort an Frau Muster</p>',
  plainText: "Antwort an Frau Muster",
  struckLineIds: [],
  lineTimestamps: { "line-1": { addedAt: "2026-12-03T08:00:00.000Z" } },
  ...overrides,
});

describe("daySlipLineHistory", () => {
  it("zeigt Anlage und Häkchen in zeitlicher Reihenfolge", () => {
    const entries = daySlipLineHistory(day({
      struckLineIds: ["line-1"],
      lineTimestamps: { "line-1": { addedAt: "2026-12-03T08:00:00.000Z", checkedAt: "2026-12-03T09:30:00.000Z" } },
    }), "line-1");
    expect(entries.map(entry => entry.kind)).toEqual(["added", "done"]);
    expect(entries[1].text).toContain("Abgehakt");
  });

  it("nennt Verschiebung, Verknüpfung, Wiedervorlage und Fehler", () => {
    const entries = daySlipLineHistory(day({
      carriedTo: { "line-1": "2026-12-05" },
      sources: { "line-1": { type: "task", id: "task-1" } },
      resolved: [{ lineId: "line-1", text: "Antwort", target: "snoozed", snoozeUntil: "2026-12-08", snoozeNote: "wartet auf Rückmeldung", error: "Netzfehler" }],
    }), "line-1");
    const text = entries.map(entry => entry.text).join(" | ");
    expect(text).toContain("verschoben");
    expect(text).toContain("Verknüpft mit Aufgabe");
    expect(text).toContain("wartet auf Rückmeldung");
    expect(text).toContain("Fehler: Netzfehler");
  });

  it("erfindet nichts für unbekannte Zeilen", () => {
    expect(daySlipLineHistory(day(), "line-2")).toEqual([]);
    expect(daySlipLineHistory(undefined, "line-1")).toEqual([]);
  });
});
