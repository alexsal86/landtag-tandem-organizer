import { parseISO, startOfDay } from "date-fns";
import { supabase } from "@/integrations/supabase/client";

export interface HandoverItemState {
  completed: boolean;
  due_on: string | null;
}

/** Offen und Frist überschritten? Frist ist der Tag vor Urlaubsbeginn. */
export function isHandoverOverdue(item: HandoverItemState, today: Date = new Date()): boolean {
  if (item.completed || !item.due_on) return false;
  return parseISO(item.due_on) < startOfDay(today);
}

export function handoverOpenCount(items: HandoverItemState[]): number {
  return items.filter((item) => !item.completed).length;
}

export interface ReturnDeadline {
  status: string;
  dueDate: string | null;
}

/**
 * Fristen, die während der Abwesenheit liefen: offen und im Zeitraum
 * [start, end] fällig. Abgeschlossene oder stornierte zählen nicht.
 */
export function deadlinesDuringAbsence(
  deadlines: ReturnDeadline[],
  window: { start: string; end: string },
): ReturnDeadline[] {
  return deadlines.filter((deadline) => {
    if (!deadline.dueDate) return false;
    if (deadline.status === "done" || deadline.status === "cancelled") return false;
    return deadline.dueDate >= window.start && deadline.dueDate <= window.end;
  });
}

export interface HandoverItem {
  item_id: string;
  label: string;
  description: string | null;
  assigned_to: string | null;
  assignee_name: string | null;
  due_on: string | null;
  completed: boolean;
  completed_at: string | null;
  note: string | null;
}

/** Lädt die Übergabe-Punkte eines Antrags (Antragsteller, Vertretung und Führungskraft). */
export async function fetchLeaveHandover(leaveId: string): Promise<HandoverItem[]> {
  const { data, error } = await supabase.rpc("leave_handover_items", { _leave_id: leaveId });
  if (error) throw error;
  return (data ?? []) as HandoverItem[];
}
