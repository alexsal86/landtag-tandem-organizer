import { supabase } from "@/integrations/supabase/client";
import { linkKey, type LinkedEntityState, type LinkedEntityStates, type LinkedIds } from "./daySlipReconcile";
import { dueDayOf, linkedEntityStatus } from "./daySlipLinkStatus";

/**
 * Lädt den aktuellen Serverstand aller verknüpften Objekte eines Tageszettels.
 * Jede Abfrage ist am Mandanten (bei Notizen zusätzlich am Konto) gebunden; eine Zeile,
 * die eine erfolgreiche Abfrage nicht zurückgibt, gilt als gelöscht oder nicht mehr
 * zugänglich – dann löst der Abgleich die Verknüpfung. IDs werden gebündelt, damit auch
 * viele verknüpfte Zeilen nicht an der URL-Länge scheitern.
 *
 * Schlägt eine Abfrage fehl, wird der Teilstand samt Fehler zurückgegeben. Der Aufrufer
 * wendet ihn nicht an: Ein Netzfehler darf keine Verknüpfung lösen.
 */

type Row = Record<string, unknown>;

const CHUNK = 100;

const asString = (value: unknown): string | null => (typeof value === "string" && value ? value : null);
const chunks = <T,>(items: T[], size = CHUNK): T[][] => {
  const result: T[][] = [];
  for (let index = 0; index < items.length; index += size) result.push(items.slice(index, index + size));
  return result;
};

export { dueDayOf };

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

  // Der Status kommt aus derselben Regel wie die Live-Markierung, damit ein Ereignis und
  // der nachgeholte Abgleich nie zu unterschiedlichen Häkchen kommen.
  tasks.forEach(row => {
    const id = asString(row.id);
    if (!id) return;
    states.set(linkKey("task", id), {
      type: "task",
      id,
      state: linkedEntityStatus("task", row),
      dueDay: dueDayOf(row.due_date),
    });
  });
  notes.forEach(row => {
    const id = asString(row.id);
    if (!id) return;
    states.set(linkKey("note", id), {
      type: "note",
      id,
      state: linkedEntityStatus("note", row),
      dueDay: dueDayOf(row.follow_up_date),
    });
  });
  cases.forEach(row => {
    const id = asString(row.id);
    if (!id) return;
    states.set(linkKey("case", id), {
      type: "case",
      id,
      state: linkedEntityStatus("case", row),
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
      state: linkedEntityStatus("decision", row),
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
