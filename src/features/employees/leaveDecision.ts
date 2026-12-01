/**
 * Regeln der Urlaubsentscheidung – dieselben Übergänge, die
 * `public.decide_leave_request` serverseitig prüft.
 *
 * Ein offener Antrag wird genehmigt oder abgelehnt. Eine Stornierungsanfrage
 * (`cancel_requested`) wird mit `cancelled` genehmigt oder mit `approved`
 * abgelehnt; sie kann nicht erneut „abgelehnt" werden. Bereits entschiedene
 * Anträge sind unveränderlich.
 */

export type LeaveDecision = "approved" | "rejected" | "cancelled";

export const allowedLeaveDecisions = (status: string | null | undefined): LeaveDecision[] => {
  if (status === "pending") return ["approved", "rejected"];
  if (status === "cancel_requested") return ["cancelled", "approved"];
  return [];
};

export const isLeaveDecidable = (status: string | null | undefined): boolean =>
  allowedLeaveDecisions(status).length > 0;

/** Stornierung genehmigen → `cancelled`, Stornierung ablehnen → `approved`. */
export const decisionForCancelApproval = (approve: boolean): LeaveDecision =>
  approve ? "cancelled" : "approved";

/**
 * Benachrichtigungsvertrag des Datenbank-Triggers
 * `public.notify_leave_request_changes`. Adressaten sind immer aktive
 * Mitglieder des Mandanten der anfragenden Person; ohne `admin_id` übernehmen
 * Abgeordnete und Büroleitung des Mandanten.
 */
export const LEAVE_NOTIFICATION_CONTRACT = {
  tenantScoped: true,
  unassignedRecipients: ["admin", "tenant-leadership"] as const,
  events: {
    pending: { type: "vacation_request", recipients: ["admin", "tenant-leadership"] as const },
    cancellation_requested: {
      type: "leave_request_cancellation_requested",
      recipients: ["admin", "tenant-leadership"] as const,
    },
    approved: { type: "leave_request_approved", recipients: ["employee", "deputy"] as const },
    rejected: { type: "leave_request_rejected", recipients: ["employee"] as const },
    cancelled: { type: "leave_request_cancelled", recipients: ["employee", "deputy"] as const },
    self_withdrawn: { type: "leave_request_cancelled", recipients: ["deputy"] as const },
  },
} as const;
