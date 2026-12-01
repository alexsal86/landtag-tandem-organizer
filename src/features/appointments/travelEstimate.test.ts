import { describe, expect, it } from "vitest";
import {
  estimateTravelMinutes, haversineKm, travelEstimateFrom, travelEstimateSource,
} from "./travelEstimate";

const karlsruhe = { lat: 49.0069, lng: 8.4037 };
const stuttgart = { lat: 48.7758, lng: 9.1829 };
const stadthalle = { lat: 49.0069, lng: 8.4037 };

describe("Fahrtzeit-Schätzung", () => {
  it("rechnet die Luftlinie zwischen bekannten Orten nachvollziehbar", () => {
    const distance = haversineKm(karlsruhe, stuttgart);
    expect(distance).toBeGreaterThan(58);
    expect(distance).toBeLessThan(65);
    expect(haversineKm(karlsruhe, karlsruhe)).toBeCloseTo(0, 5);
  });

  it("rundet auf fünf Minuten auf und hält die Grundzeit ein", () => {
    expect(estimateTravelMinutes(0)).toBe(5);
    expect(estimateTravelMinutes(22.4)).toBe(40); // 5 + 22,4 × 1,3 / 50 × 60 = 39,9
    expect(estimateTravelMinutes(100)).toBe(165);
    expect(estimateTravelMinutes(-5)).toBe(5);
    expect(estimateTravelMinutes(Number.NaN)).toBe(5);
    expect(estimateTravelMinutes(10_000)).toBe(1440);
  });

  it("liefert Entfernung, Minuten und beschriftete Quelle", () => {
    const estimate = travelEstimateFrom(karlsruhe, stadthalle, {
      originLabel: "Büro", destinationLabel: "Stadthalle",
    });
    expect(estimate).toEqual({ minutes: 5, distanceKm: 0, originLabel: "Büro", destinationLabel: "Stadthalle" });
    expect(travelEstimateSource(estimate)).toBe(
      "Schätzung aus Luftlinie Büro → Stadthalle: ca. 0.0 km, 5 Min. inkl. Puffer – keine Route.",
    );
  });
});
