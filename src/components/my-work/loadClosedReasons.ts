import { supabase } from "@/integrations/supabase/client";
import {
  caseClosureReason, closedSubject, noteClosureReason, taskClosureReason,
  type CaseClosureRow, type ClosedReason, type ClosedSubject, type NoteClosureRow, type TaskClosureRow,
} from "./closedPriorities";

const unique = (values: string[]) => [...new Set(values)];

/**
 * Belegt die Gründe für verschwundene Empfehlungen bei den Quellen selbst. Nur die
 * betroffenen Zeilen werden gelesen; ein Ladefehler oder eine nicht mehr lesbare Zeile
 * liefert bewusst keinen Grund statt eines falschen.
 */
export async function loadClosedReasons(
  entryIds: readonly string[],
  { userId, now, snoozedUntil }: { userId: string; now: number; snoozedUntil?: Record<string, string> },
): Promise<Map<string, ClosedReason>> {
  const subjects = entryIds
    .map(entryId => ({ entryId, subject: closedSubject(entryId) }))
    .filter((entry): entry is { entryId: string; subject: ClosedSubject } => entry.subject !== null);
  const idsOf = (kind: ClosedSubject["kind"]) => unique(subjects.filter(entry => entry.subject.kind === kind)
    .map(entry => entry.subject.id));
  const taskIds = idsOf("task");
  const caseIds = idsOf("case");
  const noteIds = idsOf("note");
  const reasons = new Map<string, ClosedReason>();

  const [tasks, cases, notes] = await Promise.all([
    taskIds.length
      ? supabase.from("tasks").select("id, status, assigned_to, user_id, ball_assignee_id, stafette_resume_on, task_assignees(user_id)").in("id", taskIds)
      : null,
    caseIds.length
      ? supabase.from("case_items").select("id, status, ball_owner, owner_user_id, next_action_label, next_action_due_at, next_action_assignee_id").in("id", caseIds)
      : null,
    noteIds.length
      ? supabase.from("quick_notes").select("id, is_archived, follow_up_date").in("id", noteIds)
      : null,
  ]);

  const bySubject = new Map<string, ClosedReason>();
  if (tasks && !tasks.error) {
    for (const row of (tasks.data ?? []) as unknown as TaskClosureRow[]) {
      bySubject.set(`task:${row.id}`, taskClosureReason(row, { userId, now, snoozedUntil: snoozedUntil?.[row.id] }));
    }
  }
  if (cases && !cases.error) {
    for (const row of (cases.data ?? []) as unknown as CaseClosureRow[]) {
      bySubject.set(`case:${row.id}`, caseClosureReason(row, { userId, now }));
    }
  }
  if (notes && !notes.error) {
    for (const row of (notes.data ?? []) as unknown as NoteClosureRow[]) {
      bySubject.set(`note:${row.id}`, noteClosureReason(row, { userId, now }));
    }
  }
  for (const { entryId, subject } of subjects) {
    const reason = bySubject.get(`${subject.kind}:${subject.id}`);
    if (reason) reasons.set(entryId, reason);
  }
  return reasons;
}
