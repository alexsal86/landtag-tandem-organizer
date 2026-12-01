import { supabase } from "@/integrations/supabase/client";
import { toDayKey } from "./dayslipTypes";
import { linkKey, type LinkedEntityState, type LinkedEntityStates, type LinkedIds } from "./daySlipReconcile";

/**
 * Lädt den aktuellen Serverstand aller verknüpften Objekte eines Tageszettels.
 * Jede Abfrage ist am Mandanten (bei Notizen zusätzlich am Konto) gebunden; eine Zeile,
 * die eine erfolgreiche Abfrage nicht zurückgibt, gilt als gelöscht oder nicht mehr
 * zugänglich – dann löst der Abgleich die Verknüpfung. IDs werden gebündelt, damit auch
 * viele verknüpfte Zeilen nicht an der URL-Länge scheitern.
 */

type Row = Record<string, unknown>;

const CHUNK = 100;

const asString = (value: unknown): string | null => (typeof value === "string" && value ? value : null);
const chunks = <T,>(items: T[], size = CHUNK): T[][] => {
  const result: T[][] = [];
  for (let index = 0; index < items.length; index += size) result.push(items.slice(index, index + size));
  return result;
};

/** Fristen können als Kalendertag oder als Zeitstempel gespeichert sein. */
export function dueDayOf(value: unknown): string | null {
  const raw = asString(value);
  if (!raw) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : toDayKey(parsed);
}

export async function loadLinkedStates(input: {
  userId: string;
  tenantId: string;
  ids: LinkedIds;
}): Promise<{ states: LinkedEntityStates; error?: unknown }> {
  const { userId, tenantId, ids } = input;
  const states = new Map<string, LinkedEntityState>();
  if (Object.values(ids).every(list => list.length === 0)) return { states };

  const tasks: Row[] = [];
  const notes: Row[] = [];
  const cases: Row[] = [];
  const decisions: Row[] = [];

  for (const part of chunks(ids.task)) {
    const { data, error } = await supabase.from("tasks").select("id,status,due_date").eq("tenant_id", tenantId).in("id", part);
    if (error) return { states, error };
    tasks.push(...(data ?? []));
  }
  for (const part of chunks(ids.note)) {
    const { data, error } = await supabase.from("quick_notes").select("id,is_archived,deleted_at,follow_up_date").eq("user_id", userId).eq("tenant_id", tenantId).in("id", part);
    if (error) return { states, error };
    notes.push(...(data ?? []));
  }
  for (const part of chunks(ids.case)) {
    const { data, error } = await supabase.from("case_items").select("id,status,next_action_label,due_at").eq("tenant_id", tenantId).in("id", part);
    if (error) return { states, error };
    cases.push(...(data ?? []));
  }
  for (const part of chunks(ids.decision)) {
    const { data, error } = await supabase.from("task_decisions").select("id,status,archived_at,response_deadline").eq("tenant_id", tenantId).in("id", part);
    if (error) return { states, error };
    decisions.push(...(data ?? []));
  }

  tasks.forEach(row => {
    const id = asString(row.id);
    if (!id) return;
    states.set(linkKey("task", id), {
      type: "task",
      id,
      state: row.status === "completed" ? "done" : "open",
      dueDay: dueDayOf(row.due_date),
    });
  });
  notes.forEach(row => {
    const id = asString(row.id);
    if (!id) return;
    states.set(linkKey("note", id), {
      type: "note",
      id,
      state: row.deleted_at ? "deleted" : row.is_archived === true ? "done" : "open",
      dueDay: dueDayOf(row.follow_up_date),
    });
  });
  cases.forEach(row => {
    const id = asString(row.id);
    if (!id) return;
    states.set(linkKey("case", id), {
      type: "case",
      id,
      state: row.status === "erledigt" || row.status === "archiviert" ? "done" : "open",
      nextActionLabel: asString(row.next_action_label),
      // Frist, für die die Erinnerungszeile entstanden ist (die Abfrage nutzt `due_at`).
      dueDay: dueDayOf(row.due_at),
    });
  });
  decisions.forEach(row => {
    const id = asString(row.id);
    if (!id) return;
    states.set(linkKey("decision", id), {
      type: "decision",
      id,
      // 'resolved' gibt es im Schema nicht: entschieden ist eine Entscheidung, wenn sie
      // archiviert oder mit einem Ergebnis abgeschlossen wurde.
      state: row.archived_at || ["archived", "approved", "rejected", "withdrawn", "resolved"].includes(String(row.status)) ? "done" : "open",
      dueDay: dueDayOf(row.response_deadline),
    });
  });

  // Erfolgreich abgefragt, aber nicht zurückgegeben: gelöscht oder nicht mehr sichtbar.
  for (const type of ["task", "note", "case", "decision"] as const) {
    for (const id of ids[type]) {
      const key = linkKey(type, id);
      if (!states.has(key)) states.set(key, { type, id, state: "deleted" });
    }
  }
  return { states };
}
