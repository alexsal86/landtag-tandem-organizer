import { supabase } from "@/integrations/supabase/client";
import { exportId, legacyExportId } from "./daySlipState";
import type { DaySlipSource, TaskOptions } from "./dayslipTypes";

export type ExportTarget = "note" | "task" | "decision";

export const isExportTarget = (target: string): target is ExportTarget =>
  target === "note" || target === "task" || target === "decision";

export type ExportTargetInput = {
  userId: string;
  tenantId: string;
  dayKey: string;
  lineId: string;
  text: string;
  target: ExportTarget;
  taskOptions?: TaskOptions;
  entityId?: string;
  /** A linked source of the same type is already the destination, not a new record to duplicate. */
  existingSource?: DaySlipSource;
  /** Notizen entstehen nur über den zentralen Schreibpfad; authenticated hat kein INSERT-Recht (Audit QN-14). */
  notes?: ExportNoteWriter;
};

export type ExportNoteWriter = {
  /** Legt die Notiz mit fester ID sofort auf dem Server an (idempotent über die ID). */
  createNow: (noteId: string, input: { title: string; content: string }) => Promise<unknown>;
};

/**
 * Creates the destination for one day-slip line, or returns the existing one.
 * The primary key is derived from account, tenant, day, line and target, so a retry after a
 * lost response finds the committed record instead of creating a second one. Der Lookup ist
 * zusätzlich am Mandanten gefiltert: eine ID aus einem anderen Büro darf nie als Ziel gelten.
 */
export async function createExportTarget(input: ExportTargetInput): Promise<string> {
  const { userId, tenantId, dayKey, lineId, text, target, taskOptions, existingSource, notes } = input;
  const find = (candidate: string) => target === "task"
    ? supabase.from("tasks").select("id").eq("id", candidate).eq("user_id", userId).eq("tenant_id", tenantId).maybeSingle()
    : target === "note"
      ? supabase.from("quick_notes").select("id").eq("id", candidate).eq("user_id", userId).eq("tenant_id", tenantId).maybeSingle()
      : supabase.from("task_decisions").select("id").eq("id", candidate).eq("created_by", userId).eq("tenant_id", tenantId).maybeSingle();
  // Eine Verknüpfung darf nur ein Ziel desselben Büros wiederverwenden. Der Zettel ist
  // zwar am Mandanten gespeichert, aber eine aus der alten, kontolosen Kopie übernommene
  // Verknüpfung kann auf einen fremden Datensatz zeigen; der würde sonst still zum Ziel.
  const findLinked = (candidate: string) => target === "task"
    ? supabase.from("tasks").select("id").eq("id", candidate).eq("tenant_id", tenantId).maybeSingle()
    : target === "note"
      ? supabase.from("quick_notes").select("id").eq("id", candidate).eq("user_id", userId).eq("tenant_id", tenantId).maybeSingle()
      : supabase.from("task_decisions").select("id").eq("id", candidate).eq("tenant_id", tenantId).maybeSingle();
  if (existingSource?.type === target) {
    const linked = await findLinked(existingSource.id);
    if (linked.error) throw linked.error;
    if (linked.data) return existingSource.id;
  }
  const id = input.entityId ?? await exportId(userId, tenantId, dayKey, lineId, target);
  // Vor der Mandanten-Trennung abgeleitete Schlüssel weiter finden, aber nie neu anlegen.
  const previousId = input.entityId ? null : await legacyExportId(userId, dayKey, lineId, target);
  const found = await find(id);
  if (found.error) throw found.error;
  if (found.data) return id;
  if (previousId && previousId !== id) {
    const previous = await find(previousId);
    if (previous.error) throw previous.error;
    if (previous.data) return previousId;
  }
  const title = text.replace(/^!{1,2}\s*/, "").trim();
  if (!title) throw new Error("Der Eintrag benötigt einen Titel.");
  const description = `Aus Tageszettel (${dayKey})`;
  // Notizen laufen über den zentralen Schreibpfad: authenticated darf nicht mehr direkt in
  // quick_notes einfügen, und der Ausgangskorb hält die Anlage offlinefähig und quittiert.
  if (target === "note") {
    if (!notes) throw new Error("Für ein Notiz-Ziel fehlt der zentrale Notiz-Schreibpfad.");
    try {
      await notes.createNow(id, { title, content: description });
    } catch (error) {
      // Ein paralleler Lauf kann dieselbe ID bereits angelegt haben; dann ist das Ziel erreicht.
      if ((error as { code?: string } | null)?.code !== "23505") throw error;
      const concurrent = await find(id);
      if (concurrent.error || !concurrent.data) throw error;
    }
    return id;
  }
  const response = target === "task"
    ? await supabase.from("tasks").insert({ id, user_id: userId, tenant_id: tenantId, title, description, status: "todo", priority: text.startsWith("!!") ? "high" : "medium", category: "personal", assigned_to: taskOptions?.assignedTo || userId, due_date: taskOptions?.dueDate ? new Date(`${taskOptions.dueDate}T12:00:00`).toISOString() : null })
    : await supabase.from("task_decisions").insert({ id, created_by: userId, tenant_id: tenantId, title, description, status: "open" });
  if (response.error) {
    // Concurrent creation or a response lost on a previous attempt: verify the exact destination.
    if (response.error.code !== "23505") throw response.error;
    const concurrent = await find(id);
    if (concurrent.error || !concurrent.data) throw response.error;
  }
  return id;
}
