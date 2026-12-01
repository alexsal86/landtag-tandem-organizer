import { type ReactNode, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Check, Filter, Plus } from "lucide-react";
import { format } from "date-fns";
import { useSearchParams } from "react-router-dom";
import { Kalenderansicht } from "../Kalenderansicht";
import { Button, buttonVariants } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent } from "@/components/ui/card";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { useCurrentProfileId } from "@/hooks/useCurrentProfileId";
import { useResolvedUserRole } from "@/hooks/useResolvedUserRole";
import { canDeleteSocialDraft } from "@/features/redaktion/status";
import { useTenantUsers } from "@/hooks/useTenantUsers";
import { toast } from "@/hooks/use-toast";
import {
  type SocialPlannerItem,
  useSocialPlannerItems,
} from "@/features/redaktion/hooks/useSocialPlannerItems";
import { useTopicBacklog } from "@/features/redaktion/hooks/useTopicBacklog";
import { usePlannerNotes } from "@/features/redaktion/hooks/usePlannerNotes";
import { useSocialCampaigns } from "@/features/redaktion/hooks/useSocialCampaigns";
import type { SpecialDay } from "@/utils/dashboard/specialDays";
import { lazyWithRetry } from "@/lib/lazyWithRetry";
import { debugConsole } from "@/utils/debugConsole";
import {
  CONTENT_PILLAR_OPTIONS,
  SORT_OPTIONS,
  STATUS_COLUMNS,
  TEMPLATE_OPTIONS,
} from "./constants";
import type { PlannerFormatFilter, SocialPlannerDraftPayload } from "./types";
import { inferFormatType } from "./utils";
import { derivePlannerLoadState } from "./plannerBoardState";
import { resolvePlannerEditorTarget } from "./editorTarget";
import {
  DEFAULT_PLANNER_FILTERS,
  hasActivePlannerFilters,
  parsePlannerFilters,
  plannerFiltersToSearchParams,
  type PlannerFilters,
  type PlannerSortValue,
} from "./plannerFilters";
import { notify } from "@/lib/notify";
import { cn } from "@/lib/utils";

const SocialPlannerEditPanel = lazyWithRetry(
  () => import("./SocialPlannerEditPanel"),
);

import workspaceStyles from "../RedaktionFeature.module.css";

interface PlannerBoardProps {
  topicSidebar?: ReactNode;
  specialDays?: SpecialDay[];
}

export function PlannerBoard({ specialDays = [], topicSidebar }: PlannerBoardProps) {
  const [searchParams, setSearchParams] = useSearchParams();
  const { users } = useTenantUsers();
  const profileId = useCurrentProfileId();
  const { role, isAdmin } = useResolvedUserRole();
  const { topics, createTopic } = useTopicBacklog();
  const { campaigns } = useSocialCampaigns();
  const { items, channels, loading, error: loadError, loadItems, updateItem, createItem, deleteItem, reassignTopic } = useSocialPlannerItems();
  const { notes, createNote, updateNote, deleteNote } = usePlannerNotes();
  debugConsole.log("[PlannerBoard] render", { hasUsers: !!users, topicsCount: topics?.length, itemsCount: items?.length, channelsCount: channels?.length, loading });

  // Filter, Suche und Sortierung stehen in der URL: Neuladen, Zurück und geteilte Links
  // zeigen dieselbe Ansicht. Die URL bleibt alleinige Quelle, es gibt keinen zweiten Zustand.
  const filters = useMemo(() => parsePlannerFilters(searchParams), [searchParams]);
  const updateFilters = useCallback((patch: Partial<PlannerFilters>) => {
    const nextFilters = { ...parsePlannerFilters(searchParams), ...patch };
    setSearchParams(plannerFiltersToSearchParams(nextFilters, searchParams), { replace: true });
  }, [searchParams, setSearchParams]);
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [deleteItemId, setDeleteItemId] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [createTemplate, setCreateTemplate] = useState("none");
  const [createTopicId, setCreateTopicId] = useState<string | null>(null);
  const [createTopicTitle, setCreateTopicTitle] = useState("");
  const [createChannelIds, setCreateChannelIds] = useState<string[]>([]);
  const [createResponsibleUserId, setCreateResponsibleUserId] = useState("none");
  const [createScheduledDate, setCreateScheduledDate] = useState("");
  const [createAppointmentId, setCreateAppointmentId] = useState<string | null>(null);
  const [isCreatingDraft, setIsCreatingDraft] = useState(false);
  const skipCreateFocusRestore = useRef(false);
  const pendingTopicDrops = useRef(new Set<string>());

  const editorTarget = resolvePlannerEditorTarget(items, editingItemId);
  const editingItem = editorTarget.item;
  const canDeleteEditingItem = !!editingItem && canDeleteSocialDraft(editingItem, role === "mitarbeiter" ? profileId : null, isAdmin);
  const deleteCandidate = useMemo(
    () => items.find((item) => item.id === deleteItemId) || null,
    [deleteItemId, items],
  );

  const allTagSuggestions = useMemo(
    () => [...new Set(items.flatMap((item) => item.tags))].sort(),
    [items],
  );

  const filteredItems = useMemo(() => {
    const search = filters.search.trim().toLowerCase();
    const userNames = new Map(users.map((user) => [user.id, user.display_name]));

    return items
      .filter((item) => {
        if (filters.channel !== "all" && !item.channel_ids.includes(filters.channel)) return false;
        if (filters.owner !== "all" && item.responsible_user_id !== filters.owner) return false;
        if (filters.status !== "all" && item.workflow_status !== filters.status) return false;
        if (filters.format !== "all" && inferFormatType(item) !== filters.format) return false;
        if (filters.campaign !== "all" && item.campaign_id !== filters.campaign) return false;
        if (filters.pillar !== "all" && item.content_pillar !== filters.pillar) return false;
        if (!search) return true;

        return (
          item.topic.toLowerCase().includes(search) ||
          item.tags.some((tag) => tag.toLowerCase().includes(search)) ||
          item.content_goal?.toLowerCase().includes(search) ||
          item.format_variant?.toLowerCase().includes(search)
        );
      })
      .map((item) => ({ ...item, responsible_user_name: item.responsible_user_id ? userNames.get(item.responsible_user_id) || null : null }))
      .sort((a, b) => {
        if (filters.sort === "topic") return a.topic.localeCompare(b.topic);
        if (filters.sort === "status") return a.workflow_status.localeCompare(b.workflow_status);
        if (filters.sort === "campaign_phase") {
          const getPhaseRank = (item: SocialPlannerItem) => {
            if (!item.campaign_start_date || !item.campaign_end_date) return 3;
            const now = new Date();
            const start = new Date(item.campaign_start_date);
            const end = new Date(item.campaign_end_date);
            if (now < start) return 0;
            if (now > end) return 2;
            return 1;
          };
          return getPhaseRank(a) - getPhaseRank(b);
        }

        const aTime = a.scheduled_for ? new Date(a.scheduled_for).getTime() : Number.MAX_SAFE_INTEGER;
        const bTime = b.scheduled_for ? new Date(b.scheduled_for).getTime() : Number.MAX_SAFE_INTEGER;
        return aTime - bTime;
      });
  }, [items, filters, users]);

  const handleSaveItem = useCallback(async (itemId: string, payload: SocialPlannerDraftPayload) => {
    await updateItem(itemId, payload);
    notify.success("Beitrag aktualisiert", { description: "Änderungen sind im Board und Kalender sichtbar." 
});
  }, [toast, updateItem]);

  const resetCreateDialog = () => {
    setCreateTemplate("none");
    setCreateTopicId(null);
    setCreateTopicTitle("");
    setCreateChannelIds([]);
    setCreateResponsibleUserId("none");
    setCreateScheduledDate("");
    setCreateAppointmentId(null);
  };

  const createDraft = async () => {
    if (isCreatingDraft) return;
    const topicTitle = createTopicTitle.trim();
    if (!topicTitle) {
      notify.error("Bitte ein Thema eingeben");
      return;
    }

    try {
      setIsCreatingDraft(true);
      let topicBacklogId = createTopicId
        || topics.find((topic) => topic.topic.trim().toLowerCase() === topicTitle.toLowerCase())?.id;
      if (!topicBacklogId) {
        const createdTopic = await createTopic({ topic: topicTitle, status: "idea" });
        if (!createdTopic?.id) throw new Error("topic-create-failed");
        topicBacklogId = createdTopic.id;
        setCreateTopicId(topicBacklogId);
      }

      // Keep all template defaults, even though the quick form only shows basic fields.
      const template = TEMPLATE_OPTIONS.find((entry) => entry.id === createTemplate);
      const createdItem = await createItem({
        topic_backlog_id: topicBacklogId,
        workflow_status: "ideas",
        approval_state: "draft",
        format: template?.format || null,
        content_goal: template?.content_goal || null,
        format_variant: template?.format_variant || null,
        asset_requirements: template ? [...template.asset_requirements] : [],
        hook: template?.hook || null,
        cta: template?.cta || null,
        approval_required: true,
        responsible_user_id: createResponsibleUserId === "none" ? null : createResponsibleUserId,
        scheduled_for: createScheduledDate ? new Date(`${createScheduledDate}T09:00:00`).toISOString() : null,
        channel_ids: createChannelIds,
        variants: createChannelIds.map((channelId) => ({
          channel_id: channelId,
          caption: "",
          first_comment: "",
          media_type: "" as const,
          asset_ids: [],
          platform_metadata: {},
          platform_status: "draft" as const,
        })),
        appointment_id: createAppointmentId,
      });
      if (!createdItem?.id) throw new Error("item-create-failed");

      skipCreateFocusRestore.current = true;
      setEditingItemId(createdItem.id);
      setIsCreateDialogOpen(false);
      resetCreateDialog();
      notify.success("Inhalt angelegt");
    } catch (error) {
      notify.actionError("Inhalt anlegen", {
        error,
        impact: "Der Inhalt wurde nicht angelegt und ist nicht im Redaktionsplan.",
        nextStep: "Prüfen Sie die Pflichtfelder und versuchen Sie es erneut.",
      });
    } finally {
      setIsCreatingDraft(false);
    }
  };

  const handleTopicDrop = async (topicId: string, scheduledFor: Date) => {
    // Resolve metadata from this tenant's loaded topics, never from the drag payload.
    const topic = topics.find((entry) => entry.id === topicId);
    if (!topic) { notify.error("Thema nicht verfügbar. Bitte den Themenspeicher neu öffnen."); return; }
    const scheduledIso = scheduledFor.toISOString();
    const dropKey = `${topicId}:${scheduledIso}`;
    if (pendingTopicDrops.current.has(dropKey)) return;
    if (items.some((item) => item.topic_backlog_id === topicId && item.scheduled_for && new Date(item.scheduled_for).getTime() === scheduledFor.getTime())) {
      notify.error("Dieses Thema ist zu diesem Zeitpunkt bereits eingeplant.");
      return;
    }
    pendingTopicDrops.current.add(dropKey);
    try {
      const created = await createItem({
        topic_backlog_id: topic.id,
        scheduled_for: scheduledIso,
        workflow_status: "ideas",
        approval_state: "draft",
        approval_required: true,
        hook: topic.short_description || topic.topic,
        core_message: topic.topic,
        notes: `Aus Themenspeicher übernommen (${topic.topic})`,
        responsible_user_id: topic.owner_id,
        campaign_id: topic.campaign_id,
        content_pillar: topic.content_pillar,
        asset_requirements: topic.open_production_needs || [],
      });
      if (!created?.id) throw new Error("topic-drop-create-failed");
      notify.success(`Eingeplant am ${format(scheduledFor, "dd.MM.yyyy 'um' HH:mm")}`);
    } catch (error) {
      notify.actionError("Thema einplanen", {
        error,
        impact: "Das Thema wurde nicht eingeplant.",
        nextStep: "Laden Sie den Redaktionsplan neu und versuchen Sie es erneut.",
      });
    } finally {
      pendingTopicDrops.current.delete(dropKey);
    }
  };

  const handleDeleteItem = useCallback(async () => {
    if (!deleteItemId || isDeleting) return;

    setIsDeleting(true);
    try {
      await deleteItem(deleteItemId);
      if (editingItemId === deleteItemId) setEditingItemId(null);
      setDeleteItemId(null);
      notify.success("Entwurf gelöscht");
    } catch (error) {
      notify.actionError("Entwurf löschen", {
        error,
        impact: "Der Entwurf bleibt im Redaktionsplan erhalten.",
        nextStep: "Laden Sie den Plan neu und versuchen Sie es erneut.",
      });
    } finally {
      setIsDeleting(false);
    }
  }, [deleteItem, deleteItemId, editingItemId, isDeleting]);

  const clearFilters = () => updateFilters(DEFAULT_PLANNER_FILTERS);

  const handleCalendarScheduleUpdate = useCallback(async (itemId: string, isoDate: string) => {
    try {
      await updateItem(itemId, { scheduled_for: isoDate } as Parameters<typeof updateItem>[1]);
    } catch (error) {
      notify.actionError("Zeitpunkt ändern", {
        error,
        impact: "Der Beitrag bleibt zum bisherigen Zeitpunkt eingeplant.",
        nextStep: "Laden Sie den Kalender neu und versuchen Sie es erneut.",
      });
    }
  }, [updateItem, toast]);

  const hasActiveFilters = hasActivePlannerFilters(filters);

  const loadState = derivePlannerLoadState({ loading, error: loadError, itemCount: items.length });

  useEffect(() => {
    const highlightId = searchParams.get("highlight");
    if (!highlightId || items.length === 0) return;

    const targetItem = items.find((item) => item.id === highlightId);
    if (!targetItem) return;

    const timeout = window.setTimeout(() => {
      const element = document.querySelector(`[data-social-planner-item-id="${highlightId}"]`);
      if (element instanceof HTMLElement) {
        element.scrollIntoView({ behavior: "smooth", block: "center" });
        element.classList.add("notification-highlight");
        window.setTimeout(() => element.classList.remove("notification-highlight"), 2200);
      }
    }, 150);

    return () => window.clearTimeout(timeout);
  }, [items, searchParams]);

  // Prefill Create-Dialog when navigated from an Appointment ("Ankündigung" / "Rückblick")
  useEffect(() => {
    const apptId = searchParams.get("socialAppointmentId");
    if (!apptId) return;
    const topicTitle = searchParams.get("socialTopic") || "";
    const scheduledDate = searchParams.get("socialScheduledDate") || "";

    resetCreateDialog();
    setCreateAppointmentId(apptId);
    if (topicTitle) setCreateTopicTitle(topicTitle);
    if (scheduledDate) setCreateScheduledDate(scheduledDate);
    setIsCreateDialogOpen(true);
    // We intentionally only react to changes of the appointment id
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams.get("socialAppointmentId")]);

  return (
    <div className={topicSidebar ? workspaceStyles.layout : "flex min-w-0 flex-col items-start gap-4"}>
      <Card className={topicSidebar ? workspaceStyles.calendar : "min-w-0 w-full flex-1"}>
      <CardContent className="pt-6">
        <Kalenderansicht
          onDropTopic={(topicId, date) => { void handleTopicDrop(topicId, date); }}
          items={filteredItems}
          onUpdateSchedule={handleCalendarScheduleUpdate}
          onEditItem={(itemId) => setEditingItemId(itemId)}
          onCreateAtSlot={(date) => {
            resetCreateDialog();
            setCreateScheduledDate(format(date, "yyyy-MM-dd"));
            setIsCreateDialogOpen(true);
          }}
          specialDays={specialDays}
          notes={notes}
          onCreateNote={createNote}
          onUpdateNote={updateNote}
          onDeleteNote={deleteNote}
          headerActions={(
            <div className="flex flex-wrap items-center gap-2">
              <Popover>
                <PopoverTrigger className={cn(buttonVariants({ variant: "outline" }), "relative h-9 rounded-lg px-3 text-sm")}>
                  <Filter className="mr-1 h-4 w-4" />
                  Filter
                  {hasActiveFilters && (
                    <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-primary" />
                  )}
                </PopoverTrigger>
                <PopoverContent className="w-80 space-y-3" align="end">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium">Filter & Sortierung</span>
                    {hasActiveFilters && (
                      <Button variant="ghost" size="sm" className="h-auto px-2 py-1 text-xs" onClick={clearFilters}>
                        Zurücksetzen
                      </Button>
                    )}
                  </div>
                  <Select value={filters.channel} onValueChange={(value) => updateFilters({ channel: value })}>
                    <SelectTrigger><SelectValue placeholder="Kanal" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Alle Kanäle</SelectItem>
                      {channels.map((channel) => <SelectItem key={channel.id} value={channel.id}>{channel.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <Select value={filters.owner} onValueChange={(value) => updateFilters({ owner: value })}>
                    <SelectTrigger><SelectValue placeholder="Verantwortlich" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Alle Verantwortlichen</SelectItem>
                      {users.map((user) => <SelectItem key={user.id} value={user.id}>{user.display_name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <Select value={filters.status} onValueChange={(value) => updateFilters({ status: value })}>
                    <SelectTrigger><SelectValue placeholder="Status" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Alle Status</SelectItem>
                      {STATUS_COLUMNS.map((status) => <SelectItem key={status.id} value={status.id}>{status.title}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <Select value={filters.format} onValueChange={(value) => updateFilters({ format: value as PlannerFormatFilter })}>
                    <SelectTrigger><SelectValue placeholder="Format" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Alle Formate</SelectItem>
                      <SelectItem value="story">Nur Stories</SelectItem>
                      <SelectItem value="feed">Nur Feed</SelectItem>
                    </SelectContent>
                  </Select>
                  <Select value={filters.campaign} onValueChange={(value) => updateFilters({ campaign: value })}>
                    <SelectTrigger><SelectValue placeholder="Kampagne" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Alle Kampagnen</SelectItem>
                      {campaigns.map((campaign) => <SelectItem key={campaign.id} value={campaign.id}>{campaign.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <Select value={filters.pillar} onValueChange={(value) => updateFilters({ pillar: value })}>
                    <SelectTrigger><SelectValue placeholder="Content-Pillar" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Alle Pillars</SelectItem>
                      {CONTENT_PILLAR_OPTIONS.map((option) => <SelectItem key={option} value={option}>{option}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <Input value={filters.search} onChange={(event) => updateFilters({ search: event.target.value })} placeholder="Thema/Tag suchen" />
                  <Select value={filters.sort} onValueChange={(value) => updateFilters({ sort: value as PlannerSortValue })}>
                    <SelectTrigger><SelectValue placeholder="Sortierung" /></SelectTrigger>
                    <SelectContent>
                      {SORT_OPTIONS.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </PopoverContent>
              </Popover>
              <Button className="h-9 rounded-lg px-3 text-sm font-medium" onClick={() => setIsCreateDialogOpen(true)}>
                <Plus className="mr-1 h-4 w-4" />
                Neuer Inhalt
              </Button>
            </div>
          )}
        />

        {loadState === "loading" && <p className="mt-3 text-xs text-muted-foreground">Lade Social-Planer…</p>}
        {loadState === "error" && (
          <Alert variant="destructive" className="mt-3">
            <AlertTriangle className="h-4 w-4" aria-hidden="true" />
            <AlertTitle>Social-Planer konnte nicht geladen werden</AlertTitle>
            <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
              <span>{loadError}</span>
              <Button size="sm" variant="outline" disabled={loading} onClick={() => void loadItems()}>
                Erneut laden
              </Button>
            </AlertDescription>
          </Alert>
        )}
        {loadState === "empty" && (
          <p className="mt-3 text-sm text-muted-foreground">
            Noch keine Beiträge geplant. Lege mit „Neuer Inhalt“ den ersten Beitrag an.
          </p>
        )}
      </CardContent>
      </Card>

      {topicSidebar && <aside aria-label="Themenspeicher" className={workspaceStyles.sidebar}>{topicSidebar}</aside>}

      {/* Bearbeiten als eigenes Seitenpanel statt als Block unter dem Kalender. */}
      <Sheet
        open={editorTarget.isOpen}
        onOpenChange={(open) => {
          if (!open) setEditingItemId(null);
        }}
      >
        {editingItem && (
          <SheetContent
            side="right"
            className="flex w-full flex-col gap-0 overflow-y-auto border-l p-0 sm:max-w-3xl xl:max-w-4xl"
          >
            <SheetTitle className="sr-only">Beitrag bearbeiten</SheetTitle>
            <SheetDescription className="sr-only">
              Inhalte, Briefing und Freigabe des gewählten Beitrags pflegen.
            </SheetDescription>
            <Suspense fallback={<div className="p-6" role="status">Lade Beitragsbearbeitung…</div>}>
              <SocialPlannerEditPanel
                key={editingItem.id}
                item={editingItem}
                open
                panelMode
                users={users}
                channels={channels}
                campaigns={campaigns}
                tagSuggestions={allTagSuggestions}
                topics={topics}
                onReassignTopic={reassignTopic}
                onOpenChange={(open) => {
                  if (!open) setEditingItemId(null);
                }}
                onSave={handleSaveItem}
                onRequestDelete={canDeleteEditingItem ? () => setDeleteItemId(editingItem.id) : undefined}
                onApprovalChanged={loadItems}
              />
            </Suspense>
          </SheetContent>
        )}
      </Sheet>

      <AlertDialog open={!!deleteCandidate} onOpenChange={(open) => { if (!open && !isDeleting) setDeleteItemId(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Entwurf löschen?</AlertDialogTitle>
            <AlertDialogDescription>
              "{deleteCandidate?.topic}" wird aus dem Social Planner entfernt. Diese Aktion kann nicht rückgängig gemacht werden.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>Abbrechen</AlertDialogCancel>
            <Button type="button" variant="destructive" disabled={isDeleting} onClick={() => void handleDeleteItem()}>
              {isDeleting ? "Wird gelöscht …" : "Entwurf löschen"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={isCreateDialogOpen} onOpenChange={(open) => {
        if (isCreatingDraft) return;
        setIsCreateDialogOpen(open);
        if (!open) resetCreateDialog();
      }}>
        <DialogContent
          className="max-w-2xl max-h-[90vh] overflow-y-auto"
          onCloseAutoFocus={(event) => {
            if (skipCreateFocusRestore.current) {
              event.preventDefault();
              skipCreateFocusRestore.current = false;
            }
          }}
        >
          <DialogHeader>
            <DialogTitle>Neuen Inhalt anlegen</DialogTitle>
            <DialogDescription>Starte mit den wichtigsten Angaben. Danach öffnet sich die Bearbeitung.</DialogDescription>
          </DialogHeader>
          <form onSubmit={(event) => { event.preventDefault(); void createDraft(); }} className="space-y-5">
            <fieldset disabled={isCreatingDraft} className="space-y-5 disabled:opacity-60">
              <fieldset className="space-y-2">
                <legend className="mb-2 text-sm font-semibold">Vorlage <span className="font-normal text-muted-foreground">(optional)</span></legend>
                <div className="flex flex-wrap gap-2">
                  {TEMPLATE_OPTIONS.map((template) => (
                    <button
                      key={template.id}
                      type="button"
                      aria-pressed={createTemplate === template.id}
                      onClick={() => setCreateTemplate((current) => current === template.id ? "none" : template.id)}
                      className={`flex items-center gap-2 rounded-xl border px-3 py-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${createTemplate === template.id ? "border-primary bg-primary/10 text-primary" : "bg-background hover:border-primary/50 hover:bg-muted/30"}`}
                    >
                      {createTemplate === template.id && <Check className="h-4 w-4" aria-hidden="true" />}
                      {template.label}
                    </button>
                  ))}
                </div>
              </fieldset>

              <div className="space-y-2">
                <Label htmlFor="create-topic-title" className="font-semibold">Thema</Label>
                <Input
                  id="create-topic-title"
                  list="create-topic-suggestions"
                  value={createTopicTitle}
                  onChange={(event) => { setCreateTopicTitle(event.target.value); setCreateTopicId(null); }}
                  placeholder="Worum geht es?"
                  required
                />
                <datalist id="create-topic-suggestions">
                  {topics.map((topic) => <option key={topic.id} value={topic.topic} />)}
                </datalist>
              </div>

              <fieldset className="space-y-2">
                <legend className="mb-2 text-sm font-semibold">Kanäle</legend>
                <div className="flex flex-wrap gap-2">
                  {channels.map((channel) => (
                    <button
                      key={channel.id}
                      type="button"
                      aria-pressed={createChannelIds.includes(channel.id)}
                      onClick={() => setCreateChannelIds((current) => current.includes(channel.id) ? current.filter((id) => id !== channel.id) : [...current, channel.id])}
                      className={`flex items-center gap-2 rounded-xl border px-3 py-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${createChannelIds.includes(channel.id) ? "border-primary bg-primary/10 text-primary" : "bg-background hover:border-primary/50 hover:bg-muted/30"}`}
                    >
                      {createChannelIds.includes(channel.id) && <Check className="h-4 w-4" aria-hidden="true" />}
                      {channel.name}
                    </button>
                  ))}
                  {channels.length === 0 && <p className="text-sm text-muted-foreground">Noch keine Kanäle eingerichtet.</p>}
                </div>
              </fieldset>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="create-scheduled-date" className="font-semibold">Datum</Label>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button type="button" variant={createScheduledDate ? "outline" : "secondary"} aria-pressed={!createScheduledDate} onClick={() => setCreateScheduledDate("")}>Noch offen</Button>
                    <Input id="create-scheduled-date" type="date" className="min-w-0 flex-1" value={createScheduledDate} onChange={(event) => setCreateScheduledDate(event.target.value)} />
                  </div>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="create-responsible" className="font-semibold">Verantwortliche Person</Label>
                  <Select value={createResponsibleUserId} onValueChange={setCreateResponsibleUserId} disabled={isCreatingDraft}>
                    <SelectTrigger id="create-responsible"><SelectValue placeholder="Person auswählen" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Nicht zugewiesen</SelectItem>
                      {users.map((user) => <SelectItem key={user.id} value={user.id}>{user.display_name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </fieldset>
            <DialogFooter>
              <Button type="button" variant="outline" disabled={isCreatingDraft} onClick={() => { setIsCreateDialogOpen(false); resetCreateDialog(); }}>Abbrechen</Button>
              <Button type="submit" disabled={isCreatingDraft || !createTopicTitle.trim()}>{isCreatingDraft ? "Wird angelegt…" : "Inhalt anlegen"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
