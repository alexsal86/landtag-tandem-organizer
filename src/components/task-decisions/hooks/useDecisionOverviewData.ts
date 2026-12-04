import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { loadDecisionPage } from "@/features/decisions/api";
import type { DecisionRequest } from "@/features/decisions/model";
import { getResponseSummary } from "@/features/decisions/model";
import { useDecisionChildRealtime } from "@/features/decisions/useDecisionChildRealtime";
import { usePersonalDecisionContexts } from "@/features/decisions/usePersonalDecisionContexts";
import type { DecisionContextSummary } from "@/features/decisions/api";
import { supabase } from "@/integrations/supabase/client";
import { useTenant } from "@/hooks/useTenant";
import { debugConsole } from "@/utils/debugConsole";

const OPEN_PAGE_SIZE = 200;
const ARCHIVED_PAGE_SIZE = 30;
const SEARCH_DEBOUNCE_MS = 300;
const REALTIME_REFRESH_DEBOUNCE_MS = 300;

interface ContextPageState {
  open: DecisionRequest[];
  archived: DecisionRequest[];
  openCursor: string | null;
  archivedCursor: string | null;
  hasMoreOpen: boolean;
  hasMoreArchived: boolean;
}

const emptyContextPage = (): ContextPageState => ({
  open: [],
  archived: [],
  openCursor: null,
  archivedCursor: null,
  hasMoreOpen: false,
  hasMoreArchived: false,
});

const compareDecisions = (a: DecisionRequest, b: DecisionRequest): number => {
  const priorityDifference = (b.priority ?? 0) - (a.priority ?? 0);
  if (priorityDifference !== 0) return priorityDifference;

  const aUnanswered = !!a.isParticipant && !a.hasResponded;
  const bUnanswered = !!b.isParticipant && !b.hasResponded;
  if (aUnanswered !== bUnanswered) return aUnanswered ? -1 : 1;

  const summaryA = getResponseSummary(a.participants);
  const summaryB = getResponseSummary(b.participants);
  if ((summaryA.questionCount > 0) !== (summaryB.questionCount > 0)) {
    return summaryA.questionCount > 0 ? -1 : 1;
  }
  return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
};

const mergeDecisions = (groups: DecisionRequest[][]): DecisionRequest[] => {
  const byId = new Map<string, DecisionRequest>();
  for (const group of groups) {
    for (const decision of group) byId.set(decision.id, decision);
  }
  return [...byId.values()].sort(compareDecisions);
};

/**
 * Zustand über der zentralen Datenquelle `loadDecisionPage`.
 *
 * - Jeder persönliche Kontext (Büro und Fraktionen) hält seinen eigenen
 *   serverseitigen Keyset-Cursor; der globale Büromandant bleibt unverändert.
 * - Die Suche läuft nach kurzer Eingabepause in allen Kontexten auf dem Server.
 * - Realtime-Kanäle werden je Mandant geteilt und aktualisieren nur die erste
 *   Seite, statt bei jeder Änderung alle Kontexte neu zu laden.
 */
export const useDecisionOverviewData = (userId?: string) => {
  const { currentTenant } = useTenant();
  const personalContexts = usePersonalDecisionContexts();
  const contexts = personalContexts.contexts;
  const tenantId = currentTenant?.id;
  const contextKey = contexts.map((context) => `${context.tenantId}:${context.tenantType}`).join("|");
  const [pagesByTenant, setPagesByTenant] = useState<Record<string, ContextPageState>>({});
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [loadingMore, setLoadingMore] = useState<"open" | "archived" | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const generationRef = useRef(0);
  const lastUserIdRef = useRef<string | null>(null);
  const loadedContextKeyRef = useRef<string | null>(null);

  const decisions = useMemo(
    () => mergeDecisions([
      ...contexts.map((context) => pagesByTenant[context.tenantId]?.open ?? []),
      ...contexts.map((context) => pagesByTenant[context.tenantId]?.archived ?? []),
    ]),
    [contexts, pagesByTenant],
  );

  const hasMoreOpen = contexts.some((context) => pagesByTenant[context.tenantId]?.hasMoreOpen);
  const hasMoreArchived = contexts.some((context) => pagesByTenant[context.tenantId]?.hasMoreArchived);

  const loadFirstPages = useCallback(async (currentUserId: string, search: string) => {
    if (contexts.length === 0) return;
    const generation = ++generationRef.current;
    lastUserIdRef.current = currentUserId;
    if (loadedContextKeyRef.current !== contextKey) {
      // Beim Wechsel der persönlichen Kontexte nie Zeilen eines entfernten
      // Mandanten stehen lassen (Mitgliedschaftsentzug, Freigabe entzogen).
      loadedContextKeyRef.current = contextKey;
      setPagesByTenant({});
    }
    setIsLoading(true);
    setError(null);

    try {
      const settled = await Promise.allSettled(contexts.map(async (context) => {
        const [openPage, archivedPage] = await Promise.all([
          loadDecisionPage({
            context: { tenantId: context.tenantId },
            contextInfo: context,
            bucket: "open",
            search,
            limit: OPEN_PAGE_SIZE,
          }),
          loadDecisionPage({
            context: { tenantId: context.tenantId },
            contextInfo: context,
            bucket: "archived",
            search,
            limit: ARCHIVED_PAGE_SIZE,
          }),
        ]);
        return { context, openPage, archivedPage };
      }));

      if (generation !== generationRef.current) return;

      const next: Record<string, ContextPageState> = {};
      let firstError: unknown = null;
      for (const result of settled) {
        if (result.status !== "fulfilled") {
          firstError ??= result.reason;
          debugConsole.error("Entscheidungskontext konnte nicht geladen werden:", result.reason);
          continue;
        }
        const { context, openPage, archivedPage } = result.value;
        next[context.tenantId] = {
          open: openPage.decisions,
          archived: archivedPage.decisions,
          openCursor: openPage.nextCursor,
          archivedCursor: archivedPage.nextCursor,
          hasMoreOpen: openPage.hasMore,
          hasMoreArchived: archivedPage.hasMore,
        };
      }
      setPagesByTenant(next);
      if (firstError && Object.keys(next).length === 0) throw firstError;
    } catch (loadError) {
      if (generation !== generationRef.current) return;
      debugConsole.error("Error loading decision page:", loadError);
      setError(loadError instanceof Error ? loadError.message : String(loadError));
    } finally {
      if (generation === generationRef.current) setIsLoading(false);
    }
  }, [contextKey, contexts]);

  const loadDecisionRequests = useCallback(async (currentUserId: string) => {
    await loadFirstPages(currentUserId, debouncedSearch);
  }, [debouncedSearch, loadFirstPages]);

  const loadMoreOpen = useCallback(async () => {
    if (loadingMore || contexts.length === 0) return;
    const generation = generationRef.current;
    const candidates = contexts.filter((context) => {
      const page = pagesByTenant[context.tenantId];
      return Boolean(page?.openCursor && page.hasMoreOpen);
    });
    if (candidates.length === 0) return;
    setLoadingMore("open");
    try {
      const settled = await Promise.allSettled(candidates.map(async (context) => {
        const page = pagesByTenant[context.tenantId]!;
        const nextPage = await loadDecisionPage({
          context: { tenantId: context.tenantId },
          contextInfo: context,
          bucket: "open",
          search: debouncedSearch,
          cursor: page.openCursor,
          limit: OPEN_PAGE_SIZE,
        });
        return { context, nextPage };
      }));
      if (generation !== generationRef.current) return;
      setPagesByTenant((current) => {
        const next = { ...current };
        for (const result of settled) {
          if (result.status !== "fulfilled") {
            debugConsole.error("Error loading more open decisions:", result.reason);
            continue;
          }
          const { context, nextPage } = result.value;
          const page = next[context.tenantId] ?? emptyContextPage();
          const known = new Set(page.open.map((decision) => decision.id));
          next[context.tenantId] = {
            ...page,
            open: [...page.open, ...nextPage.decisions.filter((decision) => !known.has(decision.id))],
            openCursor: nextPage.nextCursor,
            hasMoreOpen: nextPage.hasMore,
          };
        }
        return next;
      });
    } catch (loadError) {
      if (generation !== generationRef.current) return;
      debugConsole.error("Error loading more open decisions:", loadError);
      setError(loadError instanceof Error ? loadError.message : String(loadError));
    } finally {
      setLoadingMore(null);
    }
  }, [contexts, debouncedSearch, loadingMore, pagesByTenant]);

  const loadMoreArchived = useCallback(async () => {
    if (loadingMore || contexts.length === 0) return;
    const generation = generationRef.current;
    const candidates = contexts.filter((context) => {
      const page = pagesByTenant[context.tenantId];
      return Boolean(page?.archivedCursor && page.hasMoreArchived);
    });
    if (candidates.length === 0) return;
    setLoadingMore("archived");
    try {
      const settled = await Promise.allSettled(candidates.map(async (context) => {
        const page = pagesByTenant[context.tenantId]!;
        const nextPage = await loadDecisionPage({
          context: { tenantId: context.tenantId },
          contextInfo: context,
          bucket: "archived",
          search: debouncedSearch,
          cursor: page.archivedCursor,
          limit: ARCHIVED_PAGE_SIZE,
        });
        return { context, nextPage };
      }));
      if (generation !== generationRef.current) return;
      setPagesByTenant((current) => {
        const next = { ...current };
        for (const result of settled) {
          if (result.status !== "fulfilled") {
            debugConsole.error("Error loading more archived decisions:", result.reason);
            continue;
          }
          const { context, nextPage } = result.value;
          const page = next[context.tenantId] ?? emptyContextPage();
          const known = new Set(page.archived.map((decision) => decision.id));
          next[context.tenantId] = {
            ...page,
            archived: [...page.archived, ...nextPage.decisions.filter((decision) => !known.has(decision.id))],
            archivedCursor: nextPage.nextCursor,
            hasMoreArchived: nextPage.hasMore,
          };
        }
        return next;
      });
    } catch (loadError) {
      if (generation !== generationRef.current) return;
      debugConsole.error("Error loading more archived decisions:", loadError);
      setError(loadError instanceof Error ? loadError.message : String(loadError));
    } finally {
      setLoadingMore(null);
    }
  }, [contexts, debouncedSearch, loadingMore, pagesByTenant]);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchQuery.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  useEffect(() => {
    if (contexts.length === 0) {
      loadedContextKeyRef.current = null;
      setPagesByTenant({});
      return;
    }
    if (!userId) return;
    void loadFirstPages(userId, debouncedSearch);
  }, [contexts, debouncedSearch, loadFirstPages, userId]);

  useEffect(() => {
    if (contexts.length === 0) return;
    const channels = contexts.map((context) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const refresh = () => {
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => {
          const currentUserId = lastUserIdRef.current;
          if (currentUserId) void loadFirstPages(currentUserId, debouncedSearch);
        }, REALTIME_REFRESH_DEBOUNCE_MS);
      };
      const channel = supabase
        .channel(`decision-overview-${context.tenantId}`)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "task_decisions", filter: `tenant_id=eq.${context.tenantId}` },
          refresh,
        )
        .subscribe();
      return { channel, clear: () => { if (timer) clearTimeout(timer); } };
    });

    return () => {
      for (const { channel, clear } of channels) {
        clear();
        void supabase.removeChannel(channel);
      }
    };
  }, [contexts, debouncedSearch, loadFirstPages]);

  // Antworten, Teilnehmende und Anhänge tragen keine tenant_id und lösen keine
  // zuverlässige Änderung an task_decisions aus. Die Übersicht hört deshalb
  // gezielt auf die IDs der geladenen Entscheidungen in allen Kontexten.
  const loadedDecisionIds = useMemo(() => decisions.map((decision) => decision.id), [decisions]);
  const contextTenantIds = useMemo(
    () => [...new Set(contexts.map((context) => context.tenantId))],
    [contexts],
  );
  const refreshFromDecisionChildren = useCallback(() => {
    const currentUserId = lastUserIdRef.current;
    if (currentUserId) void loadFirstPages(currentUserId, debouncedSearch);
  }, [debouncedSearch, loadFirstPages]);
  useDecisionChildRealtime({
    tenantIds: contextTenantIds,
    decisionIds: loadedDecisionIds,
    enabled: contextTenantIds.length > 0,
    onChange: refreshFromDecisionChildren,
  });

  return {
    decisions,
    contexts: contexts as DecisionContextSummary[],
    loadDecisionRequests,
    loadMoreOpen,
    loadMoreArchived,
    hasMoreOpen,
    hasMoreArchived,
    loadingMore,
    isLoading: isLoading || personalContexts.isLoading,
    error: error || personalContexts.error,
    searchQuery,
    setSearchQuery,
    isSearchPending: searchQuery.trim() !== debouncedSearch,
    tenantId,
  };
};
