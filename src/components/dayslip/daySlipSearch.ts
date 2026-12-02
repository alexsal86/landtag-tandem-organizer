import { extractLinesFromHtml, type DaySlipDayData, type DaySlipSource } from "./dayslipTypes";

export type DaySlipSearchStatus = "open" | "done" | "assigned" | "snoozed" | "archived";
export type DaySlipSearchEntityType = DaySlipSource["type"];

export type DaySlipSearchFilters = {
  query: string;
  from?: string;
  to?: string;
  status?: DaySlipSearchStatus;
  entity?: DaySlipSearchEntityType;
};

export type DaySlipSearchEntity = { type: DaySlipSearchEntityType; id: string };

export type DaySlipSearchHit = {
  dayKey: string;
  lineId: string;
  text: string;
  status: DaySlipSearchStatus;
  entity?: DaySlipSearchEntity;
  completedAt?: string;
};

export type DaySlipSearchGroup = {
  dayKey: string;
  completedAt?: string;
  hits: DaySlipSearchHit[];
};

export const DAY_SLIP_SEARCH_PAGE_SIZE = 25;
/** Seiten, die eine Anfrage höchstens nachlädt, wenn Filter viele Tage ausblenden. */
export const DAY_SLIP_SEARCH_MAX_PAGES = 4;

export const SEARCH_STATUS_LABELS: Record<DaySlipSearchStatus, string> = {
  open: "Offen",
  done: "Erledigt",
  assigned: "Zugewiesen",
  snoozed: "Wiedervorlage",
  archived: "Archiviert",
};

export const SEARCH_ENTITY_LABELS: Record<DaySlipSearchEntityType, string> = {
  task: "Aufgabe",
  note: "Notiz",
  case: "Vorgang",
  decision: "Entscheidung",
};

/** Eine Schreibweise für Suche und Hervorhebung: Kleinschreibung ohne diakritische Zeichen. */
export const normalizeSearchText = (value: string) =>
  value.toLocaleLowerCase("de-DE").normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/** Suchwörter ohne LIKE-Steuerzeichen, damit `%` und `_` wörtlich bleiben. */
export const searchTokens = (query: string): string[] =>
  normalizeSearchText(query).split(/\s+/).map(token => token.replace(/[%_\\]/g, "")).filter(Boolean);

/** Alle Wörter müssen im Text vorkommen; Teiltreffer mitten im Wort zählen. */
export function lineMatchesQuery(text: string, query: string): boolean {
  const tokens = searchTokens(query);
  if (tokens.length === 0) return true;
  const haystack = normalizeSearchText(text);
  return tokens.every(token => haystack.includes(token));
}

const doneIdsFromHtml = (html: string): Set<string> => {
  if (!html.trim()) return new Set();
  const dom = new DOMParser().parseFromString(html, "text/html");
  return new Set(
    Array.from(dom.querySelectorAll('p[data-done="true"]'), line => line.getAttribute("data-line-id") ?? "").filter(Boolean),
  );
};

/**
 * Status einer Zeile. Eine Zuordnung (Notiz, Aufgabe, Entscheidung, Wiedervorlage,
 * Archiv) beschreibt die Zeile genauer als das bloße Häkchen: Sie gewinnt deshalb vor
 * „erledigt“, so wie die Zuordnung auch im Tagesabschluss getrennt gezählt wird.
 */
export function searchLineStatus(day: DaySlipDayData | undefined, lineId: string): DaySlipSearchStatus {
  const resolved = day?.resolved?.find(item => item.lineId === lineId);
  if (resolved) {
    if (resolved.target === "snoozed") return "snoozed";
    if (resolved.target === "archived") return "archived";
    return "assigned";
  }
  const struck = new Set(day?.struckLineIds ?? day?.struckLines ?? []);
  if (struck.has(lineId) || doneIdsFromHtml(day?.html ?? "").has(lineId)) return "done";
  return "open";
}

export function inDateRange(dayKey: string, from?: string, to?: string): boolean {
  if (from && dayKey < from) return false;
  if (to && dayKey > to) return false;
  return true;
}

/** Alle Zeilen eines Tages, die Suchtext, Zeitraum, Status und Entität erfüllen. */
export function searchDayLines(dayKey: string, day: DaySlipDayData | null | undefined, filters: DaySlipSearchFilters): DaySlipSearchHit[] {
  if (!day || !inDateRange(dayKey, filters.from, filters.to)) return [];
  const hits: DaySlipSearchHit[] = [];
  for (const line of extractLinesFromHtml(day.html)) {
    if (!lineMatchesQuery(line.text, filters.query)) continue;
    const status = searchLineStatus(day, line.id);
    if (filters.status && status !== filters.status) continue;
    const source = day.sources?.[line.id];
    if (filters.entity && source?.type !== filters.entity) continue;
    hits.push({
      dayKey,
      lineId: line.id,
      text: line.text,
      status,
      ...(source ? { entity: { type: source.type, id: source.id } } : {}),
      ...(day.completedAt ? { completedAt: day.completedAt } : {}),
    });
  }
  return hits;
}

/** Treffer tageweise und tageabsteigend, wie die Datenbank sie liefert. */
export function groupSearchHits(hits: DaySlipSearchHit[]): DaySlipSearchGroup[] {
  const groups = new Map<string, DaySlipSearchGroup>();
  for (const hit of hits) {
    const group = groups.get(hit.dayKey) ?? { dayKey: hit.dayKey, completedAt: hit.completedAt, hits: [] };
    group.hits.push(hit);
    groups.set(hit.dayKey, group);
  }
  return [...groups.values()].sort((a, b) => b.dayKey.localeCompare(a.dayKey));
}

export type SearchTextSegment = { text: string; match: boolean };

/** Zerlegt Text in Treffer und Rest, damit die Zeile in der Ergebnisliste lesbar bleibt. */
export function highlightSearchText(text: string, query: string): SearchTextSegment[] {
  const tokens = query.trim().split(/\s+/).filter(Boolean).sort((a, b) => b.length - a.length);
  if (tokens.length === 0) return [{ text, match: false }];
  const lower = text.toLocaleLowerCase("de-DE");
  const ranges: Array<[number, number]> = [];
  for (const token of tokens) {
    const needle = token.toLocaleLowerCase("de-DE");
    if (!needle) continue;
    let index = lower.indexOf(needle);
    while (index >= 0) {
      ranges.push([index, index + needle.length]);
      index = lower.indexOf(needle, index + needle.length);
    }
  }
  if (ranges.length === 0) return [{ text, match: false }];
  ranges.sort((a, b) => a[0] - b[0]);
  const merged: Array<[number, number]> = [];
  for (const range of ranges) {
    const last = merged[merged.length - 1];
    if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1]);
    else merged.push([...range]);
  }
  const segments: SearchTextSegment[] = [];
  let cursor = 0;
  for (const [start, end] of merged) {
    if (start > cursor) segments.push({ text: text.slice(cursor, start), match: false });
    segments.push({ text: text.slice(start, end), match: true });
    cursor = end;
  }
  if (cursor < text.length) segments.push({ text: text.slice(cursor), match: false });
  return segments;
}

