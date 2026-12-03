import { extractLinesFromHtml, formatDate, formatTimeStamp, type DaySlipDayData, type DaySlipSource } from "./dayslipTypes";

/**
 * Verlauf einer Zeile, abgeleitet aus den vorhandenen Tagesdaten.
 *
 * Es gibt keine eigene Verlaufstabelle: Anlage- und Hakenzeitpunkt, Verschiebung,
 * Verknüpfung und Zuordnung liegen bereits am Tag. Diese Funktion macht daraus
 * eine lesbare Reihenfolge – ohne etwas zu erfinden, was nicht gespeichert ist.
 */

export type DaySlipLineHistoryKind = "added" | "done" | "moved" | "linked" | "planned" | "snoozed" | "archived" | "error";

export type DaySlipLineHistoryEntry = {
  /** Sortierschlüssel; fehlt bei Einträgen ohne Zeitpunkt. */
  at?: string;
  kind: DaySlipLineHistoryKind;
  text: string;
};

const SOURCE_LABELS: Record<DaySlipSource["type"], string> = {
  task: "Aufgabe",
  note: "Notiz",
  case: "Vorgang",
  decision: "Entscheidung",
};

const TARGET_LABELS = {
  task: "Aufgabe",
  note: "Notiz",
  decision: "Entscheidung",
} as const;

export function daySlipLineHistory(day: DaySlipDayData | undefined, lineId: string): DaySlipLineHistoryEntry[] {
  if (!day) return [];
  const entries: DaySlipLineHistoryEntry[] = [];
  const line = extractLinesFromHtml(day.html).find(item => item.id === lineId);
  if (!line) return [];
  const stamp = day.lineTimestamps?.[lineId];
  if (stamp?.addedAt) entries.push({ at: stamp.addedAt, kind: "added", text: `Angelegt um ${formatTimeStamp(stamp.addedAt)}` });
  if (stamp?.checkedAt) entries.push({ at: stamp.checkedAt, kind: "done", text: `Abgehakt um ${formatTimeStamp(stamp.checkedAt)}` });

  const carried = day.carriedTo?.[lineId];
  if (carried) entries.push({ kind: "moved", text: `Auf ${formatDate(carried)} verschoben` });

  const source = day.sources?.[lineId];
  if (source) {
    const detail = source.nextActionLabel ? ` („${source.nextActionLabel}“)` : "";
    entries.push({ kind: "linked", text: `Verknüpft mit ${SOURCE_LABELS[source.type]}${detail}` });
  }

  const resolution = day.resolved?.find(item => item.lineId === lineId);
  if (resolution) {
    if (resolution.target === "snoozed") {
      const until = resolution.snoozeUntil ? ` am ${formatDate(resolution.snoozeUntil)}` : "";
      const note = resolution.snoozeNote?.trim() ? `: ${resolution.snoozeNote.trim()}` : "";
      entries.push({ kind: "snoozed", text: `Wiedervorlage${until}${note}` });
    } else if (resolution.target === "archived") {
      entries.push({ kind: "archived", text: "Archiviert" });
    } else {
      const label = TARGET_LABELS[resolution.target];
      entries.push({
        kind: resolution.persisted ? "linked" : "planned",
        text: resolution.persisted ? `Als ${label} übernommen` : `Als ${label} vorgemerkt – noch nicht angelegt`,
      });
    }
    if (resolution.error) entries.push({ kind: "error", text: `Fehler: ${resolution.error}` });
  }

  return entries
    .map((entry, index) => ({ entry, index }))
    .sort((left, right) => (left.entry.at ?? "~").localeCompare(right.entry.at ?? "~") || left.index - right.index)
    .map(item => item.entry);
}
