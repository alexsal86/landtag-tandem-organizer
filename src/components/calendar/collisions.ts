import type { CalendarEvent } from "./types";

/** Virtuelle Orte sind keine Vor-Ort-Termine. */
const virtualLocationPattern = /^(digital|online|telefon|virtuell)\b|:\/\//i;

export function overlaps(a: CalendarEvent, b: CalendarEvent): boolean {
  return a.id !== b.id && (a.privateAppointment || (!a.is_all_day && !a.allDay)) &&
    (b.privateAppointment || (!b.is_all_day && !b.allDay)) &&
    !!a.endTime && !!b.endTime && a.date < b.endTime && b.date < a.endTime;
}

/** Vor-Ort-Termin: nicht ganztägig, mit einem Ort, der weder virtuell noch ein Link ist. */
export function isOnSiteAppointment(event: CalendarEvent): boolean {
  if (event.is_all_day || event.allDay || !event.endTime) return false;
  const location = event.location?.trim() ?? "";
  return location.length > 0 && !virtualLocationPattern.test(location);
}

export interface TravelConflict {
  /** Fehlende Minuten, bis Fahrtzeit und Puffer passen. */
  missingMinutes: number;
  /** Pause zwischen Ende von A und Beginn von B. */
  breakMinutes: number;
  /** Benötigt: Fahrtzeit plus Abfahrtspuffer von B. */
  requiredMinutes: number;
}

/**
 * Zwei aufeinanderfolgende Vor-Ort-Termine A und B kollidieren, wenn die Pause
 * zwischen A-Ende und B-Beginn nicht für Fahrtzeit und Abfahrtspuffer reicht:
 * A.endTime + (B.travel_minutes || 0) + (B.departure_buffer_minutes || 0) > B.date.
 * Überschneidungen prüft `overlaps`, nicht diese Regel.
 */
export function travelConflictBetween(a: CalendarEvent, b: CalendarEvent): TravelConflict | null {
  if (a.id === b.id || !isOnSiteAppointment(a) || !isOnSiteAppointment(b)) return null;
  if (!a.endTime || a.endTime.getTime() > b.date.getTime()) return null;
  const requiredMinutes = Math.max(0, b.travel_minutes ?? 0) + Math.max(0, b.departure_buffer_minutes ?? 0);
  const breakMinutes = Math.round((b.date.getTime() - a.endTime.getTime()) / 60_000);
  const missingMinutes = requiredMinutes - breakMinutes;
  return missingMinutes > 0 ? { missingMinutes, breakMinutes, requiredMinutes } : null;
}

export function travelConflict(a: CalendarEvent, b: CalendarEvent): boolean {
  return travelConflictBetween(a, b) !== null;
}

export function nextFreeSlot(event: CalendarEvent, events: CalendarEvent[]): Date | null {
  if (!event.endTime || event.endTime <= event.date) return null;
  const duration = event.endTime.getTime() - event.date.getTime();
  // Stay within the loaded calendar day and preserve the full duration.
  for (let step = 1; step <= 48; step++) {
    const date = new Date(event.date.getTime() + step * 30 * 60_000);
    const endTime = new Date(date.getTime() + duration);
    if (date.toDateString() !== event.date.toDateString() || endTime.toDateString() !== event.date.toDateString()) return null;
    const candidate = { ...event, date, endTime };
    // Fahrtzeit und Abfahrtspuffer gelten in beide Richtungen: der Kandidat
    // darf weder zu spät nach einem Vor-Ort-Termin starten noch einen
    // folgenden Vor-Ort-Termin zu knapp erreichen.
    const blocked = events.some(other =>
      overlaps(candidate, other)
      || travelConflict(candidate, other)
      || travelConflict(other, candidate));
    if (!blocked) return date;
  }
  return null;
}

export function canMoveAppointment(event: CalendarEvent): boolean {
  return !event.privateAppointment && event.sourceScope === "internal" && !event._isExternal && !event._isRecurring &&
    !/^(external-|blocked-)/.test(event.id) && event.type !== "birthday";
}
