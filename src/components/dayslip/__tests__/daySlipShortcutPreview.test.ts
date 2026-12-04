import { describe, expect, it } from "vitest";
import { shortcutPreview } from "../daySlipShortcutPreview";

const todayKey = "2026-12-03"; // Donnerstag

describe("Kürzel-Vorschau vor dem Abschluss", () => {
  it("nennt den Zieltag für @Fr und @12.12.", () => {
    expect(shortcutPreview("Bericht prüfen @Fr", { todayKey })).toMatchObject({
      kind: "day",
      dayKey: "2026-12-04",
      label: "Fr., 04.12.",
    });
    expect(shortcutPreview("Frist notieren @12.12.", { todayKey })).toMatchObject({
      kind: "day",
      dayKey: "2026-12-12",
    });
  });

  it("nennt den Termin für 14:30", () => {
    expect(shortcutPreview("Ausschuss vorbereiten 14:30", { todayKey })).toMatchObject({
      kind: "appointment",
      time: "14:30",
      label: "Termin 14:30",
    });
  });

  it("zeigt keine Verschiebung auf den heutigen oder einen vergangenen Tag an", () => {
    expect(shortcutPreview("Bericht @heute", { todayKey })).toBeUndefined();
    expect(shortcutPreview("Bericht @3.12.", { todayKey })).toBeUndefined();
    expect(shortcutPreview("Bericht @25.11.2026", { todayKey })).toBeUndefined();
  });

  it("zeigt keine Vorschau für Aufgabe, Delegation oder reine Telefonnummern", () => {
    expect(shortcutPreview("+ Rückruf", { todayKey })).toBeUndefined();
    expect(shortcutPreview("Rückruf @Joschka", { todayKey, users: [{ id: "u1", name: "Joschka" }] })).toBeUndefined();
    expect(shortcutPreview("Anruf +49 30 123456", { todayKey })).toBeUndefined();
  });
});
