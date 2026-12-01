import { describe, expect, it } from "vitest";
import {
  briefingDressCodeChoice, departureTime, deputyFocusPatch, dressCodeOptions, focusCardState, focusValuesEqual,
  normalizeDressCode, parseTravelMinutes,
  pickFocusAppointment, readManualTravelMinutes, resolveDashboardKeyPoints, resolveFocusDressCode,
  resolveFocusTravel, visibleDashboardKeyPoints,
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

  it("zeigt bekannte Termindaten auch bei einem Ladefehler der Zusatzdaten", () => {
    const base = { hasAppointment: true, hasTenant: true, pending: false, error: false };
    expect(focusCardState(base)).toBe("ready");
    expect(focusCardState({ ...base, error: true })).toBe("reduced");
    expect(focusCardState({ ...base, pending: true })).toBe("loading");
    expect(focusCardState({ ...base, pending: true, error: true })).toBe("loading");
    expect(focusCardState({ ...base, hasAppointment: false })).toBe("hidden");
    expect(focusCardState({ ...base, hasTenant: false })).toBe("hidden");
  });

  it("wählt auch externe Termine und blendet Ganztags-/Blocktermine aus", () => {
    const now = new Date("2026-11-30T09:00:00Z");
    const external = { id: "external-1", start_time: "2026-11-30T10:00:00Z", end_time: "2026-11-30T11:00:00Z", is_all_day: false };
    const allDay = { ...external, id: "all-day", is_all_day: true, start_time: "2026-11-30T08:00:00Z" };
    const blocked = { ...external, id: "blocked", category: "blocked", start_time: "2026-11-30T08:30:00Z" };
    const focus = pickFocusAppointment([allDay, blocked, external], now);
    expect(focus.appointment?.id).toBe("external-1");
    expect(focus.running).toBe(false);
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

describe("Kleiderordnung: ein Wortschatz in Kalender, Briefing und Dashboard", () => {
  it("bietet im Briefing den Wortschatz des Kalenders", () => {
    expect(dressCodeOptions.every(option => normalizeDressCode(option) === option)).toBe(true);
    expect(briefingDressCodeChoice("Sakko ohne Krawatte")).toEqual({ selected: "Sakko ohne Krawatte", legacy: null });
    expect(briefingDressCodeChoice("")).toEqual({ selected: "", legacy: null });
  });

  it("zeigt alte Kurzcodes weiterhin unter derselben Bezeichnung", () => {
    expect(briefingDressCodeChoice("business_formal")).toEqual({ selected: "Anzug mit Krawatte", legacy: null });
    expect(briefingDressCodeChoice("festlich")).toEqual({ selected: "Festlich", legacy: "Festlich" });
    expect(briefingDressCodeChoice("custom")).toEqual({ selected: "custom", legacy: null });
  });

  it("benennt denselben Wert in Kalender und Dashboard gleich", () => {
    expect(resolveFocusDressCode(null, { dress_code: "Sakko" }).value).toBe("Sakko");
    expect(resolveFocusDressCode(null, { dress_code: "business_casual" }).value).toBe("Business Casual");
    expect(resolveFocusDressCode("Leger", { dress_code: "business_casual" }).value).toBe("Leger");
  });
});

describe("Editor „Für den Abgeordneten“: Neuladen behält den Entwurf", () => {
  const saved = {
    dashboard_contribution: "Grußwort", travel_minutes: 30, dashboard_focus: null,
    dashboard_key_points: [{ text: "A", visible: true }],
  };

  it("erkennt denselben gespeicherten Stand auch in einem neuen Objekt", () => {
    expect(focusValuesEqual(saved, { ...saved, dashboard_key_points: [{ text: "A", visible: true }] })).toBe(true);
    expect(focusValuesEqual(null, {})).toBe(true);
  });

  it("unterscheidet einen inhaltlich neuen Stand", () => {
    expect(focusValuesEqual(saved, { ...saved, travel_minutes: 45 })).toBe(false);
    expect(focusValuesEqual(saved, { ...saved, dashboard_key_points: [{ text: "A", visible: false }] })).toBe(false);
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
