import type { DaySlipSource } from "./dayslipTypes";
import { toDayKey } from "./dayslipTypes";

/**
 * Gemeinsame Statusregeln für verknüpfte Tageszettelzeilen.
 *
 * Live-Ereignis, Nachladen beim Start/Fokus und Selbsttest dürfen nicht zu
 * unterschiedlichen Ergebnissen kommen. Deshalb entscheidet nur diese Stelle,
 * ob ein verknüpftes Objekt offen, erledigt oder gelöscht ist; die Sofortmarkierung
 * im Realtime-Pfad und der vollständige Abgleich nutzen dieselbe Regel.
 */

export type LinkedEntityStatus = "open" | "done" | "deleted";

const asString = (value: unknown): string | null => (typeof value === "string" && value ? value : null);

/**
 * Die Regeln folgen dem tatsächlichen Schema, nicht Vermutungen:
 *
 * - `tasks.status` ist freier Text; systemweit gilt `completed` als erledigt
 *   (so filtern auch die Aufgaben-RPCs). `cancelled`/`archived` sind abgeschlossen,
 *   aber nicht „erledigt“ und setzen deshalb kein Häkchen.
 * - `quick_notes` trägt `deleted_at` (gelöscht) und sowohl `is_archived` als auch
 *   `archived_at` (archiviert = erledigt).
 * - `case_items.status` ist `case_item_status`: neu, in_klaerung,
 *   antwort_ausstehend, erledigt, archiviert.
 * - `task_decisions.status` erlaubt laut `task_decisions_status_check` nur
 *   `active`, `open` und `archived`; das Ergebnis liegt in den Antworten.
 *   Abgeschlossen ist die Entscheidung deshalb nur über `archived`/`archived_at`.
 */
export function linkedEntityStatus(type: DaySlipSource["type"], row: Record<string, unknown>): LinkedEntityStatus {
  switch (type) {
    case "task":
      return row.status === "completed" ? "done" : "open";
    case "note":
      return row.deleted_at ? "deleted" : row.is_archived === true || row.archived_at ? "done" : "open";
    case "case":
      return row.status === "erledigt" || row.status === "archiviert" ? "done" : "open";
    case "decision":
      return row.archived_at || row.status === "archived" ? "done" : "open";
  }
}

/** Fristen können als Kalendertag oder als Zeitstempel gespeichert sein. */
export function dueDayOf(value: unknown): string | null {
  const raw = asString(value);
  if (!raw) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : toDayKey(parsed);
}
