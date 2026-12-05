import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { useTenant } from "@/hooks/useTenant";
import { getNotesRepository, notesKey } from "./repository";
import { type NoteSearchCursor } from "./search";
import type { QuickNote } from "./types";

/**
 * Serverseitige Volltextsuche über alle berechtigt sichtbaren Notizen
 * (Auftrag 23 / FG-1). Der Suchbegriff wird kurz entprellt, damit nicht jede
 * Tastatureingabe eine RPC auslöst; die Seiten folgen dem Suchcursor.
 *
 * Wartende Offline-Vorgänge liegen bereits in den Treffern (repository.search).
 * Ändert sich der lokale Ausgangskorb – etwa nach einer Notizänderung –, wird die
 * Suche neu geladen, damit der lokale Text nicht hinter dem Serverstand bleibt.
 */
export function useQuickNoteSearch(query: string, options: { debounceMs?: number } = {}) {
  const { user } = useAuth();
  const { currentTenant } = useTenant();
  const client = useQueryClient();
  const repository = useMemo(() => getNotesRepository(client, {
    userId: user?.id ?? "", tenantId: currentTenant?.id ?? "",
  }), [client, user?.id, currentTenant?.id]);
  const trimmed = query.trim();
  const debounceMs = Math.max(options.debounceMs ?? 250, 0);
  const [debounced, setDebounced] = useState(trimmed);
  useEffect(() => {
    if (debounceMs === 0) { setDebounced(trimmed); return; }
    const timer = window.setTimeout(() => setDebounced(trimmed), debounceMs);
    return () => window.clearTimeout(timer);
  }, [debounceMs, trimmed]);
  const effectiveQuery = debounceMs === 0 ? trimmed : debounced;
  const enabled = Boolean(effectiveQuery && user?.id && currentTenant?.id);
  const key = useMemo(
    () => [...notesKey(repository.scope), "search", effectiveQuery] as const,
    [repository, effectiveQuery],
  );

  const result = useInfiniteQuery({
    queryKey: key,
    enabled,
    initialPageParam: null as NoteSearchCursor | null,
    queryFn: ({ pageParam, signal }) => repository.search(effectiveQuery, pageParam, signal),
    getNextPageParam: last => last.nextCursor,
    staleTime: 30_000, gcTime: 15 * 60_000, networkMode: "always", retry: false,
  });

  // Der lokale Ausgangskorb ist die zweite Quelle der Suche: Er ändert sich beim
  // Einreihen und beim Bestätigen einer Änderung. Ohne diesen Anstoß bliebe eine
  // gerade bearbeitete Notiz bis zum Ablauf der staleTime unsichtbar.
  const sync = useSyncExternalStore(repository.subscribe, repository.getSnapshot);
  const writeCount = sync.writes.length;
  const previousWrites = useRef(writeCount);
  useEffect(() => {
    if (previousWrites.current === writeCount) return;
    previousWrites.current = writeCount;
    if (enabled) void client.invalidateQueries({ queryKey: key });
  }, [client, enabled, key, writeCount]);

  const notes = useMemo(() => {
    const seen = new Set<string>();
    return (result.data?.pages ?? []).flatMap(page => page.notes).filter((note: QuickNote) => {
      if (seen.has(note.id)) return false;
      seen.add(note.id);
      return true;
    });
  }, [result.data]);

  return {
    enabled,
    notes,
    /** Der eingegebene Begriff wird noch entprellt oder die erste Seite lädt. */
    pending: Boolean(trimmed) && (trimmed !== effectiveQuery || (enabled && result.isPending)),
    hasMore: enabled && Boolean(result.hasNextPage),
    loadingMore: result.isFetchingNextPage,
    total: result.data?.pages[0]?.total ?? 0,
    loadMore: async () => {
      if (result.hasNextPage && !result.isFetchingNextPage) await result.fetchNextPage();
    },
  };
}
