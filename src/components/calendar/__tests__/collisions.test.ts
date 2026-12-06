import { describe, expect, it } from "vitest";
import { overlaps, nextFreeSlot, canMoveAppointment, isOnSiteAppointment, travelConflict, travelConflictBetween } from "../collisions";
import type { CalendarEvent } from "../types";
const event = (id: string, start: string, end: string): CalendarEvent => ({ id, title: id, date: new Date(`2026-11-04T${start}:00`), endTime: new Date(`2026-11-04T${end}:00`), time: start, duration: "", type: "appointment", priority: "medium", sourceScope: "internal" });
const onSite = (id: string, start: string, end: string, extra: Partial<CalendarEvent> = {}): CalendarEvent => ({
  ...event(id, start, end), location: "Landtag Karlsruhe", ...extra,
});
describe("calendar collisions", () => {
  it("detects containment and excludes touching boundaries, itself and all-day events", () => {
    const a = event("a", "09:00", "11:00");
    expect(overlaps(a, event("b", "09:30", "10:00"))).toBe(true);
    expect(overlaps(a, event("b", "11:00", "12:00"))).toBe(false);
    expect(overlaps(a, a)).toBe(false);
    expect(overlaps(a, { ...event("b", "10:00", "12:00"), is_all_day: true })).toBe(false);
  });
  it("skips occupied candidates and preserves room for the full duration", () => {
    const a = event("a", "09:00", "10:00");
    expect(nextFreeSlot(a, [a, event("b", "09:30", "11:00")])).toEqual(new Date("2026-11-04T11:00:00"));
  });
  it("does not suggest a slot beyond the search horizon", () => {
    const a = event("a", "09:00", "10:00");
    const occupied = { ...event("b", "09:00", "10:00"), endTime: new Date("2026-11-07T10:00:00") };
    expect(nextFreeSlot(a, [occupied])).toBeNull();
  });
  it("erkennt Fahrtzeit-Konflikte zwischen aufeinanderfolgenden Vor-Ort-Terminen", () => {
    const a = onSite("a", "09:00", "10:00");
    const b = onSite("b", "10:20", "11:00", { travel_minutes: 30, departure_buffer_minutes: 5 });
    expect(travelConflict(a, b)).toBe(true);
    expect(travelConflictBetween(a, b)).toEqual({ missingMinutes: 15, breakMinutes: 20, requiredMinutes: 35 });
    // Genau genug Pause: keine Kollision mehr (Grenze ist strikt).
    expect(travelConflict(a, onSite("b", "10:35", "11:00", { travel_minutes: 30, departure_buffer_minutes: 5 }))).toBe(false);
    // Ohne hinterlegte Fahrtzeit und ohne Puffer bleibt die reine Zeitprüfung.
    expect(travelConflict(a, onSite("b", "10:20", "11:00"))).toBe(false);
  });

  it("prüft Fahrtzeit-Konflikte nur bei aufeinanderfolgenden Vor-Ort-Terminen", () => {
    const a = onSite("a", "09:00", "10:00");
    // Berührung ohne Pause, aber mit Fahrtzeit: Konflikt.
    expect(travelConflict(a, onSite("b", "10:00", "11:00", { travel_minutes: 30 }))).toBe(true);
    // B beginnt vor A-Ende: Überschneidung, kein Fahrtzeit-Konflikt.
    expect(travelConflict(a, onSite("b", "09:30", "11:00", { travel_minutes: 30 }))).toBe(false);
    // Virtuelle Orte, Ganztagstermine und Termine ohne Ort zählen nicht.
    expect(travelConflict(a, onSite("b", "10:10", "11:00", { travel_minutes: 30, location: "online" }))).toBe(false);
    expect(travelConflict({ ...a, allDay: true }, onSite("b", "10:10", "11:00", { travel_minutes: 30 }))).toBe(false);
    expect(travelConflict(a, { ...event("b", "10:10", "11:00"), travel_minutes: 30 })).toBe(false);
    expect(isOnSiteAppointment(a)).toBe(true);
  });

  it("verschiebt nur auf Slots mit genug Fahrtzeit zum Vorgänger", () => {
    const a = onSite("a", "09:00", "10:00");
    const b = onSite("b", "10:15", "11:00", { travel_minutes: 30 });
    expect(nextFreeSlot(b, [a, b])).toEqual(new Date("2026-11-04T10:45:00"));
    // 10:45 und 11:15 überschneiden sich mit c, 11:45 verletzt die Fahrtzeit
    // zu c – erst 12:15 ist frei.
    const c = onSite("c", "10:30", "11:30");
    expect(nextFreeSlot(b, [a, b, c])).toEqual(new Date("2026-11-04T12:15:00"));
  });

  it("protects external and recurring appointments", () => {
    const a = event("a", "09:00", "10:00");
    expect(canMoveAppointment(a)).toBe(true);
    expect(canMoveAppointment({ ...a, _isRecurring: true })).toBe(false);
    expect(canMoveAppointment({ ...a, sourceScope: "external" })).toBe(false);
    expect(canMoveAppointment({ ...a, sourceScope: "system" })).toBe(false);
  });
});
