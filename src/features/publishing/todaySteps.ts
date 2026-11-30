// Freigabe- und Überarbeitungsschritte für Briefe und Pressemitteilungen in „Heute zuerst“.
// Karte, Katalog und Selbsttest lesen diese Regeln, damit Zuständigkeit und Schrittart
// nur an einer Stelle entschieden werden – wie bei den Redaktionsbeiträgen.

export type PublicationKind = "letter" | "press";

/** Dokument, reduziert auf die Angaben, die „Heute zuerst“ braucht. */
export interface PublicationItem {
  id: string;
  kind: PublicationKind;
  /** Betreff des Briefes bzw. Titel der Pressemitteilung. */
  title?: string | null;
  /** Dokumentstatus; Briefe und Pressemitteilungen nutzen dieselben Werte. */
  status?: string | null;
  /** Anlegende Person als Login-ID (auth.uid()). */
  created_by?: string | null;
  /** Brief: fest zugewiesene prüfende Person als Login-ID. */
  submitted_to_user?: string | null;
  /** Offene Freigabe-Entscheidung, die genau diesen Brief betrifft. */
  approval_decision_id?: string | null;
  /** Zeitpunkt der Veröffentlichung; eine freigegebene Pressemitteilung ohne ihn wartet noch. */
  published_at?: string | null;
}

export type PublicationStepKind = "revision" | "approval" | "publish";

export interface PublicationStepOptions {
  /** Login-ID der angemeldeten Person; `created_by` trägt dieselbe ID. */
  userId?: string | null;
  /** Freigaben entscheiden nur Büroleitung und Abgeordnete. */
  canDecideApprovals?: boolean;
  /**
   * true, wenn eine offene Freigabe-Entscheidung genau diesen Brief betrifft.
   * Dann wird über die Entscheidung abgestimmt und der Brief bekommt keinen Eintrag.
   */
  hasOpenApprovalDecision?: boolean;
}

/** Neutrale Bezeichnung eines Dokuments; ohne Titel bleibt sie als Anzeigetext stehen. */
export const publicationLabel = (kind: PublicationKind): string =>
  kind === "letter" ? "Brief" : "Pressemitteilung";

/** Anzeigetitel eines Dokuments; ohne Titel bleibt die Dokumentart. */
export const publicationTitle = (item: PublicationItem): string =>
  item.title?.trim() || publicationLabel(item.kind);

/** Angelegt hat das Dokument die Person, deren Login-ID in `created_by` steht. */
export function isPublicationOwner(item: PublicationItem, userId?: string | null): boolean {
  return !!userId && item.created_by === userId;
}

/**
 * Rückgabe an die anlegende Person und offene Freigabe für Entscheidungsberechtigte –
 * dieselbe Reihenfolge und dieselben Rollen wie bei den Redaktionsbeiträgen.
 *
 * Briefe werden über die Freigabe-Entscheidung abgestimmt: Der Briefeditor bietet nur
 * einen Statuswechsel, der die Entscheidung offen ließe. Deshalb erscheint ein Brief
 * als Freigabe nur, wenn er dieser Person direkt zugewiesen ist und keine offene
 * Entscheidung dazu läuft – die Entscheidung bleibt der einzige Weg zum Abstimmen.
 * Eine freigegebene Pressemitteilung ohne Veröffentlichungszeitpunkt ist der
 * Veröffentlichungsschritt der anlegenden Person; einen eigenen Termin gibt es nicht.
 */
export function publicationStepKind(
  item: PublicationItem,
  { userId, canDecideApprovals, hasOpenApprovalDecision }: PublicationStepOptions,
): PublicationStepKind | null {
  if (item.status === "revision_requested" && isPublicationOwner(item, userId)) return "revision";
  if (item.kind === "press" && item.status === "approved" && !item.published_at && isPublicationOwner(item, userId)) {
    return "publish";
  }
  if (item.status !== "pending_approval" || !canDecideApprovals) return null;
  if (item.kind === "letter") {
    return item.submitted_to_user === userId && !hasOpenApprovalDecision ? "approval" : null;
  }
  return "approval";
}

/**
 * Brief-ID aus der Beschreibung einer Freigabe-Entscheidung (`letter_approval_letter_id:<id>`).
 * Derselbe Bezug, den die Unterschriftenmappe und der Brief-Workflow verwenden.
 */
export function letterApprovalLetterId(description: string | null | undefined): string | null {
  return description?.match(/^letter_approval_letter_id:([0-9a-f-]{36})\s*$/im)?.[1] ?? null;
}
