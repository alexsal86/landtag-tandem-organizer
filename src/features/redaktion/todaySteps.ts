// Dokumenttypischer Adapter für Redaktionsbeiträge. Zuständigkeit, Rang, Grund und Ziel
// entscheidet das gemeinsame Freigabe-Register.

import {
  approvalRecommendation,
  approvalTitle,
  type ApprovalDocument,
} from "@/features/approvals/register";

/** Beitrag, reduziert auf die Angaben, die „Heute zuerst“ braucht. */
export interface EditorialItem {
  id: string;
  topic: string | null;
  workflow_status?: string | null;
  approval_state?: string | null;
  scheduled_for?: string | null;
  published_at?: string | null;
  /** Profil-ID der verantwortlichen Person (Fremdschlüssel auf profiles.id). */
  responsible_user_id?: string | null;
  /** Profil-ID der anlegenden Person; greift nur ohne verantwortliche Person. */
  created_by?: string | null;
}

export type EditorialStepKind = "revision" | "approval" | "publish" | "work";

export interface EditorialStepOptions {
  /** Profil-ID der angemeldeten Person im aktiven Team. */
  profileId?: string | null;
  /** Freigaben entscheiden nur Büroleitung und Abgeordnete. */
  canDecideApprovals?: boolean;
  now?: Date;
}

export const editorialTitle = (item: Pick<EditorialItem, "topic">): string =>
  approvalTitle({ kind: "editorial", title: item.topic });

export function isEditorialOwner(item: EditorialItem, profileId?: string | null): boolean {
  if (!profileId) return false;
  return (item.responsible_user_id ?? item.created_by) === profileId;
}

export function editorialToApprovalDocument(item: EditorialItem): ApprovalDocument {
  return {
    id: item.id,
    kind: "editorial",
    title: item.topic,
    owner_id: item.responsible_user_id ?? item.created_by,
    workflow_status: item.workflow_status,
    approval_state: item.approval_state,
    scheduled_for: item.scheduled_for,
    published_at: item.published_at,
  };
}

/**
 * Adapter für bestehende Aufrufer. Die Rang- und Terminregeln liegen im gemeinsamen
 * Register, damit Redaktion, Presse und Briefe nicht auseinanderlaufen.
 */
export function editorialStepKind(
  item: EditorialItem,
  { profileId, canDecideApprovals, now = new Date() }: EditorialStepOptions,
): EditorialStepKind | null {
  const recommendation = approvalRecommendation(editorialToApprovalDocument(item), {
    actorId: profileId,
    canDecideApprovals,
    now,
  });
  if (!recommendation || recommendation.step === "dispatch") return null;
  return recommendation.step === "finalize" ? "work" : recommendation.step;
}
