import { extractLinesFromHtml, toDayKey, type DaySlipStore } from "./dayslipTypes";

/**
 * Kompakter Rückblick auf die letzten sieben Tage aus den vorhandenen Tagesdaten.
 * Reine Ableitung: keine zusätzlichen Schreibvorgänge, keine eigene Tabelle.
 */

export type DaySlipWeekReview = {
  fromKey: string;
  toKey: string;
  /** Tage mit einem Zettel im Zeitraum. */
  days: number;
  completedDays: number;
  /** Zeilen im Zeitraum (ohne Trennlinien). */
  lines: number;
  done: number;
  open: number;
  /** Auf einen anderen Tag geschobene Zeilen. */
  carried: number;
  snoozed: number;
  created: { note: number; task: number; decision: number };
  moodAverage: number | null;
};

const shift = (dayKey: string, days: number): string => {
  const date = new Date(`${dayKey}T12:00:00`);
  date.setDate(date.getDate() + days);
  return toDayKey(date);
};

export function buildDaySlipWeekReview(store: DaySlipStore, todayKey: string, length = 7): DaySlipWeekReview {
  const fromKey = shift(todayKey, -(Math.max(1, length) - 1));
  const review: DaySlipWeekReview = {
    fromKey,
    toKey: todayKey,
    days: 0,
    completedDays: 0,
    lines: 0,
    done: 0,
    open: 0,
    carried: 0,
    snoozed: 0,
    created: { note: 0, task: 0, decision: 0 },
    moodAverage: null,
  };
  const moods: number[] = [];
  for (let index = 0; index < length; index += 1) {
    const key = shift(fromKey, index);
    const day = store[key];
    if (!day) continue;
    review.days += 1;
    if (day.completedAt) review.completedDays += 1;
    if (day.dayMood) moods.push(day.dayMood);
    const struck = new Set(day.struckLineIds ?? day.struckLines ?? []);
    const resolved = new Set((day.resolved ?? []).map(item => item.lineId));
    for (const line of extractLinesFromHtml(day.html)) {
      review.lines += 1;
      if (struck.has(line.id)) review.done += 1;
      else if (!resolved.has(line.id) && !day.carriedTo?.[line.id]) review.open += 1;
    }
    for (const resolution of day.resolved ?? []) {
      if (resolution.target === "snoozed") review.snoozed += 1;
      if (resolution.target === "note") review.created.note += 1;
      if (resolution.target === "task") review.created.task += 1;
      if (resolution.target === "decision") review.created.decision += 1;
    }
    review.carried += Object.keys(day.carriedTo ?? {}).length;
  }
  review.moodAverage = moods.length ? Math.round((moods.reduce((sum, mood) => sum + mood, 0) / moods.length) * 10) / 10 : null;
  return review;
}
