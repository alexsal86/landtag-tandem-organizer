import type { Database, Json } from "@/integrations/supabase/types";
import type { KnowledgeSummary } from "../types";

export type Law = Database["public"]["Tables"]["laws"]["Row"];
export type LawListItem = Law & {
  knowledge_count: number;
  open_count: number;
};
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
  law_id: string;
  provision_reference: string | null;
  legal_as_of: string | null;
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
  law: Pick<Law, "id" | "title" | "short_title" | "archived_at"> | null;
}

type FunctionArgs<Name extends keyof Database["public"]["Functions"]> =
  Database["public"]["Functions"][Name]["Args"];

export type LawCreateInput = Omit<FunctionArgs<"laws_create">, "p_tenant">;
export type LawUpdateInput = FunctionArgs<"laws_update">;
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
  | { name: "laws_update"; args: LawUpdateInput }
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
