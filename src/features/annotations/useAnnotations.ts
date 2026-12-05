import { useEffect, useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { annotationPatchMatches } from "./annotationModel";
import type { AnnotationPatch, AnnotationColor, AnnotationSelector, AnnotationTextPage, AnnotationType, DocumentAnnotation, DraftAnnotation, AnnotationFileKind, FracPoint, FracRect } from "./types";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const parseRect = (value: unknown): FracRect | null => {
  if (!isRecord(value) || typeof value.x !== "number" || typeof value.y !== "number"
    || typeof value.w !== "number" || typeof value.h !== "number") return null;
  return { x: value.x, y: value.y, w: value.w, h: value.h };
};

const parsePoint = (value: unknown): FracPoint | null => {
  if (!isRecord(value) || typeof value.x !== "number" || typeof value.y !== "number") return null;
  return { x: value.x, y: value.y };
};

const parseTextPage = (value: unknown): AnnotationTextPage | null => {
  if (!isRecord(value) || !Array.isArray(value.rects) || typeof value.page_number !== "number"
    || typeof value.quote_text !== "string") return null;
  const rects = value.rects.flatMap((rect) => parseRect(rect) ?? []);
  return { page_number: value.page_number, rects, quote_text: value.quote_text };
};

const parseSelector = (value: unknown): AnnotationSelector => {
  if (!isRecord(value)) return {};
  const selector: AnnotationSelector = {};
  if (Array.isArray(value.pages)) {
    selector.pages = value.pages.flatMap((page) => parseTextPage(page) ?? []);
  }
  if (Array.isArray(value.rects)) {
    selector.rects = value.rects.flatMap((rect) => parseRect(rect) ?? []);
  }
  if (Array.isArray(value.points)) {
    selector.points = value.points.flatMap((point) => parsePoint(point) ?? []);
  }
  return selector;
};

const parseFileKind = (value: string): AnnotationFileKind => value === "image" ? "image" : "pdf";
const parseAnnotationType = (value: string): AnnotationType => {
  switch (value) {
    case "highlight":
    case "rect":
    case "polygon":
    case "arrow":
    case "note":
      return value;
    default:
      return "note";
  }
};
const parseColor = (value: string): AnnotationColor => {
  switch (value) {
    case "green":
    case "red":
    case "blue":
      return value;
    default:
      return "yellow";
  }
};

const normalizeDocumentAnnotation = (
  row: Database["public"]["Tables"]["document_annotations"]["Row"],
): DocumentAnnotation => ({
  id: row.id,
  tenant_id: row.tenant_id,
  document_id: row.document_id,
  parent_id: row.parent_id,
  assigned_to: row.assigned_to,
  task_id: null,
  task_status: null,
  file_kind: parseFileKind(row.file_kind),
  file_version: row.file_version,
  annotation_type: parseAnnotationType(row.annotation_type),
  page_number: row.page_number,
  target_selector: parseSelector(row.target_selector),
  quote_text: row.quote_text,
  color: parseColor(row.color),
  content: row.content,
  resolved: row.resolved,
  created_by: row.created_by,
  created_at: row.created_at,
  updated_at: row.updated_at,
});
const key = (documentId: string) => ["document-annotations", documentId];

export function useAnnotations(documentId: string | null) {
  const qc = useQueryClient();
  const list = useQuery({
    queryKey: key(documentId ?? "none"),
    enabled: !!documentId,
    staleTime: 30_000,
    queryFn: async (): Promise<{ rows: DocumentAnnotation[]; workflowReady: boolean }> => {
      const [annotations, links] = await Promise.all([
        supabase.from("document_annotations").select("*").eq("document_id", documentId!)
          .order("page_number", { ascending: true, nullsFirst: true }).order("created_at"),
        supabase.from("document_annotation_tasks").select("annotation_id,task_id").eq("document_id", documentId!),
      ]);
      if (annotations.error) throw annotations.error;
      const rows = (annotations.data ?? []).map(normalizeDocumentAnnotation);
      if (links.error && !["42P01", "PGRST205"].includes(links.error.code)) throw links.error;
      const tasks = new Map<string, string>((links.data ?? []).filter(link => !!link.annotation_id).map(link => [link.annotation_id!, link.task_id] as [string, string]));
      return { rows: rows.map(row => ({ ...row, task_id: tasks.get(row.id) ?? null, task_status: null })),
        workflowReady: !links.error };
    },
  });
  const taskIdsKey = (list.data?.rows ?? []).flatMap(row => row.task_id ? [row.task_id] : []).sort().join(',');
  const taskStatuses = useQuery({
    queryKey: ["document-annotation-task-status", documentId, taskIdsKey],
    enabled: !!documentId && !!taskIdsKey,
    // Kein Polling: der Realtime-Channel unten lauscht auf tasks-Updates der verknüpften Aufgaben.
    queryFn: async () => {
      const result = await supabase.from("tasks").select("id,status").in("id", taskIdsKey.split(','));
      if (result.error) throw result.error;
      return new Map<string, string | null>(result.data.map(task => [task.id, task.status] as [string, string | null]));
    },
  });
  const annotations = useMemo(() => (list.data?.rows ?? []).map(row => ({ ...row,
    task_status: row.task_id ? taskStatuses.data?.get(row.task_id) ?? null : null,
  })), [list.data, taskStatuses.data]);
  const invalidate = () => {
    return Promise.all([
      qc.invalidateQueries({ queryKey: key(documentId ?? "none") }),
      qc.invalidateQueries({ queryKey: ["document-annotation-counts"] }),
    ]);
  };

  const auditSchema = useQuery({ queryKey: ['annotation-audit-ready', documentId], enabled: !!documentId,
    staleTime: 60_000, retry: false, queryFn: async () => {
      const result = await supabase.from('document_annotation_events').select('id').eq('document_id', documentId!).limit(0);
      if (result.error) return false;
      return true;
    } });
  const workflowReady = list.data?.workflowReady ?? false;
  useEffect(() => {
    if (!documentId) return;
    const refresh = () => {
      void qc.invalidateQueries({ queryKey: key(documentId) });
      void qc.invalidateQueries({ queryKey: ["document-annotation-counts"] });
    };
    const channel = supabase.channel(`document-annotations:${documentId}:${crypto.randomUUID()}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "document_annotations", filter: `document_id=eq.${documentId}` }, refresh);
    if (workflowReady) channel.on("postgres_changes", { event: "*", schema: "public", table: "document_annotation_tasks", filter: `document_id=eq.${documentId}` }, refresh);
    if (auditSchema.data) channel.on("postgres_changes", { event: "INSERT", schema: "public", table: "document_annotation_events", filter: `document_id=eq.${documentId}` }, () => {
      void qc.invalidateQueries({ queryKey: ["annotation-events", documentId] });
    });
    for (const taskId of taskIdsKey.split(',').filter(Boolean)) {
      channel.on("postgres_changes", { event: "UPDATE", schema: "public", table: "tasks", filter: `id=eq.${taskId}` }, () => {
        void qc.invalidateQueries({ queryKey: ["document-annotation-task-status", documentId] });
      });
    }
    channel.subscribe(status => { if (status === "SUBSCRIBED") refresh(); });
    return () => { void supabase.removeChannel(channel); };
  }, [documentId, qc, workflowReady, taskIdsKey, auditSchema.data]);

  const create = useMutation({
    mutationFn: async (args: { tenantId: string; fileKind: AnnotationFileKind; fileVersion: string; draft: DraftAnnotation; color: AnnotationColor; content: string; userId: string; parentId?: string }) => {
      const { data, error } = await supabase.from("document_annotations").insert({
        parent_id: args.parentId ?? null, tenant_id: args.tenantId, document_id: documentId!, file_kind: args.fileKind, file_version: args.fileVersion,
        annotation_type: args.draft.annotation_type, page_number: args.draft.page_number,
        target_selector: JSON.parse(JSON.stringify(args.draft.target_selector)), quote_text: args.draft.quote_text,
        color: args.color, content: args.content, created_by: args.userId,
      }).select("*").single();
      if (error) throw error;
      return normalizeDocumentAnnotation(data);
    },
    onSuccess: invalidate,
  });
  const update = useMutation({
    mutationFn: async (args: { id: string; patch: AnnotationPatch; expected?: AnnotationPatch }) => {
      let query = supabase.from("document_annotations").update({ ...args.patch, ...(args.patch.target_selector ? { target_selector: JSON.parse(JSON.stringify(args.patch.target_selector)) } : {}) })
        .eq("id", args.id).eq("document_id", documentId!);
      if (args.expected) {
        const current = await supabase.from("document_annotations").select("*").eq("id", args.id).eq("document_id", documentId!).single();
        if (current.error) throw current.error;
        if (!annotationPatchMatches(normalizeDocumentAnnotation(current.data), args.expected)) throw new Error("Diese Anmerkung wurde inzwischen geändert. Bitte die aktuelle Fassung prüfen.");
        query = query.eq("updated_at", current.data.updated_at);
      }
      const { data, error } = await query.select("*").single();
      if (error) throw error;
      return normalizeDocumentAnnotation(data);
    },
    onSuccess: invalidate,
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("document_annotations").delete().eq("id", id).select("id").single();
      if (error) throw error;
    },
    onSuccess: invalidate,
  });
  const createTask = useMutation({
    mutationFn: async (args: { annotationId: string; title: string; assigneeId: string }) => {
      const result = await supabase.rpc("create_document_annotation_task", { _annotation: args.annotationId, _title: args.title, _assignee: args.assigneeId });
      if (result.error) throw result.error;
      return result.data;
    },
    onSuccess: async () => {
      await Promise.all([invalidate(), qc.invalidateQueries({ queryKey: ["my-work-tasks"] }), qc.invalidateQueries({ queryKey: ["tasks"] }), qc.invalidateQueries({ queryKey: ["workflow-links"] })]);
    },
  });
  return { annotations, workflowReady: list.data?.workflowReady ?? false, createTask, isLoading: list.isLoading, isError: list.isError, refetch: list.refetch, create, update, remove };
}

/** Open (not resolved) annotation counts per document for list badges. */
export function useAnnotationCounts(tenantId: string | undefined, documentIds: string[]) {
  return useQuery({
    queryKey: ["document-annotation-counts", tenantId, documentIds.slice().sort().join(",")],
    enabled: !!tenantId && documentIds.length > 0,
    staleTime: 60_000,
    queryFn: async (): Promise<Record<string, number>> => {
      const { data, error } = await supabase.from("document_annotations").select("document_id")
        .eq("tenant_id", tenantId!).eq("resolved", false).is("parent_id", null).in("document_id", documentIds.slice(0, 300));
      if (error) throw error;
      const counts: Record<string, number> = {};
      for (const r of data ?? []) counts[r.document_id] = (counts[r.document_id] ?? 0) + 1;
      return counts;
    },
  });
}
