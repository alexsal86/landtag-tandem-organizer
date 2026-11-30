import { describe, expect, it } from "vitest";
import { buildFocusCardModel } from "./focusCardModel";
import { resolveDashboardKeyPoints, resolveFocusTravel } from "./dashboardFocus";

const now = new Date("2026-11-30T09:00:00.000Z");
const appointment = {
  id: "a1",
  title: "Ausschusssitzung",
  start_time: "2026-11-30T11:00:00.000Z",
  end_time: "2026-11-30T12:30:00.000Z",
  is_all_day: false,
  category: "extern",
};

describe("buildFocusCardModel", () => {
  it("leitet Status, Abfahrt und Fahrtzeit wie das Dashboard ab", () => {
    const model = buildFocusCardModel({
      appointment, now, running: false, settings: { travel_minutes: 30 },
    });
    expect(model.status).toBe("Als Nächstes");
    expect(model.travel).toEqual({ value: 30, source: "manual" });
    expect(model.departure?.travel).toBe(30);
    expect(model.departure?.at.toISOString()).toBe("2026-11-30T10:25:00.000Z");
    expect(model.due).toBe(85);
    expect(model.countdown).toBe("in 2 Std.");
  });

  it("berücksichtigt den konfigurierten Abfahrtspuffer", () => {
    const model = buildFocusCardModel({
      appointment, now, running: false, settings: { travel_minutes: 30 }, bufferMinutes: 12,
    });
    expect(model.bufferMinutes).toBe(12);
    expect(model.departure?.at.toISOString()).toBe("2026-11-30T10:18:00.000Z");
  });

  it("meldet eine überfällige Abfahrt statt eines Countdowns", () => {
    const model = buildFocusCardModel({
      appointment, now: new Date("2026-11-30T10:30:00.000Z"), running: false,
      settings: { travel_minutes: 30 },
    });
    expect(model.status).toBe("Abfahrt überfällig");
    expect(model.overdueMinutes).toBe(5);
    expect(model.imminent).toBe(false);
  });

  it("erkennt Überschneidung und zu späte Abfahrt zum Anschlusstermin", () => {
    const overlap = buildFocusCardModel({
      appointment, now, running: false,
      next: { start_time: "2026-11-30T12:00:00.000Z" },
    });
    const departure = buildFocusCardModel({
      appointment, now, running: false,
      next: { start_time: "2026-11-30T13:00:00.000Z", travel_minutes: 30 },
    });
    const unknownTravel = buildFocusCardModel({
      appointment, now, running: false,
      next: { start_time: "2026-11-30T12:32:00.000Z" },
    });
    expect(overlap.conflict).toEqual({ kind: "overlap", minutes: 30 });
    expect(departure.conflict).toEqual({ kind: "departure", minutes: 5 });
    expect(unknownTravel.conflict).toBeNull();
  });

  it("nutzt ohne Briefing den kompakten Modus und zeigt den Beitrag mit Dauer", () => {
    const model = buildFocusCardModel({
      appointment, now, running: false,
      settings: { dashboard_contribution: "Grußwort", dashboard_contribution_minutes: 10 },
    });
    expect(model.mode).toBe("compact");
    expect(model.contribution).toBe("Grußwort · 10 Min.");
  });

  it("wird nur mit freigegebenem Briefing ausführlich, sofern kein Modus gesetzt ist", () => {
    expect(buildFocusCardModel({ appointment, now, running: false, ready: true }).mode).toBe("detailed");
    expect(buildFocusCardModel({ appointment, now, running: false, ready: false, settings: { dashboard_focus: "hint" } }).mode).toBe("hint");
  });

  it("löst Markierungen erst mit Freigabe auf und bleibt sonst leer", () => {
    const entry = { ref: "talking_point_items:a", visible: true };
    const resolved = buildFocusCardModel({
      appointment, now, running: false, ready: true,
      settings: { dashboard_key_points: [entry] }, resolveRef: () => "Radweg ausbauen",
    });
    const unresolved = buildFocusCardModel({
      appointment, now, running: false, settings: { dashboard_key_points: [entry] },
    });
    expect(resolved.points).toEqual(["Radweg ausbauen"]);
    expect(unresolved.points).toEqual([]);
  });

  it("stimmt mit den Einzelauflösungen überein, die Dashboard und Editor teilen", () => {
    const settings = {
      dashboard_contribution: "Impuls", dashboard_contribution_minutes: 5,
      dashboard_dress_code: "Sakko", travel_minutes: 45,
      dashboard_key_points: [{ text: "Kurz halten", visible: true }],
    };
    const model = buildFocusCardModel({ appointment, now, running: false, settings });
    expect(model.travel).toEqual(resolveFocusTravel(settings.travel_minutes, null));
    expect(model.points).toEqual(resolveDashboardKeyPoints(settings.dashboard_key_points, []).value);
    expect(model.dressCode).toBe("Sakko");
  });
});
