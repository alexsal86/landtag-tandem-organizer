import { extractLinesFromHtml, type DaySlipDayData, type DaySlipStore } from "./dayslipTypes";

/**
 * Alte Punkte sichtbar machen.
 *
 * `carryCount` hält je Zeile fest, wie oft sie schon auf einen späteren Tag
 * mitgenommen wurde. Ab der dritten Übernahme gilt sie als alt: Die Zeile trägt
 * ein dezentes Zeichen, und der Zettel fragt „Noch aktuell?“. Nur offene Zeilen
 * lösen die Frage aus – erledigte oder zugeordnete Punkte sind entschieden.
 *
 * Bestände von vor dem Zähler kennen kein `carryCount`. Für sie wird das Alter
 * beim Öffnen aus den geladenen Vortagen abgeleitet: gleicher Zeilentext an
 * früheren Tagen, ergänzt durch die `carriedTo`-Kette. Neue Zeilen und Zeilen
 * mit gespeichertem Zähler erben dabei kein Alter von anderen Zeilen. Die Ableitung wird
 * getrennt von einem gespeicherten Zähler ausgewiesen (`derived`, `sinceDayKey`).
 */

export const STALE_CARRY_THRESHOLD = 3;

export type StaleCarryLine = { id: string; text: string; count: number };

export type CarryAge = {
  /** Gespeicherter Zähler oder aus Vortagen abgeleitete Zahl, je nachdem was größer ist. */
  count: number;
  /** true, wenn die Zahl aus früheren Tagen stammt und nicht nur aus `carryCount`. */
  derived: boolean;
  /** Frühester Vortag mit demselben Zeilentext. */
  sinceDayKey?: string;
  /** Beleg der Ableitung: gleicher Text oder ausdrücklich übernommene Zeile. */
  evidence?: "text" | "carriedTo";
};

export type StaleCarryAgeLine = StaleCarryLine & {
  derived: boolean;
  sinceDayKey?: string;
};

export function carriedTimes(day: DaySlipDayData | undefined, lineId: string): number {
  const count = Number(day?.carryCount?.[lineId]);
  return Number.isFinite(count) && count > 0 ? count : 0;
}

export function isStaleCarry(day: DaySlipDayData | undefined, lineId: string, threshold = STALE_CARRY_THRESHOLD): boolean {
  return carriedTimes(day, lineId) >= Math.max(1, threshold);
}

const lineTextKey = (text: string) => text.trim().replace(/\s+/g, " ").toLocaleLowerCase("de-DE");

const openLines = (day: DaySlipDayData) => {
  const done = new Set([...(day.struckLineIds ?? []), ...(day.struckLines ?? [])]);
  return extractLinesFromHtml(day.html).filter(line => !done.has(line.id));
};

type PriorDayIndex = {
  /** Vortag je normalisiertem Zeilentext; jeder Tag kommt pro Text nur einmal vor. */
  daysByText: Map<string, string[]>;
  /** Quelltage je `carriedTo`-Ziel, für die Kette ohne erneutes Zeilenscannen. */
  sourcesByTarget: Map<string, Set<string>>;
};

/**
 * Indiziert die Vortage einmal pro Aufruf. Die Zeilen jedes Tages werden genau
 * einmal gelesen; danach sind Altersabgleich und carriedTo-Kette reine
 * Map-Zugriffe, statt für jede Zeile alle Tage erneut zu durchsuchen.
 * Erledigte Zeilen zählen nicht: Ein täglich neu abgehakter gleicher Text ist
 * kein alter Punkt.
 */
function indexPriorDays(store: DaySlipStore, dayKey: string): PriorDayIndex {
  const daysByText = new Map<string, string[]>();
  const sourcesByTarget = new Map<string, Set<string>>();
  for (const key of Object.keys(store).filter(candidate => candidate < dayKey).sort()) {
    const day = store[key];
    const seenTexts = new Set<string>();
    for (const line of openLines(day)) {
      const textKey = lineTextKey(line.text);
      if (!seenTexts.has(textKey)) {
        seenTexts.add(textKey);
        const days = daysByText.get(textKey);
        if (days) days.push(key);
        else daysByText.set(textKey, [key]);
      }
      const target = day.carriedTo?.[line.id];
      if (!target || target > dayKey) continue;
      const sources = sourcesByTarget.get(target);
      if (sources) sources.add(key);
      else sourcesByTarget.set(target, new Set([key]));
    }
  }
  return { daysByText, sourcesByTarget };
}

/**
 * Ergänzt die Tage über die `carriedTo`-Kette, wenn der Text unterwegs geändert
 * wurde: Ein Vortag gehört dazu, wenn seine Zeile auf einen bereits erkannten Tag
 * übernommen wurde. Die Kette läuft über die
 * einmal aufgebaute Zielindizierung, nicht über alle Zeilen aller Vortage.
 */
function chainDays(index: PriorDayIndex, seed: string[]): Set<string> {
  const known = new Set(seed);
  const queue = [...seed];
  for (const target of queue) {
    for (const source of index.sourcesByTarget.get(target) ?? []) {
      if (known.has(source)) continue;
      known.add(source);
      queue.push(source);
    }
  }
  return known;
}

/**
 * Altersangaben für alle Zeilen eines Tages. Grundlage sind nur die geladenen
 * Tage davor; ein gespeicherter `carryCount` hat Vorrang, wenn er höher ist.
 * `derived` kennzeichnet die Herkunft, `sinceDayKey` macht sie nachvollziehbar.
 */
export function carryAgesForDay(store: DaySlipStore, dayKey: string): Record<string, CarryAge> {
  const day = store[dayKey];
  if (!day) return {};
  const index = indexPriorDays(store, dayKey);
  const ages: Record<string, CarryAge> = {};
  for (const line of extractLinesFromHtml(day.html)) {
    const stored = carriedTimes(day, line.id);
    // Eine neu angelegte Zeile hat eine eigene Identität. Gleicher Text auf
    // alten Zetteln oder die Übernahme einer anderen Zeile am selben Tag sind
    // kein Beleg dafür, dass diese Zeile mitgenommen wurde.
    const addedToday = day.lineTimestamps?.[line.id]?.addedAt.startsWith(dayKey) ?? false;
    const seed = stored > 0 || addedToday ? [] : index.daysByText.get(lineTextKey(line.text)) ?? [];
    const days = seed.length ? chainDays(index, seed) : new Set<string>();
    const derivedCount = days.size;
    const count = Math.max(stored, derivedCount);
    if (count === 0) continue;
    const sinceDayKey = [...days].sort()[0];
    // Ein Vortag mit ausdrücklichem carriedTo auf einen erkannten Tag oder auf
    // heute bestätigt die Kette, auch wenn sein Text unterwegs geändert wurde.
    const carriedTo = [...days].some(candidate => index.sourcesByTarget.has(candidate));
    ages[line.id] = {
      count,
      derived: derivedCount > stored,
      ...(sinceDayKey ? { sinceDayKey } : {}),
      ...(derivedCount ? { evidence: carriedTo ? "carriedTo" : "text" } : {}),
    };
  }
  return ages;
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

/** Wie `staleCarryLines`, aber mit gespeicherten und aus Vortagen abgeleiteten Altern. */
export function staleCarryAgeLines(
  day: DaySlipDayData | undefined,
  ages: Record<string, CarryAge>,
  threshold = STALE_CARRY_THRESHOLD,
): StaleCarryAgeLine[] {
  if (!day) return [];
  const done = new Set([...(day.struckLineIds ?? []), ...(day.struckLines ?? [])]);
  const resolved = new Set((day.resolved ?? []).map(item => item.lineId));
  return extractLinesFromHtml(day.html)
    .map(line => {
      const age = ages[line.id];
      return {
        id: line.id,
        text: line.text,
        count: age?.count ?? 0,
        derived: age?.derived ?? false,
        ...(age?.sinceDayKey ? { sinceDayKey: age.sinceDayKey } : {}),
      };
    })
    .filter(line => line.count >= Math.max(1, threshold) && !done.has(line.id) && !resolved.has(line.id));
}
