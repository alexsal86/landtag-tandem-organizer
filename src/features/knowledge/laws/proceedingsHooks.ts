import { useMemo } from "react";
import {
  useInfiniteQuery,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { useKnowledgeScope } from "../hooks/useKnowledgeQuestions";
import { hasQueryId, invalidateKnowledgeRoots } from "../queryRoots";
import { lawsKey } from "./hooks";
import { LAW_LIST_PAGE_CAP } from "./limits";
import {
  chunkLawProceedingTargets,
  clampLawProceedingPageSize,
  lawProceedingTargetsMap,
  MAX_LAW_PROCEEDING_HISTORY,
} from "./proceedings";
import type {
  LawProceeding,
  LawProceedingEvent,
  LawProceedingLegislatureCount,
  LawProceedingListResultRow,
  LawProceedingListItem,
  LawProceedingPage,
  LawProceedingRelationCount,
  LawProceedingRelationType,
  LawProceedingTarget,
  LawProceedingTargetLink,
} from "./proceedings";

const EVENT_COLUMNS =
  "id,tenant_id,link_id,legal_act_id,legislature,vorgangs_id,relation_type,event_type,revision,actor_id,snapshot,created_at";

export const lawProceedingPageKey = (
  userId: string | undefined,
  tenantId: string | undefined,
  lawId: string | null | undefined,
  legislature: number | null,
  relationType: LawProceedingRelationType | null,
  pageSize: number,
) =>
  [
    ...lawsKey(userId, tenantId),
    "proceedings",
    lawId,
    legislature ?? "all",
    relationType ?? "all",
    pageSize,
  ] as const;

export const lawProceedingHistoryKey = (
  userId: string | undefined,
  tenantId: string | undefined,
  lawId: string | null | undefined,
) => [...lawsKey(userId, tenantId), "proceeding-history", lawId] as const;

export const lawProceedingTargetsKey = (
  userId: string | undefined,
  tenantId: string | undefined,
  signature: string,
) => [...lawsKey(userId, tenantId), "proceeding-targets", signature] as const;

function targetChunkSignature(chunk: readonly LawProceedingTarget[]): string {
  return chunk
    .map((target) => `${target.legislature}:${target.vorgangs_id}`)
    .join("|");
}

/**
 * Lädt die Gesetzesbezüge aller sichtbaren PARLIS-Vorgänge gebündelt: ein
 * Aufruf je Block von 100 Vorgängen statt einer Abfrage pro Karte.
 */
export function useLawProceedingTargets(
  targets: readonly LawProceedingTarget[],
) {
  const { userId, tenantId } = useKnowledgeScope();
  const chunks = useMemo(() => chunkLawProceedingTargets(targets), [targets]);
  const queries = useQueries({
    queries: chunks.map((chunk) => ({
      queryKey: lawProceedingTargetsKey(
        userId,
        tenantId,
        targetChunkSignature(chunk),
      ),
      enabled: Boolean(userId && tenantId),
      staleTime: 30_000,
      queryFn: async ({ signal }: { signal: AbortSignal }) => {
        const { data, error } = await supabase
          .rpc("law_proceeding_targets", {
            p_tenant: tenantId!,
            p_targets: chunk as unknown as Json,
          })
          .abortSignal(signal);
        if (error) throw new Error(error.message);
        return (data ?? []) as unknown as LawProceedingTargetLink[];
      },
    })),
  });
  return {
    byTarget: lawProceedingTargetsMap(
      queries.flatMap((query) => query.data ?? []),
    ),
    isPending: chunks.length > 0 && queries.some((query) => query.isPending),
    isError: queries.some((query) => query.isError),
    isFetching: queries.some((query) => query.isFetching),
    refetch: () => Promise.all(queries.map((query) => query.refetch())),
  };
}

export interface UseLawProceedingPageOptions {
  legislature?: number | null;
  relationType?: LawProceedingRelationType | null;
  pageSize?: number;
}

function asLegislatureCounts(value: unknown): LawProceedingLegislatureCount[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((row) => {
    if (!row || typeof row !== "object") return [];
    const entry = row as { legislature?: unknown; count?: unknown };
    const legislature = Number(entry.legislature);
    const count = Number(entry.count);
    if (!Number.isInteger(legislature) || !Number.isFinite(count)) return [];
    return [{ legislature, count }];
  });
}

function asRelationCounts(value: unknown): LawProceedingRelationCount[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((row) => {
    if (!row || typeof row !== "object") return [];
    const entry = row as { relation_type?: unknown; count?: unknown };
    const relationType =
      typeof entry.relation_type === "string" ? entry.relation_type : "";
    const count = Number(entry.count);
    if (!relationType || !Number.isFinite(count)) return [];
    return [{ relation_type: relationType, count }];
  });
}

/**
 * Liest die Vorgangszuordnungen eines Gesetzes serverseitig paginiert und
 * filterbar. Die Liste enthält nur unveränderte PARLIS-Kopfdaten; die RLS
 * liefert ausschließlich Zeilen des aktiven Büros.
 */
export function useLawProceedingPage(
  lawId: string | null | undefined,
  options: UseLawProceedingPageOptions = {},
) {
  const { userId, tenantId } = useKnowledgeScope();
  const pageSize = clampLawProceedingPageSize(options.pageSize);
  const legislature = options.legislature ?? null;
  const relationType = options.relationType ?? null;

  const query = useInfiniteQuery({
    queryKey: lawProceedingPageKey(
      userId,
      tenantId,
      lawId,
      legislature,
      relationType,
      pageSize,
    ),
    enabled: Boolean(userId && tenantId && hasQueryId(lawId)),
    initialPageParam: null as Json | null,
    getNextPageParam: (last: LawProceedingPage) =>
      last.next_cursor ?? undefined,
    staleTime: 60_000,
    queryFn: async ({ signal, pageParam }) => {
      const { data, error } = await supabase
        .rpc("law_proceeding_list", {
          p_tenant: tenantId!,
          p_law: lawId!,
          p_legislature: legislature ?? undefined,
          p_relation_type: relationType ?? undefined,
          p_limit: pageSize,
          // Keyset auf Vorgangsdatum und Wahlperiode; ein neuer Vorgang
          // verschiebt keine bereits ausgelieferte Seite.
          p_cursor: pageParam ?? undefined,
        })
        .abortSignal(signal);
      if (error) throw new Error(error.message);
      const row = data?.[0] as LawProceedingListResultRow | undefined;
      const items = (row?.items ?? []) as unknown as LawProceedingListItem[];
      const total = Number(row?.total_count ?? 0);
      return {
        items,
        total_count: total,
        visible_count: Number(row?.visible_count ?? total),
        legislature_counts: asLegislatureCounts(row?.legislature_counts),
        relation_counts: asRelationCounts(row?.relation_counts),
        next_cursor: (row?.next_cursor ?? null) as Json | null,
        limit_cap: Number(row?.limit_cap ?? LAW_LIST_PAGE_CAP),
      } satisfies LawProceedingPage;
    },
  });

  return {
    ...query,
    items: query.data?.pages.flatMap((page) => page.items) ?? [],
    /** Vom Server gemeldete harte Seitengrenze für die Anzeige. */
    pageSizeMax: query.data?.pages[0]?.limit_cap ?? LAW_LIST_PAGE_CAP,
    totalCount: query.data?.pages[0]?.total_count ?? 0,
    visibleCount: query.data?.pages[0]?.visible_count ?? 0,
    legislatureCounts: query.data?.pages[0]?.legislature_counts ?? [],
    relationCounts: query.data?.pages[0]?.relation_counts ?? [],
  };
}

/** Liest die append-only Änderungshistorie eines Gesetzes in einer Seite. */
export function useLawProceedingHistory(lawId: string | null | undefined) {
  const { userId, tenantId } = useKnowledgeScope();
  return useQuery({
    queryKey: lawProceedingHistoryKey(userId, tenantId, lawId),
    enabled: Boolean(userId && tenantId && hasQueryId(lawId)),
    staleTime: 30_000,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase
        .from("law_proceeding_events")
        .select(EVENT_COLUMNS)
        .eq("tenant_id", tenantId!)
        .eq("legal_act_id", lawId!)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(MAX_LAW_PROCEEDING_HISTORY)
        .abortSignal(signal);
      if (error) throw new Error(error.message);
      return (data ?? []) as unknown as LawProceedingEvent[];
    },
  });
}

export type LawProceedingWriteRequest =
  | {
      name: "law_proceeding_link_create";
      args: {
        p_law: string;
        p_legislature: number;
        p_vorgangs_id: string;
        p_relation_type: string;
        p_provision_reference?: string;
        p_note?: string;
      };
    }
  | {
      name: "law_proceeding_link_update";
      args: {
        p_link: string;
        p_expected_revision: number;
        p_relation_type: string;
        p_provision_reference?: string;
        p_note?: string;
      };
    }
  | {
      name: "law_proceeding_link_remove";
      args: { p_link: string; p_expected_revision: number };
    };

/**
 * Anlegen, Ändern und Entfernen laufen ausschließlich über die
 * berechtigungsgeprüften RPCs. Revisionskonflikte kommen als PT409 zurück.
 */
export function useLawProceedingMutations() {
  const client = useQueryClient();
  const { userId, tenantId } = useKnowledgeScope();
  return useMutation({
    mutationFn: async (
      request: LawProceedingWriteRequest,
    ): Promise<LawProceeding | null> => {
      if (!userId || !tenantId)
        throw new Error("Bitte anmelden und ein Büro wählen.");
      switch (request.name) {
        case "law_proceeding_link_create": {
          const { data, error } = await supabase
            .rpc("law_proceeding_link_create", {
              ...request.args,
              p_tenant: tenantId,
            })
            .single();
          if (error) throw new Error(error.message);
          return data as unknown as LawProceeding;
        }
        case "law_proceeding_link_update": {
          const { data, error } = await supabase
            .rpc("law_proceeding_link_update", request.args)
            .single();
          if (error) throw new Error(error.message);
          return data as unknown as LawProceeding;
        }
        case "law_proceeding_link_remove": {
          const { error } = await supabase.rpc(
            "law_proceeding_link_remove",
            request.args,
          );
          if (error) throw new Error(error.message);
          return null;
        }
      }
    },
    onSettled: () => invalidateKnowledgeRoots(client, userId, tenantId),
  });
}
