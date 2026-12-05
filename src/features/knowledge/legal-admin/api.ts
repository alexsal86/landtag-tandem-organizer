import { supabase } from "@/integrations/supabase/client";
import { applyLegalImport, prepareLegalImport, type PrepareLegalImportInput } from "../legal-import/adapters/flow";
import type {
  ActClassification,
  ExistingActSnapshot,
  LegalImportApplyResult,
  LegalImportPreparation,
} from "../legal-import/adapters/types";
import type { LegalImportRpc } from "../legal-import/pipeline";
import { identitySnapshotFromRpc } from "./logic";
import type {
  AdminHyphenationHistoryPage,
  AdminHyphenationIssue,
  AdminHyphenationScanPage,
  AdminHyphenationProvision,
  AdminHyphenationResult,
  AdminActArchiveResult,
  AdminActDetail,
  AdminActPurgeResult,
  AdminActSoftDeleteResult,
  AdminActUsage,
  AdminActUpdateInput,
  AdminUsage,
  AdminActsPage,
  AdminConflictScan,
  AdminConflictsPage,
  AdminConflictStatus,
  AdminCorrectionInput,
  AdminCursor,
  AdminImportDetail,
  AdminImportFilters,
  AdminImportsPage,
  AdminIdentityResult,
  AdminOverview,
  AdminProvision,
  AdminQualityDashboard,
  AdminSourceRow,
  AdminVersionDocument,
  AdminVersionEditInput,
} from "./types";

type UntypedRpc = (
  name: string,
  parameters?: Record<string, unknown>,
) => Promise<{ data: unknown; error: { message?: string; code?: string } | null }>;

/**
 * supabase.rpc ist eine Methode und greift intern auf this.rest zu. Ein
 * losgelöster Aufruf (`const rpc = supabase.rpc; rpc(...)`) scheitert mit
 * "Cannot read properties of undefined (reading 'rest')". Deshalb wird die
 * Methode einmal an den Client gebunden.
 */
const rpcCall = supabase.rpc.bind(supabase) as unknown as UntypedRpc;

const call = async <T>(fn: string, args: Record<string, unknown> = {}): Promise<T> => {
  const { data, error } = await rpcCall(fn, args);
  if (error) {
    throw new Error(error.message || error.code || "Die Serveranfrage ist fehlgeschlagen.");
  }
  return data as T;
};

export const getAdminOverview = (): Promise<AdminOverview> =>
  call<AdminOverview>("legal_corpus_admin_overview");

export const getAdminUsage = (days: number): Promise<AdminUsage> =>
  call<AdminUsage>("legal_corpus_admin_usage", { p_days: days });

export const getAdminQuality = (days: number): Promise<AdminQualityDashboard> =>
  call<AdminQualityDashboard>("legal_corpus_quality_dashboard", { p_days: days });

export const scanAdminConflicts = (): Promise<AdminConflictScan> =>
  call<AdminConflictScan>("legal_import_conflicts_scan");

export const getAdminConflicts = (
  status: AdminConflictStatus | null,
  limit: number,
  cursor: AdminCursor | null,
): Promise<AdminConflictsPage> =>
  call<AdminConflictsPage>("legal_import_conflicts_list", {
    p_status: status,
    p_limit: limit,
    p_cursor: cursor,
  });

export const updateAdminConflict = (input: {
  conflictId: string;
  status: AdminConflictStatus;
  note?: string | null;
  assignee?: string | null;
  expectedRevision: number;
}): Promise<{ id: string; status: string; revision: number }> =>
  call<{ id: string; status: string; revision: number }>("legal_import_conflict_update", {
    p_conflict: input.conflictId,
    p_status: input.status,
    p_note: input.note ?? null,
    p_assignee: input.assignee ?? null,
    p_expected_revision: input.expectedRevision,
  });

export const getAdminActs = (
  query: string,
  limit: number,
  cursor: AdminCursor | null,
): Promise<AdminActsPage> =>
  call<AdminActsPage>("legal_corpus_admin_acts", {
    p_query: query,
    p_limit: limit,
    p_cursor: cursor,
  });

export const getAdminAct = (actId: string): Promise<AdminActDetail | null> =>
  call<AdminActDetail | null>("legal_corpus_admin_act", { p_act: actId });

export const getAdminVersion = (versionId: string): Promise<AdminVersionDocument | null> =>
  call<AdminVersionDocument | null>("legal_corpus_admin_version", { p_version: versionId });

export const getAdminIdentity = async (canonicalKey: string): Promise<ExistingActSnapshot | null> => {
  if (!canonicalKey.trim()) return null;
  const raw = await call<unknown>("legal_corpus_admin_identity", { p_canonical_key: canonicalKey });
  return identitySnapshotFromRpc(raw);
};

export const getAdminImports = (
  filters: AdminImportFilters,
  limit: number,
  cursor: AdminCursor | null,
): Promise<AdminImportsPage> =>
  call<AdminImportsPage>("legal_corpus_admin_imports", {
    p_from: filters.from || null,
    p_to: filters.to || null,
    p_source: filters.source || null,
    p_act: filters.act || null,
    p_status: filters.status || null,
    p_limit: limit,
    p_cursor: cursor,
  });

export const getAdminImportDetail = async (runId: string): Promise<AdminImportDetail | null> => {
  const raw = await call<AdminImportDetail | null>("legal_corpus_import_read", { p_run: runId });
  if (!raw) return null;
  return {
    ...raw,
    warning_count: raw.warning_count ?? (raw.findings ?? []).filter((finding) => finding.severity === "warning").length,
    error_count: raw.error_count ?? (raw.findings ?? []).filter((finding) => finding.severity === "error").length,
    findings: Array.isArray(raw.findings) ? raw.findings : [],
  };
};

export const getAdminSources = async (): Promise<AdminSourceRow[]> =>
  call<AdminSourceRow[]>("legal_corpus_admin_sources");

/** Der Import-Assistent ruft niemals eine externe URL ab. */
const rejectRemoteFetch = async (): Promise<never> => {
  throw new Error("Der Verwaltungsimport verarbeitet ausschließlich bereitgestellte Dateien.");
};

const legalImportRpc: LegalImportRpc = async (fn, args) => {
  const { data, error } = await rpcCall(fn, args as unknown as Record<string, unknown>);
  return {
    data,
    error: error ? { code: error.code, message: error.message } : null,
  };
};

const classify = async (input: {
  actCanonicalKey: string;
  classification: ActClassification;
}): Promise<unknown> =>
  call("legal_act_classify", {
    p_act_canonical_key: input.actCanonicalKey,
    p_act_type: input.classification.actType,
    p_language: input.classification.language,
  });

/**
 * Bereitet eine Datei mit der vorhandenen Adapterpipeline vor. Ist eine
 * vorhandene Rechtsvorschrift erkennbar, wird der Identitätsabgleich mit einem
 * zweiten Dry Run ergänzt. Beide Läufe schreiben nichts.
 */
export const prepareAdminImport = async (
  input: PrepareLegalImportInput,
): Promise<AdminIdentityResult> => {
  const dependencies = {
    rpc: legalImportRpc,
    fetch: rejectRemoteFetch,
    now: () => new Date().toISOString(),
  };
  const first = await prepareLegalImport(input, dependencies);
  const firstPreparation = first.preparations[0];
  if (!firstPreparation) {
    throw new Error("Der Import konnte nicht vorbereitet werden.");
  }
  const canonicalKey = firstPreparation.document?.act.canonical_key;
  if (!canonicalKey) {
    return { preparation: firstPreparation, identity: null };
  }
  try {
    const identity = await getAdminIdentity(canonicalKey);
    if (!identity) return { preparation: firstPreparation, identity: null };
    const second = await prepareLegalImport(input, {
      ...dependencies,
      existingActs: [identity],
    });
    const preparation = second.preparations[0] ?? firstPreparation;
    return { preparation, identity };
  } catch {
    // Der Entwurf bleibt nutzbar; die Oberfläche kennzeichnet die fehlende
    // Identitätsprüfung über den Hinweis identity_unchecked.
    return { preparation: firstPreparation, identity: null };
  }
};

export const applyAdminImport = async (
  preparation: LegalImportPreparation,
  options: {
    acknowledgedHints: string[];
    changeKind?: "legal_change" | "technical_correction";
    correctionReason?: string | null;
  },
): Promise<LegalImportApplyResult> => {
  if (!preparation.preparedHash) {
    throw new Error("Der Entwurf besitzt keine Prüfsumme und kann nicht übernommen werden.");
  }
  return applyLegalImport(
    preparation,
    {
      confirm: true,
      preparedHash: preparation.preparedHash,
      // Die Prüfsumme bindet die Wiederholung an genau diesen Entwurf.
      idempotencyKey: preparation.preparedHash,
      acknowledgedHints: options.acknowledgedHints,
      changeKind: options.changeKind ?? "legal_change",
      correctionReason: options.correctionReason ?? null,
    },
    { rpc: legalImportRpc, classify },
  );
};

export const getAdminActUsage = (actId: string): Promise<AdminActUsage> =>
  call<AdminActUsage>("legal_corpus_admin_act_usage", { p_act: actId });

export const archiveAdminAct = (
  actId: string,
  revision: number,
  reason: string,
): Promise<AdminActArchiveResult> =>
  call("legal_corpus_admin_act_archive", {
    p_act: actId,
    p_revision: revision,
    p_reason: reason,
  });

export const restoreAdminAct = (
  actId: string,
  revision: number,
): Promise<AdminActArchiveResult> =>
  call("legal_corpus_admin_act_restore", {
    p_act: actId,
    p_revision: revision,
  });

export const purgeAdminAct = (
  actId: string,
  revision: number,
  acknowledgeUsage: boolean,
): Promise<AdminActPurgeResult> =>
  call("legal_corpus_admin_act_purge", {
    p_act: actId,
    p_revision: revision,
    p_acknowledge_usage: acknowledgeUsage,
  });

export const softDeleteAdminAct = (
  actId: string,
  revision: number,
  reason: string,
): Promise<AdminActSoftDeleteResult> =>
  call("legal_corpus_admin_act_soft_delete", {
    p_act: actId,
    p_revision: revision,
    p_reason: reason,
  });

export const restoreSoftDeletedAdminAct = (
  actId: string,
  revision: number,
): Promise<{ id: string; deleted_at: string | null; archived_at: string | null; revision: number }> =>
  call("legal_corpus_admin_act_soft_delete_restore", {
    p_act: actId,
    p_revision: revision,
  });

export const unpublishAdminVersion = (
  versionId: string,
  revision: number,
): Promise<unknown> =>
  call("legal_corpus_admin_version_unpublish", {
    p_version: versionId,
    p_revision: revision,
  });

export const updateAdminAct = (input: AdminActUpdateInput): Promise<{ id: string; revision: number }> =>
  call("legal_corpus_admin_act_update", {
    p_act: input.actId,
    p_revision: input.revision,
    p_title: input.title,
    p_short_title: input.shortTitle,
    p_official_abbreviation: input.officialAbbreviation || null,
    p_gliederungsnummer: input.gliederungsnummer || null,
    p_official_reference: input.officialReference || null,
    p_source_url: input.sourceUrl || null,
    p_description: input.description,
  });

export const editAdminVersion = (
  input: AdminVersionEditInput,
): Promise<{ id: string; revision: number }> =>
  call("legal_corpus_admin_version_edit", {
    p_version: input.versionId,
    p_revision: input.revision,
    p_version_label: input.versionLabel,
    p_status: input.status,
    p_completeness: input.completeness,
    p_valid_from: input.validFrom,
    p_valid_to: input.validTo || null,
    p_promulgated_on: input.promulgatedOn || null,
    p_official_reference: input.officialReference || null,
    p_source_url: input.sourceUrl || null,
    p_notes: input.notes || null,
    p_items: input.provisions.map((provision) => ({
      id: provision.id,
      label: provision.label,
      heading: provision.heading || null,
      text_content: provision.textContent,
    })),
  });

export const createAdminCorrection = (
  input: AdminCorrectionInput,
): Promise<{ id: string; revision: number }> =>
  call("legal_corpus_admin_correction_create", {
    p_source_version: input.sourceVersionId,
    p_version_label: input.versionLabel,
    p_reason: input.reason,
  });

export const verifyAdminVersion = (
  versionId: string,
  status: "verified" | "disputed" | "rejected" | "unverified",
  note: string | null,
): Promise<unknown> =>
  call("legal_corpus_admin_verify", {
    p_version: versionId,
    p_status: status,
    p_note: note && note.trim() ? note.trim() : null,
  });

export const publishAdminVersion = (versionId: string): Promise<unknown> =>
  call("legal_act_version_publish", { p_version: versionId });

export const provisionText = (provision: AdminProvision): string =>
  provision.text_content?.trim() ? provision.text_content : "";

/** Sucht im Bestand nach sichtbaren Trennfehlern; ändert nichts. */
export const scanAdminHyphenation = (input: {
  reason: AdminHyphenationIssue | null;
  limit: number;
  cursor: AdminCursor | null;
  includeUnpublished: boolean;
}): Promise<AdminHyphenationScanPage> =>
  call<AdminHyphenationScanPage>("legal_corpus_hyphenation_scan", {
    p_limit: input.limit,
    p_include_unpublished: input.includeUnpublished,
    p_reason: input.reason,
    p_cursor: input.cursor,
  });

export const getAdminHyphenationProvision = (
  provisionVersionId: string,
): Promise<AdminHyphenationProvision | null> =>
  call<AdminHyphenationProvision | null>("legal_corpus_hyphenation_provision", {
    p_provision_version: provisionVersionId,
  });

/**
 * Berichtigt den Wortlaut genau einer Normfassung. Unveröffentlichte Fassungen
 * werden in place geändert, veröffentlichte nur als neue Korrekturfassung;
 * Normidentität und Fassungsbezug bleiben erhalten.
 */
export const correctAdminHyphenation = (input: {
  provisionVersionId: string;
  revision: number;
  text: string;
  reason: string;
}): Promise<AdminHyphenationResult> =>
  call<AdminHyphenationResult>("legal_corpus_hyphenation_correct", {
    p_provision_version: input.provisionVersionId,
    p_revision: input.revision,
    p_text: input.text,
    p_reason: input.reason,
  });

export const getAdminHyphenationHistory = (
  limit: number,
  cursor: AdminCursor | null,
): Promise<AdminHyphenationHistoryPage> =>
  call<AdminHyphenationHistoryPage>("legal_corpus_hyphenation_history", {
    p_limit: limit,
    p_cursor: cursor,
  });
