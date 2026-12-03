import { extractLinesFromHtml, type DaySlipDayData } from "./dayslipTypes";

/**
 * Alte Punkte sichtbar machen.
 *
 * `carryCount` hält je Zeile fest, wie oft sie schon auf einen späteren Tag
 * mitgenommen wurde. Ab der dritten Übernahme gilt sie als alt: Die Zeile trägt
 * ein dezentes Zeichen, und der Zettel fragt „Noch aktuell?“. Nur offene Zeilen
 * lösen die Frage aus – erledigte oder zugeordnete Punkte sind entschieden.
 */

export const STALE_CARRY_THRESHOLD = 3;

export type StaleCarryLine = { id: string; text: string; count: number };

export function carriedTimes(day: DaySlipDayData | undefined, lineId: string): number {
  const count = Number(day?.carryCount?.[lineId]);
  return Number.isFinite(count) && count > 0 ? count : 0;
}

export function isStaleCarry(day: DaySlipDayData | undefined, lineId: string, threshold = STALE_CARRY_THRESHOLD): boolean {
  return carriedTimes(day, lineId) >= Math.max(1, threshold);
}

/** Offene Zeilen, die mindestens `threshold`-mal mitgenommen wurden, in Zettelreihenfolge. */
export function staleCarryLines(day: DaySlipDayData | undefined, threshold = STALE_CARRY_THRESHOLD): StaleCarryLine[] {
  if (!day?.carryCount) return [];
  const done = new Set([...(day.struckLineIds ?? []), ...(day.struckLines ?? [])]);
  const resolved = new Set((day.resolved ?? []).map(item => item.lineId));
  return extractLinesFromHtml(day.html)
    .map(line => ({ id: line.id, text: line.text, count: carriedTimes(day, line.id) }))
    .filter(line => line.count >= Math.max(1, threshold) && !done.has(line.id) && !resolved.has(line.id));
}
