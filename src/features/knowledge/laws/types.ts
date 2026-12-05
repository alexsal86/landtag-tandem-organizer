import type { Database, Json } from "@/integrations/supabase/types";
import type { KnowledgeSummary } from "../types";

export type LegalAct = Database["public"]["Tables"]["legal_acts"]["Row"];
export type LegalActVersion =
  Database["public"]["Tables"]["legal_act_versions"]["Row"];
export type LegalProvisionVersion =
  Database["public"]["Tables"]["legal_provision_versions"]["Row"] & {
    canonical_key: string;
    provision_type: string;
  };
export type LegalActVersionSummary = Pick<
  LegalActVersion,
  | "id"
  | "act_id"
  | "version_kind"
  | "version_label"
  | "status"
  | "completeness"
  | "valid_from"
  | "valid_to"
  | "promulgated_on"
  | "official_reference"
  | "source_url"
  | "source_document_id"
  | "verification_status"
  | "verified_at"
  | "is_published"
  | "published_at"
  | "notes"
>;
export interface LegalActVersionDocument {
  act: LegalAct;
  version: LegalActVersion;
  is_complete: boolean;
  completeness_notice: string | null;
  provisions: LegalProvisionVersion[];
}
export type LegalActSummary = Pick<
  LegalAct,
  | "id"
  | "title"
  | "short_title"
  | "official_abbreviation"
  | "jurisdiction"
  | "official_reference"
  | "source_url"
  | "archived_at"
>;

/**
 * Ein Eintrag des zentralen Gesetzeskatalogs. Es gibt keinen lokalen
 * Gesetzesbestand mehr; `id` ist immer die ID des veröffentlichten Rechtsakts.
 */
export interface Law {
  id: string;
  title: string;
  short_title: string;
  official_abbreviation: string | null;
  jurisdiction: string;
  official_url: string | null;
  official_reference: string | null;
  description: string;
  catalog_kind: "central";
  revision: number;
  created_at: string;
  updated_at: string;
}

export type LawListItem = Law & {
  knowledge_count: number;
  open_count: number;
  pinned: boolean;
  watched: boolean;
};

export type KnowledgeLawLink =
  Database["public"]["Tables"]["knowledge_law_links"]["Row"];

export interface LawCatalogPage {
  items: LawListItem[];
  total_count: number;
  next_cursor: Json | null;
  limit_cap: number;
}

export interface LawKnowledgeLinkRef {
  id: string;
  legal_act_id: string | null;
  provision_reference: string | null;
  legal_as_of: string | null;
  legal_provision_id: string | null;
  legal_provision_version_id: string | null;
  provision_label: string | null;
  provision_heading: string | null;
  version_label: string | null;
  version_valid_from: string | null;
  version_valid_to: string | null;
}

export type LawProvisionKnowledgeRelation =
  | "selected_version"
  | "other_version"
  | "no_version";

export interface LawProvisionKnowledgeItem extends KnowledgeSummary {
  relation: LawProvisionKnowledgeRelation;
  links: LawKnowledgeLinkRef[];
}

export interface LawProvisionKnowledgePage {
  items: LawProvisionKnowledgeItem[];
  selected_count: number;
  other_count: number;
  no_version_count: number;
}

export interface LawProvisionKnowledgeCount {
  provision_id: string;
  visible_count: number;
  open_count: number;
}

/** Mandantenprivate Notiz zu einer Norm; kein Eintrag der Wissenssuche. */
export interface LawProvisionNote {
  id: string;
  provision_id: string;
  version_id: string | null;
  paragraph_label: string | null;
  /** Exakter Absatz-Anker; alt ohne Anker. */
  paragraph_anchor: string | null;
  question_id: string | null;
  body: string;
  revision: number;
  created_by: string;
  created_at: string;
  updated_at: string;
  author_name: string;
  version_label: string | null;
  question_title: string | null;
  can_edit: boolean;
  can_delete: boolean;
}

export interface LawProvisionNotesPage {
  items: LawProvisionNote[];
  total: number;
}

export interface LawProvisionNoteSaveInput {
  noteId: string | null;
  versionId: string | null;
  questionId: string | null;
  paragraphLabel?: string | null;
  /** Exakter Absatz-Anker aus der Textauswahl. */
  paragraphAnchor?: string | null;
  body: string;
  expectedRevision: number | null;
}

/** Persönliche, fassungsgebundene Textmarkierung. */
export interface LawTextHighlight {
  id: string;
  quote: string;
  /** Zeichenoffset im gespeicherten Abschnitt der Fassung; alt ohne Offset. */
  quote_start: number | null;
  quote_end: number | null;
  context_before: string;
  context_after: string;
  paragraph_label: string | null;
  /** Exakter Absatz-Anker; alt ohne Anker. */
  paragraph_anchor: string | null;
  version_id: string;
  version_label: string | null;
  version_valid_from: string | null;
  is_other_version: boolean;
  created_at: string;
}

export interface LawTextHighlightsPage {
  items: LawTextHighlight[];
  total: number;
}

/** Persönliche Norm-Notiz; nur für die verfassende Person sichtbar. */
export interface LawPrivateNote {
  id: string;
  body: string;
  revision: number;
  paragraph_label: string | null;
  /** Exakter Absatz-Anker; alt ohne Anker. */
  paragraph_anchor: string | null;
  version_id: string | null;
  version_label: string | null;
  is_other_version: boolean;
  highlight_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface LawPrivateNotesPage {
  items: LawPrivateNote[];
  total: number;
}

export interface LawProvisionNoteHistoryEntry {
  id: string;
  event: "created" | "updated" | "deleted";
  body: string;
  revision: number;
  paragraph_label: string | null;
  actor_name: string;
  created_at: string;
}

export interface LawProvisionNoteHistoryPage {
  items: LawProvisionNoteHistoryEntry[];
  total: number;
}

/** Aufgabe, die an derselben Norm hängt wie der geöffnete Gesetzestext. */
export interface LawProvisionTask {
  link_id: string;
  task_id: string;
  title: string;
  status: string;
  priority: string | null;
  due_date: string | null;
  assigned_to: string | null;
  assignee_name: string;
  paragraph_label: string | null;
  is_done: boolean;
}

export interface LawProvisionTasksPage {
  items: LawProvisionTask[];
  total: number;
}

/** Offizieller Fraktions-Fachvermerk zu einer dauerhaften Norm. */
export interface LawFactionNote {
  id: string;
  faction_id: string;
  act_id: string;
  provision_id: string;
  body: string;
  revision: number;
  created_at: string;
  updated_at: string;
  author_name: string;
}

export interface LawFactionNotePage {
  faction_id: string | null;
  faction_name: string | null;
  can_write: boolean;
  note: LawFactionNote | null;
}

export interface LawFactionNoteSaveInput {
  lawId: string;
  provisionId: string;
  body: string;
  expectedRevision: number | null;
}

/** Ein Wissensbezug, der von einer Normänderung möglicherweise betroffen ist. */
export interface LawChangeKnowledgeImpact {
  link_id: string;
  question_id: string;
  question_title: string;
  question_status: string;
  provision_id: string;
  canonical_key: string | null;
  provision_label: string;
  /** Deutsche Bezeichnung der Änderungsart, z. B. „geänderter Wortlaut“. */
  change: string;
  linked_version_id: string | null;
  linked_version_label: string | null;
  /** `norm` = ohne Fassungsbindung, `previous`/`other` = Fassungsbezug. */
  version_scope: "norm" | "previous" | "other";
}

/** Ein Fraktions-Fachvermerk an einer betroffenen Norm. */
export interface LawChangeNoteImpact {
  note_id: string;
  faction_id: string;
  faction_name: string | null;
  provision_id: string;
  canonical_key: string | null;
  provision_label: string;
  change: string;
  revision: number;
  updated_at: string;
  author_name: string | null;
  body_excerpt: string;
  body_length: number;
}

export interface LawChangeImpactPage {
  selected_version_id: string;
  selected_version_label: string;
  selected_valid_from: string | null;
  previous_version_id: string | null;
  previous_version_label: string | null;
  comparison_available: boolean;
  affected_norm_count: number;
  knowledge_impact_count: number;
  knowledge_link_count: number;
  knowledge_impacts: LawChangeKnowledgeImpact[];
  faction_note_impact_count: number;
  faction_note_impacts: LawChangeNoteImpact[];
}

export type LawKnowledgeItem = KnowledgeSummary & {
  links: LawKnowledgeLinkRef[];
};

export interface LawKnowledgePage {
  items: LawKnowledgeItem[];
  total_count: number;
  visible_count: number;
  open_count: number;
  verified_count: number;
  needs_review_count: number;
  provisions: string[];
  next_cursor: Json | null;
  limit_cap: number;
}

export interface KnowledgeLawLinkWithLaw extends KnowledgeLawLink {
  legal_act: Pick<
    LegalActSummary,
    "id" | "title" | "short_title" | "official_abbreviation"
  > | null;
  legal_provision?: {
    canonical_key: string;
    provision_type: string;
  } | null;
  legal_provision_version?: {
    label: string;
    heading: string | null;
    legal_act_versions?: {
      version_label: string;
      valid_from: string;
      valid_to: string | null;
    } | null;
  } | null;
}

type FunctionArgs<Name extends keyof Database["public"]["Functions"]> =
  Database["public"]["Functions"][Name]["Args"];

export type KnowledgeLawAssignInput =
  FunctionArgs<"knowledge_law_link_assign_many">;

export interface KnowledgeLawAssignResult {
  requested: number;
  assigned: string[];
  skipped: string[];
}

export type KnowledgeLawWriteRequest =
  | {
      name: "knowledge_law_link_create";
      args: FunctionArgs<"knowledge_law_link_create">;
    }
  | {
      name: "knowledge_law_link_update";
      args: FunctionArgs<"knowledge_law_link_update">;
    }
  | {
      name: "knowledge_law_link_remove";
      args: FunctionArgs<"knowledge_law_link_remove">;
    };

export type LawCatalogResultRow = {
  items: Json;
  total_count: number;
  next_cursor: Json | null;
  limit_cap: number;
};
