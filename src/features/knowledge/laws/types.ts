import type { Database, Json } from "@/integrations/supabase/types";
import type { KnowledgeSummary } from "../types";

export type Law = Database["public"]["Tables"]["laws"]["Row"];
export type LawCatalogKind = "tenant" | "central";
export type LawCatalogScope = "all" | "pinned" | "central" | "tenant";
export type LawListItem = Law & {
  knowledge_count: number;
  open_count: number;
  catalog_kind?: LawCatalogKind;
  pinned?: boolean;
};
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
>;

export type LegalActCandidate = LegalActSummary & {
  published_version_count: number;
  linked_law_id: string | null;
  linked_law_title: string | null;
};

export interface LegalActSearchPage {
  items: LegalActCandidate[];
  total_count: number;
}

export type LawLegalActLinkEvent =
  Database["public"]["Tables"]["law_legal_act_link_events"]["Row"];
export type KnowledgeLawLink =
  Database["public"]["Tables"]["knowledge_law_links"]["Row"];

export type LawArchiveFilter = "active" | "archived" | "all";

export interface LawsPage {
  items: LawListItem[];
  total_count: number;
  next_offset: number | null;
}

export interface LawKnowledgeLinkRef {
  id: string;
  law_id: string | null;
  legal_act_id?: string | null;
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
  next_offset: number | null;
}

export interface KnowledgeLawLinkWithLaw extends KnowledgeLawLink {
  law:
    | Pick<Law, "id" | "title" | "short_title" | "archived_at" | "legal_act_id">
    | null;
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

export type LawCreateInput = Omit<FunctionArgs<"laws_create">, "p_tenant">;
export type LawCreateLinkedInput = Omit<
  FunctionArgs<"laws_create_linked">,
  "p_tenant"
>;
export type LawUpdateInput = FunctionArgs<"laws_update">;
export type LawUpdateLinkedInput = FunctionArgs<"laws_update_linked">;
export type LawArchiveInput = FunctionArgs<"laws_archive">;
export type LawRestoreInput = FunctionArgs<"laws_restore">;

export type KnowledgeLawAssignInput = FunctionArgs<"knowledge_law_link_assign_many">;

export interface KnowledgeLawAssignResult {
  requested: number;
  assigned: string[];
  skipped: string[];
}

export type LawWriteRequest =
  | { name: "laws_create"; args: LawCreateInput }
  | { name: "laws_create_linked"; args: LawCreateLinkedInput }
  | { name: "laws_update"; args: LawUpdateInput }
  | { name: "laws_update_linked"; args: LawUpdateLinkedInput }
  | { name: "laws_archive"; args: LawArchiveInput }
  | { name: "laws_restore"; args: LawRestoreInput };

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

export type LawListResultRow = {
  items: Json;
  total_count: number;
};
