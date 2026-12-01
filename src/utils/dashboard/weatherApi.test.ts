import { describe, expect, it } from "vitest";
import { pickForecastEntry } from "./weatherApi";

const entry = (timestamp: string, temperature: number) => ({
  timestamp, temperature, condition: "dry", icon: "dry",
});

describe("Wetterprognose zum Terminzeitpunkt", () => {
  const entries = [
    entry("2026-11-30T12:00:00+00:00", 8),
    entry("2026-11-30T13:00:00+00:00", 9),
    entry("2026-11-30T14:00:00+00:00", 10),
  ];

  it("wählt die stündliche Prognose, die dem Termin am nächsten liegt", () => {
    expect(pickForecastEntry(entries, new Date("2026-11-30T13:20:00+00:00"))?.temperature).toBe(9);
    expect(pickForecastEntry(entries, new Date("2026-11-30T13:50:00+00:00"))?.temperature).toBe(10);
  });

  it("liefert ohne brauchbare Prognose nichts statt eines falschen Werts", () => {
    expect(pickForecastEntry([], new Date("2026-11-30T13:00:00+00:00"))).toBeNull();
    expect(pickForecastEntry([entry("ungültig", 10)], new Date("2026-11-30T13:00:00+00:00"))).toBeNull();
    expect(pickForecastEntry(entries, new Date("ungültig"))).toBeNull();
  });
});
