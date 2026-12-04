import { daySlipLinePriority } from "@/components/lexical/DaySlipLineNode";
import type { DaySlipLineEntry, DaySlipSource } from "./dayslipTypes";

export const DAY_SLIP_FILTERS = [
  ["all", "Alle"],
  ["urgent", "Dringend"],
  ["linked", "Verknüpft"],
  ["open", "Offen"],
] as const;

export const DAY_SLIP_GROUPS = [
  ["urgent", "Dringend"],
  ["linked", "Verknüpft"],
  ["other", "Weitere"],
] as const;

export type DaySlipFilter = typeof DAY_SLIP_FILTERS[number][0];
type DaySlipGroup = typeof DAY_SLIP_GROUPS[number][0];

export function getDaySlipList(
  entries: DaySlipLineEntry[],
  sources: Record<string, DaySlipSource> | undefined,
  openIds: ReadonlySet<string>,
  doneIds: ReadonlySet<string>,
) {
  return entries.map(entry => {
    const priority = daySlipLinePriority(entry.text);
    const source = sources?.[entry.id];
    const group: DaySlipGroup = priority ? "urgent" : source ? "linked" : "other";
    return { ...entry, priority, source, group, open: openIds.has(entry.id), done: doneIds.has(entry.id) };
  });
}

export type DaySlipListEntry = ReturnType<typeof getDaySlipList>[number];

export type DaySlipListPrefs = { filter: DaySlipFilter; grouped: boolean };

/**
 * Zuletzt gewählter Filter und Ansicht, pro Nutzer gespeichert. Beschädigte oder
 * unbekannte Werte fallen einzeln auf den Standard zurück (Alle, gruppiert).
 */
export function parseDaySlipListPrefs(raw: string | null | undefined): DaySlipListPrefs {
  const fallback: DaySlipListPrefs = { filter: "all", grouped: true };
  if (!raw) return fallback;
  try {
    const value = JSON.parse(raw) as { filter?: unknown; grouped?: unknown } | null;
    const filter = DAY_SLIP_FILTERS.find(([key]) => key === value?.filter)?.[0] ?? fallback.filter;
    return { filter, grouped: typeof value?.grouped === "boolean" ? value.grouped : fallback.grouped };
  } catch {
    return fallback;
  }
}

export function serializeDaySlipListPrefs(prefs: DaySlipListPrefs): string {
  return JSON.stringify(prefs);
}

export function matchesDaySlipFilter(entry: DaySlipListEntry, filter: DaySlipFilter) {
  switch (filter) {
    case "urgent": return !!entry.priority;
    case "linked": return !!entry.source;
    case "open": return entry.open;
    default: return true;
  }
}
