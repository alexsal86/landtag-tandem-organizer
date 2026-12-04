import type { ExistingActSnapshot } from "../legal-import/adapters/types";

/** Rohformen der serverseitigen Verwaltungs-RPCs (snake_case aus Postgres). */

export type AdminOverviewImport = {
  id: string;
  created_at: string;
  applied_at: string | null;
  source_key: string;
  act_canonical_key: string | null;
  version_label: string | null;
  status: string;
  mode: string;
  summary: AdminImportSummary | null;
  error_message: string | null;
};

export type AdminUnpublishedVersion = {
  id: string;
  act_id: string;
  version_label: string;
  version_kind: string;
  status: string;
  completeness: string;
  verification_status: string;
  valid_from: string;
  valid_to: string | null;
  source_key: string;
  created_at: string;
  act_canonical_key: string;
  act_title: string;
  act_short_title: string;
};

export type AdminOverview = {
  acts: number;
  published_versions: number;
  unpublished_versions: number;
  historical_versions: number;
  future_versions: number;
  incomplete_versions: number;
  failed_imports: number;
  recent_imports: AdminOverviewImport[];
  unpublished: AdminUnpublishedVersion[];
};

export type AdminActListItem = {
  id: string;
  canonical_key: string;
  title: string;
  short_title: string;
  official_abbreviation: string | null;
  jurisdiction: string;
  act_type: string | null;
  language: string | null;
  updated_at: string;
  archived_at: string | null;
  archive_reason: string | null;
  version_count: number;
  latest_version_id: string | null;
  latest_version_label: string | null;
  latest_valid_from: string | null;
  latest_valid_to: string | null;
  latest_status: string | null;
  latest_source_key: string | null;
  latest_verification_status: string | null;
  latest_completeness: string | null;
  latest_published: boolean;
  has_unpublished: boolean;
  has_draft: boolean;
};

export type AdminActsPage = {
  total: number;
  limit: number;
  offset: number;
  items: AdminActListItem[];
};

export type AdminVersion = {
  id: string;
  version_kind: string;
  version_label: string;
  status: string;
  completeness: string;
  valid_from: string;
  valid_to: string | null;
  promulgated_on: string | null;
  official_reference: string | null;
  source_key: string;
  source_url: string | null;
  source_document_id: string | null;
  source_retrieved_at: string | null;
  verification_status: string;
  verified_at: string | null;
  verified_by: string | null;
  verified_by_name?: string | null;
  is_published: boolean;
  published_at: string | null;
  published_by: string | null;
  published_by_name?: string | null;
  imported_at: string;
  imported_by: string | null;
  imported_by_name?: string | null;
  change_kind: string;
  correction_reason: string | null;
  content_hash: string;
  notes: string | null;
  revision: number;
  created_at: string;
  updated_at: string;
  provision_count: number;
};

export type AdminActDetail = {
  id: string;
  canonical_key: string;
  title: string;
  short_title: string;
  official_abbreviation: string | null;
  gliederungsnummer: string | null;
  official_reference: string | null;
  jurisdiction: string;
  act_type: string | null;
  language: string | null;
  source_url: string | null;
  description: string;
  external_identifiers: Array<{ scheme: string; value: string; url?: string }>;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
  archived_by: string | null;
  archive_reason: string | null;
  ever_published: boolean;
  revision: number;
  versions: AdminVersion[];
};

export type AdminProvisionParagraph = {
  label: string;
  text: string;
  heading?: string | null;
};

export type AdminProvision = {
  id: string;
  act_id: string;
  act_version_id: string;
  provision_id: string;
  parent_provision_id: string | null;
  label: string;
  heading: string | null;
  text_content: string;
  text_format: string;
  sort_order: number;
  status: string;
  change_type: string;
  completeness: string;
  valid_from: string;
  valid_to: string | null;
  source_key: string;
  source_url: string | null;
  source_document_id: string | null;
  source_retrieved_at: string | null;
  verification_status: string;
  content_hash: string;
  paragraphs: AdminProvisionParagraph[] | null;
  canonical_key: string;
  provision_type: string;
};

export type AdminActUsage = {
  links: number;
  tenants: number;
  questions: number;
  comments: number;
  proceedings: number;
  provision_notes: number;
  faction_notes: number;
};

export type AdminUsageAct = {
  id: string;
  title: string;
  short_title: string;
  official_abbreviation: string | null;
  jurisdiction: string;
  archived_at: string | null;
  questions: number;
  open_questions: number;
  answered_questions: number;
  offices: number;
  last_used_at: string | null;
};

export type AdminUsageTotals = {
  questions: number;
  open_questions: number;
  answered_questions: number;
  offices: number;
  notes: number;
};

/** Ausschließlich aggregierte Kennzahlen; keine Inhalte oder Bürozuordnung. */
export type AdminUsage = {
  window_days: number;
  since: string;
  totals: AdminUsageTotals;
  acts: AdminUsageAct[];
};

export type AdminActArchiveResult = {
  id: string;
  archived_at: string | null;
  archived_by: string | null;
  archive_reason: string | null;
  revision: number;
};

export type AdminActPurgeResult = {
  id: string;
  canonical_key: string;
  title: string;
  versions: number;
  provisions: number;
  provision_versions: number;
  links_released: number;
  questions: number;
  comments: number;
  proceedings: number;
  provision_notes: number;
  faction_notes: number;
};

export type AdminActUpdateInput = {
  actId: string;
  revision: number;
  title: string;
  shortTitle: string;
  officialAbbreviation: string;
  gliederungsnummer: string;
  officialReference: string;
  sourceUrl: string;
  description: string;
};

export type AdminProvisionEditItem = {
  id: string;
  label: string;
  heading: string;
  textContent: string;
};

export type AdminVersionEditInput = {
  versionId: string;
  revision: number;
  versionLabel: string;
  status: string;
  completeness: string;
  validFrom: string;
  validTo: string;
  promulgatedOn: string;
  officialReference: string;
  sourceUrl: string;
  notes: string;
  provisions: AdminProvisionEditItem[];
};

export type AdminCorrectionInput = {
  sourceVersionId: string;
  versionLabel: string;
  reason: string;
};

export type AdminActHeader = {
  id: string;
  canonical_key: string;
  title: string;
  short_title: string;
  official_abbreviation: string | null;
  gliederungsnummer: string | null;
  official_reference: string | null;
  jurisdiction: string;
  act_type: string | null;
  language: string | null;
  source_url: string | null;
  description: string;
  external_identifiers: Array<{ scheme: string; value: string; url?: string }>;
  archived_at?: string | null;
  archive_reason?: string | null;
};

export type AdminVersionDocument = {
  act: AdminActHeader;
  version: AdminVersion;
  provisions: AdminProvision[];
  is_complete: boolean;
  completeness_notice: string | null;
  is_published: boolean;
  published_at: string | null;
  published_by: string | null;
  published_by_name: string | null;
  verified_at: string | null;
  verified_by: string | null;
  verified_by_name: string | null;
  imported_at: string;
  imported_by: string | null;
  imported_by_name: string | null;
  provision_count: number;
};

export type AdminImportSummary = {
  provisions?: number;
  provisions_created?: number;
  provisions_replaced?: number;
  conflicts?: number;
};

export type AdminImportRun = AdminOverviewImport & {
  created_by: string | null;
  created_by_name: string | null;
  source_url: string | null;
  change_kind: string;
  payload_hash: string;
  idempotency_key: string;
  act_id: string | null;
  act_version_id: string | null;
  warning_count: number;
  error_count: number;
};

export type AdminImportFinding = {
  id: string;
  run_id: string;
  severity: string;
  code: string;
  path: string | null;
  message: string;
  details: unknown;
  created_at: string;
};

export type AdminImportDetail = AdminImportRun & {
  findings: AdminImportFinding[];
};

export type AdminImportsPage = {
  total: number;
  limit: number;
  offset: number;
  items: AdminImportRun[];
};

export type AdminImportFilters = {
  from: string;
  to: string;
  source: string;
  act: string;
  status: string;
};

export type AdminSourceRow = {
  source_key: string;
  label: string;
  publisher: string;
  status: string;
  usage_class: string;
  usage_basis: string;
  terms_url: string | null;
  attribution: string;
  formats: string[];
  history_scope: string;
  identifier_schemes: string[];
  adapter_key: string | null;
  adapter_version: string | null;
  reason: string | null;
  last_reviewed_at: string | null;
};

export type AdminSourceView = AdminSourceRow & {
  synthetic: boolean;
  limitations: string[];
};

export type AdminIdentityResult = {
  preparation: import("../legal-import/adapters/types").LegalImportPreparation;
  identity: ExistingActSnapshot | null;
};
