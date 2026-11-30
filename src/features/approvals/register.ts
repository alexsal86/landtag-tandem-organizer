// Gemeinsames Freigabe-Register für Briefe, Pressemitteilungen und Redaktionsbeiträge.
// Es entscheidet an einer Stelle, wer einen Schritt erhält, welchen Rang und Grund er
// trägt und wohin er führt. Die Feature-Module liefern nur noch die dokumenttypischen
// Daten; neue Dokumentarten ordnen sich hier ein, statt eigene Rangregeln zu erfinden.

import { berlinDayKey, shiftBerlinDay } from "@/utils/berlinDate";
import { deadlineReason, readPriorityDeadline, type Deadline } from "@/components/my-work/priorityDates";
import type { PriorityLevel } from "@/features/priority/priorityLevels";

export type ApprovalDocumentKind = "letter" | "press" | "editorial";

export type ApprovalStepKind = "revision" | "approval" | "publish" | "dispatch" | "finalize";

/** Ein Dokument, reduziert auf die Angaben, die Zuständigkeit, Rang und Ziel brauchen. */
export interface ApprovalDocument {
  id: string;
  kind: ApprovalDocumentKind;
  title?: string | null;
  /** Zuständige Person: bei Briefen/Presse die Login-ID, bei Redaktion die Profil-ID. */
  owner_id?: string | null;
  /** Briefe/Presse: Status des Dokuments. */
  status?: string | null;
  /** Redaktion: Arbeits- und Freigabestand. */
  workflow_status?: string | null;
  approval_state?: string | null;
  /** Redaktion: geplanter Veröffentlichungszeitpunkt. */
  scheduled_for?: string | null;
  published_at?: string | null;
  /** Brief: dokumentierter Versandzeitpunkt. */
  sent_at?: string | null;
  /** Brief: fest zugewiesene prüfende Person. */
  submitted_to_user?: string | null;
  /** Brief: bekannte offene Freigabe-Entscheidung. */
  has_open_approval_decision?: boolean;
  /** Abwesenheitsvertretung für den Versand. */
  dispatch_owner_absent?: boolean;
  dispatch_cover_user_ids?: string[];
  /** Abwesenheitsvertretung für die Freigabe. */
  approval_owner_absent?: boolean;
  approval_cover_user_ids?: string[];
}

export interface ApprovalContext {
  /** Login-ID bei Briefen/Presse, Profil-ID bei Redaktion. */
  actorId?: string | null;
  canDecideApprovals?: boolean;
  now: Date;
}

export interface ApprovalRecommendation {
  step: ApprovalStepKind;
  title: string;
  type: string;
  level: PriorityLevel;
  due?: Deadline;
  reason: string;
  action: string;
  href: string;
  blocksOthers: boolean;
}

export const approvalKindLabel = (kind: ApprovalDocumentKind): string =>
  kind === "letter" ? "Brief" : kind === "press" ? "Pressemitteilung" : "Social-Media-Beitrag";

export const approvalTitle = (document: Pick<ApprovalDocument, "kind" | "title">): string =>
  document.title?.trim() || (document.kind === "editorial" ? "Social-Media-Beitrag" : approvalKindLabel(document.kind));

export function isApprovalOwner(document: Pick<ApprovalDocument, "owner_id">, actorId?: string | null): boolean {
  return !!actorId && document.owner_id === actorId;
}

export function approvalHref(document: Pick<ApprovalDocument, "kind" | "id">): string {
  const id = encodeURIComponent(document.id);
  if (document.kind === "letter") return `/letters/${id}`;
  if (document.kind === "press") return `/documents?tab=press&press=${id}`;
  return `/redaktion?highlight=${id}`;
}

export function approvalEntryId(document: Pick<ApprovalDocument, "kind" | "id">): string {
  return `${document.kind}:${document.id}`;
}

const deadline = (value?: string | null): Deadline | undefined =>
  readPriorityDeadline(value, "Veröffentlichung", "berlin");

const isSoon = (due: Deadline | undefined, today: string): boolean =>
  !!due && due.day <= shiftBerlinDay(today, 2);

/**
 * Genau ein Schritt je Dokument. Die Reihenfolge ist für alle Arten gleich:
 * Rückgabe → Freigabe → Veröffentlichung/Versand → Fertigstellung.
 * Redaktion zieht Überarbeitung und Fertigstellung nur bei nahem Termin vor;
 * Presse und Briefe kennen keinen eigenen Veröffentlichungstermin.
 */
export function approvalRecommendation(
  document: ApprovalDocument,
  { actorId, canDecideApprovals, now }: ApprovalContext,
): ApprovalRecommendation | null {
  const today = berlinDayKey(now);
  const href = approvalHref(document);
  const title = approvalTitle(document);
  const editorial = document.kind === "editorial";
  const owner = isApprovalOwner(document, actorId);
  const action = editorial ? "Beitrag öffnen" : "Öffnen";

  if (editorial) {
    if (document.published_at || document.workflow_status === "published") return null;
    const planned = deadline(document.scheduled_for);
    if (document.approval_state === "rejected" && owner) {
      const pressure = isSoon(planned, today) ? planned : undefined;
      return {
        step: "revision", title, type: "Überarbeitung", level: pressure && pressure.day <= today ? "heute-faellig" : "bald-faellig",
        due: pressure, blocksOthers: true,
        reason: pressure ? `Änderungswunsch offen · ${deadlineReason(pressure, now)}`
          : "Änderungswunsch offen · Beitrag überarbeiten",
        action, href,
      };
    }
    if (document.approval_state === "pending_approval") {
      if (!canDecideApprovals) return null;
      const soon = isSoon(planned, today) ? planned : undefined;
      return {
        step: "approval", title, type: "Freigabe",
        level: soon ? (soon.day <= today ? "heute-faellig" : "bald-faellig") : "wichtig", due: soon, blocksOthers: true,
        reason: soon ? `Freigabe vor Veröffentlichung · ${deadlineReason(soon, now)}`
          : "Offene Freigabe · ohne geplanten Termin",
        action, href,
      };
    }
    if (document.workflow_status === "scheduled" && owner) {
      if (planned && planned.day > shiftBerlinDay(today, 2)) return null;
      return {
        step: "publish", title, type: "Veröffentlichung",
        level: planned && planned.day <= today ? "heute-faellig" : "bald-faellig", due: planned, blocksOthers: true,
        reason: planned ? deadlineReason(planned, now) : "Geplant · Veröffentlichungstermin fehlt",
        action, href,
      };
    }
    if (owner && !document.workflow_status?.match(/^(approval|scheduled)$/)
      && (document.scheduled_for || document.approval_state === "approved")) {
      const pressure = isSoon(planned, today) ? planned : undefined;
      if (!pressure && document.approval_state !== "approved") return null;
      return {
        step: "finalize", title, type: "Fertigstellung",
        level: pressure && pressure.day <= today ? "heute-faellig" : "bald-faellig", due: pressure, blocksOthers: true,
        reason: pressure ? `Beitrag fertigstellen · ${deadlineReason(pressure, now)}`
          : "Freigegeben · Einplanung und Fertigstellung ausstehend",
        action, href,
      };
    }
    return null;
  }

  if (document.status === "revision_requested" && owner) {
    return {
      step: "revision", title, type: "Überarbeitung", level: "bald-faellig", blocksOthers: true,
      reason: `Überarbeitung angefordert · ${approvalKindLabel(document.kind)} überarbeiten`,
      action, href,
    };
  }

  if (document.kind === "press" && document.status === "approved" && !document.published_at && owner) {
    return {
      step: "publish", title, type: "Veröffentlichung", level: "bald-faellig", blocksOthers: true,
      reason: "Freigegeben · Veröffentlichung ausstehend", action, href,
    };
  }

  if (document.kind === "letter" && document.status === "approved" && !document.sent_at) {
    const covering = !!document.dispatch_owner_absent
      && !!actorId && !!document.dispatch_cover_user_ids?.includes(actorId);
    const responsible = document.dispatch_owner_absent ? covering : owner;
    if (!responsible) return null;
    return {
      step: "dispatch", title, type: "Versand", level: "bald-faellig", blocksOthers: true,
      reason: "Freigegeben · Versand ausstehend" + (covering ? " · Vertretung" : ""),
      action, href,
    };
  }

  if (document.status === "pending_approval" && canDecideApprovals) {
    if (document.kind === "letter") {
      const assigned = !document.approval_owner_absent && document.submitted_to_user === actorId;
      const covering = !!document.approval_owner_absent
        && !!actorId && !!document.approval_cover_user_ids?.includes(actorId);
      if (!(assigned || covering) || document.has_open_approval_decision) return null;
      return {
        step: "approval", title, type: "Freigabe", level: "wichtig", blocksOthers: true,
        reason: "Offene Freigabe · ohne geplanten Termin" + (covering ? " · Vertretung" : ""),
        action, href,
      };
    }
    return {
      step: "approval", title, type: "Freigabe", level: "wichtig", blocksOthers: true,
      reason: "Offene Freigabe · ohne geplanten Termin", action, href,
    };
  }

  return null;
}
