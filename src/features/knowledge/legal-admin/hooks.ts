import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import {
  getAdminAct,
  getAdminActs,
  getAdminImportDetail,
  getAdminImports,
  getAdminOverview,
  getAdminUsage,
  getAdminQuality,
  getAdminConflicts,
  scanAdminConflicts,
  updateAdminConflict,
  getAdminSources,
  getAdminVersion,
  getAdminActUsage,
  archiveAdminAct,
  restoreAdminAct,
  purgeAdminAct,
  softDeleteAdminAct,
  restoreSoftDeletedAdminAct,
  updateAdminAct,
  editAdminVersion,
  createAdminCorrection,
  publishAdminVersion,
  unpublishAdminVersion,
  verifyAdminVersion,
} from "./api";
import { hasQueryId } from "../queryRoots";
import type {
  AdminActUpdateInput,
  AdminConflictStatus,
  AdminCorrectionInput,
  AdminCursor,
  AdminImportFilters,
  AdminVersionEditInput,
} from "./types";

const KEY = "legal-admin";

export const legalAdminKeys = {
  all: [KEY] as const,
  overview: [KEY, "overview"] as const,
  acts: (query: string, cursor: AdminCursor | null, limit: number) =>
    [KEY, "acts", query, cursor, limit] as const,
  act: (actId: string) => [KEY, "act", actId] as const,
  actUsage: (actId: string) => [KEY, "act-usage", actId] as const,
  version: (versionId: string) => [KEY, "version", versionId] as const,
  imports: (filters: AdminImportFilters, cursor: AdminCursor | null, limit: number) =>
    [KEY, "imports", filters.from, filters.to, filters.source, filters.act, filters.status, cursor, limit] as const,
  importDetail: (runId: string) => [KEY, "import", runId] as const,
  sources: [KEY, "sources"] as const,
  usage: (days: number) => [KEY, "usage", days] as const,
  quality: (days: number) => [KEY, "quality", days] as const,
  conflicts: (status: AdminConflictStatus | null, cursor: AdminCursor | null, limit: number) =>
    [KEY, "conflicts", status, cursor, limit] as const,
};

/** Hält die bereits gelieferten Cursor fest, damit „Zurück“ ohne Offset blättert. */
export function useAdminCursorTrail() {
  const [state, setState] = useState<{
    cursor: AdminCursor | null;
    trail: Array<AdminCursor | null>;
  }>({ cursor: null, trail: [] });

  const goNext = useCallback((next: AdminCursor) => {
    setState((current) => ({
      cursor: next,
      trail: [...current.trail, current.cursor],
    }));
  }, []);
  const goPrevious = useCallback(() => {
    setState((current) => {
      if (current.trail.length === 0) return current;
      return {
        cursor: current.trail[current.trail.length - 1] ?? null,
        trail: current.trail.slice(0, -1),
      };
    });
  }, []);
  const reset = useCallback(() => {
    setState({ cursor: null, trail: [] });
  }, []);

  return {
    cursor: state.cursor,
    previousCursor: state.trail[state.trail.length - 1] ?? null,
    canGoPrevious: state.trail.length > 0,
    goNext,
    goPrevious,
    reset,
  };
}

const invalidateLegalAdmin = async (queryClient: ReturnType<typeof useQueryClient>): Promise<void> => {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: [KEY] }),
    queryClient.invalidateQueries({ queryKey: ["legal-act-versions"] }),
    queryClient.invalidateQueries({ queryKey: ["legal-act-version"] }),
    queryClient.invalidateQueries({ queryKey: ["legal-act-search"] }),
  ]);
};

/** Eine geänderte zentrale Akte muss auch im öffentlichen Gesetzeskatalog neu laden. */
const invalidateLawCatalog = async (queryClient: ReturnType<typeof useQueryClient>): Promise<void> => {
  await queryClient.invalidateQueries({
    queryKey: ["knowledge"],
    predicate: (query) => query.queryKey.includes("laws"),
  });
};

export function useAdminUsage(days: number, enabled = true) {
  return useQuery({
    queryKey: legalAdminKeys.usage(days),
    queryFn: () => getAdminUsage(days),
    enabled,
    staleTime: 30_000,
  });
}

export function useAdminQuality(days: number, enabled = true) {
  return useQuery({
    queryKey: legalAdminKeys.quality(days),
    queryFn: () => getAdminQuality(days),
    enabled,
    staleTime: 30_000,
  });
}

export function useAdminConflicts(
  status: AdminConflictStatus | null,
  cursor: AdminCursor | null,
  limit = 25,
) {
  const query = useInfiniteQuery({
    queryKey: legalAdminKeys.conflicts(status, cursor, limit),
    initialPageParam: cursor,
    queryFn: ({ pageParam }) => getAdminConflicts(status, limit, pageParam),
    getNextPageParam: (last) => last.next_cursor ?? undefined,
    placeholderData: (previous) => previous,
    staleTime: 15_000,
  });
  const pages = query.data?.pages ?? [];
  return {
    ...query,
    items: pages.flatMap((page) => page.items),
    total: pages[0]?.total ?? 0,
    limitCap: pages[0]?.limit_cap ?? null,
    nextCursor: pages.at(-1)?.next_cursor ?? null,
  };
}

export function useScanAdminConflicts() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => scanAdminConflicts(),
    onSuccess: async () => invalidateLegalAdmin(queryClient),
  });
}

export function useUpdateAdminConflict() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      conflictId: string;
      status: AdminConflictStatus;
      note?: string | null;
      assignee?: string | null;
      expectedRevision: number;
    }) => updateAdminConflict(input),
    onSuccess: async () => invalidateLegalAdmin(queryClient),
  });
}

export function useAdminOverview(enabled = true) {
  return useQuery({
    queryKey: legalAdminKeys.overview,
    queryFn: getAdminOverview,
    enabled,
    staleTime: 30_000,
  });
}

export function useAdminActs(
  queryText: string,
  cursor: AdminCursor | null,
  limit = 25,
  enabled = true,
) {
  const query = useInfiniteQuery({
    queryKey: legalAdminKeys.acts(queryText, cursor, limit),
    initialPageParam: cursor,
    queryFn: ({ pageParam }) => getAdminActs(queryText, limit, pageParam),
    getNextPageParam: (last) => last.next_cursor ?? undefined,
    enabled,
    placeholderData: (previous) => previous,
    staleTime: 30_000,
  });
  const pages = query.data?.pages ?? [];
  return {
    ...query,
    items: pages.flatMap((page) => page.items),
    total: pages[0]?.total ?? 0,
    limitCap: pages[0]?.limit_cap ?? null,
    nextCursor: pages.at(-1)?.next_cursor ?? null,
  };
}

export function useAdminAct(actId: string | null) {
  return useQuery({
    queryKey: legalAdminKeys.act(actId ?? ""),
    queryFn: () => getAdminAct(actId as string),
    enabled: hasQueryId(actId),
    staleTime: 30_000,
  });
}

export function useAdminActUsage(actId: string | null) {
  return useQuery({
    queryKey: legalAdminKeys.actUsage(actId ?? ""),
    queryFn: () => getAdminActUsage(actId as string),
    enabled: hasQueryId(actId),
    staleTime: 15_000,
  });
}

export function useAdminVersion(versionId: string | null) {
  return useQuery({
    queryKey: legalAdminKeys.version(versionId ?? ""),
    queryFn: () => getAdminVersion(versionId as string),
    enabled: hasQueryId(versionId),
    staleTime: 15_000,
  });
}

export function useAdminImports(
  filters: AdminImportFilters,
  cursor: AdminCursor | null,
  limit = 25,
) {
  const query = useInfiniteQuery({
    queryKey: legalAdminKeys.imports(filters, cursor, limit),
    initialPageParam: cursor,
    queryFn: ({ pageParam }) => getAdminImports(filters, limit, pageParam),
    getNextPageParam: (last) => last.next_cursor ?? undefined,
    placeholderData: (previous) => previous,
    staleTime: 30_000,
  });
  const pages = query.data?.pages ?? [];
  return {
    ...query,
    items: pages.flatMap((page) => page.items),
    total: pages[0]?.total ?? 0,
    limitCap: pages[0]?.limit_cap ?? null,
    nextCursor: pages.at(-1)?.next_cursor ?? null,
  };
}

export function useAdminImportDetail(runId: string | null) {
  return useQuery({
    queryKey: legalAdminKeys.importDetail(runId ?? ""),
    queryFn: () => getAdminImportDetail(runId as string),
    enabled: hasQueryId(runId),
  });
}

export function useAdminSources(enabled = true) {
  return useQuery({
    queryKey: legalAdminKeys.sources,
    queryFn: getAdminSources,
    enabled,
    staleTime: 60_000,
  });
}

export function useVerifyAdminVersion() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      versionId: string;
      status: "verified" | "disputed" | "rejected" | "unverified";
      note: string | null;
    }) => verifyAdminVersion(input.versionId, input.status, input.note),
    onSuccess: async () => invalidateLegalAdmin(queryClient),
  });
}

export function useArchiveAdminAct() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { actId: string; revision: number; reason: string }) =>
      archiveAdminAct(input.actId, input.revision, input.reason),
    onSuccess: async () => {
      await invalidateLegalAdmin(queryClient);
      await invalidateLawCatalog(queryClient);
    },
  });
}

export function useRestoreAdminAct() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { actId: string; revision: number }) =>
      restoreAdminAct(input.actId, input.revision),
    onSuccess: async () => {
      await invalidateLegalAdmin(queryClient);
      await invalidateLawCatalog(queryClient);
    },
  });
}

export function usePurgeAdminAct() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { actId: string; revision: number; acknowledgeUsage: boolean }) =>
      purgeAdminAct(input.actId, input.revision, input.acknowledgeUsage),
    onSuccess: async () => {
      await invalidateLegalAdmin(queryClient);
      await invalidateLawCatalog(queryClient);
    },
  });
}

export function useSoftDeleteAdminAct() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { actId: string; revision: number; reason: string }) =>
      softDeleteAdminAct(input.actId, input.revision, input.reason),
    onSuccess: async () => {
      await invalidateLegalAdmin(queryClient);
      await invalidateLawCatalog(queryClient);
    },
  });
}

export function useRestoreSoftDeletedAdminAct() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { actId: string; revision: number }) =>
      restoreSoftDeletedAdminAct(input.actId, input.revision),
    onSuccess: async () => {
      await invalidateLegalAdmin(queryClient);
      await invalidateLawCatalog(queryClient);
    },
  });
}

export function useUpdateAdminAct() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: AdminActUpdateInput) => updateAdminAct(input),
    onSuccess: async () => {
      await invalidateLegalAdmin(queryClient);
      await invalidateLawCatalog(queryClient);
    },
  });
}

export function useEditAdminVersion() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: AdminVersionEditInput) => editAdminVersion(input),
    onSuccess: async () => invalidateLegalAdmin(queryClient),
  });
}

export function useCreateAdminCorrection() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: AdminCorrectionInput) => createAdminCorrection(input),
    onSuccess: async () => invalidateLegalAdmin(queryClient),
  });
}

export function usePublishAdminVersion() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (versionId: string) => publishAdminVersion(versionId),
    onSuccess: async () => invalidateLegalAdmin(queryClient),
  });
}

export function useUnpublishAdminVersion() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { versionId: string; revision: number }) =>
      unpublishAdminVersion(input.versionId, input.revision),
    onSuccess: async () => {
      await invalidateLegalAdmin(queryClient);
      await invalidateLawCatalog(queryClient);
    },
  });
}
