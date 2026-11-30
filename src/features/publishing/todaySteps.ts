// Dokumenttypischer Adapter für Briefe und Pressemitteilungen. Zuständigkeit, Rang,
// Grund und Ziel entscheidet das gemeinsame Freigabe-Register.

import {
  approvalKindLabel,
  approvalRecommendation,
  approvalTitle,
  type ApprovalDocument,
} from "@/features/approvals/register";

export type PublicationKind = "letter" | "press";

/**
 * Quelle der beim Freigeben angelegten Versandaufgabe. Sie verweist mit
 * `source_id` auf den Brief, damit „Heute zuerst“ Aufgabe und Versandschritt
 * nicht doppelt zeigt.
 */
export const LETTER_SEND_TASK_SOURCE = "letter_send";

/** Dokument, reduziert auf die Angaben, die „Heute zuerst“ braucht. */
export interface PublicationItem {
  id: string;
  kind: PublicationKind;
  title?: string | null;
  status?: string | null;
  created_by?: string | null;
  submitted_to_user?: string | null;
  approval_decision_id?: string | null;
  published_at?: string | null;
  sent_at?: string | null;
  dispatch_owner_absent?: boolean;
  dispatch_cover_user_ids?: string[];
  approval_owner_absent?: boolean;
  approval_cover_user_ids?: string[];
}

export type PublicationStepKind = "revision" | "approval" | "publish" | "dispatch";

export interface PublicationStepOptions {
  userId?: string | null;
  canDecideApprovals?: boolean;
  hasOpenApprovalDecision?: boolean;
  dispatchOwnerAbsent?: boolean;
  dispatchCoverUserIds?: readonly string[];
  approvalOwnerAbsent?: boolean;
  approvalCoverUserIds?: readonly string[];
  now?: Date;
}

export const publicationLabel = (kind: PublicationKind): string => approvalKindLabel(kind);

export const publicationTitle = (item: PublicationItem): string => approvalTitle({
  kind: item.kind,
  title: item.title,
});

/** Übersetzt den Dokumenttyp in das gemeinsame Register. */
export function publicationToApprovalDocument(item: PublicationItem): ApprovalDocument {
  return {
    id: item.id,
    kind: item.kind,
    title: item.title,
    owner_id: item.created_by,
    status: item.status,
    published_at: item.published_at,
    sent_at: item.sent_at,
    submitted_to_user: item.submitted_to_user,
    dispatch_owner_absent: item.dispatch_owner_absent,
    dispatch_cover_user_ids: item.dispatch_cover_user_ids,
    approval_owner_absent: item.approval_owner_absent,
    approval_cover_user_ids: item.approval_cover_user_ids,
  };
}

/**
 * Adapter für bestehende Aufrufer. Neue Regeln gehören ausschließlich in
 * `approvalRecommendation`.
 */
export function publicationStepKind(
  item: PublicationItem,
  options: PublicationStepOptions,
): PublicationStepKind | null {
  const document = publicationToApprovalDocument(item);
  if (options.dispatchOwnerAbsent !== undefined) document.dispatch_owner_absent = options.dispatchOwnerAbsent;
  if (options.dispatchCoverUserIds !== undefined) document.dispatch_cover_user_ids = [...options.dispatchCoverUserIds];
  if (options.approvalOwnerAbsent !== undefined) document.approval_owner_absent = options.approvalOwnerAbsent;
  if (options.approvalCoverUserIds !== undefined) document.approval_cover_user_ids = [...options.approvalCoverUserIds];
  document.has_open_approval_decision = options.hasOpenApprovalDecision;
  const recommendation = approvalRecommendation(document, {
    actorId: options.userId,
    canDecideApprovals: options.canDecideApprovals,
    now: options.now ?? new Date(),
  });
  return recommendation && recommendation.step !== "finalize" ? recommendation.step : null;
}

/**
 * Brief-ID aus der Beschreibung einer Freigabe-Entscheidung (`letter_approval_letter_id:<id>`).
 * Derselbe Bezug, den die Unterschriftenmappe und der Brief-Workflow verwenden.
 */
export function letterApprovalLetterId(description: string | null | undefined): string | null {
  return description?.match(/^letter_approval_letter_id:([0-9a-f-]{36})\s*$/im)?.[1] ?? null;
}
