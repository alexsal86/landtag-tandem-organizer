// Persönliche Handlungsschritte der Redaktion für „Heute zuerst“.
// Board, Karte und Selbsttest lesen diese Regeln, damit Zuständigkeit und
// Schrittart nur an einer Stelle entschieden werden.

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
}

/** Anzeigetitel eines Beitrags; ohne Thema bleibt ein neutraler Name. */
export const editorialTitle = (item: Pick<EditorialItem, "topic">): string =>
  item.topic?.trim() || "Social-Media-Beitrag";

/**
 * Verantwortlich ist die hinterlegte Person; ohne Zuordnung die anlegende Person –
 * dieselbe Auflösung, die `request_social_post_changes` für Änderungswünsche nutzt.
 */
export function isEditorialOwner(item: EditorialItem, profileId?: string | null): boolean {
  if (!profileId) return false;
  if (item.responsible_user_id) return item.responsible_user_id === profileId;
  return item.created_by === profileId;
}

/**
 * Genau ein Handlungsschritt je Beitrag, in der Reihenfolge Überarbeitung →
 * Freigabe → Veröffentlichung → Fertigstellung. Veröffentlichte Beiträge, fremde
 * Zuständigkeiten und Freigaben ohne Entscheidungsrecht bleiben draußen. Ein Entwurf
 * oder eine Idee wird erst dann Arbeit, wenn er verbindlich ist: mit geplantem
 * Veröffentlichungstermin oder mit erteilter Freigabe. Unverbindliche Entwürfe und
 * Themenideen erzeugen keinen Handlungsbedarf.
 */
export function editorialStepKind(
  item: EditorialItem,
  { profileId, canDecideApprovals }: EditorialStepOptions,
): EditorialStepKind | null {
  if (item.published_at || item.workflow_status === "published") return null;
  if (item.approval_state === "rejected" && isEditorialOwner(item, profileId)) return "revision";
  if (item.approval_state === "pending_approval" && canDecideApprovals) return "approval";
  if (item.workflow_status === "scheduled" && isEditorialOwner(item, profileId)) return "publish";
  if (isEditorialOwner(item, profileId) && !item.workflow_status?.match(/^(approval|scheduled)$/)
    && (item.scheduled_for || item.approval_state === "approved")) return "work";
  return null;
}
