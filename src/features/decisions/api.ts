import { supabase } from "@/integrations/supabase/client";
import { getActiveTenantScope } from "@/integrations/supabase/tenantScope";
import { debugConsole } from "@/utils/debugConsole";
import type { Database, Json } from "@/integrations/supabase/types";
import { toJson } from "@/components/administration/jsonValue";
import type { DecisionProfile, DecisionRequest } from "./model";
import type {
  RegisterBereich,
  RegisterEintrag,
  RegisterFilter,
  RegisterPage,
  RegisterSchritt,
  RegisterUmsetzungsStatus,
  StartOverview,
} from "@/features/fraktion/registerModel";

/**
 * Zentrale Datenquelle und Schreibpfade der Entscheidungen.
 *
 * Jede Ansicht liest über loadDecisionPage bzw. die serverseitigen RPCs und
 * schreibt nur über diese Funktionen. Komponenten und Hooks enthalten keine
 * eigenen Supabase-Abfragen oder Status-/Antwortregeln mehr.
 */

/**
 * Ausdrücklicher Zielkontext einer Entscheidungsanfrage. Er erlaubt mehrere
 * Büro- und Fraktionskontexte parallel, ohne den global aktiven Mandanten zu
 * wechseln. Fehlt er, bleibt der validierte aktive Scope als Rückfall für
 * bestehende Aufrufer erhalten.
 */
export interface DecisionRequestContext {
  tenantId: string;
}

export type DecisionTenantType = "buero" | "fraktion";

/**
 * Anzeige- und Berechtigungskontext eines persönlichen Arbeitsbereichs.
 * Der Mandant bleibt der einzige Anfragekontext; Name, Art und Capabilities
 * kommen aus der persönlichen Mitgliedschaft bzw. der serverseitigen
 * Fraktionsfreigabe und wechseln den global aktiven Büromandanten nicht.
 */
export interface DecisionContextSummary extends DecisionRequestContext {
  tenantName: string;
  tenantType: DecisionTenantType;
  canVote: boolean;
  canCosign: boolean;
  canManage: boolean;
}

export interface FraktionDecisionVersionSummary {
  decisionId: string;
  kind: "beschluss" | "mitzeichnung" | "fachliche_freigabe";
  draftVersion: string;
  contentHash: string;
}

/** Löst den Zielmandanten genau einmal pro Anfrage auf. */
export function resolveDecisionTenant(
  context?: DecisionRequestContext | null,
  fallbackTenantId?: string | null,
): string {
  const tenantId = context?.tenantId?.trim()
    || fallbackTenantId?.trim()
    || getActiveTenantScope()?.tenantId;
  if (!tenantId) throw new Error("Kein Mandant ausgewählt.");
  return tenantId;
}

/** Query-Keys desselben Aufrufs tragen denselben Zielmandanten. */
export function decisionQueryKey(
  context: DecisionRequestContext | null | undefined,
  fallbackTenantId: string | null | undefined,
  prefix: string,
  ...parts: readonly unknown[]
): readonly unknown[] {
  return [prefix, resolveDecisionTenant(context, fallbackTenantId), ...parts];
}

/** RPC-Parameter und x-tenant-id kommen aus demselben Zielkontext. */
/**
 * Einige SQL-Funktionen akzeptieren NULL zum Leeren eines optionalen Felds,
 * die generierten Supabase-Typen bilden das aber nicht ab. Der eine Cast bleibt
 * hier zentral; die Aufrufer bleiben bei Schlüssel- und Typprüfung.
 */
type NullableSqlArgs<T> = { [K in keyof T]: T[K] | null };

function decisionRpc<FnName extends keyof Database["public"]["Functions"]>(
  name: FnName,
  args: NullableSqlArgs<Database["public"]["Functions"][FnName]["Args"]>,
  tenantId: string,
) {
  return supabase
    .rpc(name, args as Database["public"]["Functions"][FnName]["Args"])
    .setHeader("x-tenant-id", tenantId);
}

export type DecisionPageBucket = "open" | "archived";

export interface DecisionPageOptions {
  /** Rückwärtskompatibler direkter Zielmandant. */
  tenantId?: string;
  /** Bevorzugter ausdrücklicher Request-Kontext. */
  context?: DecisionRequestContext;
  /** Anzeige- und Berechtigungsdaten des Zielkontexts. */
  contextInfo?: DecisionContextSummary;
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
  { tenantId, context, contextInfo, bucket, search = "", cursor = null, limit = 50 }: DecisionPageOptions,
): Promise<DecisionPage> {
  // Einmal auflösen; alle folgenden asynchronen Schritte bleiben bei diesem Ziel.
  const scopedTenantId = resolveDecisionTenant(context, tenantId);
  const targetContext = contextInfo && contextInfo.tenantId === scopedTenantId
    ? contextInfo
    : undefined;
  const { data, error } = await decisionRpc("get_decision_page", {
    p_tenant_id: scopedTenantId,
    p_bucket: bucket,
    p_search: search.trim() || undefined,
    p_cursor: cursor ?? undefined,
    p_limit: limit,
  }, scopedTenantId);

  if (error) throw error;

  const page = (data as unknown as DecisionPageRpcResult | null) ?? {};

  const formatted = (page.items ?? []).map((item): DecisionRequest => ({
    id: item.id,
    tenant_id: scopedTenantId,
    tenant_name: targetContext?.tenantName,
    tenant_type: targetContext?.tenantType,
    can_vote: targetContext?.tenantType === "fraktion" ? targetContext.canVote : undefined,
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
        .in("decision_id", decisionIds)
        .setHeader("x-tenant-id", scopedTenantId),
      supabase
        .from("task_decision_topics")
        .select("decision_id, topic_id")
        .eq("tenant_id", scopedTenantId)
        .in("decision_id", decisionIds)
        .setHeader("x-tenant-id", scopedTenantId),
    ]);

  if (participantsError) throw participantsError;
  if (topicsError) throw topicsError;

  const allUserIds = [...new Set([
    ...(participantsData?.map((participant: Record<string, any>) => participant.user_id) || []),
    ...formatted.map((decision) => decision.created_by),
  ])];
  const { data: profiles, error: profilesError } = await decisionRpc("list_decision_profiles", {
    p_tenant_id: scopedTenantId,
    p_user_ids: allUserIds,
  }, scopedTenantId);
  if (profilesError) throw profilesError;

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

  // Die verbindliche Fassung wird nur für Fraktionskontexte und nur für die
  // bereits zugriffsgeprüften Seitenzeilen projektioniert. Büroentscheidungen
  // behalten ihre bisherigen Karten und laden keine Fassungsdaten.
  if (targetContext?.tenantType === "fraktion" && formatted.length > 0) {
    const versions = await loadFraktionDecisionVersions(
      formatted.map((decision) => decision.id),
      targetContext,
    );
    const versionMap = new Map(versions.map((version) => [version.decisionId, version]));
    formatted.forEach((decision) => {
      const version = versionMap.get(decision.id);
      if (!version) return;
      decision.procedure_kind = version.kind;
      decision.draft_version = version.draftVersion;
      decision.draft_hash = version.contentHash;
    });
  }

  return {
    decisions: formatted,
    nextCursor: page.next_cursor ?? null,
    hasMore: page.has_more === true,
  };
}

export async function markDecisionNotificationsRead(
  decisionId: string,
  context?: DecisionRequestContext,
): Promise<void> {
  const tenantId = resolveDecisionTenant(context);
  const { error } = await decisionRpc("mark_decision_request_notifications_read", {
    _decision_id: decisionId,
    _tenant_id: tenantId,
  }, tenantId);
  if (error) throw error;
}

export async function respondToDecision(
  decisionId: string,
  responseType: string,
  comment?: string | null,
  context?: DecisionRequestContext,
): Promise<void> {
  const tenantId = resolveDecisionTenant(context);
  const { error } = await decisionRpc("respond_to_decision", {
    _decision_id: decisionId,
    _response_type: responseType,
    _comment: comment ?? null,
    _tenant_id: tenantId,
  }, tenantId);
  if (error) throw error;
}

export async function withdrawDecisionVote(
  decisionId: string,
  participantId?: string | null,
  context?: DecisionRequestContext,
): Promise<void> {
  const tenantId = resolveDecisionTenant(context);
  const { error } = await decisionRpc("withdraw_decision_response", {
    _decision_id: decisionId,
    _participant_id: participantId ?? null,
    _tenant_id: tenantId,
  }, tenantId);
  if (error) throw error;
}

export async function setDecisionStatus(
  decisionId: string,
  status: string,
  context?: DecisionRequestContext,
): Promise<void> {
  const tenantId = resolveDecisionTenant(context);
  const { error } = await decisionRpc("set_decision_status", {
    _decision_id: decisionId,
    _status: status,
    _tenant_id: tenantId,
  }, tenantId);
  if (error) throw error;
}

export async function archiveDecision(
  decisionId: string,
  context?: DecisionRequestContext,
): Promise<void> {
  await setDecisionStatus(decisionId, "archived", context);
}

export async function restoreDecision(
  decisionId: string,
  context?: DecisionRequestContext,
): Promise<void> {
  await setDecisionStatus(decisionId, "active", context);
}

export async function decideDecision(
  decisionId: string,
  context?: DecisionRequestContext,
): Promise<void> {
  const tenantId = resolveDecisionTenant(context);
  const { error } = await decisionRpc("decide_decision", {
    _decision_id: decisionId,
    _tenant_id: tenantId,
  }, tenantId);
  if (error) throw error;
}

export async function startDecisionImplementation(
  decisionId: string,
  context?: DecisionRequestContext,
): Promise<void> {
  const tenantId = resolveDecisionTenant(context);
  const { error } = await decisionRpc("start_decision_implementation", {
    _decision_id: decisionId,
    _tenant_id: tenantId,
  }, tenantId);
  if (error) throw error;
}

export async function setDecisionCreatorResponse(
  responseId: string,
  response: string,
  context?: DecisionRequestContext,
): Promise<void> {
  const tenantId = resolveDecisionTenant(context);
  const { error } = await decisionRpc("set_decision_creator_response", {
    _response_id: responseId,
    _response: response,
    _tenant_id: tenantId,
  }, tenantId);
  if (error) throw error;
}

export async function replyToDecisionResponse(
  responseId: string,
  comment: string,
  context?: DecisionRequestContext,
): Promise<void> {
  const tenantId = resolveDecisionTenant(context);
  const { error } = await decisionRpc("reply_to_decision_response", {
    _response_id: responseId,
    _comment: comment,
    _tenant_id: tenantId,
  }, tenantId);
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

export async function editDecision(
  input: EditDecisionInput,
  context?: DecisionRequestContext,
): Promise<void> {
  const tenantId = resolveDecisionTenant(context);
  const { error } = await decisionRpc("edit_decision", {
    _decision_id: input.decisionId,
    _title: input.title,
    _description: input.description,
    _response_deadline: input.responseDeadline,
    _visible_to_all: input.visibleToAll,
    _participant_ids: input.participantUserIds,
    _tenant_id: tenantId,
  }, tenantId);
  if (error) throw error;
}

export async function addDecisionParticipants(
  decisionId: string,
  userIds: string[],
  context?: DecisionRequestContext,
): Promise<number> {
  const tenantId = resolveDecisionTenant(context);
  const { data, error } = await decisionRpc("add_decision_participants", {
    _decision_id: decisionId,
    _user_ids: userIds,
    _tenant_id: tenantId,
  }, tenantId);
  if (error) throw error;
  return (data as { added_count?: number } | null)?.added_count ?? 0;
}

export async function removeDecisionParticipant(
  decisionId: string,
  userId: string,
  context?: DecisionRequestContext,
): Promise<void> {
  const tenantId = resolveDecisionTenant(context);
  const { error } = await decisionRpc("remove_decision_participant", {
    _decision_id: decisionId,
    _user_id: userId,
    _tenant_id: tenantId,
  }, tenantId);
  if (error) throw error;
}

export async function createDecisionTask(
  decisionId: string,
  context?: DecisionRequestContext,
): Promise<void> {
  const tenantId = resolveDecisionTenant(context);
  const { error } = await decisionRpc("create_decision_task", {
    _decision_id: decisionId,
    _tenant_id: tenantId,
  }, tenantId);
  if (error) throw error;
}

export async function deleteDecision(
  decisionId: string,
  context?: DecisionRequestContext,
): Promise<void> {
  // Löschregel, Rollenprüfung, Audit und Kaskade liegen vollständig im RPC.
  const tenantId = resolveDecisionTenant(context);
  const { error } = await decisionRpc("delete_decision", {
    _decision_id: decisionId,
    _tenant_id: tenantId,
  }, tenantId);
  if (error) throw error;
}

/** Nimmt eine soeben angelegte, unbeantwortete Entscheidung zurück. */
export async function discardDecisionDraft(
  decisionId: string,
  context?: DecisionRequestContext,
): Promise<void> {
  const tenantId = resolveDecisionTenant(context);
  const { error } = await decisionRpc("discard_decision_draft", {
    _decision_id: decisionId,
    _tenant_id: tenantId,
  }, tenantId);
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
export async function updateDecisionFields(
  decisionId: string,
  patch: DecisionFieldPatch,
  context?: DecisionRequestContext,
): Promise<void> {
  const tenantId = resolveDecisionTenant(context);
  const { error } = await supabase
    .from("task_decisions")
    .update(patch as never)
    .eq("id", decisionId)
    .eq("tenant_id", tenantId)
    .setHeader("x-tenant-id", tenantId);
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
export async function loadDecisionFollowUpJobs(
  decisionId: string,
  context?: DecisionRequestContext,
): Promise<DecisionFollowUpJob[]> {
  const tenantId = resolveDecisionTenant(context);
  const { data, error } = await decisionRpc("get_decision_follow_up_jobs", {
    _decision_id: decisionId,
    _tenant_id: tenantId,
  }, tenantId);
  if (error) throw error;
  return (data as DecisionFollowUpJob[] | null) ?? [];
}

/** Startet einen fehlgeschlagenen Auftrag neu (Ersteller oder Büroleitung). */
export async function retryDecisionFollowUp(
  jobId: string,
  context?: DecisionRequestContext,
): Promise<DecisionFollowUpRetryResult> {
  const tenantId = resolveDecisionTenant(context);
  const { data, error } = await decisionRpc("retry_decision_follow_up", {
    _job_id: jobId,
    _tenant_id: tenantId,
  }, tenantId);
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
}, context?: DecisionRequestContext): Promise<unknown> {
  const tenantId = resolveDecisionTenant(context);
  const { data, error } = await decisionRpc("create_fraktion_decision", {
    p_id: input.id,
    p_tenant_id: tenantId,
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
  }, tenantId);
  if (error) throw error;
  return data;
}

export async function loadFraktionDecisionVersion(
  decisionId: string,
  context?: DecisionRequestContext,
): Promise<FraktionDecisionVersionSummary | null> {
  const tenantId = resolveDecisionTenant(context);
  const { data, error } = await decisionRpc("get_fraktion_decision_version", {
    p_decision_id: decisionId,
    p_tenant_id: tenantId,
  }, tenantId);
  if (error) throw error;
  return normalizeFraktionDecisionVersion(decisionId, data);
}

/**
 * Lädt die verbindlichen Fassungen einer Seite in einem Mandanten. Die
 * Serverseite prüft Freigabe und Zugriff pro Entscheidung; die Oberfläche
 * erhält nur Verfahrensart, Fassungsbezeichnung und Prüfsumme.
 */
export async function loadFraktionDecisionVersions(
  decisionIds: string[],
  context?: DecisionRequestContext,
): Promise<FraktionDecisionVersionSummary[]> {
  if (decisionIds.length === 0) return [];
  const tenantId = resolveDecisionTenant(context);
  const { data, error } = await decisionRpc("get_fraktion_decision_versions", {
    p_tenant_id: tenantId,
    p_decision_ids: [...new Set(decisionIds)],
  }, tenantId);
  if (error) throw error;

  return ((data ?? []) as Array<{
    decision_id: string;
    procedure_kind: string;
    draft_version: unknown;
    content_hash: string;
  }>).flatMap((row) => {
    if (!["beschluss", "mitzeichnung", "fachliche_freigabe"].includes(row.procedure_kind)) return [];
    return [{
      decisionId: row.decision_id,
      kind: row.procedure_kind as FraktionDecisionVersionSummary["kind"],
      draftVersion: draftVersionLabel(row.draft_version),
      contentHash: row.content_hash,
    }];
  });
}

function draftVersionLabel(value: unknown): string {
  if (value && typeof value === "object" && "version" in value) {
    const version = (value as { version?: unknown }).version;
    if (typeof version === "string" && version.trim()) return version.trim();
  }
  return "1";
}

function normalizeFraktionDecisionVersion(
  decisionId: string,
  value: unknown,
): FraktionDecisionVersionSummary | null {
  if (!value || typeof value !== "object") return null;
  const row = value as { kind?: unknown; draft?: unknown; hash?: unknown };
  if (typeof row.kind !== "string" || !["beschluss", "mitzeichnung", "fachliche_freigabe"].includes(row.kind)) {
    return null;
  }
  return {
    decisionId,
    kind: row.kind as FraktionDecisionVersionSummary["kind"],
    draftVersion: draftVersionLabel(row.draft),
    contentHash: typeof row.hash === "string" ? row.hash : "",
  };
}

/**
 * Vollständiges Beschlussregister: Suche, Filter und Keyset-Pagination liegen
 * serverseitig; die Oberfläche hält nur den zurückgegebenen Cursor. Die
 * Projektion zählt laufende und abgeschlossene Beschlüsse vollständig, ohne
 * die frühere 50-Zeilen-Grenze.
 */
export interface DecisionRegisterOptions {
  tenantId: string;
  bereich?: RegisterBereich;
  search?: string;
  cursor?: string | null;
  limit?: number;
  filter?: RegisterFilter;
  context?: DecisionRequestContext;
}

export async function loadDecisionRegister(
  { tenantId, bereich = "alle", search = "", cursor = null, limit = 25, filter = {}, context }: DecisionRegisterOptions,
): Promise<RegisterPage> {
  const scopedTenantId = resolveDecisionTenant(context, tenantId);
  const { data, error } = await decisionRpc("get_fraktion_decision_register", {
    p_tenant_id: scopedTenantId,
    p_bereich: bereich,
    p_search: search.trim() || undefined,
    p_cursor: cursor ?? undefined,
    p_limit: limit,
    p_filter: toJson(filter),
  }, scopedTenantId);
  if (error) throw error;
  const page = (data as unknown as RegisterPage | null) ?? {
    items: [], has_more: false, next_cursor: null,
    counts: { gesamt: 0, laufend: 0, abgeschlossen: 0 },
  };
  return {
    items: page.items ?? [],
    has_more: page.has_more === true,
    next_cursor: page.next_cursor ?? null,
    counts: page.counts ?? { gesamt: 0, laufend: 0, abgeschlossen: 0 },
  };
}

/** Vollständige Startseitenprojektion ohne begrenzte Registerabfrage. */
export async function loadDecisionStartOverview(
  context?: DecisionRequestContext,
  fallbackTenantId?: string | null,
): Promise<StartOverview> {
  const tenantId = resolveDecisionTenant(context, fallbackTenantId);
  const { data, error } = await decisionRpc("get_fraktion_decision_start_overview", {
    p_tenant_id: tenantId,
  }, tenantId);
  if (error) throw error;
  return (data as unknown as StartOverview | null) ?? {
    kennzahlen: {
      laufend: 0, gesamt: 0, mitzeichnungen: 0, beschluesse: 0,
      folgeaufgaben: 0, veroeffentlichte: 0, verantwortlichkeiten: 0,
    },
    laufende: [],
    abgeschlossene: [],
  };
}

export async function saveDecisionUmsetzung(input: {
  tenantId: string;
  decisionId: string;
  bezeichnung: string;
  status?: RegisterUmsetzungsStatus;
  faelligAm?: string | null;
  verantwortlichUserId?: string | null;
  notiz?: string | null;
  stepId?: string | null;
  context?: DecisionRequestContext;
}): Promise<string> {
  const tenantId = resolveDecisionTenant(input.context, input.tenantId);
  const { data, error } = await decisionRpc("fraktion_decision_umsetzung_save", {
    _tenant_id: tenantId,
    _decision_id: input.decisionId,
    _bezeichnung: input.bezeichnung.trim(),
    _status: input.status ?? "offen",
    _faellig_am: input.faelligAm ?? undefined,
    _verantwortlich_user_id: input.verantwortlichUserId ?? undefined,
    _notiz: input.notiz ?? undefined,
    _id: input.stepId ?? undefined,
  }, tenantId);
  if (error) throw error;
  return data as string;
}

export async function completeDecisionUmsetzung(input: {
  tenantId: string;
  decisionId: string;
  step: Pick<RegisterSchritt, "id" | "bezeichnung" | "status" | "faellig_am" | "verantwortlich_user_id" | "notiz">;
  context?: DecisionRequestContext;
}): Promise<string> {
  return saveDecisionUmsetzung({
    tenantId: input.tenantId,
    decisionId: input.decisionId,
    stepId: input.step.id,
    bezeichnung: input.step.bezeichnung,
    status: "erledigt",
    faelligAm: input.step.faellig_am,
    verantwortlichUserId: input.step.verantwortlich_user_id,
    notiz: input.step.notiz,
    context: input.context,
  });
}

/** Ausdrückliche, idempotente Übernahme als lokale Büroaufgabe. */
export async function adoptDecisionAsOfficeTask(input: {
  tenantId: string;
  packageId: string;
  idempotencyKey: string;
  faelligAm?: string | null;
}): Promise<{ adoption_id?: string; task_id?: string; created?: boolean }> {
  const { data, error } = await decisionRpc("adopt_fraktion_decision_task", {
    _tenant_id: input.tenantId,
    _package_id: input.packageId,
    _idempotency_key: input.idempotencyKey.trim(),
    _faellig_am: input.faelligAm ?? undefined,
  }, input.tenantId);
  if (error) throw error;
  return (data as { adoption_id?: string; task_id?: string; created?: boolean } | null) ?? {};
}

export async function loadDecisionAdoptions(
  tenantId: string,
  decisionIds?: string[],
): Promise<Array<{ decision_id: string; task_id: string; task_status: string; task_title: string }>> {
  const { data, error } = await decisionRpc("list_fraktion_decision_adoptions", {
    _tenant_id: tenantId,
    _decision_ids: decisionIds && decisionIds.length > 0 ? decisionIds : undefined,
  }, tenantId);
  if (error) throw error;
  const payload = data as { adoptions?: Array<{ decision_id: string; task_id: string; task_status: string; task_title: string }> } | null;
  return payload?.adoptions ?? [];
}
