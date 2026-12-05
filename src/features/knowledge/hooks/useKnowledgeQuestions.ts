import { useEffect, useState } from "react";
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useTenant } from "@/hooks/useTenant";
import { useAuth } from "@/hooks/useAuth";
import { useTenantProfiles } from "@/hooks/useTenantProfiles";
import type { Database } from "@/integrations/supabase/types";
import { hasQueryId, invalidateKnowledgeRoots, knowledgeKey } from "../queryRoots";
export { knowledgeKey } from "../queryRoots";
import type {
  KnowledgeView,
  KnowledgeSummary,
  KnowledgeCard,
  KnowledgeQuestion,
  KnowledgePage,
  KnowledgeFilters,
  KnowledgeEvent,
} from "../types";

export function useKnowledgeScope() {
  const { user } = useAuth();
  const { currentTenant } = useTenant();
  const activeTenant =
    hasQueryId(currentTenant?.id) && currentTenant?.is_active !== false;
  return {
    userId: hasQueryId(user?.id) ? user.id : undefined,
    tenantId: activeTenant ? currentTenant?.id : undefined,
  };
}
export function useKnowledgePeople() {
  const profiles = useTenantProfiles();
  const { userId, tenantId } = useKnowledgeScope();
  const members = useQuery({
    queryKey: [...knowledgeKey(userId, tenantId), "active-members"],
    enabled: Boolean(userId && tenantId),
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase
        .from("user_tenant_memberships")
        .select("user_id")
        .eq("tenant_id", tenantId!)
        .eq("is_active", true)
        .abortSignal(signal);
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });
  return {
    ...profiles,
    error: profiles.error || members.error,
    assignable: profiles.data.filter((profile) =>
      members.data?.some((member) => member.user_id === profile.user_id),
    ),
  };
}
export function useKnowledgeQuestions(
  query: string,
  view: KnowledgeView,
  questionId: string | null,
  filters: KnowledgeFilters = { status: "", assignee: "", sort: "updated" },
  enabled = true,
) {
  const { userId, tenantId } = useKnowledgeScope();
  const client = useQueryClient();
  const detail = useKnowledgeQuestion(questionId);
  useEffect(() => {
    if (!enabled || !tenantId || !userId) return;
    const channel = supabase
      .channel(`knowledge-${userId}-${tenantId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "knowledge_questions",
          filter: `tenant_id=eq.${tenantId}`,
        },
        () => invalidateKnowledgeRoots(client, userId, tenantId),
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [client, enabled, tenantId, userId]);
  const [debounced, setDebounced] = useState(query);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query), 300);
    return () => clearTimeout(timer);
  }, [query]);
  const search = useInfiniteQuery({
    queryKey: [
      ...knowledgeKey(userId, tenantId),
      "search",
      debounced,
      view,
      questionId,
      filters,
    ],
    enabled: Boolean(
      enabled && userId && tenantId && !hasQueryId(questionId),
    ),
    initialPageParam: null as
      import("@/integrations/supabase/types").Json | null,
    getNextPageParam: (last: KnowledgePage) => last.next_cursor ?? undefined,
    staleTime: 60_000,
    refetchOnWindowFocus: true,
    retry: 1,
    queryFn: async ({ signal, pageParam }) => {
      const { data, error } = await supabase
        .rpc("knowledge_qa_list", {
          p_tenant: tenantId!,
          p_query: debounced,
          p_view: view,
          p_limit: 20,
          p_cursor: pageParam ?? undefined,
          p_status: filters.status,
          p_assignee: filters.assignee,
          p_sort: filters.sort,
          // The RPC keeps its historical argument name; it now carries a topic id.
          p_tag: filters.topic || "",
          p_quick: filters.quick || "",
          p_law: filters.law || undefined,
        })
        .abortSignal(signal);
      if (error) throw new Error(error.message);
      return {
        items: (data?.[0]?.items ?? []) as unknown as KnowledgeSummary[],
        total_count: data?.[0]?.total_count ?? 0,
        next_cursor: data?.[0]?.next_cursor ?? null,
        counts: data?.[0]?.counts as unknown as KnowledgePage["counts"],
        topics: data?.[0]?.topics as unknown as KnowledgePage["topics"],
      };
    },
  });
  return {
    ...search,
    counts: search.data?.pages[0]?.counts,
    topics: search.data?.pages[0]?.topics ?? [],
    ...(questionId
      ? {
          isPending: detail.isPending,
          isError: detail.isError,
          refetch: detail.refetch,
        }
      : {}),
    data: questionId
      ? detail.data
        ? [
            {
              ...detail.data,
              answer_excerpt: detail.data.answer_text.slice(0, 200),
            },
          ]
        : []
      : search.data?.pages.flatMap((page) => page.items),
    totalCount: questionId
      ? detail.data
        ? 1
        : 0
      : (search.data?.pages[0]?.total_count ?? 0),
    debouncing: !questionId && debounced !== query,
  };
}
type WriteName =
  | "knowledge_qa_manage"
  | "knowledge_qa_create_question"
  | "knowledge_qa_create_question_with_law"
  | "knowledge_qa_save_answer"
  | "knowledge_qa_review"
  | "knowledge_qa_set_assignee"
  | "knowledge_qa_finish_attachment";
type WriteRequest = {
  [Name in WriteName]: {
    name: Name;
    args: Database["public"]["Functions"][Name]["Args"];
  };
}[WriteName];
export function useKnowledgeWrite() {
  const client = useQueryClient();
  const { userId, tenantId } = useKnowledgeScope();
  return useMutation({
    mutationFn: async (request: WriteRequest) => {
      if (!userId || !tenantId)
        throw new Error("Bitte anmelden und ein Büro wählen.");
      const { data, error } = await supabase
        .rpc(request.name, request.args)
        .single();
      if (error) throw new Error(error.message);
      return data as unknown as KnowledgeQuestion;
    },
    onSettled: () => invalidateKnowledgeRoots(client, userId, tenantId),
  });
}
export function useKnowledgeAttachments(questionId: string) {
  const { userId, tenantId } = useKnowledgeScope();
  return useQuery({
    queryKey: [...knowledgeKey(userId, tenantId), "attachments", questionId],
    enabled: Boolean(userId && tenantId && hasQueryId(questionId)),
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase
        .from("knowledge_question_attachments")
        .select(
          "id,tenant_id,question_id,storage_path,file_name,file_type,file_size,uploaded_by,created_at,state",
        )
        .eq("tenant_id", tenantId!)
        .eq("question_id", questionId)
        .eq("state", "ready")
        .order("created_at")
        .abortSignal(signal);
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });
}
export function useKnowledgeHistory(questionId: string, enabled: boolean) {
  const { userId, tenantId } = useKnowledgeScope();
  return useInfiniteQuery({
    queryKey: [...knowledgeKey(userId, tenantId), "history", questionId],
    enabled: Boolean(
      enabled && userId && tenantId && hasQueryId(questionId),
    ),
    initialPageParam: null as number | null,
    getNextPageParam: (last: {
      items: KnowledgeEvent[];
      nextCursor: number | null;
    }) => last.nextCursor ?? undefined,
    queryFn: async ({ signal, pageParam }) => {
      let request = supabase
        .from("knowledge_question_events")
        .select(
          "id,tenant_id,question_id,revision,event_type,actor_id,created_at,snapshot",
        )
        .eq("tenant_id", tenantId!)
        .eq("question_id", questionId)
        .order("revision", { ascending: false })
        .limit(21);
      if (pageParam !== null) request = request.lt("revision", pageParam);
      const { data, error } = await request.abortSignal(signal);
      if (error) throw new Error(error.message);
      const items = (data ?? []).slice(0, 20);
      return {
        items,
        nextCursor:
          data && data.length > 20 ? items[items.length - 1].revision : null,
      };
    },
  });
}

export function useKnowledgeQuestion(id: string | null) {
  const { userId, tenantId } = useKnowledgeScope();
  return useQuery({
    queryKey: [...knowledgeKey(userId, tenantId), "detail", id],
    enabled: Boolean(hasQueryId(id) && userId && tenantId),
    staleTime: 60_000,
    refetchOnWindowFocus: true,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase
        .from("knowledge_question_cards")
        .select(
          "id,tenant_id,title,description,assigned_to,created_by,created_at,updated_by,updated_at,answer_content,answer_text,answer_short,answered_by,answered_at,answer_updated_at,revision,answer_revision,review_status,verified_by,verified_at,verified_answer_revision,review_due_at,search_vector,title_search_vector,effective_review_status,server_now,archived_at,archive_reason,archived_by,merged_into,created_by_person,assigned_to_person,verified_by_person,tags",
        )
        .eq("tenant_id", tenantId!)
        .eq("id", id!)
        .abortSignal(signal)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data as KnowledgeCard | null;
    },
  });
}

export function useKnowledgeCounts(enabled = true) {
  const { tenantId, userId } = useKnowledgeScope();
  return useQuery({
    queryKey: [...knowledgeKey(userId, tenantId), "counts"],
    enabled: Boolean(enabled && tenantId && userId),
    staleTime: 60_000,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase
        .rpc("knowledge_qa_counts", { p_tenant: tenantId! })
        .abortSignal(signal);
      if (error) throw new Error(error.message);
      return data?.[0];
    },
  });
}

export function useSimilarKnowledgeQuestions(title: string) {
  const { tenantId, userId } = useKnowledgeScope();
  const [debounced, setDebounced] = useState(title);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(title), 300);
    return () => clearTimeout(timer);
  }, [title]);
  const query = useQuery({
    queryKey: [...knowledgeKey(userId, tenantId), "similar", debounced],
    enabled: Boolean(tenantId && userId && debounced.trim().length >= 4),
    staleTime: 60_000,
    retry: 1,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase
        .rpc("knowledge_qa_list", {
          p_tenant: tenantId!,
          p_query: debounced,
          p_view: "answers",
          p_limit: 3,
        })
        .abortSignal(signal);
      if (error) throw new Error(error.message);
      return (data?.[0]?.items ?? []) as unknown as KnowledgeSummary[];
    },
  });
  return {
    ...query,
    data: title.trim().length < 4 || title !== debounced ? [] : query.data,
  };
}

export type KnowledgeMergeTarget = Pick<
  KnowledgeSummary,
  "id" | "title" | "revision" | "tags"
>;
export function useKnowledgeMergeTargets(search: string, excludeId: string) {
  const { userId, tenantId } = useKnowledgeScope();
  const [term, setTerm] = useState(search);
  useEffect(() => {
    const timer = setTimeout(() => setTerm(search), 300);
    return () => clearTimeout(timer);
  }, [search]);
  const result = useQuery({
    queryKey: [
      ...knowledgeKey(userId, tenantId),
      "merge-targets",
      term,
      excludeId,
    ],
    enabled: Boolean(userId && tenantId && term.trim().length >= 2),
    queryFn: async ({ signal }) => {
      const literal = term
        .trim()
        .replace(/[\\%_]/g, (character) => `\\${character}`);
      const { data, error } = await supabase
        .from("knowledge_question_cards")
        .select("id,title,revision,tags")
        .eq("tenant_id", tenantId!)
        .neq("id", excludeId)
        .is("archived_at", null)
        .ilike("title", `%${literal}%`)
        .order("updated_at", { ascending: false })
        .order("id")
        .limit(8)
        .abortSignal(signal);
      if (error) throw new Error(error.message);
      return data as unknown as KnowledgeMergeTarget[];
    },
  });
  return {
    ...result,
    data:
      search === term && search.trim().length >= 2 ? result.data : undefined,
  };
}
