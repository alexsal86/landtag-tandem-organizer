import { supabase } from "@/integrations/supabase/client";
import { getActiveTenantScope } from "@/integrations/supabase/tenantScope";
import { debugConsole } from "@/utils/debugConsole";
import type { DecisionProfile, DecisionRequest } from "./model";

/**
 * Zentrale Datenquelle und Schreibpfade der Entscheidungen.
 *
 * Jede Ansicht liest über loadDecisionPage bzw. die serverseitigen RPCs und
 * schreibt nur über diese Funktionen. Komponenten und Hooks enthalten keine
 * eigenen Supabase-Abfragen oder Status-/Antwortregeln mehr.
 */

/** Jeder Entscheidungsaufruf braucht den ausdrücklich aktiven Mandanten. */
function requireActiveTenantId(): string {
  const tenantId = getActiveTenantScope()?.tenantId;
  if (!tenantId) throw new Error("Kein Mandant ausgewählt.");
  return tenantId;
}

export type DecisionPageBucket = "open" | "archived";

export interface DecisionPageOptions {
  tenantId?: string;
  bucket: DecisionPageBucket;
  search?: string;
  cursor?: string | null;
  limit?: number;
}

export interface DecisionPage {
  decisions: DecisionRequest[];
  nextCursor: string | null;
  hasMore: boolean;
}

type DecisionPageItem = {
  id: string;
  task_id: string | null;
  title: string;
  description: string | null;
  response_deadline: string | null;
  created_at: string;
  created_by: string;
  status: string;
  phase: string | null;
  decided_at: string | null;
  implementation_started_at: string | null;
  archived_at: string | null;
  archived_by: string | null;
  visible_to_all: boolean;
  priority: number | null;
  response_options: DecisionRequest["response_options"];
  decision_rule: DecisionRequest["decision_rule"];
  decision_result: unknown;
  is_creator: boolean;
  is_participant: boolean;
  participant_id: string | null;
  has_responded: boolean;
  attachment_count: number;
  follow_up_failed: number;
  follow_up_pending: number;
  task: { title: string } | null;
};

type DecisionPageRpcResult = {
  items?: DecisionPageItem[];
  next_cursor?: string | null;
  has_more?: boolean;
};

/**
 * Lädt genau eine Server-Seite der sichtbaren Entscheidungen. Suche,
 * Mandantenprüfung und Keyset-Cursor liegen vollständig in `get_decision_page`;
 * die Oberfläche hält nur den zurückgegebenen Cursor.
 */
export async function loadDecisionPage(
  { tenantId, bucket, search = "", cursor = null, limit = 50 }: DecisionPageOptions,
): Promise<DecisionPage> {
  const scopedTenantId = tenantId ?? requireActiveTenantId();
  const { data, error } = await supabase.rpc("get_decision_page", {
    p_tenant_id: scopedTenantId,
    p_bucket: bucket,
    p_search: search.trim() || undefined,
    p_cursor: cursor ?? undefined,
    p_limit: limit,
  });

  if (error) throw error;

  const page = (data as unknown as DecisionPageRpcResult | null) ?? {};

  const formatted = (page.items ?? []).map((item): DecisionRequest => ({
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
    decision_rule: item.decision_rule,
    decision_result: item.decision_result,
    participant_id: item.participant_id,
    task: item.task ? { title: item.task.title } : null,
    hasResponded: item.has_responded,
    isParticipant: item.is_participant,
    isStandalone: !item.task_id,
    isCreator: item.is_creator,
    attachmentCount: Number(item.attachment_count ?? 0),
    followUpFailed: Number(item.follow_up_failed ?? 0),
    followUpPending: Number(item.follow_up_pending ?? 0),
  }));

  if (formatted.length === 0) {
    return {
      decisions: [],
      nextCursor: page.next_cursor ?? null,
      hasMore: page.has_more === true,
    };
  }

  const decisionIds = formatted.map((decision) => decision.id);
  const [{ data: participantsData, error: participantsError }, { data: topicsData, error: topicsError }] =
    await Promise.all([
      supabase
        .from("task_decision_participants")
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
        .in("decision_id", decisionIds),
      supabase
        .from("task_decision_topics")
        .select("decision_id, topic_id")
        .eq("tenant_id", scopedTenantId)
        .in("decision_id", decisionIds),
    ]);

  if (participantsError) throw participantsError;
  if (topicsError) throw topicsError;

  const allUserIds = [...new Set([
    ...(participantsData?.map((participant: Record<string, any>) => participant.user_id) || []),
    ...formatted.map((decision) => decision.created_by),
  ])];
  const { data: profiles } = await supabase.rpc("list_office_profiles", {
    p_tenant_id: scopedTenantId,
    p_user_ids: allUserIds,
  });

  const topicsByDecision = new Map<string, string[]>();
  topicsData?.forEach((topic: Record<string, any>) => {
    const ids = topicsByDecision.get(topic.decision_id) ?? [];
    ids.push(topic.topic_id);
    topicsByDecision.set(topic.decision_id, ids);
  });

  const profileMap = new Map<string, DecisionProfile>(
    (profiles ?? []).map((profile: Record<string, any>): [string, DecisionProfile] => [
      profile.user_id,
      profile as DecisionProfile,
    ]),
  );
  const participantsByDecision = new Map<string, DecisionRequest["participants"]>();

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

  return {
    decisions: formatted,
    nextCursor: page.next_cursor ?? null,
    hasMore: page.has_more === true,
  };
}

export async function markDecisionNotificationsRead(decisionId: string): Promise<void> {
  const { error } = await supabase.rpc("mark_decision_request_notifications_read", {
    _decision_id: decisionId,
    _tenant_id: requireActiveTenantId(),
  });
  if (error) throw error;
}

export async function respondToDecision(decisionId: string, responseType: string, comment?: string | null): Promise<void> {
  const { error } = await supabase.rpc("respond_to_decision", {
    _decision_id: decisionId,
    _response_type: responseType,
    _comment: comment ?? null,
    _tenant_id: requireActiveTenantId(),
  });
  if (error) throw error;
}

export async function withdrawDecisionVote(decisionId: string, participantId?: string | null): Promise<void> {
  const { error } = await supabase.rpc("withdraw_decision_response", {
    _decision_id: decisionId,
    _participant_id: participantId ?? null,
    _tenant_id: requireActiveTenantId(),
  });
  if (error) throw error;
}

export async function setDecisionStatus(decisionId: string, status: string): Promise<void> {
  const { error } = await supabase.rpc("set_decision_status", {
    _decision_id: decisionId,
    _status: status,
    _tenant_id: requireActiveTenantId(),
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
  const { error } = await supabase.rpc("decide_decision", {
    _decision_id: decisionId,
    _tenant_id: requireActiveTenantId(),
  });
  if (error) throw error;
}

export async function startDecisionImplementation(decisionId: string): Promise<void> {
  const { error } = await supabase.rpc("start_decision_implementation", {
    _decision_id: decisionId,
    _tenant_id: requireActiveTenantId(),
  });
  if (error) throw error;
}

export async function setDecisionCreatorResponse(responseId: string, response: string): Promise<void> {
  const { error } = await supabase.rpc("set_decision_creator_response", {
    _response_id: responseId,
    _response: response,
    _tenant_id: requireActiveTenantId(),
  });
  if (error) throw error;
}

export async function replyToDecisionResponse(responseId: string, comment: string): Promise<void> {
  const { error } = await supabase.rpc("reply_to_decision_response", {
    _response_id: responseId,
    _comment: comment,
    _tenant_id: requireActiveTenantId(),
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
    _tenant_id: requireActiveTenantId(),
  });
  if (error) throw error;
}

export async function addDecisionParticipants(decisionId: string, userIds: string[]): Promise<number> {
  const { data, error } = await supabase.rpc("add_decision_participants", {
    _decision_id: decisionId,
    _user_ids: userIds,
    _tenant_id: requireActiveTenantId(),
  });
  if (error) throw error;
  return (data as { added_count?: number } | null)?.added_count ?? 0;
}

export async function removeDecisionParticipant(decisionId: string, userId: string): Promise<void> {
  const { error } = await supabase.rpc("remove_decision_participant", {
    _decision_id: decisionId,
    _user_id: userId,
    _tenant_id: requireActiveTenantId(),
  });
  if (error) throw error;
}

export async function createDecisionTask(decisionId: string): Promise<void> {
  const { error } = await supabase.rpc("create_decision_task", {
    _decision_id: decisionId,
    _tenant_id: requireActiveTenantId(),
  });
  if (error) throw error;
}

export async function deleteDecision(decisionId: string): Promise<void> {
  // Löschregel, Rollenprüfung, Audit und Kaskade liegen vollständig im RPC.
  const { error } = await supabase.rpc("delete_decision", {
    _decision_id: decisionId,
    _tenant_id: requireActiveTenantId(),
  });
  if (error) throw error;
}

/** Nimmt eine soeben angelegte, unbeantwortete Entscheidung zurück. */
export async function discardDecisionDraft(decisionId: string): Promise<void> {
  const { error } = await supabase.rpc("discard_decision_draft", {
    _decision_id: decisionId,
    _tenant_id: requireActiveTenantId(),
  });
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
  const { error } = await supabase
    .from("task_decisions")
    .update(patch as never)
    .eq("id", decisionId)
    .eq("tenant_id", requireActiveTenantId());
  if (error) throw error;
}

export type DecisionFollowUpKind = "letter_approval" | "letter_revision" | "appointment_request";
export type DecisionFollowUpJobStatus = "pending" | "processing" | "succeeded" | "failed";

/** Persistenter Auftrag für eine fehlgeschlagene fachliche Folgeaktion. */
export interface DecisionFollowUpJob {
  id: string;
  kind: DecisionFollowUpKind;
  status: DecisionFollowUpJobStatus;
  attempts: number;
  max_attempts: number;
  last_error: string | null;
  last_error_at: string | null;
  next_attempt_at: string | null;
  last_attempt_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface DecisionFollowUpRetryResult {
  ok: boolean;
  status: string;
  last_error?: string | null;
}

/** Liest die Wiederholungsaufträge einer sichtbaren Entscheidung. */
export async function loadDecisionFollowUpJobs(decisionId: string): Promise<DecisionFollowUpJob[]> {
  const { data, error } = await supabase.rpc("get_decision_follow_up_jobs", {
    _decision_id: decisionId,
    _tenant_id: requireActiveTenantId(),
  });
  if (error) throw error;
  return (data as DecisionFollowUpJob[] | null) ?? [];
}

/** Startet einen fehlgeschlagenen Auftrag neu (Ersteller oder Büroleitung). */
export async function retryDecisionFollowUp(jobId: string): Promise<DecisionFollowUpRetryResult> {
  const { data, error } = await supabase.rpc("retry_decision_follow_up", {
    _job_id: jobId,
    _tenant_id: requireActiveTenantId(),
  });
  if (error) throw error;
  return (data as DecisionFollowUpRetryResult | null) ?? { ok: false, status: "failed" };
}

/** Prepared faction procedures remain server-gated until isolated security acceptance. */
export type FraktionDecisionKind = "beschluss" | "mitzeichnung" | "fachliche_freigabe";

export interface FraktionDecisionDraft {
  version: string;
  body: string;
}

export async function createFraktionDecision(input: {
  id: string;
  kind: FraktionDecisionKind;
  draft: FraktionDecisionDraft;
  title: string;
  description?: string;
  participantIds: string[];
  responseOptions: NonNullable<DecisionRequest["response_options"]>;
  decisionRule: NonNullable<DecisionRequest["decision_rule"]>;
  responseDeadline?: string;
}): Promise<unknown> {
  const { data, error } = await supabase.rpc("create_fraktion_decision", {
    p_id: input.id,
    p_tenant_id: requireActiveTenantId(),
    p_kind: input.kind,
    p_draft: { ...input.draft },
    p_data: {
      title: input.title,
      description: input.description ?? null,
      response_options: input.responseOptions.map(option => ({ ...option })),
      decision_rule: { ...input.decisionRule },
      response_deadline: input.responseDeadline ?? null,
    },
    p_participants: input.participantIds,
  });
  if (error) throw error;
  return data;
}

export async function loadFraktionDecisionVersion(decisionId: string): Promise<unknown> {
  const { data, error } = await supabase.rpc("get_fraktion_decision_version", {
    p_decision_id: decisionId,
    p_tenant_id: requireActiveTenantId(),
  });
  if (error) throw error;
  return data;
}
