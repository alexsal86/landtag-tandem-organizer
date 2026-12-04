import type { ResponseOption } from "@/lib/decisionTemplates";
import {
  getResponseSummary,
  getCustomResponseCounts,
  getPlainDecisionBorderColor,
} from "@/features/decisions/model";

export { getResponseSummary };
export type { CustomResponseCount } from "@/features/decisions/model";

export interface MyWorkDecision {
  id: string;
  title: string;
  description: string | null;
  response_deadline: string | null;
  tenant_id?: string;
  tenant_name?: string;
  tenant_type?: "buero" | "fraktion";
  can_vote?: boolean;
  procedure_kind?: "beschluss" | "mitzeichnung" | "fachliche_freigabe";
  draft_version?: string;
  draft_hash?: string;
  letter_id?: string | null;
  appointment_id?: string | null;
  appointment_request_title?: string | null;
  appointment_request_start?: string | null;
  appointment_request_location?: string | null;
  appointment_request_requester?: string | null;
  appointment_request_target_user?: string | null;
  status: string;
  created_at: string;
  created_by: string;
  participant_id: string | null;
  hasResponded: boolean;
  isCreator: boolean;
  isParticipant: boolean;
  pendingCount: number;
  responseType?: string | null;
  isPublic?: boolean;
  visible_to_all?: boolean;
  attachmentCount?: number;
  emailAttachmentCount?: number;
  emailAttachments?: Array<{ id: string; file_name: string; file_path: string }>;
  fileAttachments?: Array<{ id: string; file_name: string; file_path: string }>;
  topicIds?: string[];
  response_options?: ResponseOption[];
  priority?: number;
  creator?: {
    user_id: string;
    display_name: string | null;
    badge_color: string | null;
    avatar_url: string | null;
  };
  participants?: Array<{
    id: string;
    user_id: string;
    profile?: {
      display_name: string | null;
      badge_color: string | null;
      avatar_url: string | null;
    };
    responses: Array<{
      id: string;
      response_type: string;
      comment: string | null;
      creator_response: string | null;
      parent_response_id?: string | null;
      created_at: string;
      updated_at?: string;
    }>;
  }>;
}

export interface SidebarOpenQuestion {
  id: string;
  decisionId: string;
  decisionTitle: string;
  tenantId?: string;
  participantName: string | null;
  participantBadgeColor: string | null;
  participantAvatarUrl: string | null;
  comment: string | null;
  createdAt: string;
  creatorResponse?: string | null;
}

export interface SidebarNewComment {
  id: string;
  decisionId: string;
  decisionTitle: string;
  tenantId?: string;
  participantName: string | null;
  participantBadgeColor: string | null;
  participantAvatarUrl: string | null;
  responseType: string;
  comment: string | null;
  createdAt: string;
  creatorResponse?: string | null;
  participantFollowupId?: string | null;
}

export interface SidebarDiscussionComment {
  id: string;
  decisionId: string;
  decisionTitle: string;
  authorName: string | null;
  authorBadgeColor: string | null;
  authorAvatarUrl: string | null;
  content: string;
  createdAt: string;
  isMention: boolean;
}

// Die Antwortzählung und Rahmenfarben liegen zentral im Domänenmodell.
export const getCustomResponseSummary = (
  participants: MyWorkDecision["participants"] = [],
  responseOptions: ResponseOption[],
): ReturnType<typeof getCustomResponseCounts> =>
  getCustomResponseCounts(participants, responseOptions);

export const getBorderColor = (
  summary: ReturnType<typeof getResponseSummary>,
  responseOptions?: ResponseOption[],
  participants?: MyWorkDecision["participants"],
): string => getPlainDecisionBorderColor(summary, responseOptions, participants);

export function resetOwnDecisionResponse(decision: MyWorkDecision): MyWorkDecision {
  const participants = decision.participants?.map(participant =>
    participant.id === decision.participant_id ? { ...participant, responses: [] } : participant);
  return {
    ...decision,
    hasResponded: false,
    responseType: null,
    participants,
    pendingCount: participants ? getResponseSummary(participants).pending : decision.pendingCount,
  };
}

/** Übliche Antwortzeit auf eine Entscheidung, wenn keine Frist gesetzt ist (Kalendertage). */
export const DECISION_RESPONSE_DAYS = 7;

/** Eigene Entscheidung, auf deren Antworten andere noch warten. */
export function isAwaitingDecisionResponses(
  decision: { status: string; isCreator: boolean; pendingCount?: number | null },
): boolean {
  return decision.isCreator && ["active", "open"].includes(decision.status) && (decision.pendingCount ?? 0) > 0;
}

/**
 * Sinnvolles Nachfassen bei anderen: Eine gesetzte Antwortfrist entscheidet; ohne Frist
 * lohnt es sich erst nach der üblichen Antwortzeit ab Start der Entscheidung. Liefert die
 * bisherige Wartezeit in Tagen oder null, solange Warten genügt – eine neue Frist entsteht
 * dabei nicht.
 */
export function decisionFollowUpWait(
  decision: {
    status: string;
    isCreator: boolean;
    pendingCount?: number | null;
    response_deadline?: string | null;
    created_at?: string | null;
  },
  now: Date = new Date(),
): { waitedDays: number | null } | null {
  if (!isAwaitingDecisionResponses(decision)) return null;
  const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const parse = (value: string | null | undefined) => {
    if (!value) return null;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  };
  const started = parse(decision.created_at);
  const waitedDays = started ? Math.max(0, Math.round((startOf(now) - startOf(started)) / 86_400_000)) : null;
  const deadline = parse(decision.response_deadline);
  if (deadline) return startOf(deadline) <= startOf(now) ? { waitedDays } : null;
  if (waitedDays === null || waitedDays < DECISION_RESPONSE_DAYS) return null;
  return { waitedDays };
}

/**
 * Eigene Entscheidung mit feststehendem Ergebnis, deren im Produkt vorgesehene Folgeaufgabe
 * („Aufgabe aus der Entscheidung“) noch fehlt. Ein verknüpfter Ausgangsvorgang, eine bereits
 * erzeugte Folgeaufgabe oder ein Ergebnis ohne Beschluss (nur Kenntnisnahme, Freitext)
 * erzeugt keinen Handlungsbedarf.
 */
export function needsDecisionResultFollowUp(
  decision: {
    status: string;
    isCreator: boolean;
    task_id?: string | null;
    outcomeReady?: boolean | null;
    decisive?: boolean | null;
    hasFollowUpTask?: boolean | null;
  },
): boolean {
  return decision.isCreator && ["active", "open"].includes(decision.status)
    && !decision.task_id && decision.outcomeReady === true && decision.decisive === true
    && !decision.hasFollowUpTask;
}

/** Dashboard voting is only for participants who are not the decision's creator. */
export function needsOwnDecision(
  decision: Pick<MyWorkDecision, "status" | "isCreator" | "isParticipant" | "hasResponded">,
  keepResponded = false,
): boolean {
  return !decision.isCreator && decision.isParticipant
    && ["active", "open"].includes(decision.status)
    && (!decision.hasResponded || keepResponded);
}
