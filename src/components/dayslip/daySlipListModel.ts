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

export function matchesDaySlipFilter(entry: DaySlipListEntry, filter: DaySlipFilter) {
  switch (filter) {
    case "urgent": return !!entry.priority;
    case "linked": return !!entry.source;
    case "open": return entry.open;
    default: return true;
  }
}
