import { describe, expect, it } from "vitest";
import {
  estimateTravelMinutes, haversineKm, knownTravelEstimate, matchKnownTravelAxis, travelEstimateFrom, travelEstimateSource,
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

describe("Bekannte Büro-Achsen", () => {
  it("erkennt Wahlkreisbüro ↔ Landtag Stuttgart in beiden Richtungen", () => {
    const forward = matchKnownTravelAxis(
      "Wahlkreisbüro Karlsruhe, Wahlkreisstraße 1",
      "Landtag Stuttgart, Konrad-Adenauer-Straße 3",
    );
    expect(forward?.axis.id).toBe("wahlkreisbuero-landtag-stuttgart");
    expect(forward?.reverse).toBe(false);

    const backward = matchKnownTravelAxis("Haus der Abgeordneten, Stuttgart", "Büro Karlsruhe");
    expect(backward?.axis.id).toBe("wahlkreisbuero-landtag-stuttgart");
    expect(backward?.reverse).toBe(true);
  });

  it("liefert 65 Min. PKW und 51 Min. IRE 1 ohne Geokodierung", () => {
    const match = matchKnownTravelAxis("Wahlkreisbüro Karlsruhe", "Landtag Stuttgart");
    const estimate = knownTravelEstimate(match, { originLabel: "Büro", destinationLabel: "Landtag" });
    expect(estimate).toMatchObject({
      minutes: 65, verified: true, transitMinutes: 51, transitLine: "IRE 1",
    });
    expect(estimate && travelEstimateSource(estimate)).toContain("65 Min. PKW / 51 Min. IRE 1");
    expect(estimate && travelEstimateSource(estimate)).toContain("ohne Geokodierung");
  });

  it("lässt unbekannte Orte bei der Luftlinien-Schätzung", () => {
    expect(matchKnownTravelAxis("Büro Karlsruhe", "Stadthalle")).toBeNull();
    expect(matchKnownTravelAxis("", "Landtag Stuttgart")).toBeNull();
    expect(matchKnownTravelAxis(null, null)).toBeNull();
    expect(knownTravelEstimate(null, { originLabel: "Büro", destinationLabel: "Landtag" })).toBeNull();
  });
});
