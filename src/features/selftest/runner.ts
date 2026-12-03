import { supabase } from "@/integrations/supabase/client";
import { CLEANABLE_STORAGE_BUCKETS, documentBucket } from "@/features/documents/documentStorage";
import type { CreatedRecord, ScenarioRunState, StorageObject, TestContext, TestScenario } from "./types";
import { recoverArtifacts } from "./artifacts";
import { selftestDatabase } from "./database";
import { definitionComponents, definitionFingerprint } from "./definition";
import { describeError, errorFacts, stepFailure } from "./verify";

export const SELFTEST_PREFIX = "[SELFTEST]";
export const SELFTEST_MARKER = "__SELFTEST__";

// Fremdschlüssel: Antworten vor Teilnehmern, Anfragen vor Terminen, Kinder vor Eltern.
// Jede Tabelle, die ein Szenario aufzeichnet, braucht hier einen Eintrag; sonst
// scheitert der Lauf erst beim Aufräumen (siehe runner.test.ts).
// Ausnahme sind Entscheidungen: Antworten, Teilnehmende, Kommentare und Anhänge
// hängen per ON DELETE CASCADE an der Entscheidung. Direktes DELETE auf Antworten
// ist im Client gesperrt (Voten werden nur über withdraw_decision_response
// zurückgenommen), und der Teilnehmer-Schutz verweigert das Entfernen von
// Wählern. Deshalb steht die Entscheidung vor ihren Kindern; die Datenbank nimmt
// sie mit, und die Nachkontrolle prüft jede aufgezeichnete Zeile trotzdem einzeln.
// Antworten werden gar nicht erst direkt gelöscht (siehe CASCADE_ONLY_TABLES):
// ein DELETE ohne Tabellenrecht scheitert auch dann, wenn die Zeile schon weg ist.
export const CLEANUP_ORDER = [
  "employee_meeting_action_items", "employee_meeting_requests", "employee_meetings",
  "task_decisions", "task_decision_comment_reactions", "task_decision_comments", "task_decision_attachments",
  "task_decision_responses", "task_decision_participants", "task_documents",
  "document_annotations", "document_contacts", "letter_comments", "letter_attachments", "documents", "letter_collaborators", "letters", "quick_notes",
  "funding_participants", "fundings", "contact_briefing_memory", "contact_topics",
  "distribution_list_members", "distribution_lists", "call_logs",
  "gdpr_requests", "map_flags", "map_flag_types",
  "contact_usage_stats", "contact_activities", "contacts",
  "annual_task_completions", "annual_tasks", "tasks",
  "case_item_topics", "knowledge_question_topics", "topics",
  "social_content_variants", "social_content_item_channels", "social_content_items", "topic_backlog", "social_content_channels",
  "case_item_interactions", "case_items",
  "case_file_status_history", "case_file_timeline", "case_file_notes", "case_file_documents", "case_file_topics",
  "case_file_participants", "case_file_letters", "case_file_appointments", "case_file_tasks", "case_file_contacts",
  "case_files", "day_slips", "appointment_requests",
  "meeting_agenda_documents", "meeting_agenda_items", "meeting_participants",
  "appointment_change_alerts", "appointment_feedback", "appointment_preparations", "appointment_contacts",
  "appointment_guests", "appointments", "appointment_polls", "meetings", "meeting_templates", "event_planning_timeline_assignments",
  "event_planning_checklist_items", "event_planning_contacts", "event_planning_speakers",
  "event_planning_dates", "event_plannings", "daily_briefings", "notifications",
  "press_releases", "leave_requests",
] as const;

// Zeilen, die nur die Datenbank entfernt: Das Löschen selbst ist dem Client
// verwehrt, die Zeile verschwindet mit ihrer Entscheidung. Der Aufräumlauf sieht
// deshalb nur nach, ob sie tatsächlich weg ist, statt ein DELETE zu senden, das
// mit 42501 scheitern würde.
const CASCADE_ONLY_TABLES: ReadonlySet<string> = new Set(["task_decision_responses"]);

/**
 * Notizen haben bewusst kein DELETE-Recht: endgültig entfernt sie nur die
 * Papierkorb-RPC. Der Aufräumlauf geht deshalb denselben Weg wie die
 * Oberfläche — erst in den Papierkorb, dann purgen.
 */
async function purgeQuickNote(id: string): Promise<{ error: unknown }> {
  const existing = await selftestDatabase.from("quick_notes").select("id").eq("id", id).maybeSingle();
  if (existing.error) return { error: existing.error };
  if (!existing.data) return { error: null };
  const now = new Date().toISOString();
  const trash = await selftestDatabase.from("quick_notes")
    .update({ deleted_at: now, permanent_delete_at: now })
    .eq("id", id);
  if (trash.error) return { error: trash.error };
  const purge = await selftestDatabase.rpc("purge_quick_note_with_links", { p_note_id: id });
  return { error: purge.error };
}

export async function cleanupCreated(records: CreatedRecord[], storageObjects: StorageObject[] = [], onDiscover?: (records: CreatedRecord[], objects: StorageObject[]) => void, archiveOwner?: string) {
  const recovered = await recoverArtifacts(records, storageObjects, archiveOwner);
  records = recovered.records;
  storageObjects = recovered.storageObjects;
  onDiscover?.(records, storageObjects);
  const remaining: CreatedRecord[] = [];
  const storageRemaining: StorageObject[] = [];
  const errors: string[] = [...recovered.errors];
  for (const object of storageObjects) {
    try {
      // Akten-Dateien liegen im Bucket case-file-documents, alles andere in
      // documents. Der Pfad bestimmt den erwarteten Bucket; ein abweichender
      // Eintrag wird nicht gelöscht, statt in einem fremden Ziel aufzuräumen.
      if (!object.path || !CLEANABLE_STORAGE_BUCKETS.has(object.bucket) || object.bucket !== documentBucket(object.path)) {
        throw new Error("Unbekanntes Testdatei-Ziel.");
      }
      const { error } = await supabase.storage.from(object.bucket).remove([object.path]);
      if (error) throw error;
    } catch (error) {
      storageRemaining.push(object);
      errors.push(`${object.bucket}/${object.path}: ${describeError(errorFacts(error))}`);
    }
  }
  const sorted = [...records].reverse().sort((a, b) =>
    CLEANUP_ORDER.indexOf(a.table as typeof CLEANUP_ORDER[number]) - CLEANUP_ORDER.indexOf(b.table as typeof CLEANUP_ORDER[number]));
  for (const record of sorted) {
    try {
      if (recovered.blocked.has(`${record.table}/${record.id}`)) { remaining.push(record); continue; }
      if (!(CLEANUP_ORDER as readonly string[]).includes(record.table)) throw new Error(`Kein Cleanup für ${record.table} definiert.`);
      // Meldungen und Entscheidungen sind im Client bewusst nicht löschbar; der
      // Selbsttest entfernt seine eigenen, markierten Zeilen über die jeweilige
      // Datenbankfunktion. Antworten verschwinden mit ihrer Entscheidung
      // (ON DELETE CASCADE) und werden hier nur noch geprüft.
      const { error } = record.table === "notifications"
        ? await selftestDatabase.rpc("delete_selftest_notification", { _notification_id: record.id })
        : record.table === "task_decisions"
          ? await selftestDatabase.rpc("delete_decision_selftest_record", { _decision_id: record.id })
          : record.table === "quick_notes"
            ? await purgeQuickNote(record.id)
            : CASCADE_ONLY_TABLES.has(record.table)
              ? { error: null }
              : await selftestDatabase.from(record.table).delete().eq("id", record.id);
      if (error) throw error;
      // RLS kann DELETE ohne Fehler und ohne gelöschte Zeile beantworten.
      const check = await selftestDatabase.from(record.table).select("id").eq("id", record.id).maybeSingle();
      if (check.error) throw check.error;
      if (check.data) throw new Error(`${record.table}: Datensatz nach DELETE noch vorhanden.`);
    } catch (error) {
      remaining.push(record);
      errors.push(`${record.table}/${record.id}: ${describeError(errorFacts(error))}`);
    }
  }
  return {
    ok: remaining.length === 0 && storageRemaining.length === 0,
    remaining, storageRemaining, errors,
    message: `${records.length - remaining.length}/${records.length} Datensätze und ${storageObjects.length - storageRemaining.length}/${storageObjects.length} Dateien entfernt.`,
  };
}

export interface RunOptions {
  tenantId: string;
  userId: string;
  onUpdate: (state: ScenarioRunState) => void;
  keepData?: boolean;
  /** Stoppt nach dem laufenden Schritt; dessen Schreiboperationen werden abgewartet. */
  signal?: AbortSignal;
}

async function runPreflight(userId: string, tenantId: string) {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  if (!data.session?.access_token || data.session.user.id !== userId) {
    throw new Error("Keine passende aktive Session — bitte erneut anmelden.");
  }
  const membership = await supabase.from("user_tenant_memberships")
    .select("id, role").eq("user_id", userId).eq("tenant_id", tenantId).eq("is_active", true).maybeSingle();
  if (membership.error) throw membership.error;
  if (!membership.data) throw new Error("Keine aktive Mitgliedschaft im gewählten Büro.");
  return membership.data.role;
}

export async function runScenario(scenario: TestScenario, options: RunOptions): Promise<ScenarioRunState> {
  const ctx: TestContext = {
    runId: crypto.randomUUID(), tenantId: options.tenantId, userId: options.userId,
    created: [], storageObjects: [], data: {},
    trackRecord: (record) => {
      if (!ctx.created.some(r => r.table === record.table && r.id === record.id)) ctx.created.push(record);
      emit();
    },
    trackStorage: (object) => {
      if (!ctx.storageObjects.some(o => o.bucket === object.bucket && o.path === object.path)) ctx.storageObjects.push(object);
      emit();
    },
  };
  const state: ScenarioRunState = {
    runId: ctx.runId, tenantId: ctx.tenantId, userId: ctx.userId, scenarioId: scenario.id,
    mode: options.keepData ? "demo" : "test", status: "running", startedAt: Date.now(),
    records: [], storageObjects: [], steps: scenario.steps.map(step => ({ step, status: "pending" })),
    cleanup: { status: "pending" },
    // Testumfang beim Start festhalten: Ergänzen wir später Schritte oder
    // Prüfpunkte, zeigt das Center den alten Lauf als „Neu zu testen“.
    definitionFingerprint: definitionFingerprint(scenario),
    definitionComponents: definitionComponents(scenario),
  };
  const emit = () => options.onUpdate({ ...state,
    steps: state.steps.map(s => ({ ...s })), cleanup: { ...state.cleanup },
    records: [...ctx.created], storageObjects: [...ctx.storageObjects],
  });
  emit();
  let failedDependency = false;
  try {
    if (scenario.steps.some(step => step.kind !== "logic")) {
      try {
        ctx.role = await runPreflight(options.userId, options.tenantId);
        if (scenario.requiredRoles && (!ctx.role || !scenario.requiredRoles.includes(ctx.role))) {
          throw new Error(`Erforderliche Rolle: ${scenario.requiredRoles.join(" oder ")}. Aktuell: ${ctx.role}.`);
        }
      } catch (error) {
        state.status = "blocked";
        state.message = describeError(errorFacts(error));
        return state;
      }
    }
    for (const slot of state.steps) {
      if (options.signal?.aborted || failedDependency) {
        slot.status = "skipped";
        slot.message = options.signal?.aborted ? "Lauf abgebrochen." : "Vorheriger notwendiger Schritt fehlgeschlagen.";
        emit();
        continue;
      }
      slot.status = "running";
      emit();
      const started = performance.now();
      try {
        const result = await slot.step.run(ctx);
        slot.status = result.skipped ? "skipped" : result.ok ? "ok" : "failed";
        slot.message = result.skipped ?? result.message;
        slot.details = result.details;
      } catch (error) {
        slot.status = "failed";
        const failure = stepFailure(slot.step, error);
        slot.message = failure.message;
        slot.details = failure.details;
      }
      slot.durationMs = Math.round(performance.now() - started);
      if ((slot.status === "failed" || slot.status === "skipped") && slot.step.critical !== false) failedDependency = true;
      emit();
    }
  } finally {
    let discoveryError: string | undefined;
    if (scenario.collectArtifacts && ctx.created.length > 0) {
      try { await scenario.collectArtifacts(ctx); }
      catch (error) { discoveryError = `Folgedaten konnten nicht vollständig ermittelt werden: ${error instanceof Error ? error.message : String(error)}`; }
    }
    const stepsOk = state.steps.length > 0 && state.steps.every(s => s.status === "ok");
    if (state.status === "blocked") {
      state.steps.forEach(s => { s.status = "skipped"; s.message = state.message; });
    }
    if (options.keepData && stepsOk && !discoveryError && !options.signal?.aborted) {
      state.cleanup = { status: "skipped", message: "Demo-Daten behalten. Über diesen Lauf gezielt aufräumbar." };
      state.links = scenario.links?.(ctx);
    } else {
      state.cleanup.status = "running";
      emit();
      const result = await cleanupCreated(ctx.created, ctx.storageObjects, (records, objects) => {
        records.forEach(record => ctx.trackRecord(record));
        objects.forEach(object => ctx.trackStorage(object));
      }, ctx.userId);
      state.cleanup = { status: result.ok && !discoveryError ? "ok" : "failed", message: [result.message, ...result.errors, discoveryError].filter(Boolean).join(" "),
        remaining: result.remaining, storageRemaining: result.storageRemaining };
    }
    if (state.status !== "blocked") {
      const skippedSteps = state.steps.filter(s => s.status === "skipped").length;
      state.status = state.cleanup.status === "failed" || state.steps.some(s => s.status === "failed") ? "failed"
        : options.signal?.aborted ? "cancelled" : skippedSteps > 0 ? "blocked" : stepsOk ? "ok" : "failed";
      if (state.status === "blocked") {
        state.message = `${skippedSteps} Prüfschritt(e) übersprungen; der Lauf gilt nicht als vollständig bestanden.`;
      }
    }
    state.records = [...ctx.created];
    state.storageObjects = [...ctx.storageObjects];
    state.finishedAt = Date.now();
    emit();
  }
  return state;
}

/** Szenarien laufen nacheinander. Ein Fehler hält unabhängige Szenarien nicht auf. */
export async function runSuite(scenarios: TestScenario[], options: RunOptions) {
  const results: ScenarioRunState[] = [];
  for (const scenario of scenarios) {
    if (options.signal?.aborted) break;
    results.push(await runScenario(scenario, options));
  }
  return results;
}
