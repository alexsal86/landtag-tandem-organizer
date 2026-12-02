import { supabase } from "@/integrations/supabase/client";
import { debugConsole } from "@/utils/debugConsole";
import type { DecisionProfile, DecisionRequest } from "./model";
import { getResponseSummary } from "./model";

/**
 * Zentrale Datenquelle und Schreibpfade der Entscheidungen.
 *
 * Jede Ansicht liest über loadDecisionOverview bzw. die serverseitigen RPCs und
 * schreibt nur über diese Funktionen. Komponenten und Hooks enthalten keine
 * eigenen Supabase-Abfragen oder Status-/Antwortregeln mehr.
 */

const sortDecisions = (decisions: DecisionRequest[]) => {
  decisions.sort((a, b) => {
    const priorityA = a.priority ?? 0;
    const priorityB = b.priority ?? 0;
    if (priorityA !== priorityB) return priorityB - priorityA;

    const summaryA = getResponseSummary(a.participants);
    const summaryB = getResponseSummary(b.participants);

    const aIsUnansweredParticipant = a.isParticipant && !a.hasResponded;
    const bIsUnansweredParticipant = b.isParticipant && !b.hasResponded;

    if (aIsUnansweredParticipant && !bIsUnansweredParticipant) return -1;
    if (!aIsUnansweredParticipant && bIsUnansweredParticipant) return 1;

    const aHasQuestions = summaryA.questionCount > 0;
    const bHasQuestions = summaryB.questionCount > 0;

    if (aHasQuestions && !bHasQuestions) return -1;
    if (!aHasQuestions && bHasQuestions) return 1;

    return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
  });
};

export interface DecisionOverviewOptions {
  tenantId?: string;
  activeLimit?: number;
  archivedLimit?: number;
}

const DECISION_OVERVIEW_SELECT = `
  id,
  task_id,
  title,
  description,
  response_deadline,
  created_at,
  created_by,
  status,
  phase,
  decided_at,
  implementation_started_at,
  archived_at,
  archived_by,
  visible_to_all,
  priority,
  response_options,
  tasks (
    title,
    assigned_to
  ),
  task_decision_participants (
    id,
    user_id,
    task_decision_responses (
      id,
      response_type
    )
  ),
  task_decision_attachments (count)
`;

/**
 * Lädt die sichtbaren Entscheidungen in zwei parallelen, begrenzten Abfragen:
 * offene/aktive (nach Priorität und Datum) und die neuesten archivierten.
 * Die Detaildaten (Teilnehmerprofile, Themen) folgen in einem zweiten, ebenfalls
 * parallelen Schritt nur für die tatsächlich sichtbaren Entscheidungen.
 */
export async function loadDecisionOverview(
  currentUserId: string,
  { tenantId, activeLimit = 200, archivedLimit = 30 }: DecisionOverviewOptions = {},
): Promise<DecisionRequest[]> {
  try {
    const activeQuery = supabase
      .from('task_decisions')
      .select(DECISION_OVERVIEW_SELECT)
      .in('status', ['active', 'open'])
      .is('archived_at', null)
      .order('priority', { ascending: false, nullsFirst: false })
      .order('created_at', { ascending: false })
      .limit(activeLimit);

    const archivedQuery = supabase
      .from('task_decisions')
      .select(DECISION_OVERVIEW_SELECT)
      .eq('status', 'archived')
      .order('created_at', { ascending: false })
      .limit(archivedLimit);

    const [{ data: activeDecisions, error: activeError }, { data: archivedDecisions, error: archivedError }] =
      await Promise.all([
        tenantId ? activeQuery.eq('tenant_id', tenantId) : activeQuery,
        tenantId ? archivedQuery.eq('tenant_id', tenantId) : archivedQuery,
      ]);

    if (activeError) throw activeError;
    if (archivedError) throw archivedError;

    const formatted = [...(activeDecisions || []), ...(archivedDecisions || [])]
      .filter((item: Record<string, any>) => {
        const isCreator = item.created_by === currentUserId;
        const isParticipant = item.task_decision_participants.some((p: Record<string, any>) => p.user_id === currentUserId);
        const assignedTo = item.tasks?.assigned_to;
        const isAssigned = assignedTo ? assignedTo.includes(currentUserId) : false;
        return isCreator || isParticipant || isAssigned || item.visible_to_all === true;
      })
      .map((item: Record<string, any>): DecisionRequest => {
        const userParticipant = item.task_decision_participants.find((p: Record<string, any>) => p.user_id === currentUserId);
        return {
          id: item.id,
          task_id: item.task_id,
          title: item.title,
          description: item.description,
          created_at: item.created_at,
          response_deadline: item.response_deadline,
          created_by: item.created_by,
          status: item.status,
          phase: item.phase,
          decided_at: item.decided_at,
          implementation_started_at: item.implementation_started_at,
          archived_at: item.archived_at,
          archived_by: item.archived_by,
          visible_to_all: item.visible_to_all,
          priority: item.priority ?? 0,
          response_options: item.response_options,
          participant_id: userParticipant?.id || null,
          task: item.tasks ? { title: item.tasks.title } : null,
          hasResponded: userParticipant ? userParticipant.task_decision_responses.length > 0 : false,
          isParticipant: !!userParticipant,
          isStandalone: !item.task_id,
          isCreator: item.created_by === currentUserId,
          attachmentCount: item.task_decision_attachments?.[0]?.count || 0,
        } as DecisionRequest;
      });

    if (formatted.length === 0) return [];

    const decisionIds = formatted.map((d) => d.id);
    const [{ data: participantsData, error: participantsError }, { data: topicsData, error: topicsError }] =
      await Promise.all([
        supabase
          .from('task_decision_participants')
          .select(`
            id,
            user_id,
            decision_id,
            task_decision_responses (
              id,
              response_type,
              comment,
              creator_response,
              parent_response_id,
              created_at,
              updated_at
            )
          `)
          .in('decision_id', decisionIds),
        supabase
          .from('task_decision_topics')
          .select('decision_id, topic_id')
          .in('decision_id', decisionIds),
      ]);

    if (participantsError) throw participantsError;
    if (topicsError) throw topicsError;

    const allUserIds = [...new Set([
      ...(participantsData?.map((p: Record<string, any>) => p.user_id) || []),
      ...formatted.map((d) => d.created_by),
    ])];
    const { data: profiles } = await supabase
      .from('profiles')
      .select('user_id, display_name, badge_color, avatar_url')
      .in('user_id', allUserIds);

    const topicsByDecision = new Map<string, string[]>();
    topicsData?.forEach((topic: Record<string, any>) => {
      const ids = topicsByDecision.get(topic.decision_id) ?? [];
      ids.push(topic.topic_id);
      topicsByDecision.set(topic.decision_id, ids);
    });

    const profileMap = new Map<string, DecisionProfile>((profiles ?? []).map((profile: Record<string, any>) => [profile.user_id, profile]));
    const participantsByDecision = new Map<string, DecisionRequest['participants']>();

    participantsData?.forEach((participant: Record<string, any>) => {
      const list = participantsByDecision.get(participant.decision_id) ?? [];
      list.push({
        id: participant.id,
        user_id: participant.user_id,
        profile: {
          display_name: profileMap.get(participant.user_id)?.display_name || null,
          badge_color: profileMap.get(participant.user_id)?.badge_color || null,
          avatar_url: profileMap.get(participant.user_id)?.avatar_url || null,
        },
        responses: (participant.task_decision_responses || []).sort((a: Record<string, any>, b: Record<string, any>) => {
          const aIsChild = !!a.parent_response_id;
          const bIsChild = !!b.parent_response_id;
          if (aIsChild !== bIsChild) return aIsChild ? 1 : -1;
          return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
        }),
      });
      participantsByDecision.set(participant.decision_id, list);
    });

    formatted.forEach((decision) => {
      decision.participants = participantsByDecision.get(decision.id) || [];
      decision.topicIds = topicsByDecision.get(decision.id) || [];
      const creatorProfile = profileMap.get(decision.created_by);
      decision.creator = {
        user_id: decision.created_by,
        display_name: creatorProfile?.display_name || null,
        badge_color: creatorProfile?.badge_color || null,
        avatar_url: creatorProfile?.avatar_url || null,
      };
    });

    sortDecisions(formatted);
    return formatted;
  } catch (error) {
    debugConsole.error('Error loading decision requests:', error);
    return [];
  }
}

export async function markDecisionNotificationsRead(decisionId: string): Promise<void> {
  const { error } = await supabase.rpc("mark_decision_request_notifications_read", {
    _decision_id: decisionId,
  });
  if (error) throw error;
}

export async function respondToDecision(decisionId: string, responseType: string, comment?: string | null): Promise<void> {
  const { error } = await supabase.rpc("respond_to_decision", {
    _decision_id: decisionId,
    _response_type: responseType,
    _comment: comment ?? null,
  });
  if (error) throw error;
}

export async function withdrawDecisionVote(decisionId: string, participantId?: string | null): Promise<void> {
  const { error } = await supabase.rpc("withdraw_decision_response", {
    _decision_id: decisionId,
    _participant_id: participantId ?? null,
  });
  if (error) throw error;
}

export async function setDecisionStatus(decisionId: string, status: string): Promise<void> {
  const { error } = await supabase.rpc("set_decision_status", {
    _decision_id: decisionId,
    _status: status,
  });
  if (error) throw error;
}

export async function archiveDecision(decisionId: string): Promise<void> {
  await setDecisionStatus(decisionId, "archived");
}

export async function restoreDecision(decisionId: string): Promise<void> {
  await setDecisionStatus(decisionId, "active");
}

export async function decideDecision(decisionId: string): Promise<void> {
  const { error } = await supabase.rpc("decide_decision", { _decision_id: decisionId });
  if (error) throw error;
}

export async function startDecisionImplementation(decisionId: string): Promise<void> {
  const { error } = await supabase.rpc("start_decision_implementation", { _decision_id: decisionId });
  if (error) throw error;
}

export async function setDecisionCreatorResponse(responseId: string, response: string): Promise<void> {
  const { error } = await supabase.rpc("set_decision_creator_response", {
    _response_id: responseId,
    _response: response,
  });
  if (error) throw error;
}

export async function replyToDecisionResponse(responseId: string, comment: string): Promise<void> {
  const { error } = await supabase.rpc("reply_to_decision_response", {
    _response_id: responseId,
    _comment: comment,
  });
  if (error) throw error;
}

export interface EditDecisionInput {
  decisionId: string;
  title: string;
  description: string | null;
  responseDeadline: string | null;
  visibleToAll: boolean;
  participantUserIds: string[];
}

export async function editDecision(input: EditDecisionInput): Promise<void> {
  const { error } = await supabase.rpc("edit_decision", {
    _decision_id: input.decisionId,
    _title: input.title,
    _description: input.description,
    _response_deadline: input.responseDeadline,
    _visible_to_all: input.visibleToAll,
    _participant_ids: input.participantUserIds,
  });
  if (error) throw error;
}

export async function addDecisionParticipants(decisionId: string, userIds: string[]): Promise<number> {
  const { data, error } = await supabase.rpc("add_decision_participants", {
    _decision_id: decisionId,
    _user_ids: userIds,
  });
  if (error) throw error;
  return (data as { added_count?: number } | null)?.added_count ?? 0;
}

export async function removeDecisionParticipant(decisionId: string, userId: string): Promise<void> {
  const { error } = await supabase.rpc("remove_decision_participant", {
    _decision_id: decisionId,
    _user_id: userId,
  });
  if (error) throw error;
}

export async function createDecisionTask(decisionId: string): Promise<void> {
  const { error } = await supabase.rpc("create_decision_task", { p_decision_id: decisionId });
  if (error) throw error;
}

export async function deleteDecision(decisionId: string): Promise<void> {
  const { error } = await supabase.from("task_decisions").delete().eq("id", decisionId);
  if (error) throw error;
}

export interface DecisionFieldPatch {
  response_deadline?: string | null;
  visible_to_all?: boolean;
  priority?: number;
  meeting_id?: string | null;
  pending_for_jour_fixe?: boolean;
}

/** Direkte Feldpflege (Frist, Sichtbarkeit, Priorität, Jour fixe). */
export async function updateDecisionFields(decisionId: string, patch: DecisionFieldPatch): Promise<void> {
  const { error } = await supabase.from("task_decisions").update(patch as never).eq("id", decisionId);
  if (error) throw error;
}
