import { berlinDayKey } from "@/utils/berlinDate";
import { isOnResubmission, type TriageItem } from "@/features/cases/items/ball";

/**
 * Warum eine Empfehlung aus „Heute zuerst“ verschwunden ist. Ein Grund wird nur belegt,
 * wenn die Quelle ihn selbst hergibt: Abschlussstatus, Zuständigkeitswechsel oder eine
 * gesetzte Wiedervorlage. Fehlt dieser Beleg, bleibt der Nachweis ohne Zuordnung – lieber
 * kein Grund als ein geratener.
 */
export type ClosedReason = "erledigt" | "uebergeben" | "zurueckgestellt" | "nicht_mehr_relevant";

export const CLOSED_REASON_LABELS: Record<ClosedReason, string> = {
  erledigt: "Erledigt",
  uebergeben: "Übergeben",
  zurueckgestellt: "Zurückgestellt",
  nicht_mehr_relevant: "Nicht mehr relevant",
};

export type ClosedSubject = { kind: "task" | "case" | "note"; id: string };

/** Welche Quelle den Eintrag getragen hat – abgeleitet aus der Empfehlungs-ID. */
export function closedSubject(entryId: string): ClosedSubject | null {
  const [head, second, third, ...rest] = entryId.split(":");
  if (rest.length) return null;
  if (head === "clarify" && (second === "task" || second === "case") && third) {
    return { kind: second, id: third };
  }
  if (head === "deadline" && third) {
    if (second === "note") return { kind: "note", id: third };
    if (second === "case" || second === "caseAction") return { kind: "case", id: third };
    return null;
  }
  if ((head === "task" || head === "case") && second && !third) return { kind: head, id: second };
  return null;
}

export type ClosureEvidence = {
  /** Die Quelle ist noch lesbar; ohne sie lässt sich nichts belegen. */
  found: boolean;
  /** Abschlussstatus der Quelle (erledigt, archiviert, abgesagt). */
  closed?: boolean;
  /** Bewusst zurückgestellt: Snooze, Ruhend-Status oder Wiedervorlage in der Zukunft. */
  onHold?: boolean;
  /** Liegt die Sache weiterhin bei mir? `false` belegt eine Übergabe. */
  mine?: boolean;
};

/** Reihenfolge des Belegs: Abschluss vor Zurückstellung vor Übergabe vor Wegfall des Anlasses. */
export function closedReasonFor({ found, closed, onHold, mine }: ClosureEvidence): ClosedReason | null {
  if (!found) return null;
  if (closed) return "erledigt";
  if (onHold) return "zurueckgestellt";
  if (mine === false) return "uebergeben";
  return "nicht_mehr_relevant";
}

export const CLOSED_TASK_STATUS = ["completed", "archived", "cancelled", "canceled"];

const isFutureDay = (value: string | null | undefined, now: number) => {
  if (!value) return false;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return false;
  return berlinDayKey(parsed) > berlinDayKey(new Date(now));
};

export type ClosureContext = { userId: string; now: number; snoozedUntil?: string | null };

export type TaskClosureRow = {
  id: string;
  status: string | null;
  assigned_to: string | null;
  user_id: string | null;
  ball_assignee_id: string | null;
  stafette_resume_on: string | null;
  task_assignees?: { user_id: string }[] | null;
};

export type CaseClosureRow = TriageItem & { id: string; status: string | null };

export type NoteClosureRow = { id: string; is_archived: boolean | null; follow_up_date: string | null };

export function taskClosureReason(row: TaskClosureRow, { userId, now, snoozedUntil }: ClosureContext): ClosedReason {
  const mine = row.ball_assignee_id
    ? row.ball_assignee_id === userId
    : row.assigned_to === userId || row.user_id === userId
      || (row.task_assignees ?? []).some(assignee => assignee.user_id === userId);
  return closedReasonFor({
    found: true,
    closed: CLOSED_TASK_STATUS.includes(row.status ?? ""),
    onHold: isFutureDay(snoozedUntil, now) || isFutureDay(row.stafette_resume_on, now),
    mine,
  })!;
}

export function caseClosureReason(row: CaseClosureRow, { userId, now }: ClosureContext): ClosedReason {
  return closedReasonFor({
    found: true,
    closed: row.status === "erledigt" || row.status === "archiviert",
    onHold: row.ball_owner === "snoozed" || isOnResubmission(row, new Date(now)),
    mine: (row.next_action_assignee_id ?? row.owner_user_id) === userId,
  })!;
}

export function noteClosureReason(row: NoteClosureRow, { now }: ClosureContext): ClosedReason {
  return closedReasonFor({
    found: true,
    closed: Boolean(row.is_archived),
    onHold: isFutureDay(row.follow_up_date, now),
  })!;
}
