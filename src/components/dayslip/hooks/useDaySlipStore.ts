import { useCallback, useEffect, useMemo, useRef, useState, type SetStateAction } from "react";
import { $getRoot, ParagraphNode, type EditorState, type LexicalEditor } from "lexical";
import { $generateHtmlFromNodes } from "@lexical/html";
import { HorizontalRuleNode } from "@lexical/react/LexicalHorizontalRuleNode";
import { useQueryClient } from "@tanstack/react-query";
import { notify } from "@/lib/notify";
import { TASKS_QUERY_KEY } from "@/hooks/useMyWorkTasksData";
import { completeDaySlipTask } from "../daySlipTaskCompletion";
import { supabase } from "@/integrations/supabase/client";
import { debugConsole } from "@/utils/debugConsole";
import { DaySlipLineNode, $createDaySlipLineNode } from "@/components/lexical/DaySlipLineNode";
import { LabeledHorizontalRuleNode } from "@/components/lexical/LabeledHorizontalRuleNode";
import { useDaySlipPersistence } from "./useDaySlipPersistence";
import {
  type DaySlipDayData, type DaySlipLineEntry, type DaySlipSource,
  type ResolvedItem, type ResolveTarget, type TaskOptions, type DaySlipSettings,
  toDayKey, extractLinesFromHtml, templateForDayKey, weekdayOfDayKey,
} from "../dayslipTypes";
import { appendEntries, appendStructuredLines, carryLines, collectCarryLines, completedArchiveDays, decideDayStart, emptyDay, removeLineFromDay, restoreLineToDay, type RemovedDaySlipLine } from "../daySlipState";
import { createExportTarget, isExportTarget } from "../daySlipExport";
import { collectLinkedIds, countLinkedIds, reconcileDaySlip, type DaySlipReconcileChanges } from "../daySlipReconcile";
import { loadLinkedStates } from "../daySlipLinkStates";

const errorMessage = (error: unknown) => error && typeof error === "object" && "message" in error ? String(error.message) : String(error);

export function useDaySlipStore(userId: string, tenantId: string) {
  const queryClient = useQueryClient();
  const persistence = useDaySlipPersistence(userId, tenantId);
  const { store, storeRef, setStore, settings, setSettings, ready, flush, mergeVersion } = persistence;
  const [resolveMode, setResolveMode] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const processing = useRef(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const editorRef = useRef<LexicalEditor | null>(null);
  const [editorReadyVersion, setEditorReadyVersion] = useState(0);
  const [editorReloadToken, setEditorReloadToken] = useState(0);
  // Nach einer Zusammenführung mit einem anderen Gerät zeigt der Editor den vereinigten
  // Stand; sonst würde der nächste Tastendruck die fremden Zeilen wieder überschreiben.
  useEffect(() => {
    if (mergeVersion > 0) setEditorReloadToken(token => token + 1);
  }, [mergeVersion]);
  const [todayKey, setTodayKey] = useState(() => toDayKey(new Date()));
  useEffect(() => {
    const update = () => setTodayKey(toDayKey(new Date()));
    const timer = setInterval(update, 15000);
    window.addEventListener("focus", update);
    return () => { clearInterval(timer); window.removeEventListener("focus", update); };
  }, []);
  useEffect(() => { setResolveMode(false); }, [todayKey]);

  const todayData = store[todayKey] ?? emptyDay();
  const allLineEntries = useMemo(() => extractLinesFromHtml(todayData.html), [todayData.html]);
  const struckLineIds = todayData.struckLineIds ?? todayData.struckLines ?? [];
  const resolvedItems = todayData.resolved ?? [];
  const resolvedByLineId = new Map(resolvedItems.map(item => [item.lineId, item.target]));
  const openLines = allLineEntries.filter(entry => !struckLineIds.includes(entry.id) && !resolvedByLineId.has(entry.id));
  const triageEntries = allLineEntries.filter(entry => openLines.includes(entry) || resolvedByLineId.has(entry.id));
  const carryEntries = useMemo(() => collectCarryLines(store, todayKey), [store, todayKey]);
  const archiveDays = completedArchiveDays(store, todayKey);

  const changeDay = useCallback((update: (day: DaySlipDayData) => DaySlipDayData, content = false, key = todayKey) => {
    if (!ready || processing.current || storeRef.current[key]?.completedAt) return false;
    const prev = storeRef.current;
    const day = prev[key] ?? emptyDay();
    const nextDay = update(day);
    if (nextDay === day) return false;
    setStore({ ...prev, [key]: nextDay });
    if (content) setEditorReloadToken(token => token + 1);
    return true;
  }, [ready, setStore, storeRef, todayKey]);

  const setSetting = useCallback(<K extends keyof DaySlipSettings>(key: K, action: SetStateAction<DaySlipSettings[K]>) => {
    if (!ready) return;
    setSettings(prev => ({ ...prev, [key]: typeof action === "function" ? (action as (value: DaySlipSettings[K]) => DaySlipSettings[K])(prev[key]) : action }));
  }, [ready, setSettings]);
  const setRecurringItems = useCallback((action: SetStateAction<DaySlipSettings["recurringItems"]>) => setSetting("recurringItems", action), [setSetting]);
  const setDayTemplates = useCallback((action: SetStateAction<DaySlipSettings["dayTemplates"]>) => setSetting("dayTemplates", action), [setSetting]);
  const setWeekPlan = useCallback((action: SetStateAction<DaySlipSettings["weekPlan"]>) => setSetting("weekPlan", action), [setSetting]);
  const setWeekdayTemplates = useCallback((action: SetStateAction<DaySlipSettings["weekdayTemplates"]>) => setSetting("weekdayTemplates", action), [setSetting]);

  const setLineDone = useCallback((lineId: string, done: boolean, key = todayKey) => {
    if (!ready || processing.current || storeRef.current[key]?.completedAt) return;
    // The node carries the state so it survives in html and JSON; day data mirrors it for triage and carry.
    if (key === todayKey) {
      editorRef.current?.update(() => {
        $getRoot().getChildren().forEach(node => {
          if (node instanceof DaySlipLineNode && node.getLineId() === lineId) node.setDone(done);
        });
      });
    }
    changeDay(day => {
      const struck = new Set(day.struckLineIds ?? day.struckLines ?? []);
      if (struck.has(lineId) === done) return day;
      if (done) struck.add(lineId); else struck.delete(lineId);
      const stamp = { ...(day.lineTimestamps?.[lineId] ?? { addedAt: new Date().toISOString() }) };
      if (done) stamp.checkedAt ??= new Date().toISOString(); else delete stamp.checkedAt;
      // Von Hand gesetzt oder gelöst: Der Abgleich nimmt dieses Häkchen nie zurück.
      const auto = day.linkSyncedDone?.filter(id => id !== lineId);
      return { ...day, struckLineIds: [...struck], linkSyncedDone: auto?.length ? auto : undefined, lineTimestamps: { ...day.lineTimestamps, [lineId]: stamp }, resolved: done ? day.resolved : day.resolved?.filter(item => item.lineId !== lineId || item.persisted) };
    }, false, key);
    const source = storeRef.current[key]?.sources?.[lineId];
    if (done && source?.type === "case" && source.nextActionLabel) {
      void supabase.from("case_items").update({ next_action_label: null, next_action_due_at: null })
        .eq("id", source.id).eq("next_action_label", source.nextActionLabel)
        .then(({ error }) => { if (error) debugConsole.error("Nächster Schritt konnte nicht erledigt werden", error); });
    }
  }, [changeDay, ready, todayKey, storeRef]);
  const toggleStrike = useCallback((lineId: string) => {
    const day = storeRef.current[todayKey];
    if (!ready || processing.current || !day || day.completedAt) return;
    const done = (day.struckLineIds ?? day.struckLines ?? []).includes(lineId);
    const source = day.sources?.[lineId];
    if (source?.type !== "task" || !source.completeTask) {
      setLineDone(lineId, !done);
      return;
    }
    if (done) {
      notify.info("Erledigte Aufgaben kannst du in der Aufgabenansicht wieder öffnen.");
      return;
    }
    processing.current = true;
    setIsProcessing(true);
    void (async () => {
      try {
        await completeDaySlipTask(tenantId, source.id);
      } catch (error) {
        debugConsole.error("Aufgabe vom Tageszettel konnte nicht erledigt werden", error);
        if (mounted.current) notify.error("Aufgabe konnte nicht als erledigt gespeichert werden. Bitte erneut versuchen.");
        return;
      } finally {
        processing.current = false;
        if (mounted.current) setIsProcessing(false);
      }
      void queryClient.invalidateQueries({ queryKey: TASKS_QUERY_KEY(userId, tenantId) });
      if (mounted.current) {
        setLineDone(lineId, true);
        notify.success("Aufgabe als erledigt gespeichert");
      }
    })();
  }, [queryClient, ready, setLineDone, storeRef, tenantId, todayKey, userId]);

  const appendLinesToToday = useCallback((lines: string[], source?: DaySlipSource) => {
    return changeDay(day => appendEntries(day, lines.map(text => ({ id: crypto.randomUUID(), text: text.trim(), source }))), true);
  }, [changeDay]);
  const insertStructuredLines = useCallback((lines: string[]) => {
    // A manually applied template is this day's template and plan; the automatic one must not duplicate it.
    changeDay(day => ({ ...appendStructuredLines(day, lines), dayTemplateInjected: true }), true);
  }, [changeDay]);
  /** Returns what was removed so the UI can offer undo; null when nothing was deleted. */
  const deleteLine = useCallback((lineId: string): RemovedDaySlipLine | null => {
    if (!ready || processing.current || storeRef.current[todayKey]?.completedAt) return null;
    const day = storeRef.current[todayKey];
    if (!day) return null;
    const { removed } = removeLineFromDay(day, lineId);
    if (!removed) return null;
    setStore(prev => ({ ...prev, [todayKey]: removeLineFromDay(prev[todayKey] ?? emptyDay(), lineId).day }));
    setEditorReloadToken(token => token + 1);
    return removed;
  }, [ready, setStore, storeRef, todayKey]);

  const restoreLine = useCallback((removed: RemovedDaySlipLine) => {
    if (!ready || processing.current || storeRef.current[todayKey]?.completedAt) return;
    setStore(prev => ({ ...prev, [todayKey]: restoreLineToDay(prev[todayKey] ?? emptyDay(), removed) }));
    setEditorReloadToken(token => token + 1);
  }, [ready, setStore, storeRef, todayKey]);

  const toggleResolveLine = useCallback((lineId: string, text: string, target: ResolveTarget, snoozeUntil?: string, taskOptions?: TaskOptions) => {
    changeDay(day => {
      const existing = day.resolved?.find(item => item.lineId === lineId);
      if (existing?.persisted) return day;
      const undo = target !== "snoozed" && existing?.target === target && !snoozeUntil && !taskOptions;
      const tomorrow = new Date(`${todayKey}T12:00:00`); tomorrow.setDate(tomorrow.getDate() + 1);
      const struck = new Set(day.struckLineIds ?? day.struckLines ?? []);
      if (undo) struck.delete(lineId); else struck.add(lineId);
      const resolved = (day.resolved ?? []).filter(item => item.lineId !== lineId);
      if (!undo) resolved.push({ lineId, text, target, snoozeUntil: target === "snoozed" ? snoozeUntil ?? toDayKey(tomorrow) : undefined, taskOptions });
      return { ...day, struckLineIds: [...struck], resolved };
    });
  }, [changeDay, todayKey]);

  const updateTaskOptions = useCallback((lineId: string, taskOptions: TaskOptions) => {
    changeDay(day => ({ ...day, resolved: day.resolved?.map(item => item.lineId === lineId && !item.persisted ? { ...item, taskOptions } : item) }));
  }, [changeDay]);

  const carryOver = useCallback(() => {
    if (!ready || processing.current || storeRef.current[todayKey]?.completedAt) return;
    setStore(prev => carryLines(prev, todayKey, collectCarryLines(prev, todayKey)));
    setEditorReloadToken(token => token + 1);
  }, [ready, setStore, storeRef, todayKey]);

  const createResolvedItem = useCallback(async (item: ResolvedItem, key: string) => {
    if (!isExportTarget(item.target)) return;
    return createExportTarget({
      userId, tenantId, dayKey: key, lineId: item.lineId, text: item.text, target: item.target,
      taskOptions: item.taskOptions, entityId: item.entityId, existingSource: storeRef.current[key]?.sources?.[item.lineId],
    });
  }, [storeRef, userId, tenantId]);

  const persistResolvedItems = useCallback(async (key = todayKey, onlyLineId?: string): Promise<boolean> => {
    const items = storeRef.current[key]?.resolved ?? [];
    let success = true;
    for (const item of items) {
      if (item.persisted || (onlyLineId && item.lineId !== onlyLineId) || !["note", "task", "decision"].includes(item.target)) continue;
      if (!mounted.current) return false;
      try {
        const entityId = await createResolvedItem(item, key);
        if (!mounted.current) return false;
        setStore(prev => {
          const day = prev[key];
          return { ...prev, [key]: { ...day, resolved: day.resolved?.map(row => row.lineId === item.lineId ? { ...row, entityId, persisted: true, error: undefined } : row), sources: { ...day.sources, [item.lineId]: { type: item.target as DaySlipSource["type"], id: entityId! } } } };
        });
      } catch (error) {
        success = false;
        setStore(prev => ({ ...prev, [key]: { ...prev[key], resolved: prev[key]?.resolved?.map(row => row.lineId === item.lineId ? { ...row, error: errorMessage(error) } : row) } }));
      }
    }
    if (!mounted.current) return false;
    const saved = await flush();
    return success && saved;
  }, [todayKey, storeRef, createResolvedItem, setStore, flush]);

  const completeDay = useCallback(async (): Promise<boolean> => {
    if (!ready || processing.current) return false;
    const key = todayKey;
    if (storeRef.current[key]?.completedAt) return true;
    const day = storeRef.current[key] ?? emptyDay();
    const struck = new Set(day.struckLineIds ?? day.struckLines ?? []);
    if (extractLinesFromHtml(day.html).some(line => !struck.has(line.id) && !day.resolved?.some(item => item.lineId === line.id))) { setResolveMode(true); return false; }
    processing.current = true; setIsProcessing(true);
    try {
      if (!await persistResolvedItems(key) || !mounted.current) return false;
      setStore(prev => ({ ...prev, [key]: { ...(prev[key] ?? emptyDay()), completedAt: new Date().toISOString() } }));
      if (await flush()) return true;
      // A failed completion write stays visibly open and retryable.
      setStore(prev => ({ ...prev, [key]: { ...prev[key], completedAt: undefined } }));
      return false;
    } finally { processing.current = false; if (mounted.current) setIsProcessing(false); }
  }, [ready, todayKey, storeRef, persistResolvedItems, setStore, flush]);

  const reopenDay = useCallback(async () => {
    if (processing.current) return;
    setStore(prev => ({ ...prev, [todayKey]: { ...prev[todayKey], completedAt: undefined } }));
    setResolveMode(false);
    await flush();
  }, [todayKey, setStore, flush]);

  const createFromLine = useCallback(async (lineId: string, text: string, target: "note" | "task", taskOptions?: TaskOptions): Promise<boolean> => {
    if (!ready || processing.current || storeRef.current[todayKey]?.completedAt) return false;
    processing.current = true; setIsProcessing(true);
    try {
      const old = storeRef.current[todayKey]?.resolved?.find(item => item.lineId === lineId);
      if (old?.persisted) return true;
      setStore(prev => {
        const day = prev[todayKey] ?? emptyDay();
        return { ...prev, [todayKey]: { ...day, resolved: [...(day.resolved ?? []).filter(item => item.lineId !== lineId), { lineId, text, target, taskOptions }], struckLineIds: [...new Set([...(day.struckLineIds ?? day.struckLines ?? []), lineId])] } };
      });
      return await persistResolvedItems(todayKey, lineId);
    } finally { processing.current = false; if (mounted.current) setIsProcessing(false); }
  }, [ready, storeRef, todayKey, setStore, persistResolvedItems]);

  const onEditorChange = useCallback((editorState: EditorState, editor: LexicalEditor) => {
    if (!ready || processing.current || storeRef.current[todayKey]?.completedAt) return;
    editorState.read(() => {
      const html = $generateHtmlFromNodes(editor, null);
      const plainText = $getRoot().getTextContent();
      const nodes = JSON.stringify(editorState.toJSON());
      const linked: Record<string, DaySlipSource> = {};
      $getRoot().getChildren().forEach(node => {
        if (node instanceof DaySlipLineNode) { const source = node.getSource(); if (source) linked[node.getLineId()] = source; }
      });
      setStore(prev => {
        const day = prev[todayKey] ?? emptyDay();
        if (day.nodes === nodes && day.html === html) return prev;
        const ids = new Set(extractLinesFromHtml(html).map(line => line.id));
        const lineTimestamps = { ...day.lineTimestamps };
        ids.forEach(id => { lineTimestamps[id] ??= { addedAt: new Date().toISOString() }; });
        const sources = Object.fromEntries(Object.entries({ ...day.sources, ...linked }).filter(([id]) => ids.has(id)));
        // html is the record of checked lines, so a reloaded sheet keeps its state even without the mirror list.
        const doneInHtml = new DOMParser().parseFromString(html, "text/html").querySelectorAll('p[data-done="true"]');
        const struck = new Set([...(day.struckLineIds ?? day.struckLines ?? []), ...Array.from(doneInHtml, p => p.getAttribute("data-line-id") ?? "")].filter(id => ids.has(id)));
        return { ...prev, [todayKey]: { ...day, html, plainText, nodes, sources, lineTimestamps, linkSyncedDone: day.linkSyncedDone?.filter(id => ids.has(id)), resolved: day.resolved?.filter(item => ids.has(item.lineId)), struckLineIds: [...struck] } };
      });
    });
  }, [ready, storeRef, todayKey, setStore]);
  const handleEditorReady = useCallback((editor: LexicalEditor) => { editorRef.current = editor; setEditorReadyVersion(version => version + 1); }, []);

  // One automatic start decision per day for the weekday template, the week plan and the routines; never race a remote load.
  useEffect(() => {
    if (!ready || todayData.completedAt) return;
    const weekdayTemplate = templateForDayKey(todayKey, settings.dayTemplates, settings.weekdayTemplates);
    const templateLines = weekdayTemplate?.lines ?? [];
    const recurring = settings.recurringItems.filter(item => item.weekday === "all" || item.weekday === weekdayOfDayKey(todayKey)).map(item => item.text);
    const planned = settings.weekPlan?.applied ? settings.weekPlan.days[todayKey] ?? [] : [];
    // The decision is taken once per day even when nothing is inserted, so an emptied slip never
    // receives the template or the plan later; only a slip that has not begun gets those lines.
    const pending = !todayData.dayTemplateInjected || !todayData.recurringInjected || (!todayData.weekPlanInjected && planned.length > 0);
    if (!pending) return;
    // Repeated inside the update so a parallel edit between render and update cannot add lines to a started slip.
    changeDay(day => decideDayStart(day, { templateLines, recurringLines: recurring, weekPlanLines: planned }).day, true);
  }, [ready, todayData.completedAt, todayData.recurringInjected, todayData.weekPlanInjected, todayData.dayTemplateInjected, settings.recurringItems, settings.weekPlan, settings.dayTemplates, settings.weekdayTemplates, todayKey, changeDay]);

  // Refresh deadlines after reconnect/focus and periodically, including deadlines added later in the day.
  const [deadlineRefresh, setDeadlineRefresh] = useState(0);
  useEffect(() => {
    const refresh = () => setDeadlineRefresh(value => value + 1);
    window.addEventListener("focus", refresh); window.addEventListener("online", refresh);
    const timer = setInterval(refresh, 60000);
    return () => { clearInterval(timer); window.removeEventListener("focus", refresh); window.removeEventListener("online", refresh); };
  }, []);
  const [deadlineError, setDeadlineError] = useState<string | null>(null);
  useEffect(() => {
    if (!ready || todayData.completedAt || isProcessing) return;
    let cancelled = false;
    const run = async () => {
      try {
        const tomorrow = new Date(`${todayKey}T12:00:00`); tomorrow.setDate(tomorrow.getDate() + 1);
        const next = toDayKey(tomorrow);
        const start = new Date(`${todayKey}T00:00:00`).toISOString();
        const end = new Date(`${next}T00:00:00`).toISOString();
        const responses = await Promise.all([
          supabase.from("tasks").select("id,title,status").eq("tenant_id", tenantId).or(`assigned_to.eq.${userId},assigned_to.ilike.%${userId}%,user_id.eq.${userId}`).neq("status", "completed").gte("due_date", start).lt("due_date", end),
          supabase.from("quick_notes").select("id,title,content").eq("user_id", userId).is("deleted_at", null).or("is_archived.is.null,is_archived.eq.false").gte("follow_up_date", todayKey).lt("follow_up_date", next),
          supabase.from("case_items").select("id,subject").eq("tenant_id", tenantId).neq("status", "erledigt").gte("due_at", start).lt("due_at", end),
          // Offene Entscheidungen tragen 'active' oder 'open'; 'resolved' existiert im Schema nicht.
          supabase.from("task_decisions").select("id,title").eq("tenant_id", tenantId).in("status", ["active", "open"]).is("archived_at", null).gte("response_deadline", start).lt("response_deadline", end),
        ]);
        if (cancelled) return;
        const error = responses.find(result => result.error)?.error;
        if (error) throw error;
        const entries: Array<DaySlipLineEntry & { source: DaySlipSource }> = [];
        // Fristzeilen werden als Erinnerung für heute markiert: Ändert sich die Frist, räumt
        // der Zustandsabgleich die Zeile wieder weg; selbst angelegte Verknüpfungen nie.
        const add = (type: DaySlipSource["type"], id: string, text: string) => {
          const line = text.trim();
          if (line) entries.push({ id: crypto.randomUUID(), text: line, source: { type, id, reminderDay: todayKey, reminderText: line } });
        };
        responses[0].data?.forEach(row => add("task", row.id, `📋 ${row.title}`));
        responses[1].data?.forEach(row => add("note", row.id, `📝 ${(row.title || row.content || "").slice(0, 80)}`));
        responses[2].data?.forEach(row => add("case", row.id, `📁 ${row.subject || "Vorgang"}`));
        responses[3].data?.forEach(row => add("decision", row.id, `⚖️ ${row.title}`));
        changeDay(day => appendEntries(day, entries), true);
        setDeadlineError(null);
      } catch (error) { if (!cancelled) setDeadlineError(errorMessage(error)); }
    };
    void run();
    return () => { cancelled = true; };
  }, [ready, userId, tenantId, todayKey, todayData.completedAt, deadlineRefresh, changeDay, isProcessing]);

  /**
   * Zustandsabgleich der verknüpften Zeilen mit dem Serverstand. Läuft beim Start, bei
   * Fokus/Rückkehr ins Fenster, online, periodisch und nach jedem Realtime-Ereignis –
   * damit werden auch verpasste Ereignisse (Verbindungsabbruch, Hintergrundtab) nachgeholt.
   */
  const identityRef = useRef({ userId, tenantId });
  useEffect(() => { identityRef.current = { userId, tenantId }; }, [userId, tenantId]);
  const reconcileOnce = useCallback(async (): Promise<{ changedDays: string[]; changes: DaySlipReconcileChanges } | null> => {
    const ids = collectLinkedIds(storeRef.current);
    if (!countLinkedIds(ids)) return null;
    const identity = { ...identityRef.current };
    const { states, error } = await loadLinkedStates({ userId: identity.userId, tenantId: identity.tenantId, ids });
      // Antwort gehört zu einem anderen Konto oder Büro: nicht anwenden.
      if (identityRef.current.userId !== identity.userId || identityRef.current.tenantId !== identity.tenantId || !mounted.current) return null;
      if (error) {
        debugConsole.error("Verknüpfungen des Tageszettels konnten nicht abgeglichen werden", error);
        return null;
      }
      const changedDays: string[] = [];
      const changes: DaySlipReconcileChanges = { checked: [], reopened: [], unlinked: [], relabeled: [], removed: [] };
      for (const key of Object.keys(storeRef.current)) {
        const preview = reconcileDaySlip(storeRef.current[key], states, key);
        if (!preview.changed) continue;
        // Immer auf dem aktuellen Stand anwenden: Zwischenzeitliche Bearbeitungen bleiben.
        if (!changeDay(day => reconcileDaySlip(day, states, key).day, key === todayKey, key)) continue;
        changedDays.push(key);
        (Object.keys(changes) as Array<keyof DaySlipReconcileChanges>).forEach(name => changes[name].push(...preview.changes[name]));
      }
    return { changedDays, changes };
  }, [changeDay, storeRef, todayKey]);

  // Läufe werden aneinandergereiht: Ein während eines Abgleichs ausgelöstes Ereignis wird
  // danach mit den dann aktuellen Daten nachgeholt, statt verloren zu gehen.
  const reconcileChain = useRef<Promise<unknown>>(Promise.resolve());
  const reconcileLinks = useCallback((): Promise<{ changedDays: string[]; changes: DaySlipReconcileChanges } | null> => {
    const run = reconcileChain.current.then(() => reconcileOnce());
    reconcileChain.current = run.catch(() => undefined);
    return run;
  }, [reconcileOnce]);

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    const run = () => { if (!cancelled) void reconcileLinks(); };
    run();
    const timer = setInterval(run, 60000);
    const visible = () => { if (document.visibilityState === "visible") run(); };
    window.addEventListener("focus", run);
    window.addEventListener("online", run);
    document.addEventListener("visibilitychange", visible);
    return () => {
      cancelled = true;
      clearInterval(timer);
      window.removeEventListener("focus", run);
      window.removeEventListener("online", run);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [ready, reconcileLinks]);

  useEffect(() => {
    if (!ready) return;
    // Ereignisse werden gebündelt und lösen den vollständigen Abgleich aus: Nur so kommen
    // auch Wiedereröffnungen, Löschungen und Friständerungen an, die kein UPDATE-Payload trägt.
    let pending: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      if (pending) clearTimeout(pending);
      pending = setTimeout(() => { pending = undefined; void reconcileLinks(); }, 300);
    };
    const sync = (type: DaySlipSource["type"], row: { id?: string; status?: string; is_archived?: boolean }) => {
      const done = type === "task" ? row.status === "completed" : type === "case" ? row.status === "erledigt" : type === "decision" ? row.status === "resolved" : row.is_archived === true;
      if (done) Object.entries(storeRef.current[todayKey]?.sources ?? {}).forEach(([lineId, source]) => { if (source.type === type && source.id === row.id) setLineDone(lineId, true); });
      schedule();
    };
    const channel = supabase.channel(`dayslip-sync-${userId}-${tenantId}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "tasks", filter: `tenant_id=eq.${tenantId}` }, payload => sync("task", payload.new))
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "case_items", filter: `tenant_id=eq.${tenantId}` }, payload => sync("case", payload.new))
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "task_decisions", filter: `tenant_id=eq.${tenantId}` }, payload => sync("decision", payload.new))
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "quick_notes", filter: `user_id=eq.${userId}` }, payload => sync("note", payload.new))
      // Nach einem Verbindungsabbruch fehlten Ereignisse: beim erneuten Abonnieren nachgleichen.
      .subscribe(status => { if (status === "SUBSCRIBED") schedule(); });
    return () => { if (pending) clearTimeout(pending); void supabase.removeChannel(channel); };
  }, [ready, userId, tenantId, todayKey, storeRef, setLineDone, reconcileLinks]);

  const setMood = useCallback((dayMood: 1 | 2 | 3 | 4 | 5) => changeDay(day => ({ ...day, dayMood })), [changeDay]);
  const editorConfig = useMemo(() => ({
    namespace: "DaySlipEditor",
    theme: {
      paragraph: "day-slip-item group relative mb-1.5 pl-6 before:absolute before:left-1 before:top-1/2 before:-translate-y-1/2 before:content-['–'] before:text-muted-foreground before:opacity-0 before:cursor-pointer before:select-none before:rounded before:px-0.5 before:border before:border-transparent before:transition-colors transition-all duration-200 [&.has-text]:before:opacity-100 hover:before:border-border/70 hover:before:bg-muted/40 hover:before:shadow-sm",
      text: { bold: "font-bold", italic: "italic", underline: "underline", strikethrough: "line-through" },
      horizontalRule: "my-4 border-border/80",
    },
    nodes: [HorizontalRuleNode, LabeledHorizontalRuleNode, DaySlipLineNode, { replace: ParagraphNode, with: () => $createDaySlipLineNode(), withKlass: DaySlipLineNode }],
    onError: (error: Error) => debugConsole.error("DaySlip Lexical error", error),
  }), []);

  return {
    ...persistence, todayKey, todayData, resolveMode, setResolveMode, isProcessing,
    recurringItems: settings.recurringItems, setRecurringItems, dayTemplates: settings.dayTemplates, setDayTemplates,
    weekdayTemplates: settings.weekdayTemplates, setWeekdayTemplates,
    weekPlan: settings.weekPlan, setWeekPlan, setMood,
    editorRef, editorReadyVersion, editorReloadToken, editorConfig,
    allLineEntries, struckLineIds, resolvedItems, resolvedByLineId, openLines, unresolvedCount: openLines.length, triageEntries, archiveDays,
    carryEntries, carryOver, toggleStrike, appendLinesToToday, insertStructuredLines, deleteLine, restoreLine, toggleResolveLine, updateTaskOptions,
    createFromLine, completeDay, reopenDay, onEditorChange, handleEditorReady,
    reconcileLinks, deadlineError,
  };
}
