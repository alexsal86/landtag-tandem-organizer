import { describe, expect, it } from "vitest";
import {
  departureTime, deputyFocusPatch, normalizeDressCode, parseTravelMinutes, readManualTravelMinutes,
  resolveDashboardKeyPoints, resolveFocusDressCode, resolveFocusTravel, visibleDashboardKeyPoints,
} from "./dashboardFocus";

describe("Termin-Fokus: eine Datenquelle, eine Vorrangregel", () => {
  it("manuelle Kalenderangabe hat Vorrang vor dem Briefing", () => {
    expect(resolveFocusDressCode("Leger", { dress_code: "business_formal" }))
      .toEqual({ value: "Leger", source: "manual" });
    expect(resolveFocusTravel(30, { travel_time: "45 Minuten" }))
      .toEqual({ value: 30, source: "manual" });
  });

  it("ohne Kalenderangabe gilt das freigegebene Briefing", () => {
    expect(resolveFocusDressCode(null, { dress_code: "business_formal" }))
      .toEqual({ value: "Anzug mit Krawatte", source: "briefing" });
    expect(resolveFocusTravel(null, { travel_time: "ca. 45 Minuten" }))
      .toEqual({ value: 45, source: "briefing" });
  });

  it("Briefing-Codes werden auf den Kalender-Wortschatz abgebildet", () => {
    expect(normalizeDressCode("business_casual")).toBe("Business Casual");
    expect(normalizeDressCode(" Business Casual ")).toBe("Business Casual");
    expect(normalizeDressCode("Sakko")).toBe("Sakko");
    expect(normalizeDressCode("festlich")).toBe("Festlich");
    expect(normalizeDressCode("Maßanzug")).toBe("Maßanzug");
    expect(normalizeDressCode(" ")).toBeNull();
    expect(normalizeDressCode(null)).toBeNull();
  });

  it("„Benutzerdefiniert“ zählt nur mit eigenem Text", () => {
    expect(resolveFocusDressCode(null, { dress_code: "custom", dress_code_custom: "Maßanzug" }))
      .toEqual({ value: "Maßanzug", source: "briefing" });
    expect(resolveFocusDressCode(null, { dress_code: "custom" })).toEqual({ value: null, source: "none" });
  });

  it("ohne beide Quellen bleibt es bei „keine Angabe“", () => {
    expect(resolveFocusDressCode(undefined, {})).toEqual({ value: null, source: "none" });
    expect(resolveFocusTravel(null, undefined)).toEqual({ value: null, source: "none" });
  });

  it("Fahrtzeit-Freitext wird tolerant, aber begrenzt gelesen", () => {
    expect(parseTravelMinutes("45")).toBe(45);
    expect(parseTravelMinutes("45 Min.")).toBe(45);
    expect(parseTravelMinutes("ca. 45 Minuten")).toBe(45);
    expect(parseTravelMinutes("1 Std. 30 Min.")).toBe(90);
    expect(parseTravelMinutes("1,5 Std.")).toBe(90);
    expect(parseTravelMinutes("2 h")).toBe(120);
    expect(parseTravelMinutes("0 Minuten")).toBeNull();
    expect(parseTravelMinutes("keine Angabe")).toBeNull();
    expect(parseTravelMinutes("1700 Minuten")).toBeNull();
    expect(parseTravelMinutes(45)).toBeNull();
  });

  it("Kalender-Minuten gelten nur im gültigen Bereich", () => {
    expect(readManualTravelMinutes(30)).toBe(30);
    expect(readManualTravelMinutes("30")).toBe(30);
    expect(readManualTravelMinutes(0)).toBeNull();
    expect(readManualTravelMinutes(1441)).toBeNull();
    expect(readManualTravelMinutes(null)).toBeNull();
  });

  it("Abfahrt rechnet auf der aufgelösten Fahrtzeit mit Puffer", () => {
    const start = "2026-11-25T14:30:00+01:00";
    expect(departureTime(start, 12)?.at.toISOString()).toBe("2026-11-25T13:13:00.000Z");
    expect(departureTime(start, null, "1 Std. 30 Min.")).toMatchObject({ travel: 90, source: "briefing" });
    expect(departureTime(start, null, "keine Angabe")).toBeNull();
  });

  it("bewusst ausgeblendete Stichpunkte werden nicht ersetzt", () => {
    const briefing = ["Punkt aus dem Briefing"];
    expect(resolveDashboardKeyPoints(null, briefing)).toEqual({ value: briefing, source: "briefing" });
    expect(resolveDashboardKeyPoints([], briefing)).toEqual({ value: [], source: "hidden" });
    expect(resolveDashboardKeyPoints([{ text: "Intern", visible: false }], briefing))
      .toEqual({ value: [], source: "hidden" });
    expect(resolveDashboardKeyPoints({ kaputt: true }, briefing))
      .toEqual({ value: briefing, source: "briefing" });
    expect(resolveDashboardKeyPoints([{ text: " A ", visible: true }, { text: "B", visible: false }], briefing))
      .toEqual({ value: ["A"], source: "manual" });
    expect(visibleDashboardKeyPoints([], briefing)).toEqual([]);
  });
});

describe("Editor „Für den Abgeordneten“: nur geänderte Terminfelder", () => {
  const base = {
    dashboard_contribution: "Grußwort", travel_minutes: 30, dashboard_focus: null,
    dashboard_key_points: [{ text: "A", visible: true }],
  };

  it("schreibt ohne Änderung nichts", () => {
    expect(deputyFocusPatch(base, { ...base })).toEqual({});
  });

  it("schreibt nur das geänderte Feld", () => {
    expect(deputyFocusPatch(base, { ...base, travel_minutes: 45 })).toEqual({ travel_minutes: 45 });
    expect(deputyFocusPatch(base, { ...base, dashboard_focus: "detailed" })).toEqual({ dashboard_focus: "detailed" });
  });

  it("löscht mit null, ohne andere Felder anzutasten", () => {
    expect(deputyFocusPatch(base, { ...base, dashboard_contribution: null })).toEqual({ dashboard_contribution: null });
  });

  it("vergleicht Stichpunkte inhaltlich statt nach Referenz", () => {
    expect(deputyFocusPatch(base, { ...base, dashboard_key_points: [{ text: "A", visible: true }] })).toEqual({});
    expect(deputyFocusPatch(base, { ...base, dashboard_key_points: [{ text: "A", visible: false }] }))
      .toEqual({ dashboard_key_points: [{ text: "A", visible: false }] });
  });
});
