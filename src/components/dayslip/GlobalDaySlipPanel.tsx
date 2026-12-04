import { DaySlipSourcePreview, type DaySlipPreviewTarget } from "./DaySlipSourcePreview";
import { DaySlipAppointments } from "./DaySlipAppointments";
import { useCallback, useEffect, useMemo, useRef, useState, type FocusEvent as ReactFocusEvent, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { endOfDay, startOfDay } from "date-fns";
import { useQueryClient } from "@tanstack/react-query";
import { fetchTodayAppointmentTypes, getDateRange } from "@/components/calendar/hooks/useCalendarData";
import type { CalendarEvent } from "@/components/calendar/types";
import { $getRoot } from "lexical";
import { $createDaySlipLineNode, $isDaySlipLineNode } from "@/components/lexical/DaySlipLineNode";
import { linkKey } from "./daySlipReconcile";
import { daySlipChipStatus, type DaySlipChipStatus } from "./daySlipChipStatus";
import { DAY_SLIP_APPEND_EVENT, type DaySlipAppendDetail } from "@/lib/daySlipBridge";
import { useWorkflowColors } from "@/features/workflow-colors/useWorkflowColors";
import { useAuth } from "@/hooks/useAuth";
import { useTenant } from "@/hooks/useTenant";
import { useTenantUsers } from "@/hooks/useTenantUsers";
import { useNavigate } from "react-router-dom";
import { notify } from "@/lib/notify";
import { sourcePath, emptyDay, missingDaySlipLines } from "./daySlipState";
import { resolveDayView, openPastDays, openLineCount, snoozePresets } from "./daySlipNavigation";
import { cn } from "@/lib/utils";
import { useDaySlipLayout } from "./DaySlipLayout";
import { useDaySlipStore } from "./hooks/useDaySlipStore";
import { useDaySlipPanelChrome } from "./hooks/useDaySlipPanelChrome";
import { useDaySlipArchiveView } from "./hooks/useDaySlipArchiveView";
import { useDaySlipSettingsForm } from "./hooks/useDaySlipSettingsForm";
import { useDaySlipDayClose } from "./hooks/useDaySlipDayClose";
import { useDaySlipLineContextMenu } from "./hooks/useDaySlipLineContextMenu";
import { useDaySlipDragDrop } from "./hooks/useDaySlipDragDrop";
import { useDaySlipSearch } from "./hooks/useDaySlipSearch";
import { useDaySlipLineJump } from "./hooks/useDaySlipLineJump";
import { DaySlipSearchView } from "./DaySlipSearchView";
import type { DaySlipSearchEntity, DaySlipSearchHit } from "./daySlipSearch";
import { DaySlipPanelHeader } from "./DaySlipPanelHeader";
import { summarizeDaySlipSync } from "./daySlipSyncStatus";
import { daySlipLineHistory } from "./daySlipLineHistory";
import { buildDaySlipWeekReview } from "./daySlipWeekReview";
import { STALE_CARRY_THRESHOLD, carryAgesForDay, staleCarryAgeLines } from "./daySlipCarryAge";
import { DaySlipSettingsView } from "./DaySlipSettingsView";
import { DaySlipArchiveView } from "./DaySlipArchiveView";
import { DaySlipWeekPlanning } from "./DaySlipWeekPlanning";
import { DaySlipTriagePanel } from "./DaySlipTriagePanel";
import { buildDaySlipCloseOverview } from "./daySlipCloseOverview";
import { DaySlipDayFooter } from "./DaySlipDayFooter";
import { DaySlipLineContextMenu } from "./DaySlipLineContextMenu";
import { DaySlipTaskDialog } from "./DaySlipTaskDialog";
import { DaySlipLegacyDialog } from "./DaySlipLegacyDialog";
import { DaySlipPanelTrigger } from "./DaySlipPanelTrigger";
import { DaySlipList, DaySlipListToolbar } from "./DaySlipList";
import { getDaySlipList, parseDaySlipListPrefs, serializeDaySlipListPrefs, type DaySlipFilter, type DaySlipListPrefs } from "./daySlipListModel";
import { DaySlipLexicalEditor } from "./DaySlipLexicalEditor";
import { appointmentTypeLabels, formatDate, formatTimeStamp, isRuleLine } from "./dayslipTypes";

const listPrefsKey = (userId: string, tenantId: string) => `day-slip-list-prefs:${userId}:${tenantId}`;

function readListPrefs(userId: string, tenantId: string): DaySlipListPrefs {
  try {
    return parseDaySlipListPrefs(window.localStorage.getItem(listPrefsKey(userId, tenantId)));
  } catch {
    return parseDaySlipListPrefs(null);
  }
}

function writeListPrefs(userId: string, tenantId: string, prefs: DaySlipListPrefs) {
  try {
    window.localStorage.setItem(listPrefsKey(userId, tenantId), serializeDaySlipListPrefs(prefs));
  } catch {
    // Privater Modus oder voller Speicher: Die Ansicht bleibt trotzdem bedienbar.
  }
}

function DaySlipSurface({ children }: { children: ReactNode }) {
  const layout = useDaySlipLayout();
  return layout?.docked && layout.host ? createPortal(children, layout.host) : children;
}

export function GlobalDaySlipPanel() {
  const { user } = useAuth();
  const { currentTenant } = useTenant();

  if (!user || !currentTenant) return null;
  return <DaySlipPanel key={`${user.id}:${currentTenant.id}`} userId={user.id} tenantId={currentTenant.id} />;
}

function DaySlipPanel({ userId, tenantId }: { userId: string; tenantId: string }) {
  const workflowColors = useWorkflowColors();
  const navigate = useNavigate();
  const { users: tenantUsers } = useTenantUsers();
  const queryClient = useQueryClient();
  const [calendarAppointmentTypes, setCalendarAppointmentTypes] = useState<string[] | undefined>(undefined);
  const storeOptions = useMemo(() => ({ calendarAppointmentTypes }), [calendarAppointmentTypes]);
  const ds = useDaySlipStore(userId, tenantId, storeOptions);
  const {
    acknowledgeAgePrompt,
    clearAgePromptAnswer,
    todayKey: answerAgeTodayKey,
  } = ds;
  const chrome = useDaySlipPanelChrome();
  const { open, setOpen, docked, layout, showSettings, showArchive, showSearch, switchView, contentTransitioning, closing, closePanel, openRequest, openPanel, triggerRef, panelRef } = chrome;
  // Das schwebende Panel deckt den Inhalt ab und verhält sich wie ein Dialog;
  // das angedockte Panel bleibt ein Bereich neben dem Inhalt.
  const asDialog = !docked && !layout?.desktop;

  // Ein Ausschuss-Termin im Kalender wählt die Ausschuss-Vorlage statt der Wochentag-Vorlage.
  // Es zählen nur Termintyp und Kategorie-Bezeichnung, nicht der freie Titel. Ist die
  // Kalenderansicht schon geladen, nutzt der Zettel diese Daten; sonst holt er nur die
  // heutigen Terminarten (inklusive Wiederholungen), nicht die vollständigen Kalenderdaten.
  // Ohne Terminarten bleibt es bei der Wochentag-Zuordnung.
  useEffect(() => {
    if (!ds.ready) return;
    const today = new Date(`${ds.todayKey}T12:00:00`);
    const [start, end] = getDateRange(today, "day");
    const queryKey = ["calendar-data", start.toISOString(), end.toISOString(), tenantId];
    let cancelled = false;
    setCalendarAppointmentTypes(undefined);
    const apply = (events: CalendarEvent[]) => {
      if (cancelled) return;
      setCalendarAppointmentTypes(appointmentTypeLabels(events
        .filter(event => event.date <= endOfDay(today) && (event.endTime ?? event.date) >= startOfDay(today))));
    };
    const cached = queryClient.getQueryData<CalendarEvent[]>(queryKey);
    if (cached) { apply(cached); return () => { cancelled = true; }; }
    const typeKey = ["calendar-appointment-types", ds.todayKey, tenantId];
    void queryClient.ensureQueryData({ queryKey: typeKey, queryFn: () => fetchTodayAppointmentTypes(today, tenantId) })
      .then(types => { if (!cancelled) setCalendarAppointmentTypes(types); })
      .catch(() => { if (!cancelled) setCalendarAppointmentTypes([]); });
    return () => { cancelled = true; };
  }, [ds.ready, ds.todayKey, tenantId, queryClient]);

  const [sourcePreview, setSourcePreview] = useState<DaySlipPreviewTarget | null>(null);
  const recentLineRef = useRef<{ dayKey: string; lineId: string } | null>(null);
  const listPrefs = useMemo(() => readListPrefs(userId, tenantId), [userId, tenantId]);
  // Filter und Ansicht überleben das Schließen, ohne dass ein interner Ansichtswechsel
  // (Öffnen einer Zeile) die gemerkte Wahl überschreibt.
  const [grouped, setGrouped] = useState(listPrefs.grouped);
  const [listFilter, setListFilter] = useState<DaySlipFilter>(listPrefs.filter);
  // Anlegen aus der Liste: Der Editor erscheint kurz, die gewählte Ansicht bleibt.
  const [addingLine, setAddingLine] = useState(false);
  const listEntries = getDaySlipList(ds.allLineEntries, ds.todayData.sources, new Set(ds.openLines.map(line => line.id)), new Set(ds.struckLineIds));
  const showLineList = !ds.resolveMode && (listFilter !== "all" || (grouped && listEntries.length > 0));
  const listVisible = showLineList && !addingLine;

  const canDropToDaySlip = ds.ready && !ds.todayData.completedAt && !ds.isProcessing;

  // Past sheets stay reachable, including days that were never completed.
  const [viewKey, setViewKey] = useState(() => ds.todayKey);
  useEffect(() => { setViewKey(ds.todayKey); }, [ds.todayKey]);
  useEffect(() => { if (!open) setViewKey(ds.todayKey); }, [open, ds.todayKey]);
  const dayView = useMemo(() => resolveDayView(ds.store, ds.todayKey, viewKey), [ds.store, ds.todayKey, viewKey]);
  const viewDay = useMemo(() => ds.store[dayView.key] ?? emptyDay(), [ds.store, dayView.key]);
  // Status je Chip: erledigt, überfällig oder heute fällig – aus dem letzten Abgleich.
  const chipStatuses = useMemo(() => {
    const statuses: Record<string, DaySlipChipStatus> = {};
    const struck = new Set(viewDay.struckLineIds ?? []);
    for (const [lineId, source] of Object.entries(viewDay.sources ?? {})) {
      const linked = ds.linkedStates.get(linkKey(source.type, source.id));
      statuses[lineId] = daySlipChipStatus({
        done: struck.has(lineId),
        state: linked?.state,
        dueDay: linked?.dueDay,
        todayKey: ds.todayKey,
      });
    }
    return statuses;
    // Nicht am ganzen Tag hängen: Tippen ändert nur den Inhalt, nicht die Chip-Stände.
  }, [ds.linkedStates, ds.todayKey, viewDay.sources, viewDay.struckLineIds]);
  // Das Alter bestehender Zeilen steht schon beim Öffnen fest: aus gleichem Text
  // an Vortagen bzw. der carriedTo-Kette, ohne auf drei neue Übernahmen zu warten.
  // Heute wird nur einmal indiziert: Die Tagesansicht übernimmt das Ergebnis
  // des heutigen Zettels, statt denselben Index ein zweites Mal zu bauen.
  const todayCarryAges = useMemo(() => carryAgesForDay(ds.store, ds.todayKey), [ds.store, ds.todayKey]);
  const viewCarryAges = useMemo(
    () => dayView.key === ds.todayKey ? todayCarryAges : carryAgesForDay(ds.store, dayView.key),
    [ds.store, dayView.key, ds.todayKey, todayCarryAges],
  );
  useEffect(() => { setSourcePreview(null); }, [dayView.key, grouped, listFilter, open, showSettings, showArchive, showSearch]);
  const viewOpenCount = useMemo(() => openLineCount(viewDay), [viewDay]);
  const rememberLine = useCallback((dayKey: string, lineId: string) => {
    recentLineRef.current = { dayKey, lineId };
  }, []);
  const rememberFocusedLine = useCallback((event: ReactFocusEvent<HTMLElement>) => {
    const target = event.target instanceof HTMLElement ? event.target : null;
    const line = target?.closest<HTMLElement>("[data-line-id]");
    if (!line?.dataset.lineId) return;
    rememberLine(line.dataset.dayKey ?? dayView.key, line.dataset.lineId);
  }, [dayView.key, rememberLine]);
  // Planned lines the automatic start decision left out because today's slip had already begun.
  const missingPlanLines = useMemo(() => {
    if (!ds.weekPlan?.applied || !ds.todayData.weekPlanInjected) return [];
    return missingDaySlipLines(ds.todayData, ds.weekPlan.days[ds.todayKey] ?? []);
  }, [ds.weekPlan, ds.todayData, ds.todayKey]);
  const pastOpenDays = useMemo(() => openPastDays(ds.store, ds.todayKey), [ds.store, ds.todayKey]);
  const snoozeOptions = useMemo(() => snoozePresets(ds.todayKey), [ds.todayKey]);
  const weekReview = useMemo(() => buildDaySlipWeekReview(ds.store, ds.todayKey), [ds.store, ds.todayKey]);
  // „Noch aktuell?“ wird je Tag einmal beantwortet, nicht bei jedem Render erneut gefragt.
  const [agePromptDay, setAgePromptDay] = useState<string | null>(null);
  const staleLines = useMemo(() => staleCarryAgeLines(ds.todayData, todayCarryAges), [ds.todayData, todayCarryAges]);
  // „Ja, bleibt“ gilt dauerhaft für diesen Tag; Rückgängig nimmt Antwort und Ausblenden zurück.
  const answerAgePrompt = useCallback(() => {
    if (!acknowledgeAgePrompt()) return;
    setAgePromptDay(answerAgeTodayKey);
    notify.undoable("„Noch aktuell?“ beantwortet", {
      description: "Rückgängig fragt beim nächsten Öffnen wieder.",
      duration: 6000,
      onUndo: () => { clearAgePromptAnswer(); setAgePromptDay(null); },
      undoneMessage: "Antwort zurückgenommen",
      undoneDescription: "„Noch aktuell?“ fragt beim nächsten Öffnen wieder.",
    });
  }, [acknowledgeAgePrompt, clearAgePromptAnswer, answerAgeTodayKey]);
  const sync = useMemo(() => summarizeDaySlipSync({
    pending: ds.pending,
    online: ds.online,
    saveStatus: ds.saveStatus,
    linkStatesAt: ds.linkStatesAt,
  }), [ds.pending, ds.online, ds.saveStatus, ds.linkStatesAt]);
  // Strukturierte Abschlussübersicht: Fristen, Zusagen, Aufgaben, Unzugeordnetes und Wiedervorlagen.
  const closeOverview = useMemo(() => buildDaySlipCloseOverview({
    store: ds.store,
    todayKey: ds.todayKey,
    entries: ds.triageEntries,
    sources: ds.todayData.sources,
    resolutions: ds.todayData.resolved ?? [],
    users: tenantUsers.map(person => ({ id: person.id, name: person.display_name })),
    userId,
  }), [ds.store, ds.todayKey, ds.triageEntries, ds.todayData.sources, ds.todayData.resolved, tenantUsers, userId]);

  const switchToToday = useCallback(() => setViewKey(ds.todayKey), [ds.todayKey]);
  /** Zeigt den heutigen Zettel in der Tagesansicht, etwa nach einer Übernahme. */
  const showTodaySheet = useCallback(() => {
    setViewKey(ds.todayKey);
    ds.setResolveMode(false);
    setOpen(true);
    switchView("default");
  }, [ds, setOpen, switchView]);

  // Changes are cached synchronously; closing also asks the queue to flush.
  const animateClosePanel = useCallback(() => {
    if (ds.isProcessing) return;
    closePanel(ds.flush, () => ds.setResolveMode(false));
  }, [closePanel, ds]);

  // Escape schließt den Zettel selbst. Ein offener Dialog, ein Menü oder ein
  // Popover schließt zuerst sich selbst und lässt den Zettel offen.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const panel = panelRef.current;
      const overlay = Array.from(document.querySelectorAll('[role="dialog"], [role="menu"], [data-radix-popper-content-wrapper]'))
        .some(node => !panel?.contains(node));
      if (!overlay) animateClosePanel();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, panelRef, animateClosePanel]);

  // Beim ausdrücklichen Öffnen steht der Cursor in der ersten Zeile; ein beim
  // Laden wiederhergestellter Zettel stiehlt keinen Fokus. Bei vorhandenen
  // Zeilen verdeckt die gruppierte Liste den Editor: Dann bekommt die erste
  // sichtbare Listenzeile den Fokus, nicht der verborgene Editor.
  const focusedOpenRequestRef = useRef(0);
  useEffect(() => {
    if (!open || openRequest === 0 || focusedOpenRequestRef.current === openRequest) return;
    if (!ds.ready || !dayView.isToday || showSettings || showArchive || showSearch || ds.resolveMode) return;
    focusedOpenRequestRef.current = openRequest;
    const frame = requestAnimationFrame(() => {
      if (showLineList) {
        const firstVisible = Array.from(
          panelRef.current?.querySelectorAll<HTMLElement>("[data-day-slip-list-line]") ?? [],
        ).find(node => !node.closest("details:not([open])"));
        firstVisible?.focus({ preventScroll: true });
        return;
      }
      const editor = ds.editorRef.current;
      if (!editor?.isEditable()) return;
      // Lexical setzt beim Focus nur die Auswahl; das DOM-Fokusziel wird
      // deshalb ausdrücklich gesetzt und die Auswahl im selben Update platziert.
      editor.getRootElement()?.focus({ preventScroll: true });
      editor.update(() => {
        const first = $getRoot().getFirstChild();
        if (first) first.selectStart();
        else $getRoot().selectStart();
      }, { discrete: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [open, openRequest, ds.ready, ds.editorRef, ds.resolveMode, dayView.isToday, showSettings, showArchive, showSearch, showLineList, panelRef]);

  const dragDrop = useDaySlipDragDrop({
    canDrop: canDropToDaySlip,
    isToday: dayView.isToday,
    ready: ds.ready,
    isProcessing: ds.isProcessing,
    todayCompleted: !!ds.todayData.completedAt,
    onSwitchToToday: switchToToday,
    onShowSheet: showTodaySheet,
    appendLinesToToday: ds.appendLinesToToday,
  });

  const dayClose = useDaySlipDayClose({
    ready: ds.ready,
    isProcessing: ds.isProcessing,
    resolveMode: ds.resolveMode,
    setResolveMode: ds.setResolveMode,
    unresolvedCount: ds.unresolvedCount,
    openLines: ds.openLines,
    todayKey: ds.todayKey,
    todayData: ds.todayData,
    overview: closeOverview,
    toggleResolveLine: ds.toggleResolveLine,
    moveLineToDay: ds.moveLineToDay,
    attachToAppointment: ds.attachToAppointment,
    completeDay: ds.completeDay,
    createFromLine: ds.createFromLine,
    userId,
    users: tenantUsers,
    onClose: animateClosePanel,
    onReopen: async () => {
      await ds.reopenDay();
      showTodaySheet();
    },
  });

  const openFlatEditor = useCallback(() => {
    setGrouped(false);
    setListFilter("all");
  }, []);

  /** Legt direkt unter der gewählten Zeile eine leere Zeile an und setzt den Cursor dorthin. */
  const insertLineBelow = useCallback((lineId: string) => {
    if (!canDropToDaySlip) return;
    openFlatEditor();
    requestAnimationFrame(() => {
      const editor = ds.editorRef.current;
      if (!editor?.isEditable()) return;
      editor.focus(() => editor.update(() => {
        const current = $getRoot().getChildren().find(node => $isDaySlipLineNode(node) && node.getLineId() === lineId);
        if (!current) return;
        const line = $createDaySlipLineNode();
        current.insertAfter(line);
        line.selectStart();
      }, { discrete: true }));
    });
  }, [canDropToDaySlip, ds.editorRef, openFlatEditor]);

  const contextMenu = useDaySlipLineContextMenu({
    sources: ds.todayData.sources,
    struckLineIds: ds.struckLineIds,
    deleteLine: ds.deleteLine,
    restoreLine: ds.restoreLine,
    createFromLine: ds.createFromLine,
    toggleStrike: ds.toggleStrike,
    toggleResolveLine: ds.toggleResolveLine,
    insertLineBelow,
    startTask: dayClose.startTask,
    historyFor: lineId => daySlipLineHistory(ds.todayData, lineId),
  });

  const openLineContextMenu = contextMenu.open;

  const archive = useDaySlipArchiveView({
    store: ds.store,
    archiveDays: ds.archiveDays,
    hasMore: ds.archiveHasMore,
    loading: ds.archiveLoading,
    loadDay: ds.loadArchiveDay,
    loadPage: ds.loadArchivePage,
    onOpenDay: key => { setViewKey(key); switchView("default"); },
  });

  const search = useDaySlipSearch({ tenantId, ready: ds.ready, store: ds.store, online: ds.online });
  const { jumpTo: jumpToLine } = useDaySlipLineJump({
    editorRef: ds.editorRef,
    containerRef: panelRef,
    editorReadyVersion: ds.editorReadyVersion,
    activeDayKey: dayView.key,
    enabled: open && !showSettings && !showArchive && !showSearch,
  });

  // Beim Zurückkehren aus Editor, Suche oder Triage wird die zuletzt
  // fokussierte Zeile mit dem vorhandenen Sprung-Highlight kurz markiert.
  const highlightRecentLine = useCallback(() => {
    const target = recentLineRef.current;
    if (!target || target.dayKey !== dayView.key) return;
    jumpToLine(target.dayKey, target.lineId);
  }, [dayView.key, jumpToLine]);

  const toggleGroupedList = useCallback(() => {
    setAddingLine(false);
    // Aus dem Editor bzw. der Anlegezeile führt der Knopf zurück in die Liste.
    const next = !(listVisible && grouped);
    setGrouped(next);
    writeListPrefs(userId, tenantId, { filter: listFilter, grouped: next });
    if (next) highlightRecentLine();
  }, [grouped, highlightRecentLine, listFilter, listVisible, tenantId, userId]);

  const addEditorLine = () => {
    // Die Ansicht bleibt: Der Editor erscheint nur für die neue Zeile und kehrt
    // nach dem Bestätigen (Enter) zur gewählten Liste zurück.
    setAddingLine(true);
    requestAnimationFrame(() => {
      const editor = ds.editorRef.current;
      if (!editor?.isEditable()) return;
      editor.focus(() => editor.update(() => {
        const root = $getRoot();
        const lastLine = root.getLastChild();
        if (!lastLine || lastLine.getTextContent()) root.append($createDaySlipLineNode());
        root.selectEnd();
      }));
    });
  };

  /** Öffnet den Treffer-Tag (lädt ihn bei Bedarf nach) und springt zu seiner Zeile. */
  const openSearchHit = useCallback(async (hit: DaySlipSearchHit) => {
    recentLineRef.current = { dayKey: hit.dayKey, lineId: hit.lineId };
    if (!ds.store[hit.dayKey] && !await ds.loadArchiveDay(hit.dayKey)) {
      notify.error(`Der Tageszettel vom ${formatDate(hit.dayKey)} konnte nicht geladen werden.`);
      return;
    }
    ds.setResolveMode(false);
    setViewKey(hit.dayKey);
    openFlatEditor();
    switchView("default");
    jumpToLine(hit.dayKey, hit.lineId);
  }, [ds, jumpToLine, openFlatEditor, switchView]);

  const openSearchEntity = useCallback((entity: DaySlipSearchEntity) => {
    navigate(sourcePath({ type: entity.type, id: entity.id }));
  }, [navigate]);

  const toggleSearchView = useCallback(() => {
    const closing = showSearch;
    switchView(showSearch ? "default" : "search");
    if (closing) highlightRecentLine();
  }, [highlightRecentLine, showSearch, switchView]);

  const returnToSheet = useCallback(() => {
    const fromSearchOrTriage = showSearch || ds.resolveMode;
    switchView("default");
    ds.setResolveMode(false);
    if (!showSettings && !showArchive && !showSearch) switchToToday();
    if (fromSearchOrTriage) highlightRecentLine();
  }, [ds, highlightRecentLine, showArchive, showSearch, showSettings, switchToToday, switchView]);

  const settings = useDaySlipSettingsForm({
    store: ds.store,
    setStore: ds.setStore,
    flush: ds.flush,
    insertStructuredLines: ds.insertStructuredLines,
    recurringItems: ds.recurringItems,
    setRecurringItems: ds.setRecurringItems,
    dayTemplates: ds.dayTemplates,
    setDayTemplates: ds.setDayTemplates,
    weekdayTemplates: ds.weekdayTemplates,
    setWeekdayTemplates: ds.setWeekdayTemplates,
    weekPlan: ds.weekPlan,
    onTemplateApplied: () => switchView("default"),
  });

  useEffect(() => {
    const onAppend = (event: Event) => {
      const detail = (event as CustomEvent<DaySlipAppendDetail>).detail;
      const text = detail?.text?.trim();
      if (!text) return;
      if (ds.todayData.completedAt || !ds.ready || ds.isProcessing) { notify.info("Bitte den Tageszettel zuerst öffnen und den Tag gegebenenfalls wieder öffnen."); return; }
      const added = ds.appendLinesToToday([text], detail.source);
      if (detail.showSheet) showTodaySheet();
      if (added) notify.success("Auf den Tageszettel gesetzt");
      else notify.info("Steht bereits auf dem Tageszettel");
    };
    window.addEventListener(DAY_SLIP_APPEND_EVENT, onAppend);
    return () => window.removeEventListener(DAY_SLIP_APPEND_EVENT, onAppend);
  }, [ds, showTodaySheet]);

  // Done and priority live on the node; only the timestamp tooltip and the
  // abgeleitete Altersmarke brauchen das DOM. Lexical baut die Zeilen beim
  // Tippen und Neu-Rendern neu auf, deshalb beobachtet ein MutationObserver
  // den Editor und setzt die Marke erneut, statt sich auf einen einmaligen Lauf
  // zu verlassen. Beobachtet wird nur die Altersmarke, nicht der Quellpfeil.
  useEffect(() => {
    const root = ds.editorRef.current?.getRootElement();
    if (!root) return;
    const stamps = viewDay.lineTimestamps ?? {};
    let frame = 0;
    const apply = () => {
      frame = 0;
      root.querySelectorAll<HTMLElement>(".day-slip-item").forEach((node) => {
        const id = node.dataset.lineId ?? "";
        const stamp = stamps[id];
        const timestamp = stamp ? `Erfasst: ${formatTimeStamp(stamp.addedAt)} · Abgehakt: ${formatTimeStamp(stamp.checkedAt)}` : "";
        const carryAge = viewCarryAges[id];
        const carried = carryAge?.count ?? 0;
        const derived = carryAge?.derived && carryAge.sinceDayKey ? ` – aus Vortagen abgeleitet (seit ${formatDate(carryAge.sinceDayKey)})` : "";
        const age = carried >= STALE_CARRY_THRESHOLD ? `${carried}× mitgenommen${derived} – noch aktuell?` : "";
        node.title = [timestamp, age].filter(Boolean).join(" · ");
        // Nur Darstellung: Das Zeichen entsteht per CSS und wird nie Teil des HTML.
        const value = age ? String(carried) : null;
        if (node.dataset.carryAge !== (value ?? undefined)) {
          if (value) node.dataset.carryAge = value;
          else delete node.dataset.carryAge;
        }
      });
    };
    const schedule = () => {
      if (frame) return;
      frame = requestAnimationFrame(apply);
    };
    apply();
    const observer = new MutationObserver(schedule);
    // Auch das Entfernen der Marke beim Neu-Rendern setzt sie wieder.
    observer.observe(root, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["data-carry-age"] });
    return () => { observer.disconnect(); if (frame) cancelAnimationFrame(frame); };
  }, [ds.editorRef, viewDay.lineTimestamps, viewCarryAges, ds.editorReadyVersion]);

  const handleEditorClick = useCallback((e: MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    const item = target.closest(".day-slip-item") as HTMLElement | null;
    if (!item) return;
    const lineId = item.dataset.lineId;
    if (lineId) recentLineRef.current = { dayKey: dayView.key, lineId };
    const rect = item.getBoundingClientRect();
    // Die Quellvorschau öffnet der echte Chip-Button; hier bleibt nur die linke Hakenzone.
    if (!dayView.isToday || ds.todayData.completedAt || ds.isProcessing || e.clientX - rect.left > 24) return;
    const lineText = (item.textContent ?? "").trim();
    if (!lineText || isRuleLine(lineText)) return;
    if (!lineId) return;
    ds.toggleStrike(lineId);
  }, [ds, dayView.isToday, dayView.key]);

  // Der schwebende Zettel ist ein Dialog mit aria-modal; Tab und Shift+Tab
  // bleiben deshalb im Panel. Escape behält seine bisherige Ebene (Dialoge und
  // Popover zuerst, danach der Zettel selbst).
  const trapDialogFocus = useCallback((event: ReactKeyboardEvent<HTMLElement>) => {
    if (!asDialog || event.key !== "Tab") return;
    const panel = panelRef.current;
    if (!panel) return;
    const focusables = Array.from(panel.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [contenteditable="true"], [tabindex]:not([tabindex="-1"])',
    )).filter(node =>
      !node.closest('[hidden], [aria-hidden="true"], details:not([open])') &&
      !(node as HTMLButtonElement).disabled,
    );
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement;
    if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus({ preventScroll: true });
    } else if (event.shiftKey && active === first) {
      event.preventDefault();
      last.focus({ preventScroll: true });
    }
  }, [asDialog, panelRef]);

  // Shift+F10 öffnet das vorhandene Zeilenmenü an der fokussierten Zeile –
  // sowohl in der Liste als auch im Editor. Escape führt über den Hook zurück.
  const openFocusedLineContextMenu = useCallback((event: ReactKeyboardEvent<HTMLElement>) => {
    if (event.key !== "F10" || !event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) return;
    if (!dayView.isToday || ds.todayData.completedAt || ds.isProcessing) return;
    const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!active || !panelRef.current?.contains(active)) return;

    let line: HTMLElement | null = null;
    if (active.matches("[data-day-slip-list-line]")) {
      line = active;
    } else if (active === ds.editorRef.current?.getRootElement()) {
      const anchor = window.getSelection()?.anchorNode;
      const node = anchor instanceof Element ? anchor : anchor?.parentElement;
      line = node?.closest(".day-slip-item") ?? null;
    }
    const lineId = line?.dataset.lineId;
    const text = line?.textContent?.trim() ?? "";
    if (!line || !lineId || !text || isRuleLine(text)) return;

    event.preventDefault();
    event.stopPropagation();
    const rect = line.getBoundingClientRect();
    openLineContextMenu({
      x: rect.left,
      y: rect.bottom,
      lineId,
      text,
      keyboard: true,
      returnFocusTo: active,
    });
  }, [openLineContextMenu, ds.editorRef, ds.todayData.completedAt, ds.isProcessing, dayView.isToday, panelRef]);

  const handlePanelKeyDown = useCallback((event: ReactKeyboardEvent<HTMLElement>) => {
    trapDialogFocus(event);
    if (!event.defaultPrevented) openFocusedLineContextMenu(event);
  }, [trapDialogFocus, openFocusedLineContextMenu]);

  const handleEditorContextMenu = useCallback((e: MouseEvent<HTMLDivElement>) => {
    if (!dayView.isToday || ds.todayData.completedAt || ds.isProcessing) return;
    const target = e.target as HTMLElement;
    const item = target.closest(".day-slip-item") as HTMLElement | null;
    if (!item) return;
    const lineId = item.dataset.lineId;
    const text = (item.textContent ?? "").trim();
    if (!lineId || !text || isRuleLine(text)) return;
    e.preventDefault();
    openLineContextMenu({ x: e.clientX, y: e.clientY, lineId, text });
  }, [openLineContextMenu, ds.todayData.completedAt, ds.isProcessing, dayView.isToday]);

  // The editor is a record while a past day is open; only today accepts changes.
  const handleEditorChange = useCallback((...args: Parameters<typeof ds.onEditorChange>) => {
    if (!dayView.isToday) return;
    ds.onEditorChange(...args);
  }, [dayView.isToday, ds]);

  const toggleLineFromKeyboard = useCallback((lineId: string) => {
    if (!dayView.isToday || ds.todayData.completedAt || ds.isProcessing) return;
    ds.toggleStrike(lineId);
  }, [dayView.isToday, ds]);

  return (
    <>
      {open && (
        <DaySlipSurface>
        <aside
          ref={panelRef}
          role={asDialog ? "dialog" : undefined}
          aria-modal={asDialog ? true : undefined}
          aria-label="Tageszettel"
          className={cn(
            "flex flex-col border border-border/60 bg-background/95 backdrop-blur transition-[opacity,transform] duration-300 ease-out",
            docked ? "relative h-full w-full border-y-0 border-r-0" : "fixed inset-0 z-50 h-dvh w-full overflow-hidden border-0 bg-background pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] lg:inset-auto lg:bottom-6 lg:right-6 lg:h-[min(84vh,920px)] lg:max-w-[calc(100vw-1rem)] lg:rounded-2xl lg:border lg:bg-background/95 lg:shadow-2xl",
            // Ohne Andockplatz schwebt der Zettel über dem Inhalt und startet dort
            // schmaler, damit mehr vom Inhalt sichtbar bleibt.
            !docked && (layout?.desktop && !layout.canDock ? "lg:w-[min(24rem,calc(100vw-3rem))]" : "lg:w-[min(35rem,calc(100vw-3rem))]"),
            !docked && (closing ? "dayslip-surface-close" : "dayslip-surface-open"),
            docked && closing && "opacity-0",
          )}
          onDragOver={(event) => event.preventDefault()}
          onDrop={dragDrop.handleDrop}
          onFocusCapture={rememberFocusedLine}
          onKeyDown={handlePanelKeyDown}
        >
          {docked && layout && <div
            role="separator"
            aria-label="Breite des Tageszettels"
            aria-orientation="vertical"
            aria-valuemin={320}
            aria-valuemax={Math.floor(Math.min(640, window.innerWidth * 0.45))}
            aria-valuenow={Math.round(layout.width)}
            tabIndex={0}
            className="absolute inset-y-0 -left-1 z-10 w-2 touch-none cursor-col-resize rounded hover:bg-primary/30 focus-visible:bg-primary/30 focus-visible:outline-none"
            onPointerDown={event => { event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId); }}
            onPointerMove={event => { if (event.currentTarget.hasPointerCapture(event.pointerId)) layout.setWidth(window.innerWidth - event.clientX); }}
            onPointerUp={event => { if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId); }}
            onKeyDown={event => {
              if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
                event.preventDefault();
                layout.setWidth(layout.width + (event.key === "ArrowLeft" ? 24 : -24));
              }
            }}
          />}
          <DaySlipPanelHeader
            dayView={dayView}
            pastOpenDays={pastOpenDays}
            saveStatus={ds.saveStatus}
            saveError={ds.saveError}
            serverSynced={ds.serverSynced}
            deadlineError={ds.deadlineError}
            sync={sync}
            appointments={ds.ready && dayView.isToday && !showSettings && !showArchive && !showSearch
              ? <DaySlipAppointments canAdd={canDropToDaySlip && !ds.resolveMode} />
              : undefined}
            onRetrySave={() => void ds.retrySave()}
            onSelectDay={setViewKey}
            onToday={switchToToday}
            onToggleSearch={toggleSearchView}
            onToggleSettings={() => switchView(showSettings ? "default" : "settings")}
            onToggleArchive={() => switchView(showArchive ? "default" : "archive")}
            onBackToSheet={showSettings || showArchive || showSearch || ds.resolveMode || !dayView.isToday ? returnToSheet : undefined}
            onClose={animateClosePanel}
          />
          {sourcePreview && sourcePreview.anchor.isConnected && <DaySlipSourcePreview
            key={`${sourcePreview.source.type}:${sourcePreview.source.id}`}
            target={sourcePreview}
            tenantId={tenantId}
            userId={userId}
            onClose={() => setSourcePreview(null)}
          />}
          {!ds.ready ? <div className="flex-1 p-4 text-sm text-muted-foreground">{ds.saveStatus === "error" ? "Deine lokalen Einträge bleiben erhalten. Bitte versuche das Laden erneut." : "Deine Einträge werden geladen …"}</div> : showSettings ? (
            <DaySlipSettingsView todayKey={ds.todayKey} form={settings} dayTemplateInjected={!!ds.todayData.dayTemplateInjected} transitioning={contentTransitioning} disabled={!ds.serverSynced} onRetry={() => void ds.retrySave()} />
          ) : showArchive ? (
            <DaySlipArchiveView archive={archive} transitioning={contentTransitioning} />
          ) : showSearch ? (
            <DaySlipSearchView search={search} transitioning={contentTransitioning} onOpenHit={hit => { void openSearchHit(hit); }} onOpenEntity={openSearchEntity} />
          ) : !dayView.isToday ? (
            <div className="flex min-h-0 flex-1 flex-col">
              <div className="border-b border-border/60 bg-muted/30 px-4 py-2 text-xs" role="status">
                {dayView.completedAt
                  ? <>Abgeschlossen am {new Date(dayView.completedAt).toLocaleString("de-DE", { dateStyle: "medium", timeStyle: "short" })}</>
                  : <>Nicht abgeschlossen. {viewOpenCount > 0
                    ? `${viewOpenCount} offene ${viewOpenCount === 1 ? "Punkt wird" : "Punkte werden"} dir heute zur Übernahme angeboten.`
                    : "Alle Punkte sind abgehakt oder zugewiesen."}</>}
                {!dayView.completedAt && viewOpenCount > 0 && canDropToDaySlip && (
                  <button
                    type="button"
                    className="mt-1 rounded border border-palette-amber/50 px-2 py-0.5 hover:bg-palette-amber/20"
                    title="Legt die offenen und fälligen Zeilen dieses Tages auf den heutigen Zettel"
                    onClick={() => { if (ds.carryOverDay(dayView.key)) showTodaySheet(); }}
                  >
                    Offene Punkte in heute übernehmen
                  </button>
                )}
              </div>
              <DaySlipLexicalEditor
                key={`editor-view-${dayView.key}`}
                readOnly
                hidden={false}
                initialHtml={viewDay.html}
                initialNodes={viewDay.nodes}
                dayKey={dayView.key}
                doneLineIds={viewDay.struckLineIds ?? viewDay.struckLines}
                resolveMode={false}
                editorConfig={ds.editorConfig}
                onEditorChange={() => { /* Past days are a record and never accept edits. */ }}
                onEditorReady={ds.handleEditorReady}
                onEditorClick={handleEditorClick}
                onEditorContextMenu={handleEditorContextMenu}
                onDrop={dragDrop.handleDrop}
              />
              {viewOpenCount === 0 && <p className="px-4 py-3 text-xs text-muted-foreground">Keine offenen Punkte an diesem Tag.</p>}
            </div>
          ) : (
            <div className={`flex min-h-0 flex-1 flex-col transition-all duration-300 ease-out ${contentTransitioning ? "opacity-0 translate-y-1" : "opacity-100 translate-y-0"}`}>
              {!ds.resolveMode && <DaySlipListToolbar
                entries={listEntries}
                filter={listFilter}
                grouped={listVisible && grouped}
                onFilter={filter => {
                  setListFilter(filter);
                  setAddingLine(false);
                  writeListPrefs(userId, tenantId, { filter, grouped });
                }}
                onToggle={toggleGroupedList}
                onAdd={canDropToDaySlip && listVisible ? addEditorLine : undefined}
              />}
              {ds.lastMerge && (
                <div className="border-b border-primary/30 bg-primary/5 px-4 py-2 text-xs" role="status">
                  <p>{ds.lastMerge.conflicts === 1 ? "Eine Zeile wurde" : `${ds.lastMerge.conflicts} Zeilen wurden`} mit einem anderen Gerät zusammengeführt. Die fremde Fassung steht als Kopie daneben.</p>
                  <button type="button" className="mt-1 underline" onClick={ds.clearMergeNotice}>Verstanden</button>
                </div>
              )}
              {staleLines.length > 0 && !ds.todayData.completedAt && !ds.todayData.agePromptAnsweredAt && !ds.resolveMode && agePromptDay !== ds.todayKey && (
                <div className="border-b border-palette-amber/40 bg-palette-amber/10 px-4 py-2 text-xs" role="status">
                  <p className="font-medium">
                    Noch aktuell? {staleLines.length === 1 ? "Eine Zeile wurde" : `${staleLines.length} Zeilen wurden`} schon {STALE_CARRY_THRESHOLD}× mitgenommen.
                  </p>
                  <ul className="mt-1 space-y-0.5 text-muted-foreground">
                    {staleLines.slice(0, 3).map(line => <li key={line.id}>„{line.text}“ · {line.count}×{line.derived && line.sinceDayKey ? ` · abgeleitet aus Vortagen seit ${formatDate(line.sinceDayKey)}` : ""}</li>)}
                    {staleLines.length > 3 && <li>… und {staleLines.length - 3} weitere</li>}
                  </ul>
                  <div className="mt-1 flex flex-wrap gap-2">
                    <button type="button" className="rounded border border-palette-amber/50 px-2 py-0.5 hover:bg-palette-amber/20" onClick={answerAgePrompt}>Ja, bleibt</button>
                    <button type="button" className="rounded border border-border/60 px-2 py-0.5 hover:bg-muted" onClick={() => { setAgePromptDay(ds.todayKey); ds.setResolveMode(true); }}>Prüfen</button>
                  </div>
                </div>
              )}
              <DaySlipLexicalEditor
                key={`editor-${ds.todayKey}`}
                forceReloadToken={ds.editorReloadToken}
                readOnly={!!ds.todayData.completedAt || ds.isProcessing}
                hidden={listVisible || (ds.resolveMode && (ds.triageEntries.length > 0 || closeOverview.requiresAcknowledgement))}
                initialHtml={ds.todayData.html}
                initialNodes={ds.todayData.nodes}
                dayKey={ds.todayKey}
                doneLineIds={ds.struckLineIds}
                resolveMode={ds.resolveMode}
                editorConfig={ds.editorConfig}
                onEditorChange={handleEditorChange}
                onEditorReady={ds.handleEditorReady}
                onEditorClick={handleEditorClick}
                onEditorContextMenu={handleEditorContextMenu}
                onOpenSource={setSourcePreview}
                chipStatuses={chipStatuses}
                workflowColors={workflowColors}
                onFocus={() => { if (!addingLine) openFlatEditor(); }}
                onToggleLine={toggleLineFromKeyboard}
                onLineCommit={() => setAddingLine(false)}
                onDrop={dragDrop.handleDrop}
              />

              {listVisible && <DaySlipList
                entries={listEntries}
                html={ds.todayData.html}
                filter={listFilter}
                grouped={grouped}
                readOnly={!canDropToDaySlip}
                carryAges={todayCarryAges}
                workflowColors={workflowColors}
                chipStatuses={chipStatuses}
                onOpenLine={id => { rememberLine(ds.todayKey, id); openFlatEditor(); jumpToLine(ds.todayKey, id, canDropToDaySlip); }}
                onToggleDone={ds.toggleStrike}
                onOpenSource={setSourcePreview}
                onAddLine={canDropToDaySlip ? addEditorLine : undefined}
              />}

              {ds.resolveMode && (ds.triageEntries.length > 0 || closeOverview.requiresAcknowledgement) && <DaySlipTriagePanel
                overview={closeOverview}
                sources={ds.todayData.sources}
                timestamps={ds.todayData.lineTimestamps}
                resolvedByLineId={ds.resolvedByLineId}
                resolvedItems={ds.resolvedItems}
                unresolvedCount={ds.unresolvedCount}
                isProcessing={ds.isProcessing}
                snoozeOptions={snoozeOptions}
                todayKey={ds.todayKey}
                userId={userId}
                users={tenantUsers}
                acknowledged={dayClose.acknowledged}
                onAcknowledge={dayClose.setAcknowledged}
                onCarryOver={ds.carryOver}
                onDismiss={() => { ds.setResolveMode(false); highlightRecentLine(); }}
                onAssign={ds.toggleResolveLine}
                onUpdateTaskOptions={ds.updateTaskOptions}
                onOpenSource={source => navigate(sourcePath(source))}
              />}

              {!ds.resolveMode && ds.resolvedItems.length > 0 && <div className="border-b px-4 py-2 text-xs">
                <p>{ds.resolvedItems.filter(item => item.persisted).length} erfolgreich erstellt / verknüpft · {ds.resolvedItems.filter(item => !item.persisted && ["task", "note", "decision"].includes(item.target)).length} zur Erstellung vorgemerkt</p>
                {ds.resolvedItems.filter(item => item.error).map(item => <p key={item.lineId} role="alert" className="mt-1 text-destructive">{item.text}: {item.error}</p>)}
                {!ds.todayData.completedAt && <button className="mt-1 underline" onClick={() => { dayClose.applyLineShortcuts(); ds.setResolveMode(true); }}>Zuordnung prüfen</button>}
              </div>}
              {!ds.todayData.completedAt && <DaySlipWeekPlanning
                key={`week-${ds.todayKey}`}
                recurringItems={ds.recurringItems}
                weekPlan={ds.weekPlan}
                onChangePlan={ds.setWeekPlan}
                missingPlanLines={missingPlanLines}
                onAppendMissing={() => ds.appendLinesToToday(missingPlanLines)}
                carryEntries={ds.carryEntries}
                onCarryOver={ds.carryOver}
                review={weekReview}
              />}

              <DaySlipDayFooter
                completedAt={ds.todayData.completedAt}
                dayMood={ds.todayData.dayMood}
                resolveMode={ds.resolveMode}
                isProcessing={ds.isProcessing}
                completeButtonLabel={dayClose.completeButtonLabel}
                completeButtonHint={dayClose.completeButtonHint}
                onSetMood={ds.setMood}
                onComplete={() => { void dayClose.requestCompleteDay(); }}
                onReopen={() => { void ds.reopenDay(); }}
              />
            </div>
          )}
        </aside>
        </DaySlipSurface>
      )}

      <DaySlipLineContextMenu contextMenu={contextMenu} />
      <DaySlipTaskDialog dayClose={dayClose} userId={userId} users={tenantUsers} />
      <DaySlipLegacyDialog form={settings} />

      {dayClose.completionMessage && (
        <div className="fixed bottom-24 right-6 z-50 rounded-lg border border-palette-green/40 bg-palette-green/10 px-3 py-1.5 text-xs text-palette-green shadow-lg backdrop-blur">{dayClose.completionMessage}</div>
      )}

      <DaySlipPanelTrigger
        open={open}
        docked={docked}
        unresolvedCount={ds.unresolvedCount}
        canDrop={canDropToDaySlip}
        isDragging={dragDrop.isDragging}
        isOverButton={dragDrop.isOverButton}
        showCompletePulse={dayClose.showCompletePulse}
        buttonRef={triggerRef}
        onToggle={open ? animateClosePanel : openPanel}
        onDragOver={dragDrop.handleButtonDragOver}
        onDragLeave={dragDrop.handleButtonDragLeave}
        onDrop={dragDrop.handleButtonDrop}
      />
    </>
  );
}
