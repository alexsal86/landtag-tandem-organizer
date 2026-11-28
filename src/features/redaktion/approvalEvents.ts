/** Aktionen des append-only-Protokolls `social_content_approval_events`. */
export type ApprovalEventAction = "submitted" | "approved" | "rejected" | "reopened" | "reset";

export const APPROVAL_EVENT_LABELS: Record<ApprovalEventAction, string> = {
  submitted: "Zur Freigabe eingereicht",
  approved: "Freigegeben",
  rejected: "Änderungswunsch",
  reopened: "Freigabe wieder geöffnet",
  reset: "Freigabe zurückgesetzt",
};

export const APPROVAL_STATE_LABELS: Record<string, string> = {
  draft: "Entwurf",
  pending_approval: "Angefragt",
  approved: "Freigegeben",
  rejected: "Abgelehnt",
};

export const approvalEventLabel = (action: string | null | undefined): string =>
  (action && APPROVAL_EVENT_LABELS[action as ApprovalEventAction]) || action || "Ereignis";

export const approvalStateLabel = (state: string | null | undefined): string =>
  (state && APPROVAL_STATE_LABELS[state]) || state || "";

/** Zustandswechsel eines Ereignisses, z. B. „Entwurf → Angefragt“. */
export function approvalEventTransition(event: { from_state?: string | null; to_state?: string | null }): string {
  const from = approvalStateLabel(event.from_state);
  const to = approvalStateLabel(event.to_state);
  if (!from || !to) return from || to;
  return `${from} → ${to}`;
}

/** Neueste Entscheidung zuerst; gleiche Zeitstempel bleiben in stabiler Reihenfolge. */
export function sortApprovalEventsNewestFirst<T extends { id: string; created_at: string }>(events: readonly T[]): T[] {
  return [...events].sort((a, b) => {
    const delta = new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    return Number.isNaN(delta) || delta === 0 ? a.id.localeCompare(b.id) : delta;
  });
}
