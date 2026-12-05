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
import type { DaySlipLinkStateSnapshot } from "../offline/offlineStore";
import {
  type DaySlipDayData, type DaySlipLineEntry, type DaySlipSource, type DaySlipStore,
  type ResolvedItem, type ResolveTarget, type TaskOptions, type DaySlipSettings,
  toDayKey, extractLinesFromHtml, templateForDayKey, weekdayOfDayKey,
} from "../dayslipTypes";
import { appendEntries, appendStructuredLines, attachLineToAppointment, carryLines, collectCarryLines, completedArchiveDays, decideDayStart, emptyDay, moveLineToDay as moveLineToDayInStore, removeLineFromDay, reopenDaySlip, restoreLineToDay, setLineChecked, type RemovedDaySlipLine } from "../daySlipState";
import { DAY_SLIP_SCHEMA_VERSION, plainTextFromHtml } from "../daySlipDocument";
import { applyLocalUndo, localUndoBetween } from "../daySlipLocalUndo";
import { createExportTarget, isExportTarget } from "../daySlipExport";
import { createQuickNoteGateway } from "@/features/quick-notes/gateway";
import { getNotesRepository } from "@/features/quick-notes/repository";
import { collectLinkedIds, countLinkedIds, reconcileDaySlip, type DaySlipReconcileChanges, type LinkedEntityStates } from "../daySlipReconcile";
import { loadLinkedStates } from "../daySlipLinkStates";
import { linkedEntityStatus } from "../daySlipLinkStatus";
import { caseStepReleased } from "../daySlipWriteGuard";

const errorMessage = (error: unknown) => error && typeof error === "object" && "message" in error ? String(error.message) : String(error);

export type DaySlipStoreOptions = {
  /**
   * Kategorie und Titel der heutigen Kalendertermine. `undefined` heißt: der Kalender
   * wird noch geladen, die Vorlagenentscheidung wartet darauf. Fehlt die Option ganz,
   * entscheidet die Wochentag-Zuordnung sofort wie bisher.
   */
  calendarAppointmentTypes?: string[];
};

export function useDaySlipStore(userId: string, tenantId: string, options?: DaySlipStoreOptions) {
  const queryClient = useQueryClient();
  // Notizen des Tageszettels laufen durch dasselbe Gateway wie die Notizoberfläche (Audit QN-11/QN-14).
  const notes = useMemo(
    () => createQuickNoteGateway(getNotesRepository(queryClient, { userId, tenantId })),
    [queryClient, userId, tenantId],
  );
  const noteWriter = useMemo(() => ({
    createNow: (noteId: string, input: { title: string; content: string }) => notes.createNow(noteId, input, { userId, tenantId }),
  }), [notes, userId, tenantId]);
  const persistence = useDaySlipPersistence(userId, tenantId);
  const { store, storeRef, setStore, settings, setSettings, ready, flush, mergeVersion, saveLinkStates } = persistence;
  const [resolveMode, setResolveMode] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  // Letzter geladener Serverstand der verknüpften Objekte, für Status im Chip.
  const [linkedStates, setLinkedStates] = useState<LinkedEntityStates>(new Map());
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
  // Auf einen anderen Tag geschobene Zeilen sind dort; sie warten hier nicht mehr.
  const carriedLineIds = todayData.carriedTo ?? {};
  const openLines = allLineEntries.filter(entry => !struckLineIds.includes(entry.id)
    && !resolvedByLineId.has(entry.id) && !carriedLineIds[entry.id]);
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

  /**
   * Bietet lokales Rückgängig für eine gerade ausgeführte lokale Übernahme.
   * Zurückgenommen wird nur, solange die betroffenen Zeilen unverändert sind;
   * Tagesabschluss und serverseitige Vorgänge bleiben davon unberührt.
   */
  const offerLocalUndo = useCallback((message: string, description: string, before: DaySlipStore, after: DaySlipStore) => {
    const undo = localUndoBetween(before, after);
    if (!undo) return;
    notify.undoable(message, {
      description,
      duration: 8000,
      onUndo: () => {
        const restored = applyLocalUndo(storeRef.current, undo);
        if (!restored) throw new Error("Die Zeilen wurden inzwischen geändert; ein Rückgängig wäre nicht mehr eindeutig.");
        setStore(restored);
        setEditorReloadToken(token => token + 1);
      },
      undoneMessage: "Übernahme zurückgenommen",
      undoneDescription: "Die unveränderten Zeilen wurden entfernt.",
      undoFailedMessage: "Übernahme konnte nicht zurückgenommen werden",
    });
  }, [setStore, storeRef]);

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
    changeDay(day => setLineChecked(day, lineId, done), false, key);
    const source = storeRef.current[key]?.sources?.[lineId];
    if (done && source?.type === "case" && source.nextActionLabel) {
      const expected = source.nextActionLabel;
      // Das Häkchen steht erst fest, wenn die Datenbank den Schritt wirklich gelöst hat:
      // Ein Fehler oder eine abgewiesene Zeile nimmt es zurück, statt einen fremden
      // Schritt auf dem Zettel als erledigt zu führen.
      void (async () => {
        const { data, error } = await supabase.from("case_items")
          .update({ next_action_label: null, next_action_due_at: null })
          .eq("tenant_id", tenantId)
          .eq("id", source.id)
          .eq("next_action_label", expected)
          .select("id")
          .maybeSingle();
        if (caseStepReleased({ error, matched: Boolean(data) })) return;
        // Kein Treffer kann auch bedeuten, dass der Schritt inzwischen anderweitig
        // gelöst wurde; erst der nachgelesene Stand entscheidet.
        const { data: current, error: readError } = await supabase.from("case_items")
          .select("id,next_action_label").eq("tenant_id", tenantId).eq("id", source.id).maybeSingle();
        const remaining = (current as { next_action_label?: string | null } | null)?.next_action_label ?? null;
        if (caseStepReleased({ error: readError, matched: false, remainingLabel: remaining })) return;
        debugConsole.error("Nächster Schritt konnte nicht erledigt werden", error ?? readError);
        if (!mounted.current) return;
        setLineDone(lineId, false, key);
        notify.error("Der nächste Schritt des Vorgangs konnte nicht erledigt werden. Bitte erneut versuchen.");
      })();
    }
  }, [changeDay, ready, tenantId, todayKey, storeRef]);
  const toggleStrike = useCallback((lineId: string) => {
    const day = storeRef.current[todayKey];
    if (!ready || processing.current || !day || day.completedAt) return;
    const done = (day.struckLineIds ?? day.struckLines ?? []).includes(lineId);
    const source = day.sources?.[lineId];
    if (source?.type !== "task" || !source.completeTask) {
      setLineDone(lineId, !done);
      // Nur ein rein lokales Häkchen lässt sich gefahrlos zurücknehmen; ein
      // Vorgangsschritt wurde bereits in der Datenbank gelöst.
      if (!done && !(source?.type === "case" && source.nextActionLabel)) {
        // Ein paar Sekunden lang nehmen wir das Häkchen zurück, statt die Zeile
        // versehentlich verschwinden zu lassen.
        notify.undoable("Zeile abgehakt", {
          description: "Rückgängig nimmt das Häkchen zurück.",
          duration: 6000,
          onUndo: () => setLineDone(lineId, false),
          undoneMessage: "Häkchen zurückgenommen",
          undoneDescription: "Die Zeile ist wieder offen.",
        });
      }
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

  const toggleResolveLine = useCallback((lineId: string, text: string, target: ResolveTarget, snoozeUntil?: string, taskOptions?: TaskOptions, snoozeNote?: string) => {
    changeDay(day => {
      const existing = day.resolved?.find(item => item.lineId === lineId);
      if (existing?.persisted) return day;
      const undo = target !== "snoozed" && existing?.target === target && !snoozeUntil && !taskOptions;
      const tomorrow = new Date(`${todayKey}T12:00:00`); tomorrow.setDate(tomorrow.getDate() + 1);
      const struck = new Set(day.struckLineIds ?? day.struckLines ?? []);
      if (undo) struck.delete(lineId); else struck.add(lineId);
      const resolved = (day.resolved ?? []).filter(item => item.lineId !== lineId);
      if (!undo) resolved.push({
        lineId, text, target,
        snoozeUntil: target === "snoozed" ? snoozeUntil ?? toDayKey(tomorrow) : undefined,
        snoozeNote: target === "snoozed" && snoozeNote?.trim() ? snoozeNote.trim() : undefined,
        taskOptions,
      });
      return { ...day, struckLineIds: [...struck], resolved };
    });
  }, [changeDay, todayKey]);

  const updateTaskOptions = useCallback((lineId: string, taskOptions: TaskOptions) => {
    changeDay(day => ({ ...day, resolved: day.resolved?.map(item => item.lineId === lineId && !item.persisted ? { ...item, taskOptions } : item) }));
  }, [changeDay]);

  /** Schiebt genau eine Zeile auf einen künftigen Tag; `@Fr`/`@12.12.` nutzen diesen Weg. */
  const moveLineToDay = useCallback((lineId: string, text: string, targetDayKey: string) => {
    if (!ready || processing.current || storeRef.current[todayKey]?.completedAt) return false;
    const day = storeRef.current[todayKey];
    if (!day || day.carriedTo?.[lineId] || !text.trim()) return false;
    const source = day.sources?.[lineId];
    const before = storeRef.current;
    const next = moveLineToDayInStore(before, todayKey, lineId, text, source, targetDayKey);
    if (next === before) return false;
    setStore(next);
    setEditorReloadToken(token => token + 1);
    offerLocalUndo("Zeile verschoben", "Rückgängig schiebt nur eine unveränderte Zeile zurück.", before, next);
    return true;
  }, [offerLocalUndo, ready, setStore, storeRef, todayKey]);

  /** Hängt eine Zeile an den Termin um `time`; `14:30` nutzt diesen Weg. */
  const attachToAppointment = useCallback((lineId: string, text: string, time: string) => {
    return changeDay(day => attachLineToAppointment(day, lineId, time), true);
  }, [changeDay]);

  const carryOver = useCallback(() => {
    if (!ready || processing.current || storeRef.current[todayKey]?.completedAt) return;
    const before = storeRef.current;
    const next = carryLines(before, todayKey, collectCarryLines(before, todayKey));
    if (next === before) return;
    setStore(next);
    setEditorReloadToken(token => token + 1);
    offerLocalUndo("Zeilen übernommen", "Rückgängig entfernt nur unveränderte, übernommene Zeilen; bearbeitete bleiben stehen.", before, next);
    // Alte Punkte werden sofort übertragen; ein früherer Fehlversuch wird dabei
    // ausdrücklich erneut versucht, statt als „wartend“ liegen zu bleiben.
    void flush(undefined, { force: true });
  }, [flush, offerLocalUndo, ready, setStore, storeRef, todayKey]);

  /**
   * Übernimmt nur die offenen bzw. fälligen Punkte eines einzelnen Vortags in
   * heute. So lässt sich die Vortagsansicht abschließen, ohne Arbeit aus
   * anderen Tagen mitzunehmen; der Vortag merkt sich die Übernahme.
   */
  const carryOverDay = useCallback((dayKey: string): boolean => {
    if (!ready || processing.current || storeRef.current[todayKey]?.completedAt) return false;
    if (dayKey >= todayKey || !storeRef.current[dayKey]) return false;
    const before = storeRef.current;
    const lines = collectCarryLines(before, todayKey).filter(line => line.sourceDayKey === dayKey);
    if (!lines.length) return false;
    const next = carryLines(before, todayKey, lines);
    if (next === before) return false;
    setStore(next);
    setEditorReloadToken(token => token + 1);
    offerLocalUndo("Zeilen übernommen", "Rückgängig entfernt nur unveränderte, übernommene Zeilen; bearbeitete bleiben stehen.", before, next);
    void flush(undefined, { force: true });
    return true;
  }, [flush, offerLocalUndo, ready, setStore, storeRef, todayKey]);

  const createResolvedItem = useCallback(async (item: ResolvedItem, key: string) => {
    if (!isExportTarget(item.target)) return;
    return createExportTarget({
      userId, tenantId, dayKey: key, lineId: item.lineId, text: item.text, target: item.target,
      taskOptions: item.taskOptions, entityId: item.entityId, existingSource: storeRef.current[key]?.sources?.[item.lineId],
      notes: noteWriter,
    });
  }, [storeRef, userId, tenantId, noteWriter]);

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
        // Ein fehlgeschlagener Export ist kein erledigter Eintrag: Das Häkchen geht zurück,
        // der Text bleibt offen und der Fehler steht an der Zeile. Sonst sähe der Zettel
        // erledigt aus, obwohl weder Notiz, Aufgabe noch Entscheidung entstanden ist.
        const message = errorMessage(error);
        setStore(prev => {
          const day = prev[key];
          if (!day) return prev;
          const struck = new Set(day.struckLineIds ?? day.struckLines ?? []);
          struck.delete(item.lineId);
          const doc = new DOMParser().parseFromString(day.html, "text/html");
          doc.querySelectorAll<HTMLElement>("p[data-line-id]").forEach(node => {
            if (node.dataset.lineId === item.lineId) node.dataset.done = "false";
          });
          return {
            ...prev,
            [key]: {
              ...day,
              html: doc.body.innerHTML,
              struckLineIds: [...struck],
              linkSyncedDone: day.linkSyncedDone?.filter(id => id !== item.lineId),
              resolved: day.resolved?.map(row => row.lineId === item.lineId ? { ...row, error: message } : row),
            },
          };
        });
        // Der Editor hält den alten Erledigt-Zustand im Knoten; neu laden zeigt den offenen Stand.
        setEditorReloadToken(token => token + 1);
      }
    }
    if (!mounted.current) return false;
    // Der Serverlauf entscheidet nicht mehr über den Abschluss: Die Tagesfassung steht
    // in der dauerhaften Warteschlange. Offen bleiben darf nur eine fehlgeschlagene
    // Zuordnung, die an der Zeile sichtbar ist.
    await flush();
    return success;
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
      // Offline-first: Der Abschluss ist eine lokale Entscheidung und bleibt bestehen.
      // Die Fassung liegt in der Warteschlange und wird nach Verbindung übertragen;
      // die Sync-Anzeige zeigt sie als wartend.
      await flush();
      return true;
    } finally { processing.current = false; if (mounted.current) setIsProcessing(false); }
  }, [ready, todayKey, storeRef, persistResolvedItems, setStore, flush]);

  const reopenDay = useCallback(async () => {
    if (processing.current) return;
    setStore(prev => ({ ...prev, [todayKey]: reopenDaySlip(prev[todayKey] ?? emptyDay()) }));
    setResolveMode(false);
    await flush();
  }, [todayKey, setStore, flush]);

  /** Fehlgeschlagene Zuordnungen werden bei Verbindung erneut versucht – nur diese, nie bloß vorgemerkte. */
  const retryingExports = useRef(false);
  const retryFailedExports = useCallback(async () => {
    if (!ready || processing.current || retryingExports.current || !navigator.onLine) return;
    const keys = Object.keys(storeRef.current).filter(key =>
      (storeRef.current[key]?.resolved ?? []).some(item => !item.persisted && !!item.error
        && ["note", "task", "decision"].includes(item.target)));
    if (!keys.length) return;
    retryingExports.current = true;
    processing.current = true;
    try {
      for (const key of keys) await persistResolvedItems(key);
    } finally {
      processing.current = false;
      retryingExports.current = false;
    }
  }, [persistResolvedItems, ready, storeRef]);
  useEffect(() => {
    if (!ready) return;
    const run = () => { void retryFailedExports(); };
    run();
    window.addEventListener("online", run);
    window.addEventListener("focus", run);
    const timer = setInterval(run, 60000);
    return () => {
      window.removeEventListener("online", run);
      window.removeEventListener("focus", run);
      clearInterval(timer);
    };
  }, [ready, retryFailedExports]);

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
      // Eine Definition von Klartext für alle Wege (Editor, Export, Suche, Merge).
      const plainText = plainTextFromHtml(html);
      const nodes = JSON.stringify(editorState.toJSON());
      const linked: Record<string, DaySlipSource> = {};
      $getRoot().getChildren().forEach(node => {
        if (node instanceof DaySlipLineNode) { const source = node.getSource(); if (source) linked[node.getLineId()] = source; }
      });
      setStore(prev => {
        const day = prev[todayKey] ?? emptyDay();
        if (day.nodes === nodes && day.html === html) return prev;
        const ids = new Set(extractLinesFromHtml(html).map(line => line.id));
        // Nur wirklich neue Zeilen erhalten einen Anlege-Zeitstempel. Ein geladener
        // Zettel ohne Stempel darf beim ersten Serialisieren nicht so aussehen, als
        // wären alle seine Zeilen heute angelegt worden: Das Alter aus Vortagen
        // würde sonst beim bloßen Öffnen verschwinden.
        const previousIds = new Set(extractLinesFromHtml(day.html).map(line => line.id));
        const lineTimestamps = { ...day.lineTimestamps };
        ids.forEach(id => { if (!previousIds.has(id)) lineTimestamps[id] ??= { addedAt: new Date().toISOString() }; });
        const sources = Object.fromEntries(Object.entries({ ...day.sources, ...linked }).filter(([id]) => ids.has(id)));
        // html is the record of checked lines, so a reloaded sheet keeps its state even without the mirror list.
        const doneInHtml = new DOMParser().parseFromString(html, "text/html").querySelectorAll('p[data-done="true"]');
        const struck = new Set([...(day.struckLineIds ?? day.struckLines ?? []), ...Array.from(doneInHtml, p => p.getAttribute("data-line-id") ?? "")].filter(id => ids.has(id)));
        return { ...prev, [todayKey]: { ...day, schemaVersion: DAY_SLIP_SCHEMA_VERSION, html, plainText, nodes, sources, lineTimestamps, linkSyncedDone: day.linkSyncedDone?.filter(id => ids.has(id)), resolved: day.resolved?.filter(item => ids.has(item.lineId)), struckLineIds: [...struck] } };
      });
    });
  }, [ready, storeRef, todayKey, setStore]);
  const handleEditorReady = useCallback((editor: LexicalEditor) => { editorRef.current = editor; setEditorReadyVersion(version => version + 1); }, []);

  const calendarAppointmentTypes = options?.calendarAppointmentTypes;
  // One automatic start decision per day for the day template, the week plan and the routines; never race a remote load.
  useEffect(() => {
    if (!ready || todayData.completedAt) return;
    // Mit Kalender wartet die Entscheidung auf die heutigen Termine, damit ein
    // Ausschuss-Termin die Wochentag-Vorlage verdrängt, bevor sie eingefügt wird.
    if (options && calendarAppointmentTypes === undefined) return;
    const dayTemplate = templateForDayKey(todayKey, settings.dayTemplates, settings.weekdayTemplates, calendarAppointmentTypes ?? []);
    const templateLines = dayTemplate?.lines ?? [];
    const recurring = settings.recurringItems.filter(item => item.weekday === "all" || item.weekday === weekdayOfDayKey(todayKey)).map(item => item.text);
    const planned = settings.weekPlan?.applied ? settings.weekPlan.days[todayKey] ?? [] : [];
    // The decision is taken once per day even when nothing is inserted, so an emptied slip never
    // receives the template or the plan later; only a slip that has not begun gets those lines.
    const pending = !todayData.dayTemplateInjected || !todayData.recurringInjected || (!todayData.weekPlanInjected && planned.length > 0);
    if (!pending) return;
    // Repeated inside the update so a parallel edit between render and update cannot add lines to a started slip.
    const before = storeRef.current;
    if (!changeDay(day => decideDayStart(day, { templateLines, recurringLines: recurring, weekPlanLines: planned }).day, true)) return;
    offerLocalUndo("Automatisch übernommen", "Rückgängig entfernt nur unveränderte, automatisch übernommene Zeilen; die Entscheidung für heute bleibt bestehen.", before, storeRef.current);
  }, [ready, todayData.completedAt, todayData.recurringInjected, todayData.weekPlanInjected, todayData.dayTemplateInjected, settings.recurringItems, settings.weekPlan, settings.dayTemplates, settings.weekdayTemplates, todayKey, changeDay, offerLocalUndo, storeRef, options, calendarAppointmentTypes]);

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
          supabase.from("quick_notes").select("id,title,content").eq("user_id", userId).eq("tenant_id", tenantId).is("deleted_at", null).or("is_archived.is.null,is_archived.eq.false").gte("follow_up_date", todayKey).lt("follow_up_date", next),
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
      setLinkedStates(states);
      // Letzten Stand für die Offline-Anzeige festhalten. Er dient nur der Information
      // („Stand von …“) und löst nie eine Verknüpfung.
      const linkCache: DaySlipLinkStateSnapshot = {};
      const checkedAt = Date.now();
      states.forEach((state, key) => {
        linkCache[key] = {
          state: state.state,
          dueDay: state.dueDay ?? null,
          nextActionLabel: state.nextActionLabel ?? null,
          checkedAt,
        };
      });
      if (Object.keys(linkCache).length) saveLinkStates(linkCache);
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
  }, [changeDay, saveLinkStates, storeRef, todayKey]);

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
    const sync = (type: DaySlipSource["type"], row: Record<string, unknown>) => {
      // Notiz-Ereignisse lassen sich nur am Konto filtern; ein Ereignis aus einem anderen
      // Büro darf keine Zeile dieses Zettels abhaken.
      if (typeof row.tenant_id === "string" && row.tenant_id !== tenantId) return;
      const id = typeof row.id === "string" ? row.id : "";
      // Sofort sichtbar wird nur „erledigt“; Wiedereröffnung, Fristen und Löschungen brauchen
      // den vollständigen Abgleich. Beide Wege nutzen dieselbe Statusregel, damit ein Ereignis
      // und der nachgeholte Abgleich nie zu unterschiedlichen Häkchen kommen.
      if (id && linkedEntityStatus(type, row) === "done") {
        Object.entries(storeRef.current).forEach(([key, day]) => {
          Object.entries(day.sources ?? {}).forEach(([lineId, source]) => {
            if (source.type === type && source.id === id) setLineDone(lineId, true, key);
          });
        });
      }
      schedule();
    };
    // Harte Löschungen tragen im Ereignis oft nur den Schlüssel und kein `tenant_id`; ein
    // Mandantenfilter würde sie verwerfen. Deshalb löst jedes DELETE den vollständigen,
    // mandantengefilterten Abgleich aus, der den Bestand prüft und erst dann löst.
    const deleted = () => schedule();
    const channel = supabase.channel(`dayslip-sync-${userId}-${tenantId}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "tasks", filter: `tenant_id=eq.${tenantId}` }, payload => sync("task", payload.new))
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "case_items", filter: `tenant_id=eq.${tenantId}` }, payload => sync("case", payload.new))
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "task_decisions", filter: `tenant_id=eq.${tenantId}` }, payload => sync("decision", payload.new))
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "quick_notes", filter: `user_id=eq.${userId}` }, payload => sync("note", payload.new))
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "tasks" }, deleted)
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "case_items" }, deleted)
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "task_decisions", filter: `tenant_id=eq.${tenantId}` }, deleted)
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "quick_notes" }, deleted)
      // Nach einem Verbindungsabbruch fehlten Ereignisse: beim erneuten Abonnieren nachgleichen.
      .subscribe(status => { if (status === "SUBSCRIBED") schedule(); });
    return () => { if (pending) clearTimeout(pending); void supabase.removeChannel(channel); };
  }, [ready, userId, tenantId, todayKey, storeRef, setLineDone, reconcileLinks]);

  const setMood = useCallback((dayMood: 1 | 2 | 3 | 4 | 5) => changeDay(day => ({ ...day, dayMood })), [changeDay]);
  /** Merkt „Ja, bleibt“ dauerhaft am Tag; `false` nimmt die Antwort für Rückgängig zurück. */
  const setAgePromptAnswer = useCallback((answered: boolean, key = todayKey) => changeDay(
    day => ({ ...day, agePromptAnsweredAt: answered ? new Date().toISOString() : undefined }), false, key,
  ), [changeDay, todayKey]);
  const acknowledgeAgePrompt = useCallback(() => setAgePromptAnswer(true), [setAgePromptAnswer]);
  const clearAgePromptAnswer = useCallback(() => setAgePromptAnswer(false), [setAgePromptAnswer]);
  const editorConfig = useMemo(() => ({
    namespace: "DaySlipEditor",
    theme: {
      // Das Einrücken übernimmt `[data-hover]` in index.css mit der Einrückung
      // des Unterpunkts; eine Tailwind-Hover-Regel würde sie überschreiben.
      paragraph: "day-slip-item group relative mb-1.5 pl-1.5 transition-[padding] duration-150",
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
    weekPlan: settings.weekPlan, setWeekPlan, setMood, acknowledgeAgePrompt, clearAgePromptAnswer,
    editorRef, editorReadyVersion, editorReloadToken, editorConfig,
    allLineEntries, struckLineIds, resolvedItems, resolvedByLineId, openLines, unresolvedCount: openLines.length, triageEntries, archiveDays,
    carryEntries, carryOver, carryOverDay, moveLineToDay, attachToAppointment, toggleStrike, appendLinesToToday, insertStructuredLines, deleteLine, restoreLine, toggleResolveLine, updateTaskOptions,
    createFromLine, completeDay, reopenDay, onEditorChange, handleEditorReady,
    reconcileLinks, deadlineError, linkedStates,
  };
}
