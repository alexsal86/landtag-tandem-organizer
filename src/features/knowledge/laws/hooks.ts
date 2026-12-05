import { useEffect, useState } from "react";
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { useTenant } from "@/hooks/useTenant";
import { useKnowledgeScope } from "../hooks/useKnowledgeQuestions";
import {
  hasQueryId,
  invalidateKnowledgeRoots,
  knowledgeKey,
  lawsKey,
} from "../queryRoots";
export { lawsKey } from "../queryRoots";
import {
  clampLawPageSize,
  MAX_LAW_ASSIGNMENTS,
  MAX_QUESTION_LAW_LINKS,
  normalizeLawKnowledgeStatus,
  normalizeLawProvision,
  normalizeLawProvisionMode,
  normalizeLawSearch,
} from "./logic";
import { LAW_LIST_PAGE_CAP, LAW_TEXT_VERSION_CAP } from "./limits";
import type {
  LawKnowledgeStatus,
  LawProvisionMode,
} from "./logic";
import type {
  KnowledgeLawAssignInput,
  KnowledgeLawAssignResult,
  LawPrivateNote,
  LawProvisionNoteHistoryEntry,
  LawProvisionTask,
  LawTextHighlight,
  KnowledgeLawLink,
  KnowledgeLawLinkWithLaw,
  KnowledgeLawWriteRequest,
  LawCatalogPage,
  LawCatalogResultRow,
  LawKnowledgeItem,
  LawKnowledgePage,
  LawListItem,
  LawProvisionKnowledgeCount,
  LawProvisionKnowledgeItem,
  LawFactionNotePage,
  LawFactionNoteSaveInput,
  LawProvisionKnowledgePage,
  LawProvisionNoteSaveInput,
  LawProvisionNotesPage,
  LegalActSummary,
  LegalActVersionDocument,
  LegalActVersionSummary,
} from "./types";
import { parseLegalActVersionDocument } from "./reader";
import { parseLawChangeImpacts } from "./changeImpacts";
import { parseLegalWatchlist } from "./watch";
import {
  LAW_FULLTEXT_MIN_QUERY,
  LAW_FULLTEXT_PAGE_SIZE,
  normalizeLawFullTextQuery,
  parseLawFullTextSearchResponse,
} from "./fullTextSearch";
import type { LawFullTextResult } from "./fullTextSearch";
import {
  LEGAL_SEARCH_HISTORY_LIMIT,
  LEGAL_SEARCH_SUGGESTION_LIMIT,
  normalizeLegalSearchQuery,
  parseLegalNormHits,
  parseLegalNormQuery,
  parseLegalSearchHistory,
  parseLegalSearchSuggestions,
} from "./search";
import type {
  LegalNormHit,
  LegalSearchSuggestion,
} from "./search";

const LEGAL_ACT_SUMMARY_COLUMNS =
  "id,title,short_title,official_abbreviation,jurisdiction,official_reference,source_url,archived_at";
const LEGAL_ACT_VERSION_SUMMARY_COLUMNS =
  "id,act_id,version_kind,version_label,status,completeness,valid_from,valid_to,promulgated_on,official_reference,source_url,source_document_id,verification_status,verified_at,is_published,published_at,notes";
export const MAX_LAW_TEXT_VERSIONS = LAW_TEXT_VERSION_CAP;

export const lawsListKey = (
  userId: string | undefined,
  tenantId: string | undefined,
  search: string,
  pinned: boolean,
  watched: boolean,
  pageSize: number,
) =>
  [
    ...lawsKey(userId, tenantId),
    "list",
    search,
    pinned,
    watched,
    pageSize,
  ] as const;

export const lawKey = (
  userId: string | undefined,
  tenantId: string | undefined,
  lawId: string | null | undefined,
) => [...lawsKey(userId, tenantId), "detail", lawId] as const;

export const lawKnowledgeKey = (
  userId: string | undefined,
  tenantId: string | undefined,
  lawId: string | null | undefined,
  pageSize: number,
  provisionMode: LawProvisionMode = "all",
  provision = "",
  status: LawKnowledgeStatus = "",
) =>
  [
    ...lawsKey(userId, tenantId),
    "knowledge",
    lawId,
    pageSize,
    provisionMode,
    provision,
    status,
  ] as const;

export const knowledgeLawLinksKey = (
  userId: string | undefined,
  tenantId: string | undefined,
  questionId: string | null | undefined,
) => [...knowledgeKey(userId, tenantId), "law-links", questionId] as const;

export const legalActSearchKey = (
  userId: string | undefined,
  tenantId: string | undefined,
  query: string,
) => [...lawsKey(userId, tenantId), "legal-act-search", query] as const;

export const legalActKey = (
  userId: string | undefined,
  tenantId: string | undefined,
  legalActId: string | null | undefined,
) => [...lawsKey(userId, tenantId), "legal-act", legalActId] as const;

export const legalActVersionsKey = (
  userId: string | undefined,
  tenantId: string | undefined,
  legalActId: string | null | undefined,
) => [...lawsKey(userId, tenantId), "legal-act-versions", legalActId] as const;

export const legalActVersionKey = (
  userId: string | undefined,
  tenantId: string | undefined,
  versionId: string | null | undefined,
) => [...lawsKey(userId, tenantId), "legal-act-version", versionId] as const;

export const lawProvisionKnowledgeCountsKey = (
  userId: string | undefined,
  tenantId: string | undefined,
  lawId: string | null | undefined,
) =>
  [
    ...lawsKey(userId, tenantId),
    "provision-knowledge-counts",
    lawId,
  ] as const;

export const lawProvisionNotesKey = (
  userId: string | undefined,
  tenantId: string | undefined,
  lawId: string | null | undefined,
  provisionId: string | null | undefined,
) =>
  [
    ...lawsKey(userId, tenantId),
    "provision-notes",
    lawId,
    provisionId,
  ] as const;

export const lawFactionNoteKey = (
  userId: string | undefined,
  tenantId: string | undefined,
  lawId: string | null | undefined,
  provisionId: string | null | undefined,
) =>
  [
    ...lawsKey(userId, tenantId),
    "faction-note",
    lawId,
    provisionId,
  ] as const;

/** Sichtbarkeit des Fraktions-Fachvermerks, ohne die Note selbst zu laden. */
export const lawFactionContextKey = (
  userId: string | undefined,
  tenantId: string | undefined,
) => [...lawsKey(userId, tenantId), "faction-context"] as const;

export const knowledgeQuestionOptionsKey = (
  userId: string | undefined,
  tenantId: string | undefined,
) => [...knowledgeKey(userId, tenantId), "question-options"] as const;

/** Mögliche Auswirkungen einer Fassung auf Wissen und Fraktionsvermerke. */
export const lawChangeImpactsKey = (
  userId: string | undefined,
  tenantId: string | undefined,
  lawId: string | null | undefined,
  versionId: string | null | undefined,
) =>
  [
    ...lawsKey(userId, tenantId),
    "change-impacts",
    lawId,
    versionId,
  ] as const;

export const lawProvisionKnowledgeKey = (
  userId: string | undefined,
  tenantId: string | undefined,
  lawId: string | null | undefined,
  provisionId: string | null | undefined,
  versionId: string | null | undefined,
) =>
  [
    ...lawsKey(userId, tenantId),
    "provision-knowledge",
    lawId,
    provisionId,
    versionId,
  ] as const;

export interface UseLawsOptions {
  search?: string;
  pinned?: boolean;
  watched?: boolean;
  pageSize?: number;
}

/**
 * Begrenzter zentraler Gesetzeskatalog mit serverseitiger Suche. Es gibt
 * keinen lokalen Bestand mehr; alle Einträge sind veröffentlichte Rechtsakte
 * des Super-Admins. Die Suche wird entprellt, Limit und Offset klemmt der
 * Server.
 */
export function useLaws(options: UseLawsOptions = {}) {
  const { userId, tenantId } = useKnowledgeScope();
  const requestedSearch = normalizeLawSearch(options.search ?? "");
  const [debouncedSearch, setDebouncedSearch] = useState(requestedSearch);
  const pinned = Boolean(options.pinned);
  const watched = Boolean(options.watched);
  const pageSize = clampLawPageSize(options.pageSize);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(requestedSearch), 300);
    return () => clearTimeout(timer);
  }, [requestedSearch]);

  const query = useInfiniteQuery({
    queryKey: lawsListKey(
      userId,
      tenantId,
      debouncedSearch,
      pinned,
      watched,
      pageSize,
    ),
    enabled: Boolean(userId && tenantId),
    initialPageParam: null as Json | null,
    getNextPageParam: (last: LawCatalogPage) => last.next_cursor ?? undefined,
    staleTime: 60_000,
    queryFn: async ({ signal, pageParam }) => {
      const { data, error } = await supabase
        .rpc("law_catalog_list", {
          p_tenant: tenantId!,
          p_query: debouncedSearch,
          p_pinned: pinned,
          // Der Parameter wird nur bei aktivem Filter gesendet, damit ein
          // bereits ausgeliefertes Frontend auch gegen eine Datenbank ohne
          // die Beobachtungs-Erweiterung den Katalog weiter lesen kann.
          ...(watched ? { p_watched: true } : {}),
          p_limit: pageSize,
          // Seiten folgen dem undurchsichtigen Cursor des Servers; ohne
          // Cursor wird die erste Seite geliefert.
          p_cursor: pageParam ?? undefined,
        })
        .abortSignal(signal);
      if (error) throw new Error(error.message);
      const row = data?.[0] as LawCatalogResultRow | undefined;
      const items = (row?.items ?? []) as unknown as LawListItem[];
      return {
        items,
        total_count: Number(row?.total_count ?? 0),
        next_cursor: (row?.next_cursor ?? null) as Json | null,
        limit_cap: Number(row?.limit_cap ?? LAW_LIST_PAGE_CAP),
      } satisfies LawCatalogPage;
    },
  });

  return {
    ...query,
    items: query.data?.pages.flatMap((page) => page.items) ?? [],
    totalCount: query.data?.pages[0]?.total_count ?? 0,
    /** Vom Server gemeldete harte Seitengrenze für die Anzeige. */
    pageSizeMax: query.data?.pages[0]?.limit_cap ?? LAW_LIST_PAGE_CAP,
    debouncing: debouncedSearch !== requestedSearch,
  };
}

/** Liest die öffentlichen Kopfdaten einer bereits verknüpften Vorschrift. */
export function useLegalAct(
  legalActId: string | null | undefined,
) {
  const { userId, tenantId } = useKnowledgeScope();
  return useQuery({
    queryKey: legalActKey(userId, tenantId, legalActId),
    enabled: Boolean(userId && tenantId && hasQueryId(legalActId)),
    staleTime: 60_000,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase
        .from("legal_acts")
        .select(LEGAL_ACT_SUMMARY_COLUMNS)
        .eq("id", legalActId!)
        .abortSignal(signal)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data as unknown as LegalActSummary | null;
    },
  });
}

/** Liest die veröffentlichten Fassungen eines öffentlichen Rechtsakts. */
export function useLegalActVersions(
  legalActId: string | null | undefined,
) {
  const { userId, tenantId } = useKnowledgeScope();
  return useQuery({
    queryKey: legalActVersionsKey(userId, tenantId, legalActId),
    enabled: Boolean(userId && tenantId && hasQueryId(legalActId)),
    staleTime: 60_000,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase
        .from("legal_act_versions")
        .select(LEGAL_ACT_VERSION_SUMMARY_COLUMNS)
        .eq("act_id", legalActId!)
        .eq("is_published", true)
        .order("valid_from", { ascending: false })
        .order("id")
        .limit(MAX_LAW_TEXT_VERSIONS)
        .abortSignal(signal);
      if (error) throw new Error(error.message);
      return (data ?? []) as unknown as LegalActVersionSummary[];
    },
  });
}

/**
 * Liest eine Fassung samt Normbaum über dieselbe serverseitige Read-RPC wie
 * der Import. Die Veröffentlichung wird im Reader erneut geprüft, weil ein
 * direkter Fassungslink auch auf eine unveröffentlichte ID zeigen kann.
 */
export function useLegalActVersion(
  versionId: string | null | undefined,
) {
  const { userId, tenantId } = useKnowledgeScope();
  return useQuery({
    queryKey: legalActVersionKey(userId, tenantId, versionId),
    enabled: Boolean(userId && tenantId && hasQueryId(versionId)),
    staleTime: 60_000,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase
        .rpc("legal_act_version_read", { p_version: versionId! })
        .abortSignal(signal);
      if (error) throw new Error(error.message);
      return parseLegalActVersionDocument(data) as LegalActVersionDocument | null;
    },
  });
}

export interface UseLawFullTextSearchOptions {
  /** Seitengröße der RPC; wird wie dort auf 1–50 begrenzt. */
  pageSize?: number;
  /** Zusätzliche Freigabe, z. B. nur bei geöffneter globaler Suche. */
  enabled?: boolean;
  /**
   * Debounce in Millisekunden. Die globale Suche hat bereits einen eigenen
   * Debounce und setzt deshalb 0, damit kein zweites, versetztes Fenster mit
   * alten Treffern entsteht.
   */
  debounceMs?: number;
  /** Eigenes Cache-Präfix, damit die globale Suche ihren Retry-Predicate behält. */
  queryKeyPrefix?: readonly unknown[];
}

/**
 * Durchsucht serverseitig den Wortlaut der heute geltenden veröffentlichten
 * Fassung je Rechtsakt. Die Eingabe wird wie in der RPC begrenzt; die
 * Treffer enthalten Fassungs- und Normschlüssel für den Direktsprung. Folgen
 * Seiten laufen über den opaken Cursor der RPC, nicht über einen Offset.
 */
export function useLawFullTextSearch(
  query: string,
  options: UseLawFullTextSearchOptions = {},
) {
  const { userId, tenantId } = useKnowledgeScope();
  const normalized = normalizeLawFullTextQuery(query);
  const [debounced, setDebounced] = useState(normalized);
  const debounceMs = Math.max(options.debounceMs ?? 250, 0);
  const effectiveQuery = debounceMs === 0 ? normalized : debounced;
  const pageSize = Math.min(Math.max(options.pageSize ?? LAW_FULLTEXT_PAGE_SIZE, 1), 50);

  useEffect(() => {
    if (debounceMs === 0) return;
    const timer = window.setTimeout(() => setDebounced(normalized), debounceMs);
    return () => window.clearTimeout(timer);
  }, [normalized, debounceMs]);

  const enabled =
    Boolean(userId && tenantId) &&
    effectiveQuery.length >= LAW_FULLTEXT_MIN_QUERY &&
    (options.enabled ?? true);
  const result = useInfiniteQuery({
    queryKey: [
      ...(options.queryKeyPrefix ?? lawsKey(userId, tenantId)),
      "fulltext",
      // Ein eigenes Präfix ersetzt den Standard-Key; der Scope bleibt trotzdem
      // Bestandteil des Keys, damit Mandanten nie denselben Cache teilen.
      ...(options.queryKeyPrefix ? [userId, tenantId] : []),
      effectiveQuery,
      pageSize,
    ],
    enabled,
    initialPageParam: null as string | null,
    getNextPageParam: (last: LawFullTextResult) => last.nextCursor ?? undefined,
    staleTime: 60_000,
    queryFn: async ({ signal, pageParam }) => {
      const { data, error } = await supabase
        .rpc("legal_fulltext_search", {
          p_query: effectiveQuery,
          p_limit: pageSize,
          p_cursor: pageParam ?? undefined,
        })
        .abortSignal(signal);
      if (error) throw new Error(error.message);
      return parseLawFullTextSearchResponse(data);
    },
  });
  const pages = result.data?.pages ?? [];
  const items = pages.flatMap((page) => page.items);

  return {
    ...result,
    query: effectiveQuery,
    debouncing: debounceMs > 0 && normalized !== debounced,
    enabled,
    items,
    totalCount: pages[0]?.totalCount ?? 0,
    /** Die RPC meldet ausdrücklich, ob sie fehlertolerant gesucht hat. */
    fuzzy: pages[0]?.fuzzy ?? false,
  };
}

export const legalNormLookupKey = (
  userId: string | undefined,
  tenantId: string | undefined,
  query: string,
) => [...lawsKey(userId, tenantId), "norm-lookup", query] as const;

export const legalSearchSuggestionsKey = (
  userId: string | undefined,
  tenantId: string | undefined,
  query: string,
) => [...lawsKey(userId, tenantId), "search-suggestions", query] as const;

export const legalSearchHistoryKey = (
  userId: string | undefined,
  tenantId: string | undefined,
) => [...lawsKey(userId, tenantId), "search-history"] as const;

export interface UseLegalNormLookupOptions {
  /** Zusätzliche Freigabe, z. B. nur im Reiter „Gesetze“. */
  enabled?: boolean;
}

/**
 * Löst eine ausdrückliche Normangabe serverseitig gegen die geltende Fassung
 * auf. Die Erkennung läuft lokal; die RPC prüft Gesetz, Norm und Absatz und
 * liefert die Daten für den Direktsprung. Freie Suchbegriffe lösen keine
 * Anfrage aus.
 */
export function useLegalNormLookup(
  query: string,
  options: UseLegalNormLookupOptions = {},
) {
  const { userId, tenantId } = useKnowledgeScope();
  const normalized = normalizeLegalSearchQuery(query);
  const norm = parseLegalNormQuery(normalized);
  const result = useQuery({
    queryKey: legalNormLookupKey(userId, tenantId, normalized),
    enabled: Boolean(userId && tenantId && norm && (options.enabled ?? true)),
    staleTime: 60_000,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase
        .rpc("legal_norm_lookup", {
          p_query: normalized,
          p_limit: 10,
        })
        .abortSignal(signal);
      if (error) throw new Error(error.message);
      return parseLegalNormHits(data);
    },
  });
  return {
    ...result,
    norm,
    items: (result.data ?? []) as LegalNormHit[],
  };
}

export interface UseLegalSearchSuggestionsOptions {
  enabled?: boolean;
  debounceMs?: number;
  limit?: number;
}

/**
 * Liefert Autovervollständigung für Gesetze, aufgelöste Normen und
 * juristische Begriffe. Die Eingabe wird leicht entprellt, damit nicht jede
 * Tastaturbewegung eine Anfrage auslöst; die RPC begrenzt Länge und Anzahl.
 */
export function useLegalSearchSuggestions(
  query: string,
  options: UseLegalSearchSuggestionsOptions = {},
) {
  const { userId, tenantId } = useKnowledgeScope();
  const normalized = normalizeLegalSearchQuery(query);
  const [debounced, setDebounced] = useState(normalized);
  const debounceMs = Math.max(options.debounceMs ?? 200, 0);
  const effectiveQuery = debounceMs === 0 ? normalized : debounced;

  useEffect(() => {
    if (debounceMs === 0) return;
    const timer = window.setTimeout(() => setDebounced(normalized), debounceMs);
    return () => window.clearTimeout(timer);
  }, [normalized, debounceMs]);

  const enabled =
    Boolean(userId && tenantId) &&
    effectiveQuery.length >= 2 &&
    (options.enabled ?? true);
  const result = useQuery({
    queryKey: legalSearchSuggestionsKey(userId, tenantId, effectiveQuery),
    enabled,
    staleTime: 60_000,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase
        .rpc("legal_search_suggest", {
          p_query: effectiveQuery,
          p_limit: options.limit ?? LEGAL_SEARCH_SUGGESTION_LIMIT,
        })
        .abortSignal(signal);
      if (error) throw new Error(error.message);
      return parseLegalSearchSuggestions(data);
    },
  });
  return {
    ...result,
    query: effectiveQuery,
    items: (result.data ?? []) as LegalSearchSuggestion[],
    debouncing: debounceMs > 0 && normalized !== debounced,
  };
}

export interface UseLegalSearchHistoryOptions {
  enabled?: boolean;
}

/** Persönliche Suchhistorie des aktiven Büros; ausschließlich eigene Zeilen. */
export function useLegalSearchHistory(
  options: UseLegalSearchHistoryOptions = {},
) {
  const { userId, tenantId } = useKnowledgeScope();
  return useQuery({
    queryKey: legalSearchHistoryKey(userId, tenantId),
    enabled: Boolean(userId && tenantId && (options.enabled ?? true)),
    staleTime: 30_000,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase
        .rpc("legal_search_history_list", {
          p_tenant: tenantId!,
          p_limit: LEGAL_SEARCH_HISTORY_LIMIT,
        })
        .abortSignal(signal);
      if (error) throw new Error(error.message);
      return parseLegalSearchHistory(data);
    },
  });
}

export interface LegalSearchHistoryInput {
  query: string;
  kind?: "suche" | "norm";
  resultCount?: number;
}

/**
 * Schreiben, Entfernen und Leeren der Suchhistorie. Alle drei RPCs prüfen die
 * Bürozugehörigkeit serverseitig; der Client übergibt nur die Anfrage.
 */
export function useLegalSearchHistoryMutations() {
  const client = useQueryClient();
  const { userId, tenantId } = useKnowledgeScope();
  const invalidate = () => {
    void client.invalidateQueries({
      queryKey: legalSearchHistoryKey(userId, tenantId),
    });
  };
  const record = useMutation({
    mutationFn: async (input: LegalSearchHistoryInput) => {
      if (!userId || !tenantId) {
        throw new Error("Bitte anmelden und ein Büro wählen.");
      }
      const query = normalizeLegalSearchQuery(input.query);
      if (query.length < 2) return null;
      const { data, error } = await supabase.rpc("legal_search_history_record", {
        p_tenant: tenantId,
        p_query: query,
        p_kind: input.kind ?? "suche",
        p_result_count: input.resultCount ?? 0,
      });
      if (error) throw new Error(error.message);
      return data;
    },
    onSuccess: (data) => {
      if (data) invalidate();
    },
  });
  const remove = useMutation({
    mutationFn: async (historyId: string) => {
      if (!userId || !tenantId) {
        throw new Error("Bitte anmelden und ein Büro wählen.");
      }
      const { data, error } = await supabase.rpc("legal_search_history_delete", {
        p_tenant: tenantId,
        p_history: historyId,
      });
      if (error) throw new Error(error.message);
      return data;
    },
    onSuccess: invalidate,
  });
  const clear = useMutation({
    mutationFn: async () => {
      if (!userId || !tenantId) {
        throw new Error("Bitte anmelden und ein Büro wählen.");
      }
      const { data, error } = await supabase.rpc("legal_search_history_clear", {
        p_tenant: tenantId,
      });
      if (error) throw new Error(error.message);
      return data;
    },
    onSuccess: invalidate,
  });
  return { record, remove, clear };
}

export interface UseLawKnowledgeOptions {
  pageSize?: number;
  provisionMode?: LawProvisionMode;
  provision?: string;
  status?: LawKnowledgeStatus;
}

/**
 * Sichtbare Wissenseinträge eines Gesetzes mit Normverweisen. Filter und
 * Kennzahlen werden serverseitig aus denselben RLS-Zeilen gebildet; dadurch
 * bleiben Pagination und Zähler auch bei großen Gesetzesakten korrekt.
 */
export function useLawKnowledge(
  lawId: string | null | undefined,
  options: UseLawKnowledgeOptions = {},
) {
  const { userId, tenantId } = useKnowledgeScope();
  const pageSize = clampLawPageSize(options.pageSize);
  const requestedMode = normalizeLawProvisionMode(options.provisionMode);
  const provision = normalizeLawProvision(options.provision);
  const provisionMode =
    requestedMode === "exact" && !provision ? "all" : requestedMode;
  const status = normalizeLawKnowledgeStatus(options.status);
  const query = useInfiniteQuery({
    queryKey: lawKnowledgeKey(
      userId,
      tenantId,
      lawId,
      pageSize,
      provisionMode,
      provision,
      status,
    ),
    enabled: Boolean(userId && tenantId && hasQueryId(lawId)),
    initialPageParam: null as Json | null,
    getNextPageParam: (last: LawKnowledgePage) =>
      last.next_cursor ?? undefined,
    staleTime: 60_000,
    queryFn: async ({ signal, pageParam }) => {
      const { data, error } = await supabase
        .rpc("law_knowledge_list", {
          p_tenant: tenantId!,
          p_law: lawId!,
          p_limit: pageSize,
          // Folgeseiten laufen über den Cursor auf dem tatsächlichen
          // Sortierzeitpunkt, nicht über einen veränderlichen Offset.
          p_cursor: pageParam ?? undefined,
          p_provision_mode: provisionMode,
          p_provision: provisionMode === "exact" ? provision : undefined,
          p_status: status,
        })
        .abortSignal(signal);
      if (error) throw new Error(error.message);
      const row = data?.[0];
      const items = (row?.items ?? []) as unknown as LawKnowledgeItem[];
      const total = Number(row?.total_count ?? 0);
      return {
        items,
        total_count: total,
        visible_count: Number(row?.visible_count ?? total),
        open_count: Number(row?.open_count ?? 0),
        verified_count: Number(row?.verified_count ?? 0),
        needs_review_count: Number(row?.needs_review_count ?? 0),
        provisions: (row?.provisions ?? []) as unknown as string[],
        next_cursor: (row?.next_cursor ?? null) as Json | null,
        limit_cap: Number(row?.limit_cap ?? LAW_LIST_PAGE_CAP),
      } satisfies LawKnowledgePage;
    },
  });

  return {
    ...query,
    items: query.data?.pages.flatMap((page) => page.items) ?? [],
    /** Vom Server gemeldete harte Seitengrenze für die Anzeige. */
    pageSizeMax: query.data?.pages[0]?.limit_cap ?? LAW_LIST_PAGE_CAP,
    totalCount: query.data?.pages[0]?.total_count ?? 0,
    visibleCount: query.data?.pages[0]?.visible_count ?? 0,
    openCount: query.data?.pages[0]?.open_count ?? 0,
    verifiedCount: query.data?.pages[0]?.verified_count ?? 0,
    needsReviewCount: query.data?.pages[0]?.needs_review_count ?? 0,
    provisions: query.data?.pages[0]?.provisions ?? [],
  };
}

/**
 * Mögliche Auswirkungen einer veröffentlichten Fassung auf Wissensbezüge und
 * Fraktions-Fachvermerke. Die Auswertung ist rein lesend: Sie ordnet nur über
 * bestätigte Norm- und Fassungs-IDs zu und liefert einen Prüfhinweis, keine
 * automatische Inhaltsänderung.
 */
export function useLawChangeImpacts(
  lawId: string | null | undefined,
  versionId: string | null | undefined,
  options: { enabled?: boolean } = {},
) {
  const { userId, tenantId } = useKnowledgeScope();
  return useQuery({
    queryKey: lawChangeImpactsKey(userId, tenantId, lawId, versionId),
    enabled: Boolean(
      (options.enabled ?? true) &&
        userId &&
        tenantId &&
        hasQueryId(lawId) &&
        (!versionId || hasQueryId(versionId)),
    ),
    staleTime: 60_000,
    gcTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase
        .rpc("law_change_impact_list", {
          p_tenant: tenantId!,
          p_law: lawId!,
          ...(versionId ? { p_version: versionId } : {}),
        })
        .abortSignal(signal);
      if (error) throw new Error(error.message);
      return parseLawChangeImpacts(data);
    },
  });
}

/** Liest die Gesetzesverknüpfungen einer Frage in einer begrenzten Abfrage. */
export function useLawKnowledgeExistingLinks(
  legalActId: string | null | undefined,
  questionIds: string[],
  provisionReference: string,
  legalAsOf: string,
  legalProvisionId = "",
  legalProvisionVersionId = "",
) {
  const { userId, tenantId } = useKnowledgeScope();
        const ids = [...new Set(questionIds)]
        .filter(hasQueryId)
        .slice(0, MAX_LAW_ASSIGNMENTS)
        .sort();
  const provision = normalizeLawProvision(provisionReference);
  const date = legalAsOf.trim();
  const structuredProvision = legalProvisionId.trim();
  const structuredVersion = legalProvisionVersionId.trim();
  return useQuery({
    queryKey: [
      ...lawsKey(userId, tenantId),
      "existing-links",
      legalActId,
      ids,
      provision,
      date,
      structuredProvision,
      structuredVersion,
    ],
    enabled: Boolean(
      userId && tenantId && hasQueryId(legalActId) && ids.length > 0,
    ),
    staleTime: 15_000,
    queryFn: async ({ signal }) => {
      let request = supabase
        .from("knowledge_law_links")
        .select("question_id")
        .eq("tenant_id", tenantId!)
        .eq("legal_act_id", legalActId!)
        .in("question_id", ids)
        .is("superseded_at", null);
      request = provision
        ? request.eq("provision_reference", provision)
        : request.is("provision_reference", null);
      request = date
        ? request.eq("legal_as_of", date)
        : request.is("legal_as_of", null);
      request = structuredProvision
        ? request.eq("legal_provision_id", structuredProvision)
        : request.is("legal_provision_id", null);
      request = structuredVersion
        ? request.eq("legal_provision_version_id", structuredVersion)
        : request.is("legal_provision_version_id", null);
      const { data, error } = await request.abortSignal(signal);
      if (error) throw new Error(error.message);
      return new Set(
        (data ?? []).map((row) => (row as { question_id: string }).question_id),
      );
    },
  });
}

/** Ordnet bestehende Wissenseinträge atomar dem Gesetz zu. */
export function useKnowledgeLawBulkAssign() {
  const client = useQueryClient();
  const { userId, tenantId } = useKnowledgeScope();
  return useMutation({
    mutationFn: async (
      args: KnowledgeLawAssignInput,
    ): Promise<KnowledgeLawAssignResult> => {
      if (!userId || !tenantId)
        throw new Error("Bitte anmelden und ein Büro wählen.");
      const { data, error } = await supabase.rpc(
        "knowledge_law_link_assign_many",
        args,
      );
      if (error) throw new Error(error.message);
      const result =
        data && typeof data === "object" && !Array.isArray(data)
          ? (data as {
              requested?: unknown;
              assigned?: unknown;
              skipped?: unknown;
            })
          : null;
      const assigned = Array.isArray(result?.assigned)
        ? result.assigned.filter((id): id is string => typeof id === "string")
        : [];
      const skipped = Array.isArray(result?.skipped)
        ? result.skipped.filter((id): id is string => typeof id === "string")
        : [];
      return {
        requested:
          typeof result?.requested === "number"
            ? result.requested
            : assigned.length + skipped.length,
        assigned,
        skipped,
      };
    },
    onSettled: () => invalidateKnowledgeRoots(client, userId, tenantId),
  });
}

/** Sichtbares Fachwissen zur ausgewählten Norm und Fassung im Reader. */
export function useLawProvisionKnowledge(
  lawId: string | null | undefined,
  provisionId: string | null | undefined,
  versionId: string | null | undefined,
) {
  const { userId, tenantId } = useKnowledgeScope();
  return useQuery({
    queryKey: lawProvisionKnowledgeKey(
      userId,
      tenantId,
      lawId,
      provisionId,
      versionId,
    ),
    enabled: Boolean(
      userId &&
        tenantId &&
        hasQueryId(lawId) &&
        hasQueryId(provisionId),
    ),
    staleTime: 30_000,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase
        .rpc("law_provision_knowledge_list", {
          p_tenant: tenantId!,
          p_law: lawId!,
          p_provision: provisionId!,
          p_version: versionId ?? undefined,
          p_limit: 50,
        })
        .abortSignal(signal);
      if (error) throw new Error(error.message);
      const row = data?.[0];
      return {
        items: (row?.items ?? []) as unknown as LawProvisionKnowledgeItem[],
        selected_count: Number(row?.selected_count ?? 0),
        other_count: Number(row?.other_count ?? 0),
        no_version_count: Number(row?.no_version_count ?? 0),
      } satisfies LawProvisionKnowledgePage;
    },
  });
}

/** Mandantenprivate Notizen einer Norm; bewusst getrennt von der Wissenssuche. */
export function useLawProvisionNotes(
  lawId: string | null | undefined,
  provisionId: string | null | undefined,
) {
  const { userId, tenantId } = useKnowledgeScope();
  return useQuery({
    queryKey: lawProvisionNotesKey(userId, tenantId, lawId, provisionId),
    enabled: Boolean(
      userId &&
        tenantId &&
        hasQueryId(lawId) &&
        hasQueryId(provisionId),
    ),
    staleTime: 30_000,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase
        .rpc("law_provision_notes_list", {
          p_tenant: tenantId!,
          p_act: lawId!,
          p_provision: provisionId!,
          p_version: undefined,
        })
        .abortSignal(signal);
      if (error) throw new Error(error.message);
      const page = data as unknown as LawProvisionNotesPage | null;
      return {
        items: Array.isArray(page?.items) ? page.items : [],
        total: Number(page?.total ?? 0),
      } satisfies LawProvisionNotesPage;
    },
  });
}

/** Speichert oder löscht ausschließlich die eigene Notiz im aktuellen Büro. */
export function useLawProvisionNoteMutations() {
  const client = useQueryClient();
  const { userId, tenantId } = useKnowledgeScope();
  const invalidate = () =>
    invalidateKnowledgeRoots(client, userId, tenantId);
  const save = useMutation({
    mutationFn: async (input: {
      lawId: string;
      provisionId: string;
      data: LawProvisionNoteSaveInput;
    }) => {
      if (!userId || !tenantId) {
        throw new Error("Bitte anmelden und ein Büro wählen.");
      }
      const { data, error } = await supabase.rpc("law_provision_note_save", {
        p_tenant: tenantId,
        p_act: input.lawId,
        p_provision: input.provisionId,
        p_version: input.data.versionId ?? undefined,
        p_question: input.data.questionId ?? undefined,
        p_body: input.data.body,
        p_paragraph: input.data.paragraphLabel ?? undefined,
        p_paragraph_anchor: input.data.paragraphAnchor ?? undefined,
        p_note: input.data.noteId ?? undefined,
        p_expected_revision: input.data.expectedRevision ?? undefined,
      });
      if (error) throw new Error(error.message);
      return data;
    },
    onSuccess: invalidate,
  });
  const remove = useMutation({
    mutationFn: async (noteId: string) => {
      if (!userId || !tenantId) {
        throw new Error("Bitte anmelden und ein Büro wählen.");
      }
      const { data, error } = await supabase.rpc("law_provision_note_delete", {
        p_tenant: tenantId,
        p_note: noteId,
      });
      if (error) throw new Error(error.message);
      return data;
    },
    onSuccess: invalidate,
  });
  return { save, remove };
}

/**
 * Leichter Sichtbarkeitskontext für den Fraktions-Fachvermerk.
 *
 * Bei einem aktiven Fraktionsmandanten ist die Fraktion bereits lokal
 * bekannt; ein zusätzlicher RPC entfällt. Nur ein Büro muss die aktuell
 * verknüpfte Fraktion serverseitig auflösen. Der Kontext wird lange
 * zwischengespeichert und weder im Hintergrund noch in kurzen Abständen
 * abgefragt; ein unverknüpftes Büro lädt dadurch keine einzige Note.
 */
export function useLawFactionNoteContext(enabled = true) {
  const { userId, tenantId } = useKnowledgeScope();
  const { currentTenant } = useTenant();
  const key = lawFactionContextKey(userId, tenantId);
  const directFaction =
    hasQueryId(currentTenant?.id) &&
    currentTenant?.tenant_type === "fraktion" &&
    currentTenant.id === tenantId &&
    currentTenant?.is_active !== false;
  const query = useQuery({
    queryKey: key,
    enabled: Boolean(enabled && userId && tenantId && !directFaction),
    staleTime: 5 * 60_000,
    gcTime: 15 * 60_000,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: 1,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase
        .rpc("law_fraktion_note_context", { p_tenant: tenantId! })
        .abortSignal(signal);
      if (error) throw new Error(error.message);
      const page = (data ?? null) as unknown as Partial<LawFactionNotePage> | null;
      return {
        faction_id: page?.faction_id ?? null,
        faction_name: page?.faction_name ?? null,
        can_write: page?.can_write === true,
      };
    },
  });
  return {
    ...query,
    info: directFaction
      ? {
          faction_id: currentTenant.id,
          faction_name: currentTenant.name,
          can_write: false,
        }
      : query.data,
  };
}

/**
 * Offizieller Fraktions-Fachvermerk unter dem Normtext.
 *
 * Die Note wird nur geladen, wenn der Kontext eine sichtbare Fraktion
 * bestätigt. Statt eines festen 15-Sekunden-Pollings wird beim Zurückkehren
 * in den Tab nur eine veraltete Note neu geprüft; Änderungen der eigenen
 * Sitzung invalidieren gezielt diesen einen Eintrag.
 */
export function useLawFactionNote(
  lawId: string | null | undefined,
  provisionId: string | null | undefined,
  options: { enabled?: boolean } = {},
) {
  const { userId, tenantId } = useKnowledgeScope();
  const context = useLawFactionNoteContext(options.enabled ?? true);
  const factionId = context.info?.faction_id ?? null;
  const key = lawFactionNoteKey(userId, tenantId, lawId, provisionId);
  const query = useQuery({
    queryKey: key,
    enabled: Boolean(
      (options.enabled ?? true) &&
        userId &&
        tenantId &&
        hasQueryId(lawId) &&
        hasQueryId(provisionId) &&
        factionId,
    ),
    staleTime: 90_000,
    gcTime: 5 * 60_000,
    refetchOnWindowFocus: true,
    refetchOnReconnect: false,
    refetchInterval: false,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase
        .rpc("law_fraktion_note_get", {
          p_tenant: tenantId!,
          p_act: lawId!,
          p_provision: provisionId!,
        })
        .abortSignal(signal);
      if (error) throw new Error(error.message);
      const page = (data ?? null) as unknown as Partial<LawFactionNotePage> | null;
      return {
        faction_id: page?.faction_id ?? null,
        faction_name: page?.faction_name ?? null,
        can_write: page?.can_write === true,
        note: page?.note ?? null,
      } satisfies LawFactionNotePage;
    },
  });
  return {
    ...query,
    scopeKey: `${JSON.stringify(key)}/${factionId ?? "none"}`,
    data:
      context.isFetching ? undefined
        : factionId
          ? query.isSuccess
            ? query.data
            : undefined
          : {
              faction_id: null,
              faction_name: null,
              can_write: false,
              note: null,
            } satisfies LawFactionNotePage,
    context: context.info ?? null,
  };
}

/** Pflegt den offiziellen Fraktions-Fachvermerk; die Fraktion bleibt serverseitig. */
export function useLawFactionNoteMutations() {
  const client = useQueryClient();
  const { userId, tenantId } = useKnowledgeScope();
  const invalidate = (lawId: string, provisionId: string) =>
    void client.invalidateQueries({
      queryKey: lawFactionNoteKey(userId, tenantId, lawId, provisionId),
    });
  const save = useMutation({
    mutationFn: async (input: LawFactionNoteSaveInput) => {
      if (!userId || !tenantId) {
        throw new Error("Bitte anmelden und ein Büro wählen.");
      }
      const { data, error } = await supabase.rpc("law_fraktion_note_save", {
        p_tenant: tenantId,
        p_act: input.lawId,
        p_provision: input.provisionId,
        p_body: input.body,
        p_expected_revision: input.expectedRevision ?? undefined,
      });
      if (error) throw new Error(error.message);
      return data;
    },
    onSuccess: (_data, input) => invalidate(input.lawId, input.provisionId),
  });
  const remove = useMutation({
    mutationFn: async (input: { lawId: string; provisionId: string }) => {
      if (!userId || !tenantId) {
        throw new Error("Bitte anmelden und ein Büro wählen.");
      }
      const { data, error } = await supabase.rpc("law_fraktion_note_delete", {
        p_tenant: tenantId,
        p_act: input.lawId,
        p_provision: input.provisionId,
      });
      if (error) throw new Error(error.message);
      return data;
    },
    onSuccess: (_data, input) => invalidate(input.lawId, input.provisionId),
  });
  return { save, remove };
}

/** Auswahl sichtbarer Wissensfragen für den optionalen Notizbezug. */
export function useKnowledgeQuestionOptions(enabled: boolean) {
  const { userId, tenantId } = useKnowledgeScope();
  return useQuery({
    queryKey: knowledgeQuestionOptionsKey(userId, tenantId),
    enabled: Boolean(enabled && userId && tenantId),
    staleTime: 60_000,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase
        .from("knowledge_questions")
        .select("id,title")
        .eq("tenant_id", tenantId!)
        .is("archived_at", null)
        .order("updated_at", { ascending: false })
        .order("id")
        .limit(100)
        .abortSignal(signal);
      if (error) throw new Error(error.message);
      return (data ?? []) as Array<{ id: string; title: string }>;
    },
  });
}

/**
 * Eine gebündelte Abfrage für alle Normen einer Akte. Damit bleiben die
 * Zähler im Inhaltsverzeichnis frei von einer Abfrage pro Norm.
 */
export function useLawProvisionKnowledgeCounts(
  lawId: string | null | undefined,
) {
  const { userId, tenantId } = useKnowledgeScope();
  return useQuery({
    queryKey: lawProvisionKnowledgeCountsKey(userId, tenantId, lawId),
    enabled: Boolean(userId && tenantId && hasQueryId(lawId)),
    staleTime: 30_000,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase
        .rpc("law_provision_knowledge_counts", {
          p_tenant: tenantId!,
          p_law: lawId!,
        })
        .abortSignal(signal);
      if (error) throw new Error(error.message);
      return (data ?? []).map(
        (row): LawProvisionKnowledgeCount => ({
          provision_id: row.provision_id,
          visible_count: Number(row.visible_count ?? 0),
          open_count: Number(row.open_count ?? 0),
        }),
      );
    },
  });
}

/** Liest die Gesetzesverknüpfungen einer Frage in einer begrenzten Abfrage. */
export function useKnowledgeLawLinks(questionId: string | null | undefined) {
  const { userId, tenantId } = useKnowledgeScope();
  return useQuery({
    queryKey: knowledgeLawLinksKey(userId, tenantId, questionId),
    enabled: Boolean(
      userId && tenantId && hasQueryId(questionId),
    ),
    staleTime: 60_000,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase
        .from("knowledge_law_links")
        .select(
          "id,tenant_id,legal_act_id,question_id,provision_reference,legal_as_of,legal_provision_id,legal_provision_version_id,created_by,created_at,superseded_at,superseded_by_link_id,transferred_from_link_id,legal_acts(id,title,short_title,official_abbreviation),legal_provisions(canonical_key,provision_type),legal_provision_versions(label,heading,legal_act_versions(version_label,valid_from,valid_to))",
        )
        .eq("tenant_id", tenantId!)
        .eq("question_id", questionId!)
        .order("created_at")
        .order("id")
        .limit(MAX_QUESTION_LAW_LINKS)
        .abortSignal(signal);
      if (error) throw new Error(error.message);
      type LinkRow = KnowledgeLawLink & {
        legal_acts: KnowledgeLawLinkWithLaw["legal_act"];
        legal_provisions: KnowledgeLawLinkWithLaw["legal_provision"];
        legal_provision_versions: KnowledgeLawLinkWithLaw["legal_provision_version"];
      };
      const rows = (data ?? []) as unknown as LinkRow[];
      return rows.map(
        ({
          legal_acts,
          legal_provisions,
          legal_provision_versions,
          ...link
        }): KnowledgeLawLinkWithLaw => ({
          ...link,
          legal_act: legal_acts ?? null,
          legal_provision: legal_provisions ?? null,
          legal_provision_version: legal_provision_versions ?? null,
        }),
      );
    },
  });
}

export interface LawPinInput {
  legalActId: string;
  pinned: boolean;
}

/** Persönliche Katalogmarkierung; die RPC prüft Mandant und Ziel serverseitig. */
export function useLawPin() {
  const client = useQueryClient();
  const { userId, tenantId } = useKnowledgeScope();
  return useMutation({
    mutationFn: async (input: LawPinInput) => {
      if (!userId || !tenantId)
        throw new Error("Bitte anmelden und ein Büro wählen.");
      const { data, error } = await supabase.rpc("law_catalog_pin_set", {
        p_tenant: tenantId,
        p_legal_act: input.legalActId,
        p_pinned: input.pinned,
      });
      if (error) throw new Error(error.message);
      return data;
    },
    onSettled: () => invalidateKnowledgeRoots(client, userId, tenantId),
  });
}

/**
 * Hinzufügen, Bearbeiten und Entfernen von Wissensverknüpfungen. Jede Änderung
 * erhöht serverseitig die Frage-Revision und schreibt den Verlauf.
 */
export function useKnowledgeLawMutations() {
  const client = useQueryClient();
  const { userId, tenantId } = useKnowledgeScope();
  return useMutation({
    mutationFn: async (
      request: KnowledgeLawWriteRequest,
    ): Promise<KnowledgeLawLink | null> => {
      if (!userId || !tenantId)
        throw new Error("Bitte anmelden und ein Büro wählen.");
      switch (request.name) {
        case "knowledge_law_link_create": {
          const { data, error } = await supabase
            .rpc("knowledge_law_link_create", request.args)
            .single();
          if (error) throw new Error(error.message);
          return data as unknown as KnowledgeLawLink;
        }
        case "knowledge_law_link_update": {
          const { data, error } = await supabase
            .rpc("knowledge_law_link_update", request.args)
            .single();
          if (error) throw new Error(error.message);
          return data as unknown as KnowledgeLawLink;
        }
        case "knowledge_law_link_remove": {
          const { data, error } = await supabase.rpc(
            "knowledge_law_link_remove",
            request.args,
          );
          if (error) throw new Error(error.message);
          return (data as unknown as KnowledgeLawLink | null) ?? null;
        }
      }
      throw new Error("Unbekannte Gesetzesverknüpfung.");
    },
    onSettled: () => invalidateKnowledgeRoots(client, userId, tenantId),
  });
}

// Persönliche Markierungen, private Notizen, Notizhistorie und Aufgabenbezüge.
// Alle Abfragen sind auf das aktive Büro und die eigene Person begrenzt; die
// RPCs prüfen dieselbe Grenze erneut.

export const lawTextHighlightsKey = (
  userId: string | undefined,
  tenantId: string | undefined,
  lawId: string | null | undefined,
  provisionId: string | null | undefined,
  versionId: string | null | undefined,
) =>
  [
    ...lawsKey(userId, tenantId),
    "text-highlights",
    lawId,
    provisionId,
    versionId,
  ] as const;

export const lawPrivateNotesKey = (
  userId: string | undefined,
  tenantId: string | undefined,
  lawId: string | null | undefined,
  provisionId: string | null | undefined,
) =>
  [...lawsKey(userId, tenantId), "private-notes", lawId, provisionId] as const;

export const lawProvisionNoteHistoryKey = (
  userId: string | undefined,
  tenantId: string | undefined,
  noteId: string | null | undefined,
) => [...lawsKey(userId, tenantId), "note-history", noteId] as const;

export const lawProvisionTasksKey = (
  userId: string | undefined,
  tenantId: string | undefined,
  lawId: string | null | undefined,
  provisionId: string | null | undefined,
) => [...lawsKey(userId, tenantId), "provision-tasks", lawId, provisionId] as const;

function readItems<T>(value: unknown): T[] {
  if (!value || typeof value !== "object") return [];
  const items = (value as { items?: unknown }).items;
  return Array.isArray(items) ? (items as T[]) : [];
}

/** Eigene Textmarker der Norm; fremde Markierungen liefert die RPC nie. */
export function useLawTextHighlights(
  lawId: string | null | undefined,
  provisionId: string | null | undefined,
  versionId: string | null | undefined,
) {
  const { userId, tenantId } = useKnowledgeScope();
  return useQuery({
    queryKey: lawTextHighlightsKey(userId, tenantId, lawId, provisionId, versionId),
    enabled: Boolean(
      userId &&
        tenantId &&
        hasQueryId(lawId) &&
        hasQueryId(provisionId),
    ),
    staleTime: 30_000,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase
        .rpc("law_text_highlights_list", {
          p_tenant: tenantId!,
          p_act: lawId!,
          p_provision: provisionId!,
          p_version: versionId ?? undefined,
        })
        .abortSignal(signal);
      if (error) throw new Error(error.message);
      return readItems<LawTextHighlight>(data);
    },
  });
}

export interface LawHighlightSaveInput {
  lawId: string;
  provisionId: string;
  versionId: string;
  quote: string;
  paragraphLabel?: string | null;
  /** Exakter, kollisionsfreier Absatz-Anker aus der Textauswahl. */
  paragraphAnchor?: string | null;
  contextBefore?: string | null;
  contextAfter?: string | null;
  quoteStart?: number | null;
  quoteEnd?: number | null;
}

export function useLawTextHighlightMutations() {
  const client = useQueryClient();
  const { userId, tenantId } = useKnowledgeScope();
  const invalidate = () =>
    invalidateKnowledgeRoots(client, userId, tenantId);
  const save = useMutation({
    mutationFn: async (input: LawHighlightSaveInput) => {
      if (!userId || !tenantId) {
        throw new Error("Bitte anmelden und ein Büro wählen.");
      }
      const { data, error } = await supabase.rpc("law_text_highlight_save", {
        p_tenant: tenantId,
        p_act: input.lawId,
        p_provision: input.provisionId,
        p_version: input.versionId,
        p_quote: input.quote,
        p_paragraph: input.paragraphLabel ?? undefined,
        p_before: input.contextBefore ?? undefined,
        p_after: input.contextAfter ?? undefined,
        p_start: input.quoteStart ?? undefined,
        p_end: input.quoteEnd ?? undefined,
        p_paragraph_anchor: input.paragraphAnchor ?? undefined,
      });
      if (error) throw new Error(error.message);
      return data;
    },
    onSuccess: invalidate,
  });
  const remove = useMutation({
    mutationFn: async (highlightId: string) => {
      if (!userId || !tenantId) {
        throw new Error("Bitte anmelden und ein Büro wählen.");
      }
      const { data, error } = await supabase.rpc("law_text_highlight_delete", {
        p_tenant: tenantId,
        p_highlight: highlightId,
      });
      if (error) throw new Error(error.message);
      return data;
    },
    onSuccess: invalidate,
  });
  const carry = useMutation({
    mutationFn: async (input: { highlightId: string; targetVersionId: string }) => {
      if (!userId || !tenantId) {
        throw new Error("Bitte anmelden und ein Büro wählen.");
      }
      const { data, error } = await supabase.rpc("law_text_highlight_carry", {
        p_tenant: tenantId,
        p_highlight: input.highlightId,
        p_target_version: input.targetVersionId,
      });
      if (error) throw new Error(error.message);
      return data;
    },
    onSuccess: invalidate,
  });
  return { save, remove, carry };
}

/** Private Notizen zur Norm; Sichtbarkeit ausschließlich beim eigenen Konto. */
export function useLawPrivateNotes(
  lawId: string | null | undefined,
  provisionId: string | null | undefined,
  versionId: string | null | undefined,
) {
  const { userId, tenantId } = useKnowledgeScope();
  return useQuery({
    queryKey: lawPrivateNotesKey(userId, tenantId, lawId, provisionId),
    enabled: Boolean(
      userId &&
        tenantId &&
        hasQueryId(lawId) &&
        hasQueryId(provisionId),
    ),
    staleTime: 30_000,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase
        .rpc("law_private_notes_list", {
          p_tenant: tenantId!,
          p_act: lawId!,
          p_provision: provisionId!,
          p_version: versionId ?? undefined,
        })
        .abortSignal(signal);
      if (error) throw new Error(error.message);
      return readItems<LawPrivateNote>(data);
    },
  });
}

export interface LawPrivateNoteSaveInput {
  lawId: string;
  provisionId: string;
  body: string;
  versionId?: string | null;
  paragraphLabel?: string | null;
  paragraphAnchor?: string | null;
  highlightId?: string | null;
  noteId?: string | null;
  expectedRevision?: number | null;
}

export function useLawPrivateNoteMutations() {
  const client = useQueryClient();
  const { userId, tenantId } = useKnowledgeScope();
  const invalidate = () =>
    invalidateKnowledgeRoots(client, userId, tenantId);
  const save = useMutation({
    mutationFn: async (input: LawPrivateNoteSaveInput) => {
      if (!userId || !tenantId) {
        throw new Error("Bitte anmelden und ein Büro wählen.");
      }
      const { data, error } = await supabase.rpc("law_private_note_save", {
        p_tenant: tenantId,
        p_act: input.lawId,
        p_provision: input.provisionId,
        p_body: input.body,
        p_version: input.versionId ?? undefined,
        p_paragraph: input.paragraphLabel ?? undefined,
        p_paragraph_anchor: input.paragraphAnchor ?? undefined,
        p_highlight: input.highlightId ?? undefined,
        p_note: input.noteId ?? undefined,
        p_expected_revision: input.expectedRevision ?? undefined,
      });
      if (error) throw new Error(error.message);
      return data;
    },
    onSuccess: invalidate,
  });
  const remove = useMutation({
    mutationFn: async (noteId: string) => {
      if (!userId || !tenantId) {
        throw new Error("Bitte anmelden und ein Büro wählen.");
      }
      const { data, error } = await supabase.rpc("law_private_note_delete", {
        p_tenant: tenantId,
        p_note: noteId,
      });
      if (error) throw new Error(error.message);
      return data;
    },
    onSuccess: invalidate,
  });
  const carry = useMutation({
    mutationFn: async (input: { noteId: string; targetVersionId: string }) => {
      if (!userId || !tenantId) {
        throw new Error("Bitte anmelden und ein Büro wählen.");
      }
      const { data, error } = await supabase.rpc("law_private_note_carry", {
        p_tenant: tenantId,
        p_note: input.noteId,
        p_target_version: input.targetVersionId,
      });
      if (error) throw new Error(error.message);
      return data;
    },
    onSuccess: invalidate,
  });
  return { save, remove, carry };
}

/** Änderungshistorie einer gemeinsamen Büronotiz; nur lesend. */
export function useLawProvisionNoteHistory(
  noteId: string | null | undefined,
  enabled = true,
) {
  const { userId, tenantId } = useKnowledgeScope();
  return useQuery({
    queryKey: lawProvisionNoteHistoryKey(userId, tenantId, noteId),
    enabled: Boolean(
      userId && tenantId && hasQueryId(noteId) && enabled,
    ),
    staleTime: 15_000,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase
        .rpc("law_provision_note_history_list", {
          p_tenant: tenantId!,
          p_note: noteId!,
          p_limit: 20,
        })
        .abortSignal(signal);
      if (error) throw new Error(error.message);
      return readItems<LawProvisionNoteHistoryEntry>(data);
    },
  });
}

/** Bestehende normbezogene Aufgaben; die Aufgabenrichtlinien gelten weiter. */
export function useLawProvisionTasks(
  lawId: string | null | undefined,
  provisionId: string | null | undefined,
  enabled = true,
) {
  const { userId, tenantId } = useKnowledgeScope();
  return useQuery({
    queryKey: lawProvisionTasksKey(userId, tenantId, lawId, provisionId),
    enabled: Boolean(
      userId &&
        tenantId &&
        hasQueryId(lawId) &&
        hasQueryId(provisionId) &&
        enabled,
    ),
    staleTime: 30_000,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase
        .rpc("law_provision_tasks_list", {
          p_tenant: tenantId!,
          p_act: lawId!,
          p_provision: provisionId!,
          p_limit: 20,
        })
        .abortSignal(signal);
      if (error) throw new Error(error.message);
      return readItems<LawProvisionTask>(data);
    },
  });
}

/** Verknüpft eine neu erstellte Aufgabe mit Gesetz, Norm und Fassung. */
export const legalWatchlistKey = (
  userId: string | undefined,
  tenantId: string | undefined,
) => [...lawsKey(userId, tenantId), "watchlist"] as const;

/**
 * Eigene Beobachtungen im aktiven Büro. Die RPC liefert ausschließlich Akten
 * und Themen; die Antwort wird zusätzlich feldgenau geprüft, damit weder
 * Suchbegriffe noch Personenkennungen in die Oberfläche gelangen.
 */
export function useLegalWatchlist() {
  const { userId, tenantId } = useKnowledgeScope();
  return useQuery({
    queryKey: legalWatchlistKey(userId, tenantId),
    enabled: Boolean(userId && tenantId),
    staleTime: 30_000,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase
        .rpc("legal_watchlist_list", { p_tenant: tenantId! })
        .abortSignal(signal);
      if (error) throw new Error(error.message);
      return parseLegalWatchlist(data);
    },
  });
}

export interface LegalWatchInput {
  legalActId?: string;
  topicId?: string;
  watching: boolean;
}

/** Setzt oder löst die eigene Beobachtung; die RPC prüft Büro und Ziel. */
export function useLegalWatch() {
  const client = useQueryClient();
  const { userId, tenantId } = useKnowledgeScope();
  return useMutation({
    mutationFn: async (input: LegalWatchInput) => {
      if (!userId || !tenantId) {
        throw new Error("Bitte anmelden und ein Büro wählen.");
      }
      const { data, error } = await supabase.rpc("legal_watch_set", {
        p_tenant: tenantId,
        p_legal_act: input.legalActId ?? undefined,
        p_topic: input.topicId ?? undefined,
        p_watch: input.watching,
      });
      if (error) throw new Error(error.message);
      return data;
    },
    onSettled: () => {
      // Beobachtungsliste, Katalog, Normwissen und Zähler teilen denselben
      // Invalidierungspfad; kein Pfad aktualisiert nur eine der Wurzeln.
      invalidateKnowledgeRoots(client, userId, tenantId);
    },
  });
}

export function useLawTaskLink() {
  const client = useQueryClient();
  const { userId, tenantId } = useKnowledgeScope();
  return useMutation({
    mutationFn: async (input: {
      taskId: string;
      lawId: string;
      provisionId: string;
      versionId?: string | null;
      paragraphLabel?: string | null;
    }) => {
      if (!userId || !tenantId) {
        throw new Error("Bitte anmelden und ein Büro wählen.");
      }
      const { data, error } = await supabase.rpc("law_task_link_create", {
        p_tenant: tenantId,
        p_task: input.taskId,
        p_act: input.lawId,
        p_provision: input.provisionId,
        p_version: input.versionId ?? undefined,
        p_paragraph: input.paragraphLabel ?? undefined,
      });
      if (error) throw new Error(error.message);
      return data;
    },
    onSettled: () => invalidateKnowledgeRoots(client, userId, tenantId),
  });
}
