import { useInfiniteQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { useKnowledgeScope } from "../hooks/useKnowledgeQuestions";
import { hasQueryId } from "../queryRoots";
import { lawsKey } from "./hooks";
import { LAW_LIST_PAGE_CAP } from "./limits";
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
  const query = useInfiniteQuery({
    queryKey: lawChronologyKey(userId, tenantId, lawId, filters, limit),
    enabled: Boolean(userId && tenantId && hasQueryId(lawId)),
    initialPageParam: null as Json | null,
    getNextPageParam: (last: LawChronologyPage) => last.next_cursor ?? undefined,
    staleTime: 30_000,
    queryFn: async ({ signal, pageParam }) => {
      const { data, error } = await supabase
        .rpc("law_chronology", {
          p_tenant: tenantId!,
          p_law: lawId!,
          p_kind: filters.kind,
          p_from: filters.from || undefined,
          p_to: filters.to || undefined,
          p_provision: filters.provision || undefined,
          p_limit: limit,
          // Der Cursor liegt auf der Ereigniszeit; neue Ereignisse schieben
          // keine bereits ausgelieferten Einträge auf die Folgeseite.
          p_cursor: pageParam ?? undefined,
        })
        .abortSignal(signal);
      if (error) throw new Error(error.message);
      const row = data?.[0] as LawChronologyListResultRow | undefined;
      const items = (row?.items ?? []) as unknown as LawChronologyItem[];
      return {
        items,
        total_count: Number(row?.total_count ?? 0),
        next_cursor: (row?.next_cursor ?? null) as Json | null,
        limit_cap: Number(row?.limit_cap ?? LAW_LIST_PAGE_CAP),
      } satisfies LawChronologyPage;
    },
  });
  return {
    ...query,
    /** Vom Server gemeldete harte Seitengrenze für die Anzeige. */
    pageSizeMax: query.data?.pages[0]?.limit_cap ?? LAW_LIST_PAGE_CAP,
  };
}
