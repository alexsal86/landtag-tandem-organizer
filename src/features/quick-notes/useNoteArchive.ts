import { useEffect, useMemo, useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { useTenant } from "@/hooks/useTenant";
import {
  fetchNoteArchivePage,
  noteArchiveKey,
  normalizeNoteArchiveQuery,
  type NoteArchiveBucket,
  type NoteArchiveCursor,
  type NoteArchiveFilter,
  type NoteArchiveItem,
  type NoteArchivePage,
} from "./archive";

/** Seiten einer Sicht als eindeutige Zeilenfolge. */
const collectItems = (data: { pages: NoteArchivePage[] } | undefined): NoteArchiveItem[] => {
  const seen = new Set<string>();
  return (data?.pages ?? [])
    .flatMap(page => page.items)
    .filter(item => {
      if (seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    });
};

/**
 * Eine Sicht (Archiv oder Papierkorb) als serverseitige Keyset-Liste.
 *
 * Der Suchbegriff wird kurz entprellt, damit nicht jede Tastatureingabe eine
 * RPC auslöst. Ein Wechsel von Suche oder Filter beginnt eine neue Query und
 * damit wieder bei der ersten Seite; der Cursor bleibt an beides gebunden.
 */
export function useNoteArchive(
  bucket: NoteArchiveBucket,
  search: string,
  filter: NoteArchiveFilter,
  options: { debounceMs?: number } = {},
) {
  const { user } = useAuth();
  const { currentTenant } = useTenant();
  const trimmed = normalizeNoteArchiveQuery(search);
  const debounceMs = Math.max(options.debounceMs ?? 250, 0);
  const [debounced, setDebounced] = useState(trimmed);

  useEffect(() => {
    if (debounceMs === 0) { setDebounced(trimmed); return; }
    const timer = window.setTimeout(() => setDebounced(trimmed), debounceMs);
    return () => window.clearTimeout(timer);
  }, [debounceMs, trimmed]);

  const effectiveQuery = debounceMs === 0 ? trimmed : debounced;
  const scope = useMemo(() => ({
    userId: user?.id ?? "",
    tenantId: currentTenant?.id ?? "",
  }), [user?.id, currentTenant?.id]);
  const enabled = Boolean(scope.userId && scope.tenantId);
  const key = useMemo(
    () => [...noteArchiveKey(scope, bucket), effectiveQuery, filter] as const,
    [scope, bucket, effectiveQuery, filter],
  );

  const result = useInfiniteQuery({
    queryKey: key,
    enabled,
    initialPageParam: null as NoteArchiveCursor | null,
    queryFn: ({ pageParam, signal }) => fetchNoteArchivePage(
      bucket,
      scope.tenantId,
      { query: effectiveQuery, filter, cursor: pageParam },
      signal,
    ),
    getNextPageParam: last => last.nextCursor,
    staleTime: 30_000,
    gcTime: 15 * 60_000,
    networkMode: "always",
    retry: false,
  });

  const items = useMemo(() => collectItems(result.data), [result.data]);

  return {
    enabled,
    items,
    /** Suche wird noch entprellt oder die erste Seite lädt. */
    pending: Boolean(trimmed) && (trimmed !== effectiveQuery || (enabled && result.isPending)),
    initialLoading: enabled && result.isPending,
    isError: result.isError,
    hasMore: enabled && Boolean(result.hasNextPage),
    loadingMore: result.isFetchingNextPage,
    loadMore: async () => {
      if (result.hasNextPage && !result.isFetchingNextPage) await result.fetchNextPage();
    },
  };
}
