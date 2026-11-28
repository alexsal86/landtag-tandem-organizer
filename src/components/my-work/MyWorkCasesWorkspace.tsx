import { ResponsibleSuggestion } from "@/features/responsibilities/ResponsibleSuggestion";
import { mergeStepChangeEvents } from "@/features/cases/items/timeline";
import { asJson } from "@/lib/json";
import { useCaseWorkflow } from "@/components/my-work/hooks/useCaseWorkflow";
import { type KeyboardEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { de } from "date-fns/locale";
import { Sheet, SheetClose, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CaseItemDetailView } from "@/components/my-work/cases/workspace/CaseItemDetailView";
import { useSearchParams } from "react-router-dom";
import { useNotificationHighlight } from "@/hooks/useNotificationHighlight";
import { Briefcase, CheckCircle2, Clock, FileText, FolderOpen, Gavel, History, Inbox, Mail, MessageSquare, Phone, Timer, UserRound, Users, X } from "lucide-react";
import type { DropResult } from "@hello-pangea/dnd";
import { CaseFileDetail } from "@/features/cases/files/components";
import { useCaseFileTypes } from "@/features/cases/files/hooks/useCaseFileTypes";
import type { CaseItemIntakePayload } from "@/features/cases/items/types";
import { useCaseItemTopicIds, useCaseItems } from "@/features/cases/items/hooks";
import { useAuth } from "@/hooks/useAuth";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { useTenant } from "@/hooks/useTenant";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { debugConsole } from "@/utils/debugConsole";
import { useCaseWorkspaceData, type CaseFile, type CaseItem } from "@/components/my-work/hooks/useCaseWorkspaceData";
import { useCaseItemEdit, type CaseItemInteractionDocument, type TimelineEvent, type TimelineInteractionType, type TimelineDocumentAttachment } from "@/components/my-work/hooks/useCaseItemEdit";

import { toEditorHtml } from "@/components/my-work/utils/editorContent";
import { createLetterFromCase } from "@/features/cases/items/caseLetter";
import { useResolvedUserRole } from "@/hooks/useResolvedUserRole";
import { CaseHandoverDialog } from "@/components/my-work/cases/workspace/CaseHandoverDialog";
import { CASE_DELETE_FORBIDDEN_MESSAGE, canDeleteCaseItem } from "@/features/cases/items/deletion";
import { CaseItemBallPanel, CaseItemQuickActions, type BallPatch } from "@/components/my-work/cases/workspace/CaseItemBallPanel";
import { countTriage, matchesTriage, ballMeta, withAutoDeadline, ballChangeEvents, isOnResubmission, type TriageFilter } from "@/features/cases/items/ball";
import { CaseItemList, type CaseItemSortKey, type SortDirection } from "@/components/my-work/cases/workspace/CaseItemList";
import { CaseFileList } from "@/components/my-work/cases/workspace/CaseFileList";
import { CasesWorkspaceShell } from "@/components/my-work/cases/workspace/CasesWorkspaceShell";
import { CaseWorkspaceDialogs } from "@/components/my-work/cases/workspace/CaseWorkspaceDialogs";
import { formatDateSafe } from "@/components/my-work/cases/workspace/utils/dateFormatting";
import { getContactDetail, getContactName, parseContactPerson, parseInteractionDocuments } from "@/components/my-work/cases/workspace/utils/parsers";
import { normalizeRichTextValue, richTextToPlain } from "@/components/my-work/cases/workspace/utils/richText";
import { parseTimelineEvents, sanitizeTimelineNote, toTimeSafe } from "@/components/my-work/cases/workspace/utils/timeline";
import { CaseItemDetailPanel } from "@/components/my-work/CaseItemDetailPanel";
import type { TablesUpdate } from "@/integrations/supabase/types";
import type { CaseWorkspaceFilters, CaseWorkspaceSort } from "@/components/my-work/types";
import {
  type TimelineEntry,
  sourceChannelMeta,
  statusOptions,
  interactionTypeOptions,
  priorityOptions,
} from "./myWorkCasesWorkspace/constants";
import { useLinkedDecisions } from "./myWorkCasesWorkspace/useLinkedDecisions";
import { notify } from "@/lib/notify";

export function MyWorkCasesWorkspace() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { currentTenant } = useTenant();
  
  const tenantId = currentTenant?.id;
  const [searchParams, setSearchParams] = useSearchParams();
  const { createCaseItem, deleteCaseItem } = useCaseItems();
  const { caseFileTypes } = useCaseFileTypes();
  const { isHighlighted, highlightRef } = useNotificationHighlight();

  const {
    caseItems,
    setCaseItems,
    caseFiles: allCaseFiles,
    caseFilesById,
    teamUsers,
    loading,
    refreshAll,
    hasMoreItems,
    hasMoreFiles,
    loadMoreItems,
    loadMoreFiles,
    loadingMoreItems,
    loadingMoreFiles,
  } = useCaseWorkspaceData({ tenantId, userId: user?.id });
  const [filters, setFilters] = useState<CaseWorkspaceFilters>({ itemQuery: "", fileQuery: "" });

  const categoryOptions = useMemo(() => {
    const active = caseFileTypes.filter((t) => t.is_active);
    const labels = active
      .map((t) => t.label?.trim() || t.name?.trim())
      .filter((l): l is string => Boolean(l));
    return labels.length > 0 ? labels : ["Allgemein"];
  }, [caseFileTypes]);

  const [isCaseItemDialogOpen, setIsCaseItemDialogOpen] = useState(false);
  const [isCaseFileDialogOpen, setIsCaseFileDialogOpen] = useState(false);
  const [pendingCaseItemLinkId, setPendingCaseItemLinkId] = useState<string | null>(null);
  const [hasHydratedDetailFromUrl, setHasHydratedDetailFromUrl] = useState(false);

  const [detailItemId, setDetailItemId] = useState<string | null>(null);
  const detailTopicIds = useCaseItemTopicIds(detailItemId);
  const workflow = useCaseWorkflow(detailItemId);
  const [detailFileId, setDetailFileId] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<"overview" | "timeline" | "documents">("overview");
  const { editableCaseItem, setEditableCaseItem, updateEdit, deleteTimelineEvent } = useCaseItemEdit();
  const [itemSort, setItemSort] = useState<CaseWorkspaceSort>({
    primary: { key: "received", direction: "desc" },
    secondary: { enabled: false, direction: "asc" },
  });

  // Keyboard focus index for arrow/enter navigation (kept "inactive" until the user interacts)
  const [focusedItemIndex, setFocusedItemIndex] = useState<number>(-1);

  const runAsync = useCallback((action: () => Promise<unknown>) => {
    action().catch((error) => {
      debugConsole.error("Unerwarteter Fehler:", error);
      notify.error("Aktion konnte nicht ausgeführt werden.");
    });
  }, []);

  const applyItemOptimisticUpdate = useCallback(async (itemId: string, updater: (item: CaseItem) => CaseItem, persist: () => PromiseLike<{ error?: unknown } | null>, rollbackMessage: string) => {
    let snapshot: CaseItem[] = [];
    setCaseItems((current) => {
      snapshot = current;
      return current.map((row) => (row.id === itemId ? updater(row) : row));
    });

    const result = await persist();
    if (result?.error) {
      setCaseItems(snapshot);
      notify.error(rollbackMessage);
      return false;
    }
    return true;
  }, [setCaseItems]);

  // Decision integration state
  const [isDecisionCreatorOpen, setIsDecisionCreatorOpen] = useState(false);
  const [decisionCreatorItemId, setDecisionCreatorItemId] = useState<string | null>(null);


  // Jour Fixe meeting selector state
  const [isMeetingSelectorOpen, setIsMeetingSelectorOpen] = useState(false);
  const [meetingSelectorItemId, setMeetingSelectorItemId] = useState<string | null>(null);

  // Delete confirmation state
  const [deleteConfirmItemId, setDeleteConfirmItemId] = useState<string | null>(null);
  const [isItemArchiveOpen, setIsItemArchiveOpen] = useState(false);
  const [isFileArchiveOpen, setIsFileArchiveOpen] = useState(false);
  const [deleteConfirmCaseFileId, setDeleteConfirmCaseFileId] = useState<string | null>(null);
  const [caseFileSheetOpen, setCaseFileSheetOpen] = useState(false);

  const handleDeleteCaseItem = useCallback(async () => {
    if (!deleteConfirmItemId) return;
    const id = deleteConfirmItemId;
    setDeleteConfirmItemId(null);
    const target = caseItems.find((row) => row.id === id);
    if (!target) return;
    // Dieselbe Regel wie die RLS-Policy: löschen darf nur, wer den Vorgang angelegt hat.
    if (!canDeleteCaseItem(target, user?.id)) {
      notify.error("Löschen nicht erlaubt", { description: CASE_DELETE_FORBIDDEN_MESSAGE });
      return;
    }
    const snapshot = caseItems;
    setCaseItems((current) => current.filter((row) => row.id !== id));
    const deleted = await deleteCaseItem(id);
    if (!deleted) {
      // Fehlschlag (RLS, Netzwerk) heißt nicht „gelöscht“: Liste zurücksetzen, Meldung
      // kommt aus dem Hook. Detailansicht bleibt offen, weil nichts gelöscht wurde.
      setCaseItems(snapshot);
      return;
    }
    if (detailItemId === id) {
      setDetailItemId(null);
      setEditableCaseItem(null);
    }
    notify.success("Vorgang gelöscht");
  }, [deleteConfirmItemId, caseItems, user?.id, detailItemId, setEditableCaseItem, setCaseItems, deleteCaseItem]);


  const handleArchiveCaseItem = useCallback(async (item: CaseItem) => {
    const nextStatus = item.status === "archiviert" ? "neu" : "archiviert";
    const ok = await applyItemOptimisticUpdate(
      item.id,
      (row) => ({ ...row, status: nextStatus }),
      () => supabase.from("case_items").update({ status: nextStatus }).eq("id", item.id),
      "Vorgang konnte nicht archiviert werden.",
    );
    if (!ok) return;
    if (nextStatus === "archiviert" && detailItemId === item.id) {
      setDetailItemId(null);
      setEditableCaseItem(null);
    }
    notify.success(nextStatus === "archiviert" ? "Vorgang archiviert." : "Vorgang wiederhergestellt.");
  }, [applyItemOptimisticUpdate, detailItemId, setEditableCaseItem]);

  const handleArchiveCaseFile = useCallback(async (caseFile: CaseFile) => {
    const nextStatus = caseFile.status === "archived" ? "active" : "archived";
    try {
      const { error } = await supabase.from("case_files").update({ status: nextStatus }).eq("id", caseFile.id);
      if (error) throw error;
      if (nextStatus === "archived") {
        setCaseItems((current) => current.map((item) => item.case_file_id === caseFile.id ? { ...item, case_file_id: null } : item));
        if (detailFileId === caseFile.id) setDetailFileId(null);
      }
      notify.success(nextStatus === "archived" ? "Fallakte archiviert." : "Fallakte wiederhergestellt.");
      await refreshAll();
    } catch (error) {
      debugConsole.error("Fallakte konnte nicht archiviert werden", error);
      notify.error("Fallakte konnte nicht archiviert werden.");
    }
  }, [detailFileId, refreshAll, setCaseItems]);


  const handleDeleteCaseFile = useCallback(async (caseFile: CaseFile) => {
    try {
      const { error } = await supabase.from("case_files").delete().eq("id", caseFile.id);
      if (error) throw error;
      setCaseItems((current) => current.map((item) => item.case_file_id === caseFile.id ? { ...item, case_file_id: null } : item));
      if (detailFileId === caseFile.id) setDetailFileId(null);
      notify.success("Fallakte gelöscht.");
      await refreshAll();
    } catch (error) {
      debugConsole.error("Fallakte konnte nicht gelöscht werden", error);
      notify.error("Fallakte konnte nicht gelöscht werden.");
    }
  }, [detailFileId, refreshAll, setCaseItems]);

  const getItemSubject = useCallback((item: CaseItem) => item.subject || item.summary || item.resolution_summary || "Ohne Titel", []);
  const getItemDescription = useCallback((item: CaseItem) => richTextToPlain(item.summary || item.resolution_summary || ""), []);

  const clearActionParam = useCallback(() => {
    setSearchParams((prev) => {
      const params = new URLSearchParams(prev);
      params.delete("action");
      return params;
    }, { replace: true });
  }, [setSearchParams]);

  useEffect(() => {
    const action = searchParams.get("action");
    if (action === "create-caseitem") {
      setPendingCaseItemLinkId(null);
      setIsCaseItemDialogOpen(true);
      clearActionParam();
      return;
    }
    if (action === "create-casefile") {
      setPendingCaseItemLinkId(searchParams.get("caseItemId"));
      setIsCaseFileDialogOpen(true);
      clearActionParam();
    }
  }, [clearActionParam, searchParams]);

  // Load linked decisions for a case item (extracted hook)
  const { linkedDecisions, loadingDecisions, loadLinkedDecisions } = useLinkedDecisions({
    detailItemId,
    runAsync,
  });


  const getAssigneeIds = useCallback((item: CaseItem) => {
    const payloadAssigneeIds = Array.isArray(item.intake_payload?.assignee_ids)
      ? item.intake_payload.assignee_ids.filter((id): id is string => typeof id === "string" && id.length > 0)
      : [];
    const merged = [...payloadAssigneeIds];
    if (item.owner_user_id && !merged.includes(item.owner_user_id)) merged.unshift(item.owner_user_id);
    return Array.from(new Set(merged));
  }, []);

  const getCategory = useCallback((item: CaseItem) => {
    const value = item.intake_payload?.category;
    return typeof value === "string" ? value : "";
  }, []);

  const activeCaseItems = useMemo(() => caseItems.filter((item) => item.status !== "archiviert"), [caseItems]);
  const archivedCaseItems = useMemo(() => caseItems.filter((item) => item.status === "archiviert"), [caseItems]);

  const filteredCaseItems = useMemo(() => {
    const query = filters.itemQuery.trim().toLowerCase();
    if (!query) return activeCaseItems;
    return activeCaseItems.filter((item) => {
      const linkedFile = item.case_file_id ? caseFilesById[item.case_file_id] : null;
      const category = getCategory(item);
      return [item.subject, item.summary, item.resolution_summary, item.source_channel, item.status, item.priority, category]
        .concat(linkedFile ? [linkedFile.title, linkedFile.reference_number] : [])
        .filter(Boolean)
        .some((v) => v!.toLowerCase().includes(query));
    });
  }, [activeCaseItems, caseFilesById, filters.itemQuery, getCategory]);

  const [triageFilter, setTriageFilter] = useState<TriageFilter>("mine");
  const [handoverOpen, setHandoverOpen] = useState(false);
  const { isAdmin: canHandover } = useResolvedUserRole();
  const triageCounts = useMemo(() => countTriage(filteredCaseItems, user?.id ?? null), [filteredCaseItems, user?.id]);

  const sortedCaseItemsBase = useMemo(() => {
    const priorityRank: Record<string, number> = { low: 1, medium: 2, high: 3, urgent: 4 };
    const primaryDirectionFactor = itemSort.primary.direction === "asc" ? 1 : -1;
    const secondaryDirectionFactor = itemSort.secondary.direction === "asc" ? 1 : -1;

    return filteredCaseItems.filter((item) => matchesTriage(item, triageFilter, user?.id ?? null)).sort((a, b) => {
      const aAssignee = getAssigneeIds(a).map((id) => teamUsers.find((member) => member.id === id)?.name || "").join(", ");
      const bAssignee = getAssigneeIds(b).map((id) => teamUsers.find((member) => member.id === id)?.name || "").join(", ");

      // Primary sort
      const aValue: string | number = {
        channel: sourceChannelMeta[a.source_channel || ""]?.label || a.source_channel || "",
        subject: getItemSubject(a),
        description: getItemDescription(a),
        status: statusOptions.find((option) => option.value === a.status)?.label || a.status || "Neu",
        received: toTimeSafe(a.source_received_at),
        due: toTimeSafe(a.due_at),
        category: getCategory(a),
        priority: priorityRank[a.priority || ""] || 0,
        assignee: aAssignee,
      }[itemSort.primary.key];

      const bValue: string | number = {
        channel: sourceChannelMeta[b.source_channel || ""]?.label || b.source_channel || "",
        subject: getItemSubject(b),
        description: getItemDescription(b),
        status: statusOptions.find((option) => option.value === b.status)?.label || b.status || "Neu",
        received: toTimeSafe(b.source_received_at),
        due: toTimeSafe(b.due_at),
        category: getCategory(b),
        priority: priorityRank[b.priority || ""] || 0,
        assignee: bAssignee,
      }[itemSort.primary.key];

      let primaryResult: number;
      if (typeof aValue === "number" && typeof bValue === "number") {
        primaryResult = (aValue - bValue) * primaryDirectionFactor;
      } else {
        primaryResult = String(aValue).localeCompare(String(bValue), "de", { sensitivity: "base" }) * primaryDirectionFactor;
      }

      // If primary values are equal and secondary sort is enabled, sort by assignee
      if (primaryResult === 0 && itemSort.secondary.enabled) {
        return aAssignee.localeCompare(bAssignee, "de", { sensitivity: "base" }) * secondaryDirectionFactor;
      }

      return primaryResult;
    });
  }, [caseFilesById, filteredCaseItems, getAssigneeIds, getCategory, getItemDescription, getItemSubject, itemSort, teamUsers, triageFilter, user?.id]);
  // Wiedervorlagen stehen in der Liste unten in einem eigenen Abschnitt.
  const sortedCaseItems = useMemo(() => [...sortedCaseItemsBase.filter((i) => !isOnResubmission(i)), ...sortedCaseItemsBase.filter((i) => isOnResubmission(i))], [sortedCaseItemsBase]);

  const toggleSort = useCallback((key: CaseItemSortKey, direction: SortDirection) => {
    setItemSort((prev) => 
      prev.primary.key === key && prev.primary.direction === direction 
        ? prev 
        : { ...prev, primary: { key, direction } }
    );
  }, []);

  const toggleSecondarySort = useCallback(() => {
    setItemSort((prev) => ({
      ...prev,
      secondary: { ...prev.secondary, enabled: !prev.secondary.enabled },
    }));
  }, []);

  const toggleSecondaryDirection = useCallback(() => {
    setItemSort((prev) => ({
      ...prev,
      secondary: {
        ...prev.secondary,
        direction: prev.secondary.direction === "asc" ? "desc" : "asc",
      },
    }));
  }, []);

  const isSortActive = useCallback(
    (key: CaseItemSortKey, direction: SortDirection) => 
      itemSort.primary.key === key && itemSort.primary.direction === direction,
    [itemSort.primary.direction, itemSort.primary.key],
  );

  const sortButtonClass = useCallback(
    (key: CaseItemSortKey, direction: SortDirection) => cn(
      "rounded p-0.5 opacity-0 transition-all group-hover:opacity-100 hover:bg-muted",
      isSortActive(key, direction) && "bg-primary/15 text-primary opacity-100",
    ),
    [isSortActive],
  );

  const activeCaseFiles = useMemo(() => allCaseFiles.filter((cf) => cf.status !== "archived"), [allCaseFiles]);
  const archivedCaseFiles = useMemo(() => allCaseFiles.filter((cf) => cf.status === "archived"), [allCaseFiles]);

  const filteredCaseFiles = useMemo(() => {
    const query = filters.fileQuery.trim().toLowerCase();
    if (!query) return activeCaseFiles;
    return activeCaseFiles.filter((cf) =>
      [cf.title, cf.reference_number, cf.status, cf.current_status_note, cf.case_type]
        .filter(Boolean)
        .some((v) => v!.toLowerCase().includes(query)),
    );
  }, [activeCaseFiles, filters.fileQuery]);

  const { recentCaseFiles, groupedCaseFiles } = useMemo(() => {
    const sorted = [...filteredCaseFiles].sort((a, b) =>
      new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
    );
    const recent = sorted.slice(0, 5);
    const rest = sorted.slice(5);
    const groups: Record<string, CaseFile[]> = {};
    for (const cf of rest) {
      const key = cf.case_type || "sonstige";
      if (!groups[key]) groups[key] = [];
      groups[key].push(cf);
    }
    return { recentCaseFiles: recent, groupedCaseFiles: groups };
  }, [filteredCaseFiles]);

  const linkedItemsCountByFile = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const item of caseItems) {
      if (item.case_file_id) {
        counts[item.case_file_id] = (counts[item.case_file_id] || 0) + 1;
      }
    }
    return counts;
  }, [caseItems]);

  const defaultAssigneeId = user?.id ?? null;

  const getStatusMeta = useCallback((status: string | null) => {
    return statusOptions.find((option) => option.value === status) || {
      value: status || "neu",
      label: status || "Neu",
      dotColor: "bg-muted-foreground",
      badgeClass: "border-muted-foreground/40 text-muted-foreground",
    };
  }, []);

  const persistAssignees = async (item: CaseItem, assigneeIds: string[]) => {
    const payload = {
      ...(item.intake_payload || {}),
      assignee_ids: assigneeIds,
      category: getCategory(item),
    };
    const ownerUserId = assigneeIds[0] || null;

    await applyItemOptimisticUpdate(
      item.id,
      (row) => ({ ...row, owner_user_id: ownerUserId, intake_payload: payload }),
      () => supabase.from("case_items").update({ owner_user_id: ownerUserId, intake_payload: asJson(payload) }).eq("id", item.id),
      "Zuweisung konnte nicht gespeichert werden.",
    );
  };

  const handleAssigneeToggle = async (item: CaseItem, memberId: string, checked: boolean) => {
    const current = getAssigneeIds(item);
    const next = checked ? Array.from(new Set([...current, memberId])) : current.filter((id) => id !== memberId);
    await persistAssignees(item, next);
  };

  // --- Quick action handlers ---

  const handleQuickStatusChange = async (item: CaseItem, newStatus: string) => {
    const ok = await applyItemOptimisticUpdate(
      item.id,
      (row) => ({ ...row, status: newStatus as CaseItem["status"] }),
      () => supabase.from("case_items").update({ status: newStatus }).eq("id", item.id),
      "Status konnte nicht geändert werden.",
    );
    if (ok) notify.success(`Status auf "${statusOptions.find((s) => s.value === newStatus)?.label || newStatus}" gesetzt.`);
  };

  const handleQuickPriorityChange = async (item: CaseItem, newPriority: string) => {
    const ok = await applyItemOptimisticUpdate(
      item.id,
      (row) => ({ ...row, priority: newPriority as CaseItem["priority"] }),
      () => supabase.from("case_items").update({ priority: newPriority }).eq("id", item.id),
      "Priorität konnte nicht geändert werden.",
    );
    if (ok) notify.success(`Priorität auf "${priorityOptions.find((p) => p.value === newPriority)?.label || newPriority}" gesetzt.`);
  };


  const actorName = () => teamUsers.find((u) => u.id === user?.id)?.name ?? undefined;
  const makeSystemEvent = (title: string, note?: string): TimelineEvent => ({
    id: crypto.randomUUID(), type: "system", title, note, timestamp: new Date().toISOString(), actorName: actorName(),
  });
  const buildSystemEvents = (item: CaseItem, patch: BallPatch): TimelineEvent[] =>
    ballChangeEvents(item, patch, (id) => (id ? teamUsers.find((u) => u.id === id)?.name ?? null : null)).map((e) => ({ ...makeSystemEvent(e.title, e.note), responsibleName: e.responsibleName }));
  /** Hängt einen einzelnen Systemeintrag (Brief, Jour fixe, Entscheidung …) an den Verlauf an. */
  const logSystemEvent = async (item: CaseItem, title: string, note?: string) => {
    const event = makeSystemEvent(title, note);
    const intakePayload = { ...item.intake_payload, timeline_events: [...parseTimelineEvents(item.intake_payload), event] };
    const ok = await applyItemOptimisticUpdate(
      item.id,
      (row) => ({ ...row, intake_payload: intakePayload }),
      () => supabase.from("case_items").update({ intake_payload: intakePayload as unknown as TablesUpdate<"case_items">["intake_payload"] }).eq("id", item.id),
      "Verlaufseintrag konnte nicht gespeichert werden.",
    );
    if (ok && detailItemId === item.id) setEditableCaseItem((prev) => prev ? { ...prev, timelineEvents: [...prev.timelineEvents, event] } : prev);
  };

  // Wiedervorlage fällig: einmal im Verlauf vermerken, wenn ein Vorgang zurückkehrt.
  const dueLoggedRef = useRef<string | null>(null);
  useEffect(() => {
    const item = caseItems.find((i) => i.id === detailItemId);
    if (!item || dueLoggedRef.current === item.id || isOnResubmission(item) || !item.next_action_label?.trim() || !item.next_action_due_at) return;
    const events = parseTimelineEvents(item.intake_payload).filter((e) => e.type === "system");
    const lastResub = [...events].reverse().find((e) => e.title === "Auf Wiedervorlage gelegt" || e.title.endsWith(" + Wiedervorlage") || e.title === "Wiedervorlage fällig");
    if (!lastResub || lastResub.title === "Wiedervorlage fällig") return;
    dueLoggedRef.current = item.id;
    void logSystemEvent(item, "Wiedervorlage fällig", item.next_action_label);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detailItemId, caseItems]);

  const handleBallChange = async (item: CaseItem, rawPatch: BallPatch) => {
    const autoPatch = withAutoDeadline(item, rawPatch);
    const systemEvents = buildSystemEvents(item, autoPatch);
    const intakePayload = systemEvents.length
      ? { ...item.intake_payload, timeline_events: [...parseTimelineEvents(item.intake_payload), ...systemEvents] }
      : null;
    const patch = intakePayload ? { ...autoPatch, intake_payload: intakePayload } : autoPatch;
    const ok = await applyItemOptimisticUpdate(
      item.id,
      (row) => ({ ...row, ...patch }),
      () => supabase.from("case_items").update({ ...autoPatch, ...(intakePayload ? { intake_payload: intakePayload as unknown as TablesUpdate<"case_items">["intake_payload"] } : {}) }).eq("id", item.id),
      "Änderung konnte nicht gespeichert werden.",
    );
    if (ok) void queryClient.invalidateQueries({ queryKey: ["case-workflow"] });
    if (ok && systemEvents.length && detailItemId === item.id) setEditableCaseItem((prev) => prev ? { ...prev, timelineEvents: [...prev.timelineEvents, ...systemEvents] } : prev);
    if (ok && patch.ball_owner) notify.success(`Am Zug: ${ballMeta(patch.ball_owner).label}${patch.next_action_due_at && !rawPatch.next_action_due_at ? " · Fristvorschlag gesetzt" : ""}`);
  };

  const handleHandover = async (ids: string[], toUserId: string) => {
    const snapshot = caseItems;
    setCaseItems((current) => current.map((row) => (ids.includes(row.id) ? { ...row, next_action_assignee_id: toUserId } : row)));
    const { error } = await supabase.rpc("handover_case_items", { p_item_ids: ids, p_to_user_id: toUserId });
    void queryClient.invalidateQueries({ queryKey: ["case-handover-log"] });
    if (error) {
      setCaseItems(snapshot);
      notify.error("Übergabe fehlgeschlagen.");
      return;
    }
    const toName = teamUsers.find((u) => u.id === toUserId)?.name ?? "Vertretung";
    for (const id of ids) { const row = snapshot.find((r) => r.id === id); if (row) await logSystemEvent({ ...row, next_action_assignee_id: toUserId }, "An Vertretung übergeben", toName); }
    notify.success(`${ids.length} Vorgänge an ${teamUsers.find((u) => u.id === toUserId)?.name ?? "Vertretung"} übergeben.`);
  };

  const handleQuickVisibilityChange = async (item: CaseItem, nextPublic: boolean) => {
    const ok = await applyItemOptimisticUpdate(
      item.id,
      (row) => ({ ...row, visible_to_all: nextPublic }),
      () => supabase.from("case_items").update({ visible_to_all: nextPublic }).eq("id", item.id),
      "Sichtbarkeit konnte nicht geändert werden.",
    );
    if (ok) notify.success(nextPublic ? "Vorgang ist jetzt öffentlich." : "Vorgang ist jetzt nicht öffentlich.");
  };

  const handleQuickLinkToFile = async (item: CaseItem, caseFileId: string) => {
    const ok = await applyItemOptimisticUpdate(
      item.id,
      (row) => ({ ...row, case_file_id: caseFileId }),
      () => supabase.from("case_items").update({ case_file_id: caseFileId }).eq("id", item.id),
      "Verknüpfung konnte nicht erstellt werden.",
    );
    if (!ok) return;
    const file = caseFilesById[caseFileId];
    notify.success(`Vorgang mit "${file?.title || "Akte"}" verknüpft.`);
  };

  const handleUnlinkFromFile = async (item: CaseItem) => {
    const ok = await applyItemOptimisticUpdate(
      item.id,
      (row) => ({ ...row, case_file_id: null }),
      () => supabase.from("case_items").update({ case_file_id: null }).eq("id", item.id),
      "Verknüpfung konnte nicht gelöst werden.",
    );
    if (ok) notify.success("Verknüpfung zur Akte gelöst.");
  };

  const handleDragEnd = (result: DropResult) => {
    const { destination, draggableId } = result;
    if (!destination) return;
    const droppableId = destination.droppableId;
    if (!droppableId.startsWith("casefile-")) return;
    const caseFileId = droppableId.replace("casefile-", "");
    const item = caseItems.find((i) => i.id === draggableId);
    if (!item) return;
    if (item.case_file_id === caseFileId) return;
    runAsync(() => handleQuickLinkToFile(item, caseFileId));
  };

  const openCaseItemDetail = useCallback((item: CaseItem) => {
    setDetailItemId(item.id);
    setDetailFileId(null);
    setDetailTab("overview");
    setEditableCaseItem({
      subject: item.subject || "",
      summary: item.summary || item.resolution_summary || "",
      status: item.status || "neu",
      completionNote: item.completion_note || "",
      completedAt: formatDateSafe(item.completed_at, "yyyy-MM-dd", "", { warnKey: `${item.id}:completed_at`, warnItemId: item.id, warnField: "completed_at" }),
      sourceReceivedAt: formatDateSafe(item.source_received_at, "yyyy-MM-dd", "", { warnKey: `${item.id}:source_received_at`, warnItemId: item.id, warnField: "source_received_at" }),
      dueAt: formatDateSafe(item.due_at, "yyyy-MM-dd", "", { warnKey: `${item.id}:due_at`, warnItemId: item.id, warnField: "due_at" }),
      category: getCategory(item),
      priority: item.priority || "medium",
      assigneeIds: getAssigneeIds(item),
      visibleToAll: item.visible_to_all === true,
      timelineEvents: parseTimelineEvents(item.intake_payload),
      interactionDocuments: parseInteractionDocuments(item.intake_payload),
      interactionType: "",
      interactionContact: getContactDetail(item.intake_payload) || getContactName(item.intake_payload),
      interactionDateTime: "",
      interactionNote: "",
      contactPerson: [getContactName(item.intake_payload), getContactDetail(item.intake_payload)].filter(Boolean).join(" · "),
      contactEmail: (item.intake_payload as Record<string, unknown>)?.contact_email as string || "",
      contactPhone: (item.intake_payload as Record<string, unknown>)?.contact_phone as string || "",
      selectedContactId: ((item.intake_payload as Record<string, unknown>)?.matched_contact_id as string) || (item as Record<string, unknown>).contact_id as string || null,
    });
  }, [getAssigneeIds, getCategory, setEditableCaseItem]);

  const openedCaseLinkRef = useRef<string | null>(null);
  const pendingCaseLinkRef = useRef<string | null>(null);
  useEffect(() => {
    const requestedId = searchParams.get("caseItemId");
    if (!requestedId) { openedCaseLinkRef.current = null; pendingCaseLinkRef.current = null; return; }
    if (searchParams.get("highlight") === requestedId) pendingCaseLinkRef.current = requestedId;
    if (pendingCaseLinkRef.current !== requestedId || openedCaseLinkRef.current === requestedId) return;
    const requestedItem = caseItems.find((item) => item.id === requestedId);
    if (!requestedItem) {
      if (!loading && hasMoreItems && !loadingMoreItems) runAsync(loadMoreItems);
      return;
    }
    openedCaseLinkRef.current = requestedId;
    setTriageFilter("all");
    setFilters((prev) => prev.itemQuery ? { ...prev, itemQuery: "" } : prev);
    openCaseItemDetail(requestedItem);
    if (searchParams.get("highlight") !== requestedId) setSearchParams((prev) => { const next = new URLSearchParams(prev); next.set("highlight", requestedId); return next; }, { replace: true });
    setHasHydratedDetailFromUrl(true);
  }, [searchParams, caseItems, loading, hasMoreItems, loadingMoreItems, loadMoreItems, runAsync, openCaseItemDetail, setSearchParams]);

  const handleSelectCaseItem = (item: CaseItem) => {
    if (detailItemId === item.id) {
      setDetailItemId(null);
      setEditableCaseItem(null);
      return;
    }

    openCaseItemDetail(item);
  };

  useEffect(() => {
    if (hasHydratedDetailFromUrl) return;

    const caseItemIdFromUrl = searchParams.get("caseItemId");
    if (caseItemIdFromUrl) {
      const matchedItem = caseItems.find((item) => item.id === caseItemIdFromUrl);
      if (matchedItem) {
        openCaseItemDetail(matchedItem);
      } else if (!loading && hasMoreItems && !loadingMoreItems && pendingCaseLinkRef.current !== caseItemIdFromUrl) {
        runAsync(loadMoreItems);
      }
      if (matchedItem || (!loading && !hasMoreItems)) {
        setHasHydratedDetailFromUrl(true);
      }
      return;
    }

    const caseFileIdFromUrl = searchParams.get("caseFileId");
    if (caseFileIdFromUrl) {
      const matchedCaseFile = allCaseFiles.find((caseFile) => caseFile.id === caseFileIdFromUrl);
      if (matchedCaseFile) {
        setDetailFileId(matchedCaseFile.id);
        setDetailItemId(null);
      }
      if (matchedCaseFile || !loading) {
        setHasHydratedDetailFromUrl(true);
      }
      return;
    }

    if (!loading && caseItems.length > 0) {
      const latestItem = [...caseItems].sort((a, b) => {
        const aTs = new Date(a.source_received_at || a.updated_at || 0).getTime();
        const bTs = new Date(b.source_received_at || b.updated_at || 0).getTime();
        return bTs - aTs;
      })[0];
      if (latestItem) openCaseItemDetail(latestItem);
    }
    setHasHydratedDetailFromUrl(true);
  }, [allCaseFiles, caseItems, hasHydratedDetailFromUrl, loading, hasMoreItems, loadingMoreItems, loadMoreItems, runAsync, openCaseItemDetail, searchParams]);

  useEffect(() => {
    if (!hasHydratedDetailFromUrl) return;

    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      const currentCaseItemId = next.get("caseItemId");
      const currentCaseFileId = next.get("caseFileId");
      const nextCaseItemId = detailItemId;
      const nextCaseFileId = detailItemId ? null : detailFileId;

      if (nextCaseItemId) {
        next.set("caseItemId", nextCaseItemId);
      } else {
        next.delete("caseItemId");
      }

      if (nextCaseFileId) {
        next.set("caseFileId", nextCaseFileId);
      } else {
        next.delete("caseFileId");
      }

      const changed = currentCaseItemId !== nextCaseItemId || currentCaseFileId !== nextCaseFileId;
      return changed ? next : prev;
    }, { replace: true });
  }, [detailFileId, detailItemId, hasHydratedDetailFromUrl, setSearchParams]);

  useEffect(() => {
    setFocusedItemIndex((prev) => {
      if (!sortedCaseItems.length) return -1;
      if (prev < 0) return -1;
      return Math.min(prev, sortedCaseItems.length - 1);
    });
  }, [sortedCaseItems.length]);

  const handleListKeyDown = useCallback((event: KeyboardEvent<HTMLDivElement>) => {
    if (!sortedCaseItems.length) return;

    if (event.key === "ArrowDown") {
      event.preventDefault();
      setFocusedItemIndex((prev) => (prev < 0 ? 0 : Math.min(prev + 1, sortedCaseItems.length - 1)));
      return;
    }

    if (event.key === "ArrowUp") {
      event.preventDefault();
      setFocusedItemIndex((prev) => (prev < 0 ? sortedCaseItems.length - 1 : Math.max(prev - 1, 0)));
      return;
    }

    if (event.key === "Enter") {
      event.preventDefault();
      const index = focusedItemIndex < 0 ? 0 : focusedItemIndex;
      const item = sortedCaseItems[index];
      if (item) handleSelectCaseItem(item);
    }
  }, [focusedItemIndex, sortedCaseItems]);

  const handleSelectCaseFile = (cf: CaseFile) => {
    setDetailFileId(cf.id);
    setDetailItemId(null);
  };

  const handleCreateCaseItem = () => {
    setPendingCaseItemLinkId(null);
    setIsCaseItemDialogOpen(true);
  };

  const handleCreateCaseFile = (caseItemId?: string) => {
    setPendingCaseItemLinkId(caseItemId ?? null);
    setIsCaseFileDialogOpen(true);
  };

  const handleCaseItemCreated = async (newCaseItemId: string) => {
    await refreshAll();
    setDetailItemId(newCaseItemId);
  };

  const handleCaseFileCreated = async (newCaseFileId: string) => {
    if (pendingCaseItemLinkId) {
      await supabase
        .from("case_items")
        .update({ case_file_id: newCaseFileId, case_scale: "large" })
        .eq("id", pendingCaseItemLinkId);
    }
    await refreshAll();
    if (pendingCaseItemLinkId) {
      setDetailItemId(pendingCaseItemLinkId);
    } else {
      setDetailFileId(newCaseFileId);
    }
    setPendingCaseItemLinkId(null);
  };

  const detailItem = useMemo(() => {
    if (!detailItemId) return null;
    return caseItems.find((i) => i.id === detailItemId) || null;
  }, [caseItems, detailItemId]);

  const priorityMeta = useCallback((priority: string | null) => {
    switch (priority) {
      case "low":
        return { color: "text-palette-green", label: "Niedrig" };
      case "high":
      case "urgent":
        return { color: "text-palette-red", label: priority === "urgent" ? "Dringend" : "Hoch" };
      case "medium":
      default:
        return { color: "text-palette-amber", label: "Mittel" };
    }
  }, []);

  const getInitials = (name: string) => {
    const parts = name.trim().split(" ").filter(Boolean);
    return parts.slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "?";
  };


  const formatInteractionTimestamp = useCallback((value: string) => {
    if (!value) return new Date().toISOString();
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return new Date().toISOString();
    return parsed.toISOString();
  }, []);

  const handleAddInteraction = useCallback(async (files: File[] = []) => {
    if (!editableCaseItem || !detailItemId || !tenantId) return false;
    if (!editableCaseItem.interactionType) {
      notify.error("Bitte zuerst eine Interaktion auswählen.");
      return false;
    }
    const typeMeta = interactionTypeOptions.find((opt) => opt.value === editableCaseItem.interactionType);
    const contact = editableCaseItem.interactionContact.trim();
    const fallbackTypeLabel = typeMeta?.label || "Interaktion";

    let title = fallbackTypeLabel;
    let uploadedDocuments: CaseItemInteractionDocument[] = [];

    if (editableCaseItem.interactionType === "dokument") {
      if (!currentTenant?.id || !user?.id) {
        notify.error("Dokument-Upload ist aktuell nicht verfügbar.");
        return false;
      }
      if (files.length === 0) {
        notify.error("Bitte mindestens ein Dokument auswählen.");
        return false;
      }

      const uploaded: CaseItemInteractionDocument[] = [];
      for (const file of files) {
        const fileExt = file.name.split(".").pop();
        const storagePath = `${user.id}/${Date.now()}-${Math.random().toString(36).slice(2)}${fileExt ? `.${fileExt}` : ""}`;

        const { error: uploadError } = await supabase.storage.from("documents").upload(storagePath, file);
        if (uploadError) {
          notify.error(`Upload fehlgeschlagen: ${file.name}`);
          return false;
        }

        const { data: documentRow, error: insertError } = await supabase
          .from("documents")
          .insert({
            user_id: user.id,
            tenant_id: currentTenant.id,
            title: file.name,
            file_name: file.name,
            file_path: storagePath,
            file_size: file.size,
            file_type: file.type || null,
          })
          .select("id, title, file_name, file_path")
          .single();

        if (insertError || !documentRow) {
          notify.error(`Dokument konnte nicht gespeichert werden: ${file.name}`);
          return false;
        }

        uploaded.push({
          id: documentRow.id,
          title: documentRow.title,
          fileName: documentRow.file_name,
          filePath: documentRow.file_path,
          uploadedBy: user.id,
          uploadedByName: teamUsers.find((member) => member.id === user.id)?.name || null,
          uploadedAt: new Date().toISOString(),
          documentDate: editableCaseItem.interactionDateTime ? formatInteractionTimestamp(editableCaseItem.interactionDateTime) : null,
          shortText: normalizeRichTextValue(editableCaseItem.interactionNote),
        });
      }

      uploadedDocuments = uploaded;
    } else if (editableCaseItem.interactionType === "anruf") {
      title = `Telefonat mit ${contact || "unbekannt"}`;
    } else if (editableCaseItem.interactionType === "mail") {
      title = `E-Mail mit ${contact || "unbekannt"}`;
    } else if (contact) {
      title = `${fallbackTypeLabel} mit ${contact}`;
    }

    const nextTimelineEvents = editableCaseItem.interactionType === "dokument"
      ? editableCaseItem.timelineEvents
      : [...editableCaseItem.timelineEvents, {
        id: crypto.randomUUID(),
        type: "interaktion" as const,
        title,
        note: normalizeRichTextValue(editableCaseItem.interactionNote) || undefined,
        interactionType: editableCaseItem.interactionType as TimelineEvent["interactionType"],
        timestamp: formatInteractionTimestamp(editableCaseItem.interactionDateTime),
      }];
    const nextInteractionDocuments = uploadedDocuments.length > 0
      ? [...editableCaseItem.interactionDocuments, ...uploadedDocuments].sort((a, b) => a.title.localeCompare(b.title, "de", { sensitivity: "base" }))
      : editableCaseItem.interactionDocuments;
    const nextIntakePayload = {
      ...((detailItem?.intake_payload as unknown as Record<string, unknown> | null | undefined) ?? {}),
      timeline_events: nextTimelineEvents,
      interaction_documents: nextInteractionDocuments,
    };

    // Interaktion sofort persistieren, damit sie nicht vom globalen „Speichern“ abhängt.
    const saved = await applyItemOptimisticUpdate(
      detailItemId,
      (row) => ({ ...row, intake_payload: nextIntakePayload as unknown as CaseItem["intake_payload"] }),
      () => supabase.from("case_items").update({ intake_payload: nextIntakePayload as unknown as TablesUpdate<"case_items">["intake_payload"] }).eq("id", detailItemId).eq("tenant_id", tenantId),
      "Interaktion konnte nicht gespeichert werden.",
    );
    if (!saved) return false;

    updateEdit({
      timelineEvents: nextTimelineEvents,
      interactionDocuments: nextInteractionDocuments,
      interactionContact: "",
      interactionDateTime: "",
      interactionNote: "",
    });
    notify.success(
      editableCaseItem.interactionType === "dokument"
        ? (uploadedDocuments.length > 1 ? `${uploadedDocuments.length} Dokumente hinzugefügt.` : "Dokument hinzugefügt.")
        : "Interaktion gespeichert.",
    );
    return true;
  }, [applyItemOptimisticUpdate, currentTenant?.id, detailItem, detailItemId, editableCaseItem, formatInteractionTimestamp, teamUsers, tenantId, updateEdit, user?.id]);

  const handleRequestDecision = useCallback(() => {
    if (!editableCaseItem || !detailItemId) return;
    // Open the decision creator dialog with pre-filled data
    setDecisionCreatorItemId(detailItemId);
    setIsDecisionCreatorOpen(true);
  }, [editableCaseItem, detailItemId]);

  const handleDecisionCreated = useCallback(async (decisionId: string) => {
    if (!detailItemId || !editableCaseItem) return;
    // Set status to "entscheidung_abwartend" and add timeline event
    const previousStatus = editableCaseItem.status;
    setEditableCaseItem((prev) => prev ? {
      ...prev,
      status: "entscheidung_abwartend",
      timelineEvents: [...prev.timelineEvents, {
        id: typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`,
        type: "entscheidung" as const,
        title: "Entscheidung erstellt",
        note: `Vorheriger Status: ${getStatusMeta(previousStatus).label}`,
        timestamp: new Date().toISOString(),
        statusValue: previousStatus,
      }],
    } : prev);
    setCaseItems((prev) => prev.map((row) => row.id === detailItemId ? { ...row, status: "entscheidung_abwartend" as CaseItem['status'] } : row));
    // Reload decisions for this item
    await loadLinkedDecisions(detailItemId);
    void queryClient.invalidateQueries({ queryKey: ["case-workflow"] });
  }, [detailItemId, editableCaseItem, getStatusMeta, loadLinkedDecisions, setCaseItems, queryClient]);

  const handleDecisionReceived = useCallback(() => {
    if (!editableCaseItem || editableCaseItem.status !== "entscheidung_abwartend") return;
    const decisionEvent = [...editableCaseItem.timelineEvents].reverse().find((event) => event.type === "entscheidung" && event.statusValue);
    const fallback = "in_klaerung";
    const restoredStatus = decisionEvent?.statusValue || fallback;
    setEditableCaseItem((prev) => prev ? {
      ...prev,
      status: restoredStatus,
      timelineEvents: [...prev.timelineEvents, {
        id: typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`,
        type: "status",
        title: "Entscheidung eingegangen",
        note: `Status zurück auf ${getStatusMeta(restoredStatus).label}`,
        timestamp: new Date().toISOString(),
        statusValue: restoredStatus,
      }],
    } : prev);
    if (detailItemId) {
      setCaseItems((prev) => prev.map((row) => row.id === detailItemId ? { ...row, status: restoredStatus as CaseItem['status'] } : row));
    }
  }, [detailItemId, editableCaseItem, getStatusMeta, setCaseItems]);

  const timelineEntries = useMemo<TimelineEntry[]>(() => {
    if (!editableCaseItem) return [];
    const entries: TimelineEntry[] = [];
    const responsibleName = teamUsers.find((member) => member.id === (detailItem?.next_action_assignee_id ?? editableCaseItem.assigneeIds[0]))?.name;
    if (editableCaseItem.sourceReceivedAt) {
      entries.push({
        id: "source-received",
        timestamp: `${editableCaseItem.sourceReceivedAt}T08:00:00`,
        title: "Eingang",
        actorName: responsibleName,
        accentClass: "bg-palette-blue",
        icon: Inbox,
      });
    }
    if (editableCaseItem.dueAt) {
      entries.push({
        id: "due-at",
        timestamp: `${editableCaseItem.dueAt}T18:00:00`,
        title: "Frist",
        actorName: responsibleName,
        accentClass: "bg-palette-amber",
        icon: Timer,
      });
    }

    entries.push(...mergeStepChangeEvents(editableCaseItem.timelineEvents).map((event) => ({
      id: event.id,
      timestamp: event.timestamp,
      title: event.title,
      note: event.note,
      safeNoteHtml: sanitizeTimelineNote(event.note),
      documents: event.documents,
      accentClass: event.type === "system" ? "bg-muted-foreground/60" : "bg-primary",
      icon: event.type === "entscheidung" ? Gavel : event.type === "system" ? History : interactionTypeOptions.find((option) => option.value === event.interactionType)?.icon,
      actorName: event.responsibleName ?? event.actorName ?? responsibleName,
      isSystem: event.type === "system",
      canDelete: event.type !== "system",
      onDelete: () => deleteTimelineEvent(event.id),
    })));

    entries.push(...(workflow.data?.events ?? []).map((event) => ({
      ...event, actorName: event.actorName ?? responsibleName, safeNoteHtml: sanitizeTimelineNote(event.note), accentClass: "bg-muted-foreground/60", icon: History, isSystem: true,
    })));

    return entries.sort((a, b) => toTimeSafe(a.timestamp) - toTimeSafe(b.timestamp));
  }, [deleteTimelineEvent, detailItem, editableCaseItem, workflow.data, teamUsers]);


  const handleDownloadInteractionDocument = useCallback(async (document: CaseItemInteractionDocument) => {
    const { data, error } = await supabase.storage.from("documents").download(document.filePath);
    if (error || !data) {
      notify.error("Dokument konnte nicht heruntergeladen werden.");
      return;
    }

    const url = URL.createObjectURL(data);
    const link = window.document.createElement("a");
    link.href = url;
    link.download = document.fileName || document.title || "dokument";
    window.document.body.appendChild(link);
    link.click();
    window.document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }, []);

  const handleRenameInteractionDocument = useCallback(async (documentId: string, title: string) => {
    if (!title.trim()) {
      notify.error("Bitte einen Dokumentnamen eingeben.");
      return;
    }

    const target = editableCaseItem?.interactionDocuments.find((doc) => doc.id === documentId);
    if (!target) return;

    const { error } = await supabase.from("documents").update({ title: title.trim() }).eq("id", documentId);
    if (error) {
      notify.error("Dokumentname konnte nicht aktualisiert werden.");
      return;
    }

    updateEdit({
      interactionDocuments: editableCaseItem!.interactionDocuments
        .map((doc) => (doc.id === documentId ? { ...doc, title: title.trim() } : doc))
        .sort((a, b) => a.title.localeCompare(b.title, "de", { sensitivity: "base" })),
    });
    notify.success("Dokumentname aktualisiert.");
  }, [editableCaseItem, updateEdit]);

  const handleDeleteInteractionDocument = useCallback(async (documentId: string) => {
    const target = editableCaseItem?.interactionDocuments.find((doc) => doc.id === documentId);
    if (!target) return;

    await supabase.storage.from("documents").remove([target.filePath]);
    const { error } = await supabase.from("documents").delete().eq("id", documentId);
    if (error) {
      notify.error("Dokument konnte nicht gelöscht werden.");
      return;
    }

    updateEdit({ interactionDocuments: editableCaseItem!.interactionDocuments.filter((doc) => doc.id !== documentId) });
    notify.success("Dokument gelöscht.");
  }, [editableCaseItem, updateEdit]);

  const handleUpdateInteractionDocumentMeta = useCallback((documentId: string, patch: { shortText?: string | null; documentDate?: string | null }) => {
    if (!editableCaseItem) return;
    updateEdit({
      interactionDocuments: editableCaseItem.interactionDocuments.map((doc) => (doc.id === documentId ? { ...doc, ...patch } : doc)),
    });
  }, [editableCaseItem, updateEdit]);

  const handleCaseItemSave = async () => {
    if (!detailItemId || !editableCaseItem) return;
    if (editableCaseItem.status === "erledigt" && (!editableCaseItem.completionNote.trim() || !editableCaseItem.completedAt)) {
      notify.error("Für den Status „Erledigt“ sind Abschlussnotiz und Abgeschlossen am Pflichtfelder.");
      return;
    }

    const { contactName: parsedName, contactDetail: parsedDetail } = parseContactPerson(editableCaseItem.contactPerson);

    const intakePayload: CaseItemIntakePayload = {
      ...(detailItem?.intake_payload || {}),
      category: editableCaseItem.category,
      assignee_ids: editableCaseItem.assigneeIds,
      timeline_events: editableCaseItem.timelineEvents,
      interaction_documents: editableCaseItem.interactionDocuments,
      contact_name: parsedName,
      contact_detail: parsedDetail,
      contact_email: editableCaseItem.contactEmail.trim() || null,
      contact_phone: editableCaseItem.contactPhone.trim() || null,
      matched_contact_id: editableCaseItem.selectedContactId,
    };

    const patch: TablesUpdate<"case_items"> = {
      subject: editableCaseItem.subject.trim() || null,
      summary: normalizeRichTextValue(editableCaseItem.summary),
      resolution_summary: normalizeRichTextValue(editableCaseItem.summary),
      status: editableCaseItem.status as TablesUpdate<"case_items">["status"],
      completion_note: editableCaseItem.completionNote.trim() || null,
      completed_at: editableCaseItem.completedAt ? new Date(`${editableCaseItem.completedAt}T12:00:00`).toISOString() : null,
      source_received_at: editableCaseItem.sourceReceivedAt ? new Date(`${editableCaseItem.sourceReceivedAt}T12:00:00`).toISOString() : null,
      due_at: editableCaseItem.dueAt ? new Date(`${editableCaseItem.dueAt}T12:00:00`).toISOString() : null,
      priority: editableCaseItem.priority as TablesUpdate<"case_items">["priority"],
      owner_user_id: editableCaseItem.assigneeIds[0] || null,
      visible_to_all: editableCaseItem.visibleToAll,
      intake_payload: intakePayload as unknown as TablesUpdate<"case_items">["intake_payload"],
      contact_id: editableCaseItem.selectedContactId || null,
      reporter_name: parsedName,
      reporter_contact: editableCaseItem.contactEmail.trim() || editableCaseItem.contactPhone.trim() || parsedDetail,
    };

    const ok = await applyItemOptimisticUpdate(
      detailItemId,
      (row) => ({ ...row, ...patch, intake_payload: intakePayload }),
      () => supabase.from("case_items").update(patch).eq("id", detailItemId),
      "Vorgang konnte nicht gespeichert werden.",
    );
    if (!ok) return;
    notify.success("Vorgang gespeichert.");
  };

  // --- Render ---

  if (loading) {
    return <div className="p-4 text-sm text-muted-foreground">Lade Fallbearbeitung…</div>;
  }

  // Keep the ball controls in the central detail area; properties live in its sidebar.
  const ballPanelNode = detailItem && editableCaseItem ? (
                    <>{canHandover && <ResponsibleSuggestion context={{
                      topicIds: detailTopicIds,
                      regionIds: Array.isArray(detailItem.intake_payload?.region_ids) ? detailItem.intake_payload.region_ids.filter((v):v is string=>typeof v==='string') : [],
                      committeeIds: Array.isArray(detailItem.intake_payload?.committee_ids) ? detailItem.intake_payload.committee_ids.filter((v):v is string=>typeof v==='string') : [],
                    }} onAccept={id=>runAsync(()=>handleHandover([detailItem.id],id))}/>}<CaseItemBallPanel
                      variant="bar"
                      item={detailItem}
                      tenantId={tenantId}
                      teamUsers={teamUsers}
                      onChange={(patch) => runAsync(() => handleBallChange(detailItem, patch))}
                      onCompleteStep={async (label) => {
                        const event: TimelineEvent = {
                          id: crypto.randomUUID(),
                          type: "system",
                          actorName: actorName(),
                          responsibleName: teamUsers.find((member) => member.id === (detailItem.next_action_assignee_id ?? detailItem.owner_user_id))?.name,
                          title: "Schritt erledigt",
                          note: [label, detailItem.next_action_assignee_id ? `Zuständig: ${teamUsers.find((member) => member.id === detailItem.next_action_assignee_id)?.name || detailItem.next_action_assignee_id}` : null, `Am Zug: ${ballMeta(detailItem.ball_owner).short}`, detailItem.next_action_due_at ? `Frist: ${formatDateSafe(detailItem.next_action_due_at, "dd.MM.yyyy")}` : null].filter(Boolean).join(" · "),
                          timestamp: new Date().toISOString(),
                        };
                        const intakePayload = {
                          ...detailItem.intake_payload,
                          timeline_events: [...parseTimelineEvents(detailItem.intake_payload), event],
                        };
                        const patch = {
                          next_action_label: null,
                          next_action_due_at: null,
                          next_action_assignee_id: null,
                          intake_payload: intakePayload,
                        };
                        const ok = await applyItemOptimisticUpdate(
                          detailItem.id,
                          (row) => ({ ...row, ...patch }),
                          () => supabase.from("case_items").update({ ...patch, intake_payload: intakePayload as unknown as TablesUpdate<"case_items">["intake_payload"] }).eq("id", detailItem.id),
                          "Schritt konnte nicht als erledigt gespeichert werden.",
                        );
                        if (ok) {
                          setEditableCaseItem((prev) => prev ? { ...prev, timelineEvents: [...prev.timelineEvents, event] } : prev);
                          notify.success("Schritt erledigt. Bitte Ball weitergeben oder nächsten Schritt eintragen.");
                        }
                        return ok;
                      }}
                    /></>
                  
  ) : null;

  return (
    <>
      {/* Case file detail as full page when directly opened */}
      {detailFileId && !detailItemId ? (
        <div className="rounded-lg border bg-card text-card-foreground shadow-sm">
          <div className="pt-6 px-6 pb-6">
            <CaseFileDetail caseFileId={detailFileId} onBack={() => setDetailFileId(null)} />
          </div>
        </div>
      ) : (
        <>
          <CaseHandoverDialog tenantId={tenantId} open={handoverOpen} onOpenChange={setHandoverOpen} items={caseItems} teamUsers={teamUsers} onConfirm={handleHandover} />
          <CasesWorkspaceShell
            onDragEnd={handleDragEnd}
            left={
              <CaseItemList
                onCreateCaseItem={handleCreateCaseItem}
                onOpenArchive={() => setIsItemArchiveOpen(true)}
                itemQuery={filters.itemQuery}
                onItemQueryChange={(itemQuery) => setFilters((prev) => ({ ...prev, itemQuery }))}
                helperText="Vorgänge per Drag & Drop auf eine Fallakte ziehen zum Verknüpfen"
                sortedCaseItems={sortedCaseItems}
                triageFilter={triageFilter}
                onTriageFilterChange={setTriageFilter}
                triageCounts={triageCounts}
                handleBallChange={handleBallChange}
                onOpenHandover={canHandover ? () => setHandoverOpen(true) : undefined}
                caseFilesById={caseFilesById}
                allCaseFiles={allCaseFiles}
                detailItemId={detailItemId}
                editableCaseItem={editableCaseItem}
                focusedItemIndex={focusedItemIndex}
                onListKeyDown={handleListKeyDown}
                sortButtonClass={sortButtonClass}
                toggleSort={toggleSort}
                itemSort={itemSort}
                toggleSecondarySort={toggleSecondarySort}
                toggleSecondaryDirection={toggleSecondaryDirection}
                getAssigneeIds={getAssigneeIds}
                teamUsers={teamUsers}
                getCategory={getCategory}
                getItemSubject={getItemSubject}
                getItemDescription={getItemDescription}
                getContactName={getContactName}
                getContactDetail={getContactDetail}
                sourceChannelMeta={sourceChannelMeta}
                getStatusMeta={getStatusMeta}
                priorityMeta={priorityMeta}
                getInitials={getInitials}
                isHighlighted={isHighlighted}
                highlightRef={highlightRef}
                handleSelectCaseItem={handleSelectCaseItem}
                runAsync={runAsync}
                handleAssigneeToggle={handleAssigneeToggle}
                statusOptions={[...statusOptions]}
                priorityOptions={priorityOptions}
                handleQuickStatusChange={handleQuickStatusChange}
                handleQuickPriorityChange={handleQuickPriorityChange}
                handleQuickVisibilityChange={handleQuickVisibilityChange}
                handleUnlinkFromFile={handleUnlinkFromFile}
                handleQuickLinkToFile={handleQuickLinkToFile}
                openDecisionCreator={(itemId) => { setDecisionCreatorItemId(itemId); setIsDecisionCreatorOpen(true); }}
                openMeetingSelector={(itemId) => { setMeetingSelectorItemId(itemId); setIsMeetingSelectorOpen(true); }}
                handleArchiveCaseItem={handleArchiveCaseItem}
                onDeleteCaseItem={setDeleteConfirmItemId}
                hasMoreItems={hasMoreItems}
                loadingMoreItems={loadingMoreItems}
                loadMoreItems={loadMoreItems}
              />
            }
            right={
              detailItem && editableCaseItem ? (
                <CaseItemDetailView
                  title={editableCaseItem.subject}
                  onTitleChange={(value) => updateEdit({ subject: value })}
                  activeTab={detailTab}
                  onTabChange={setDetailTab}
                  status={editableCaseItem.status}
                  onStatusChange={(value) => updateEdit({ status: value })}
                  statusOptions={statusOptions.map(({ value, label }) => ({ value, label }))}
                  dueDateValue={editableCaseItem.dueAt}
                  onDueDateChange={(value) => updateEdit({ dueAt: value })}
                  sourceReceivedAt={editableCaseItem.sourceReceivedAt}
                  onSourceReceivedAtChange={(value) => updateEdit({ sourceReceivedAt: value })}
                  assigneeId={editableCaseItem.assigneeIds[0] || ""}
                  onAssigneeChange={(value) => updateEdit({ assigneeIds: value ? [value] : [] })}
                  assigneeOptions={teamUsers}
                  category={editableCaseItem.category}
                  onCategoryChange={(value) => updateEdit({ category: value })}
                  categoryOptions={categoryOptions}
                  priority={editableCaseItem.priority}
                  onPriorityChange={(value) => updateEdit({ priority: value })}
                  linkedFileName={detailItem.case_file_id ? caseFilesById[detailItem.case_file_id]?.title : null}
                  isPublic={editableCaseItem.visibleToAll}
                  onPublicChange={(value) => updateEdit({ visibleToAll: value })}
                  onOpenCaseFiles={() => {
                    if (detailItem.case_file_id) {
                      setDetailFileId(detailItem.case_file_id);
                    }
                    setCaseFileSheetOpen(true);
                  }}
                  onComplete={() => runAsync(() => handleArchiveCaseItem(detailItem))}
                  onDelete={() => setDeleteConfirmItemId(detailItem.id)}
                  ballPanel={ballPanelNode}
                  quickActions={
                    <CaseItemQuickActions
                      item={detailItem}
                      subject={editableCaseItem.subject}
                      onCreateLetter={async () => {
                        if (!tenantId || !user?.id) return;
                        try {
                          const letterId = await createLetterFromCase({ caseItemId: detailItem.id, subject: editableCaseItem.subject, tenantId, userId: user.id });
                          notify.success("Briefentwurf angelegt");
                          await logSystemEvent(detailItem, "Brief angelegt");
                          navigate(`/letters/${letterId}`);
                        } catch {
                          notify.error("Brief konnte nicht angelegt werden.");
                        }
                      }}
                      onOpenMeetingSelector={() => {
                        setMeetingSelectorItemId(detailItem.id);
                        setIsMeetingSelectorOpen(true);
                      }}
                      onRequestDecision={handleRequestDecision}
                      workflow={workflow}
                    />
                  }
                  summary={getItemDescription(detailItem)}
                  detailPanel={
                    <CaseItemDetailPanel
                      itemId={detailItem.id}
                      editableCaseItem={editableCaseItem}
                      currentUserId={user?.id || null}
                      linkedDecisions={linkedDecisions[detailItem.id] || []}
                      loadingDecisions={loadingDecisions}
                      timelineEntries={timelineEntries}
                      toEditorHtml={toEditorHtml}
                      onUpdate={updateEdit}
                      onSave={() => runAsync(handleCaseItemSave)}
                      activeTab={detailTab}
                      onDecisionRequest={handleRequestDecision}
                      onDecisionReceived={handleDecisionReceived}
                      onAddInteraction={handleAddInteraction}
                      onDownloadDocument={handleDownloadInteractionDocument}
                      onRenameDocument={handleRenameInteractionDocument}
                      onDeleteDocument={handleDeleteInteractionDocument}
                      onUpdateDocumentMeta={handleUpdateInteractionDocumentMeta}
                      contactDisplay={[getContactName(detailItem.intake_payload), getContactDetail(detailItem.intake_payload)].filter(Boolean).join(" · ")}
                      onContactPersonChange={(value) => updateEdit({ contactPerson: value })}
                      contactPerson={editableCaseItem.contactPerson}
                      contactEmail={editableCaseItem.contactEmail}
                      contactPhone={editableCaseItem.contactPhone}
                      selectedContactId={editableCaseItem.selectedContactId}
                      onContactEmailChange={(value) => updateEdit({ contactEmail: value })}
                      onContactPhoneChange={(value) => updateEdit({ contactPhone: value })}
                      onContactSelected={(contact) => updateEdit({ selectedContactId: contact?.id || null })}
                       teamUsers={teamUsers}
                     />
                  }
                />
              ) : (
                <div className="flex items-center justify-center h-full text-sm text-muted-foreground border-l">
                  <p>Vorgang auswählen, um Details anzuzeigen</p>
                </div>
              )
            }
          />

          {/* Case Files Slide-In Sheet */}
          <Sheet open={caseFileSheetOpen} onOpenChange={setCaseFileSheetOpen}>
            <SheetContent side="right" aria-describedby={undefined} className="flex h-[100dvh] w-full max-w-full flex-col gap-0 overflow-hidden p-0 pt-safe-top pb-safe-bottom px-safe sm:max-w-[400px]">
              <SheetHeader className="shrink-0 px-4 pt-4 pb-2">
                <div className="flex items-center justify-between gap-2">
                  <SheetTitle>Fallakten</SheetTitle>
                  <SheetClose asChild>
                    <Button variant="ghost" size="icon" aria-label="Fallakten schließen"><X className="h-5 w-5" /></Button>
                  </SheetClose>
                </div>
              </SheetHeader>
              <div className="min-h-0 min-w-0 flex-1 overflow-y-auto px-4 pb-4">
                {detailFileId ? (
                  <CaseFileDetail caseFileId={detailFileId} onBack={() => setDetailFileId(null)} />
                ) : (
                  <CaseFileList
                    fileFilterQuery={filters.fileQuery}
                    onFileFilterQueryChange={(fileQuery) => setFilters((prev) => ({ ...prev, fileQuery }))}
                    onCreateCaseFile={() => handleCreateCaseFile()}
                    onOpenArchive={() => setIsFileArchiveOpen(true)}
                    filteredCaseFiles={filteredCaseFiles}
                    recentCaseFiles={recentCaseFiles}
                    groupedCaseFiles={groupedCaseFiles}
                    linkedItemsCountByFile={linkedItemsCountByFile}
                    onSelectCaseFile={(cf) => setDetailFileId(cf.id)}
                    onArchiveCaseFile={(cf) => runAsync(() => handleArchiveCaseFile(cf))}
                    onDeleteCaseFile={(cf) => setDeleteConfirmCaseFileId(cf.id)}
                    caseFileTypes={caseFileTypes}
                    hasMoreFiles={hasMoreFiles}
                    loadingMoreFiles={loadingMoreFiles}
                    onLoadMoreFiles={() => runAsync(loadMoreFiles)}
                  />
                )}
              </div>
            </SheetContent>
          </Sheet>

          <CaseWorkspaceDialogs
            isCaseItemDialogOpen={isCaseItemDialogOpen}
            setIsCaseItemDialogOpen={setIsCaseItemDialogOpen}
            onCaseItemCreated={(id) => { runAsync(() => handleCaseItemCreated(id)); }}
            createCaseItem={createCaseItem}
            teamUsers={teamUsers}
            defaultAssigneeId={defaultAssigneeId}
            categoryOptions={categoryOptions}
            isCaseFileDialogOpen={isCaseFileDialogOpen}
            onCaseFileDialogOpenChange={(open) => { setIsCaseFileDialogOpen(open); if (!open) setPendingCaseItemLinkId(null); }}
            onCaseFileCreated={(id) => { runAsync(() => handleCaseFileCreated(id)); setIsCaseFileDialogOpen(false); }}
            isDecisionCreatorOpen={isDecisionCreatorOpen}
            setIsDecisionCreatorOpen={(open) => { setIsDecisionCreatorOpen(open); if (!open) setDecisionCreatorItemId(null); }}
            decisionCreatorItemId={decisionCreatorItemId}
            caseItems={caseItems}
            onDecisionCreatorReload={() => { if (decisionCreatorItemId) runAsync(() => loadLinkedDecisions(decisionCreatorItemId)); }}
            onDecisionCreatedWithId={(decisionId) => { runAsync(() => handleDecisionCreated(decisionId)); }}
            isMeetingSelectorOpen={isMeetingSelectorOpen}
            setIsMeetingSelectorOpen={(open) => { setIsMeetingSelectorOpen(open); if (!open) setMeetingSelectorItemId(null); }}
            onMeetingSelected={async (meetingId, meetingTitle) => {
              if (!meetingSelectorItemId) return;
              const { error } = await supabase.from("case_items").update({ meeting_id: meetingId, pending_for_jour_fixe: false }).eq("id", meetingSelectorItemId);
              if (error) { notify.error("Fehler beim Zuordnen."); return; }
              setCaseItems((prev) => prev.map((i) => i.id === meetingSelectorItemId ? { ...i, meeting_id: meetingId, pending_for_jour_fixe: false } as CaseItem : i));
              void queryClient.invalidateQueries({ queryKey: ["case-workflow"] });
              notify.success(`Vorgang dem Meeting "${meetingTitle}" zugeordnet.`);
              const jfItem = caseItems.find((i) => i.id === meetingSelectorItemId);
              if (jfItem) await logSystemEvent(jfItem, "Auf Jour fixe gesetzt", meetingTitle);
            }}
            onMarkForNextJourFixe={async () => {
              if (!meetingSelectorItemId) return;
              const { error } = await supabase.from("case_items").update({ pending_for_jour_fixe: true }).eq("id", meetingSelectorItemId);
              if (error) { notify.error("Fehler beim Vormerken."); return; }
              setCaseItems((prev) => prev.map((i) => i.id === meetingSelectorItemId ? { ...i, pending_for_jour_fixe: true } as CaseItem : i));
              void queryClient.invalidateQueries({ queryKey: ["case-workflow"] });
              notify.success("Vorgang für Jour Fixe vorgemerkt.");
              const jfItem = caseItems.find((i) => i.id === meetingSelectorItemId);
              if (jfItem) await logSystemEvent(jfItem, "Für nächsten Jour fixe vorgemerkt");
            }}
            archivedCaseItems={archivedCaseItems.map((item) => ({ id: item.id, title: getItemSubject(item), subtitle: formatDateSafe(item.updated_at, "dd.MM.yyyy HH:mm", "–", { locale: de }), onRestore: () => runAsync(() => handleArchiveCaseItem(item)) }))}
            isItemArchiveOpen={isItemArchiveOpen}
            setIsItemArchiveOpen={setIsItemArchiveOpen}
            archivedCaseFiles={archivedCaseFiles.map((cf) => ({ id: cf.id, title: cf.title, subtitle: cf.reference_number || "Kein Aktenzeichen", onRestore: () => runAsync(() => handleArchiveCaseFile(cf)) }))}
            isFileArchiveOpen={isFileArchiveOpen}
            setIsFileArchiveOpen={setIsFileArchiveOpen}
            deleteCaseFile={{ open: deleteConfirmCaseFileId !== null, onOpenChange: (open) => { if (!open) setDeleteConfirmCaseFileId(null); }, onConfirm: () => { const caseFile = allCaseFiles.find((entry) => entry.id === deleteConfirmCaseFileId); if (caseFile) runAsync(() => handleDeleteCaseFile(caseFile)); setDeleteConfirmCaseFileId(null); } }}
            deleteCaseItem={{ open: !!deleteConfirmItemId, onOpenChange: (open) => { if (!open) setDeleteConfirmItemId(null); }, onConfirm: () => runAsync(handleDeleteCaseItem) }}
          />
        </>
      )}
    </>
  );

}
