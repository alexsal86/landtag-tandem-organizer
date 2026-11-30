/**
 * Fachliche Prioritätsstufen des Arbeitsbereichs („Heute zuerst“).
 *
 * Eine Stufe ist die eine fachliche Entscheidung je Empfehlung: Aus ihr folgen Rang
 * (Sortierung und Fristband) und Anzeigegruppe. Anzeigetexte werden nicht aus Zahlen
 * abgeleitet, sondern gehören zu derselben Entscheidung, die die Stufe festlegt.
 *
 * Rang 6 (`beobachten`) ist bewusst schwächer als die normale Empfehlung ohne Frist:
 * Ein noch frischer Vorgang bleibt im Blick, verdrängt aber nichts.
 */
export const PRIORITY_LEVELS = {
  "heute-faellig": { rank: 0, group: "today" },
  freigabe: { rank: 1, group: "today" },
  dringend: { rank: 2, group: "today" },
  "eigener-schritt": { rank: 3, group: "additional" },
  "bald-faellig": { rank: 4, group: "additional" },
  wichtig: { rank: 5, group: "additional" },
  beobachten: { rank: 6, group: "additional" },
  "ohne-frist": { rank: 7, group: "additional" },
  aufraeumen: { rank: 8, group: "additional" },
} as const;

export type PriorityLevel = keyof typeof PRIORITY_LEVELS;
export type PriorityGroup = (typeof PRIORITY_LEVELS)[PriorityLevel]["group"];

export const levelRank = (level: PriorityLevel): number => PRIORITY_LEVELS[level].rank;

/** Die dringlichere der beiden Stufen – für Aufwertungen ohne Rangzahlen. */
export function moreUrgentLevel(a: PriorityLevel, b: PriorityLevel): PriorityLevel {
  return levelRank(a) <= levelRank(b) ? a : b;
}

/** Fristband (heute, bis übermorgen, später) als benannte Stufe. */
export function levelForDeadline(rank: 0 | 4 | 7): PriorityLevel {
  return rank === 0 ? "heute-faellig" : rank === 4 ? "bald-faellig" : "ohne-frist";
}

/** Stufe einer Freigabe-Empfehlung, die ihr Fristband bereits kennt. */
export function levelForRecommendation(rank: 0 | 4 | 5): PriorityLevel {
  return rank === 0 ? "heute-faellig" : rank === 4 ? "bald-faellig" : "wichtig";
}
