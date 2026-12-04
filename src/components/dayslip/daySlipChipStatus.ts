import type { LinkedEntityStatus } from "./daySlipLinkStatus";

/**
 * Anzeigestatus eines verknüpften Chips. Die Typfarbe bleibt bestehen; der Status
 * sagt zusätzlich, ob der Punkt erledigt ist oder eine Frist drückt.
 */
export type DaySlipChipStatus = "done" | "overdue" | "today" | null;

export const DAY_SLIP_CHIP_STATUS_LABELS: Record<Exclude<DaySlipChipStatus, null>, string> = {
  done: "erledigt",
  overdue: "überfällig",
  today: "heute fällig",
};

/**
 * Nur offene Ziele zeigen eine Frist; erledigte haben Vorrang, gelöschte und
 * künftige Fristen bleiben ohne Zusatz. Verglichen wird mit dem heutigen Tag,
 * damit auch ein vergangener Zettel „überfällig“ meldet.
 */
export function daySlipChipStatus(input: {
  done?: boolean;
  state?: LinkedEntityStatus;
  dueDay?: string | null;
  todayKey: string;
}): DaySlipChipStatus {
  if (input.done || input.state === "done") return "done";
  if (input.state === "deleted") return null;
  const due = input.dueDay;
  if (!due) return null;
  if (due < input.todayKey) return "overdue";
  if (due === input.todayKey) return "today";
  return null;
}
