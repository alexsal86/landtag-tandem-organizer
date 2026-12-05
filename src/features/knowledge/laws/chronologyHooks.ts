import { useInfiniteQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useKnowledgeScope } from "../hooks/useKnowledgeQuestions";
import { lawsKey } from "./hooks";
import { nextLawOffset } from "./logic";
import {
  clampLawChronologyPageSize,
  DEFAULT_LAW_CHRONOLOGY_PAGE_SIZE,
} from "./chronology";
import type {
  LawChronologyFilters,
  LawChronologyItem,
  LawChronologyListResultRow,
  LawChronologyPage,
} from "./chronology";

export const lawChronologyKey = (
  userId: string | undefined,
  tenantId: string | undefined,
  lawId: string | null | undefined,
  filters: LawChronologyFilters,
  pageSize: number,
) =>
  [
    ...lawsKey(userId, tenantId),
    "chronology",
    lawId,
    filters.kind,
    filters.from,
    filters.to,
    filters.provision,
    pageSize,
  ] as const;

/**
 * Serverseitig paginierte Chronik eines Gesetzes. Filter und Sortierung
 * laufen vollständig in der Datenbank; der Client hängt nur Seiten an.
 */
export function useLawChronology(
  lawId: string | null | undefined,
  filters: LawChronologyFilters,
  pageSize: number = DEFAULT_LAW_CHRONOLOGY_PAGE_SIZE,
) {
  const { userId, tenantId } = useKnowledgeScope();
  const limit = clampLawChronologyPageSize(pageSize);
  return useInfiniteQuery({
    queryKey: lawChronologyKey(userId, tenantId, lawId, filters, limit),
    enabled: Boolean(userId && tenantId && lawId),
    initialPageParam: 0,
    getNextPageParam: (last: LawChronologyPage) => last.next_offset ?? undefined,
    staleTime: 30_000,
    queryFn: async ({ signal, pageParam }) => {
      const offset = pageParam ?? 0;
      const { data, error } = await supabase
        .rpc("law_chronology", {
          p_tenant: tenantId!,
          p_law: lawId!,
          p_kind: filters.kind,
          p_from: filters.from || undefined,
          p_to: filters.to || undefined,
          p_provision: filters.provision || undefined,
          p_limit: limit,
          p_offset: offset,
        })
        .abortSignal(signal);
      if (error) throw new Error(error.message);
      const row = data?.[0] as LawChronologyListResultRow | undefined;
      const items = (row?.items ?? []) as unknown as LawChronologyItem[];
      const total = Number(row?.total_count ?? 0);
      return {
        items,
        total_count: total,
        next_offset: nextLawOffset(offset, items.length, total),
      } satisfies LawChronologyPage;
    },
  });
}
