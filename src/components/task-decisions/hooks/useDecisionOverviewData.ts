import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { loadDecisionPage } from "@/features/decisions/api";
import type { DecisionRequest } from "@/features/decisions/model";
import { useDecisionChildRealtime } from "@/features/decisions/useDecisionChildRealtime";
import { supabase } from "@/integrations/supabase/client";
import { useTenant } from "@/hooks/useTenant";
import { debugConsole } from "@/utils/debugConsole";

const OPEN_PAGE_SIZE = 200;
const ARCHIVED_PAGE_SIZE = 30;
const SEARCH_DEBOUNCE_MS = 300;
const REALTIME_REFRESH_DEBOUNCE_MS = 300;

/**
 * Zustand über der zentralen Datenquelle `loadDecisionPage`.
 *
 * - Offene und archivierte Entscheidungen werden getrennt serverseitig
 *   seitenweise geladen; jeder Bucket hält seinen eigenen Keyset-Cursor.
 * - Die Suche läuft nach kurzer Eingabepause auf dem Server und setzt beide
 *   Cursor zurück.
 * - Ein mandantenspezifischer Realtime-Kanal aktualisiert die erste Seite
 *   gedebounced, statt bei jeder Änderung mehrere Abfragen auszulösen.
 */
export const useDecisionOverviewData = (userId?: string) => {
  const { currentTenant } = useTenant();
  const tenantId = currentTenant?.id;
  const [openDecisions, setOpenDecisions] = useState<DecisionRequest[]>([]);
  const [archivedDecisions, setArchivedDecisions] = useState<DecisionRequest[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [openCursor, setOpenCursor] = useState<string | null>(null);
  const [archivedCursor, setArchivedCursor] = useState<string | null>(null);
  const [hasMoreOpen, setHasMoreOpen] = useState(false);
  const [hasMoreArchived, setHasMoreArchived] = useState(false);
  const [loadingMore, setLoadingMore] = useState<"open" | "archived" | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const generationRef = useRef(0);
  const lastUserIdRef = useRef<string | null>(null);
  const loadedTenantRef = useRef<string | null>(null);

  const decisions = useMemo(
    () => [...openDecisions, ...archivedDecisions],
    [openDecisions, archivedDecisions],
  );

  const loadFirstPages = useCallback(async (currentUserId: string, search: string) => {
    if (!tenantId) return;
    const generation = ++generationRef.current;
    lastUserIdRef.current = currentUserId;
    if (loadedTenantRef.current !== tenantId) {
      // Beim Mandantenwechsel nie die Zeilen des vorherigen Mandanten stehen lassen.
      loadedTenantRef.current = tenantId;
      setOpenDecisions([]);
      setArchivedDecisions([]);
      setOpenCursor(null);
      setArchivedCursor(null);
      setHasMoreOpen(false);
      setHasMoreArchived(false);
    }
    setIsLoading(true);
    setError(null);

    try {
      const [openPage, archivedPage] = await Promise.all([
        loadDecisionPage({
          tenantId,
          bucket: "open",
          search,
          limit: OPEN_PAGE_SIZE,
        }),
        loadDecisionPage({
          tenantId,
          bucket: "archived",
          search,
          limit: ARCHIVED_PAGE_SIZE,
        }),
      ]);

      if (generation !== generationRef.current) return;

      setOpenDecisions(openPage.decisions);
      setArchivedDecisions(archivedPage.decisions);
      setOpenCursor(openPage.nextCursor);
      setArchivedCursor(archivedPage.nextCursor);
      setHasMoreOpen(openPage.hasMore);
      setHasMoreArchived(archivedPage.hasMore);
    } catch (loadError) {
      if (generation !== generationRef.current) return;
      debugConsole.error("Error loading decision page:", loadError);
      setError(loadError instanceof Error ? loadError.message : String(loadError));
    } finally {
      if (generation === generationRef.current) setIsLoading(false);
    }
  }, [tenantId]);

  const loadDecisionRequests = useCallback(async (currentUserId: string) => {
    await loadFirstPages(currentUserId, debouncedSearch);
  }, [debouncedSearch, loadFirstPages]);

  const loadMoreOpen = useCallback(async () => {
    if (!tenantId || !openCursor || loadingMore) return;
    const generation = generationRef.current;
    setLoadingMore("open");
    try {
      const page = await loadDecisionPage({
        tenantId,
        bucket: "open",
        search: debouncedSearch,
        cursor: openCursor,
        limit: OPEN_PAGE_SIZE,
      });
      if (generation !== generationRef.current) return;
      setOpenDecisions((current) => {
        const known = new Set(current.map((decision) => decision.id));
        return [...current, ...page.decisions.filter((decision) => !known.has(decision.id))];
      });
      setOpenCursor(page.nextCursor);
      setHasMoreOpen(page.hasMore);
    } catch (loadError) {
      if (generation !== generationRef.current) return;
      debugConsole.error("Error loading more open decisions:", loadError);
      setError(loadError instanceof Error ? loadError.message : String(loadError));
    } finally {
      // Auch wenn Suche oder Realtime-Refresh die Generation erhöht haben:
      // sonst bliebe der Nachlade-Button dauerhaft gesperrt und die Seite
      // ließe sich nie wieder erweitern.
      setLoadingMore(null);
    }
  }, [debouncedSearch, loadingMore, openCursor, tenantId]);

  const loadMoreArchived = useCallback(async () => {
    if (!tenantId || !archivedCursor || loadingMore) return;
    const generation = generationRef.current;
    setLoadingMore("archived");
    try {
      const page = await loadDecisionPage({
        tenantId,
        bucket: "archived",
        search: debouncedSearch,
        cursor: archivedCursor,
        limit: ARCHIVED_PAGE_SIZE,
      });
      if (generation !== generationRef.current) return;
      setArchivedDecisions((current) => {
        const known = new Set(current.map((decision) => decision.id));
        return [...current, ...page.decisions.filter((decision) => !known.has(decision.id))];
      });
      setArchivedCursor(page.nextCursor);
      setHasMoreArchived(page.hasMore);
    } catch (loadError) {
      if (generation !== generationRef.current) return;
      debugConsole.error("Error loading more archived decisions:", loadError);
      setError(loadError instanceof Error ? loadError.message : String(loadError));
    } finally {
      // Wie bei den offenen Entscheidungen: der Ladezustand wird unabhängig
      // von der Generation zurückgesetzt, damit ein zwischenzeitlicher
      // Refresh oder eine neue Suche das Nachladen nicht dauerhaft sperrt.
      setLoadingMore(null);
    }
  }, [archivedCursor, debouncedSearch, loadingMore, tenantId]);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchQuery.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  useEffect(() => {
    if (tenantId) return;
    loadedTenantRef.current = null;
    setOpenDecisions([]);
    setArchivedDecisions([]);
    setOpenCursor(null);
    setArchivedCursor(null);
    setHasMoreOpen(false);
    setHasMoreArchived(false);
  }, [tenantId]);

  useEffect(() => {
    if (!tenantId || !userId) return;
    void loadFirstPages(userId, debouncedSearch);
  }, [debouncedSearch, loadFirstPages, tenantId, userId]);

  useEffect(() => {
    if (!tenantId) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        const currentUserId = lastUserIdRef.current;
        if (currentUserId) void loadFirstPages(currentUserId, debouncedSearch);
      }, REALTIME_REFRESH_DEBOUNCE_MS);
    };
    const channel = supabase
      .channel(`decision-overview-${tenantId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "task_decisions", filter: `tenant_id=eq.${tenantId}` },
        refresh,
      )
      .subscribe();

    return () => {
      if (timer) clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [debouncedSearch, loadFirstPages, tenantId]);

  // Antworten, Teilnehmende und Anhänge tragen keine tenant_id und lösen keine
  // zuverlässige Änderung an task_decisions aus. Die Übersicht hört deshalb
  // gezielt auf die IDs der geladenen Entscheidungen.
  const loadedDecisionIds = useMemo(() => decisions.map((decision) => decision.id), [decisions]);
  const refreshFromDecisionChildren = useCallback(() => {
    const currentUserId = lastUserIdRef.current;
    if (currentUserId) void loadFirstPages(currentUserId, debouncedSearch);
  }, [debouncedSearch, loadFirstPages]);
  useDecisionChildRealtime({
    tenantId,
    decisionIds: loadedDecisionIds,
    enabled: !!tenantId,
    onChange: refreshFromDecisionChildren,
  });

  return {
    decisions,
    loadDecisionRequests,
    loadMoreOpen,
    loadMoreArchived,
    hasMoreOpen,
    hasMoreArchived,
    loadingMore,
    isLoading,
    error,
    searchQuery,
    setSearchQuery,
    isSearchPending: searchQuery.trim() !== debouncedSearch,
  };
};
