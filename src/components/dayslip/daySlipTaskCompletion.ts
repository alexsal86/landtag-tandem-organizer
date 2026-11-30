import { supabase } from "@/integrations/supabase/client";

/** Keep the original task and its links. The status transition drives its existing database workflows. */
export async function completeDaySlipTask(tenantId: string, taskId: string): Promise<void> {
  const { data, error } = await supabase.from("tasks")
    .update({ status: "completed", progress: 100 })
    .eq("tenant_id", tenantId)
    .eq("id", taskId)
    .not("status", "in", "(completed,archived,cancelled,canceled)")
    .select("id")
    .maybeSingle();
  if (error) throw error;
  if (data) return;

  // A concurrent completion or a retry after a lost response still counts as success.
  const { data: completed, error: readError } = await supabase.from("tasks")
    .select("id")
    .eq("tenant_id", tenantId)
    .eq("id", taskId)
    .eq("status", "completed")
    .maybeSingle();
  if (readError) throw readError;
  if (!completed) throw new Error("Die Aufgabe ist nicht mehr verfügbar oder kann nicht abgeschlossen werden.");
}
