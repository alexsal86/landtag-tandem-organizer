import { useCallback, useEffect, useMemo, useRef, useState, type SetStateAction } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { DEFAULT_DAY_TEMPLATES, DEFAULT_WEEKDAY_TEMPLATES, STORAGE_KEY, normalizeDayTemplates, normalizeWeekdayTemplates, toDayKey, type DaySlipSettings, type DaySlipStore } from "../dayslipTypes";
import { normalizeStore } from "../daySlipState";
import { archivePageHasMore, DAY_SLIP_ARCHIVE_PAGE_SIZE, daySlipWindowStart, oldestCompletedDayKey, pruneDaySlipStore } from "../daySlipWindow";
import { fetchDaySlipArchivePage, fetchDaySlipDay, fetchDaySlipWindow, fetchUnfinishedDaySlips } from "../daySlipRepository";
import { mergeDaySlips } from "../daySlipMerge";
import { registerLocalFlush } from "@/features/privacy/localSync";
import { localWritesAllowed } from "@/features/privacy/localWriteLock";
import { syncWriteAllowedNow, trackLocalSync } from "@/features/privacy/syncSessionState";
import { acknowledgeWrite, recordFailure, type PendingWrite } from "../offline/changeQueue";
import { createDaySlipOfflineStore } from "../offline/offlineStore";

export type SaveStatus = "loading" | "saving" | "saved" | "error";
interface Cache {
  store: DaySlipStore;
  settings: DaySlipSettings;
  dirtyDays: string[];
  settingsDirty: boolean;
}
/** Nach einem Konflikt wird zusammengeführt und erneut geschrieben; drei Anläufe reichen für jedes realistische Maß an Parallelität. */
const MAX_MERGE_ATTEMPTS = 3;

interface SaveResult {
  status?: string;
  revision?: number;
  data?: unknown;
}

const defaultSettings = (): DaySlipSettings => ({ recurringItems: [], dayTemplates: DEFAULT_DAY_TEMPLATES, weekdayTemplates: { ...DEFAULT_WEEKDAY_TEMPLATES }, weekPlan: null });
export const daySlipCacheKey = (userId: string, tenantId: string) => `${STORAGE_KEY}:${userId}:${tenantId}`;

function readCache(key: string): Cache {
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw) as Cache;
      const merged = { ...defaultSettings(), ...parsed.settings };
      const dayTemplates = normalizeDayTemplates(merged.dayTemplates);
      return {
        store: normalizeStore(parsed.store),
        settings: { ...merged, dayTemplates, weekdayTemplates: normalizeWeekdayTemplates(merged.weekdayTemplates, dayTemplates) },
        dirtyDays: Array.isArray(parsed.dirtyDays) ? parsed.dirtyDays : [],
        settingsDirty: !!parsed.settingsDirty,
      };
    }
  } catch { /* A broken cache must never be uploaded. */ }
  return { store: {}, settings: defaultSettings(), dirtyDays: [], settingsDirty: false };
}

/** Mount under a user/tenant key. All writes, including metadata, go through this queue. */
export function useDaySlipPersistence(userId: string, tenantId: string) {
  const cacheKey = daySlipCacheKey(userId, tenantId);
  const [initial] = useState(() => readCache(cacheKey));
  const [store, renderStore] = useState(initial.store);
  const [settings, renderSettings] = useState(initial.settings);
  const storeRef = useRef(store);
  const settingsRef = useRef(settings);
  const dirty = useRef(new Map(initial.dirtyDays.map(key => [key, 1])));
  const settingsVersion = useRef(initial.settingsDirty ? 1 : 0);
  const [ready, setReady] = useState(false);
  const readyRef = useRef(false);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("loading");
  const [saveError, setSaveError] = useState<string | null>(null);
  const active = useRef(true);
  const loading = useRef<Promise<void> | null>(null);
  // Ein Ladevorgang des vorherigen Kontos oder Mandanten darf keinen Zustand mehr übernehmen.
  const loadToken = useRef(0);
  const saving = useRef<Promise<boolean> | null>(null);
  const savingAbort = useRef<AbortController | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryCount = useRef(0);
  // Konto und Mandant, unter denen der aktuelle Zustand geladen wurde.
  const cacheKeyRef = useRef(cacheKey);
  // Serverstand je Tag: Grundlage für den nächsten Schreibvorgang.
  const revisions = useRef(new Map<string, number>());
  const [mergeVersion, setMergeVersion] = useState(0);

  // Dauerhafte Ablage (IndexedDB, sonst localStorage): startet offline und hält die
  // Warteschlange über Neustarts. Der synchrone localStorage-Stand bleibt für den
  // schnellen Start und die Verlustzählung bei der Abmeldung erhalten.
  const offline = useMemo(() => createDaySlipOfflineStore(cacheKey), [cacheKey]);
  const pendingWrites = useRef<Map<string, PendingWrite>>(new Map());
  // Auch nach Jahren bleibt die lokale Kopie klein: nur das Arbeitsfenster und
  // ungespeicherte Tage werden geschrieben, nicht der gesamte Bestand.
  const boundedStore = useCallback(() => pruneDaySlipStore(storeRef.current, {
    todayKey: toDayKey(new Date()),
    // Ungespeicherte und noch offene Tage bleiben erhalten, auch wenn sie älter sind;
    // abgeschlossene Tage außerhalb des Fensters holt das Archiv bei Bedarf nach.
    keep: [
      ...dirty.current.keys(),
      ...Object.keys(storeRef.current).filter(key => !storeRef.current[key]?.completedAt),
    ],
  }).store, []);
  const persistOffline = useCallback(() => {
    const snapshot = { store: boundedStore(), settings: settingsRef.current, queue: [...pendingWrites.current.values()], savedAt: Date.now() };
    void offline.then(target => target.write(snapshot)).catch(() => undefined);
  }, [offline, boundedStore]);
  const cache = useCallback(() => {
    // Während einer Abmeldung entsteht keine neue Tageszettel-Kopie.
    if (!localWritesAllowed()) return;
    localStorage.setItem(cacheKey, JSON.stringify({ store: boundedStore(), settings: settingsRef.current, dirtyDays: [...dirty.current.keys()], settingsDirty: settingsVersion.current > 0 } satisfies Cache));
    persistOffline();
  }, [cacheKey, persistOffline, boundedStore]);
  const reportError = useCallback((error: unknown) => {
    if (!active.current) return;
    setSaveStatus("error");
    setSaveError(error && typeof error === "object" && "message" in error ? String(error.message) : String(error));
  }, []);


  const saveDay = useCallback(async (key: string, signal: AbortSignal): Promise<boolean> => {
    for (let attempt = 0; attempt < MAX_MERGE_ATTEMPTS; attempt += 1) {
      // Wurde inzwischen das Konto oder der Mandant gewechselt, gehört dieser Tag nicht mehr
      // hierher: er bleibt im lokalen Cache des alten Büros und wird dort beim nächsten
      // Öffnen geschrieben, statt in den neuen Mandanten zu rutschen.
      if (cacheKeyRef.current !== cacheKey) return false;
      const base = revisions.current.get(key) ?? null;
      // Das Signal bricht die Anfrage selbst ab, nicht nur das Warten.
      const { data, error } = await supabase.rpc("save_day_slip", {
        p_day_key: key,
        p_data: storeRef.current[key] as unknown as Json,
        p_base_revision: base,
        p_tenant_id: tenantId,
      }).abortSignal(signal);
      if (error) throw error;
      const result = (data ?? {}) as SaveResult;
      if (result.status === "saved") {
        revisions.current.set(key, Number(result.revision ?? base ?? 0));
        return true;
      }
      if (result.status !== "conflict") throw new Error("Tageszettel konnte nicht gespeichert werden.");
      // Ein anderes Gerät war schneller: dessen Stand übernehmen, zeilenweise mit dem
      // lokalen zusammenführen und auf der neuen Revision erneut schreiben.
      const remote = result.data ? normalizeStore({ [key]: result.data })[key] : undefined;
      const local = storeRef.current[key];
      const merged = remote ? mergeDaySlips(local, remote).day : local;
      storeRef.current = { ...storeRef.current, [key]: merged };
      if (active.current) renderStore(storeRef.current);
      revisions.current.set(key, Number(result.revision ?? 0));
      setMergeVersion(version => version + 1);
      cache();
    }
    throw new Error("Der Tageszettel wurde parallel zu oft geändert. Bitte erneut speichern.");
  }, [cache, cacheKey, tenantId]);

  const flush = useCallback((signal?: AbortSignal): Promise<boolean> => {
    if (saving.current) {
      // Ein bereits laufender Speichervorgang übernimmt den Abbruch des Aufrufs.
      if (signal) {
        if (signal.aborted) savingAbort.current?.abort(signal.reason);
        else signal.addEventListener("abort", () => savingAbort.current?.abort(signal.reason), { once: true });
      }
      return saving.current;
    }
    if (!readyRef.current) return Promise.resolve(false);
    if (timer.current) clearTimeout(timer.current);
    if (!dirty.current.size && !settingsVersion.current) {
      if (active.current) { setSaveStatus("saved"); setSaveError(null); }
      return Promise.resolve(true);
    }
    const controller = new AbortController();
    savingAbort.current = controller;
    // Ein Sitzungsende bricht auch einen regulären Speicherlauf ab.
    const untrack = trackLocalSync(controller);
    const abortSignal = controller.signal;
    if (signal) {
      if (signal.aborted) controller.abort(signal.reason);
      else signal.addEventListener("abort", () => controller.abort(signal.reason), { once: true });
    }
    const run = async () => {
      let attemptedKey: string | null = null;
      try {
        if (active.current) { setSaveStatus("saving"); setSaveError(null); }
        // Versions prevent a response from clearing edits made while the request was in flight.
        while (dirty.current.size || settingsVersion.current) {
          // Vor jedem weiteren Schreibvorgang: abgebrochen, gesperrt oder anderes Konto?
          if (!syncWriteAllowedNow(userId, abortSignal)) return false;
          const versions = new Map(dirty.current);
          const keys = [...versions.keys()].filter(key => storeRef.current[key]);
          let allSaved = true;
          for (const key of keys) {
            if (!syncWriteAllowedNow(userId, abortSignal)) return false;
            attemptedKey = key;
            if (!await saveDay(key, abortSignal)) { allSaved = false; break; }
          }
          // Ein Tag ohne Serverbestätigung bleibt in der Warteschlange und der Lauf meldet
          // "nicht übertragen" – sonst meldet die Abmeldung Erfolg für Daten, die noch hier liegen.
          if (!allSaved) return false;
          if (!syncWriteAllowedNow(userId, abortSignal)) return false;
          versions.forEach((version, key) => {
            if (dirty.current.get(key) !== version) return;
            dirty.current.delete(key);
            // Bestätigte Fassung verlässt die dauerhafte Warteschlange.
            pendingWrites.current.delete(key);
          });
          persistOffline();
          const preferenceVersion = settingsVersion.current;
          if (preferenceVersion) {
            const { error } = await supabase.from("user_preferences").upsert({ user_id: userId, tenant_id: tenantId, key: "dayslip_settings_v3", value: settingsRef.current as unknown as NonNullable<Json>, updated_at: new Date().toISOString() }, { onConflict: "user_id,tenant_id,key" }).abortSignal(abortSignal);
            if (error) throw error;
            if (settingsVersion.current === preferenceVersion) settingsVersion.current = 0;
          }
          // Once the server acknowledged everything, a full browser cache must not turn
          // a successful remote save into a failed completion.
          try { cache(); } catch (error) { if (dirty.current.size || settingsVersion.current) throw error; }
        }
        retryCount.current = 0;
        if (active.current) { setSaveStatus("saved"); setSaveError(null); }
        return true;
      } catch (error) {
        // Ein Abbruch ist kein Speicherfehler: Der Lauf endet, der Rest bleibt
        // in der Warteschlange und wird nicht als Fehler gemeldet.
        if (abortSignal.aborted || !syncWriteAllowedNow(userId, abortSignal)) return false;
        // Die Fassung bleibt mit Fehler und Versuchszähler in der Warteschlange, damit ein
        // Neustart oder die nächste Verbindung genau dort weitermacht.
        if (attemptedKey) {
          const entry = pendingWrites.current.get(attemptedKey);
          const version = dirty.current.get(attemptedKey) ?? entry?.version ?? 1;
          const base = entry ?? { key: attemptedKey, version, enqueuedAt: Date.now(), attempts: 0 };
          const message = error && typeof error === "object" && "message" in error ? String((error as { message: unknown }).message) : String(error);
          pendingWrites.current.set(attemptedKey, recordFailure([base], attemptedKey, version, message)[0]);
          persistOffline();
        }
        reportError(error);
        // The local queue is retained for manual retry, reconnect and the next session.
        return false;
      } finally { saving.current = null; savingAbort.current = null; untrack(); }
    };
    saving.current = run();
    return saving.current;
  }, [cache, persistOffline, reportError, userId, tenantId, saveDay]);

  const schedule = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    setSaveStatus("saving");
    timer.current = setTimeout(() => { void flush(); }, 700);
  }, [flush]);

  const setStore = useCallback((action: SetStateAction<DaySlipStore>) => {
    const prev = storeRef.current;
    const next = typeof action === "function" ? action(prev) : action;
    if (next === prev) return;
    for (const key of Object.keys(next)) {
      if (next[key] === prev[key]) continue;
      dirty.current.set(key, (dirty.current.get(key) ?? 0) + 1);
      // Jede Bearbeitung wird als dauerhafte Fassung vorgemerkt; die Warteschlange
      // wächst dabei nicht, weil derselbe Tag an seiner Stelle bleibt.
      const version = dirty.current.get(key) ?? 0;
      const previous = pendingWrites.current.get(key);
      pendingWrites.current.set(key, { key, version, enqueuedAt: previous?.enqueuedAt ?? Date.now(), attempts: previous?.attempts ?? 0 });
    }
    storeRef.current = next;
    renderStore(next);
    schedule();
    // Der lokale Stand bleibt synchron lesbar (Verlustzählung, Neustart); begrenzt ist er
    // durch das Arbeitsfenster, nicht durch eine Verzögerung.
    try { cache(); } catch (error) { reportError(error); }
  }, [cache, schedule, reportError]);

  const setSettings = useCallback((action: SetStateAction<DaySlipSettings>) => {
    const prev = settingsRef.current;
    const next = typeof action === "function" ? action(prev) : action;
    if (next === prev) return;
    settingsRef.current = next;
    settingsVersion.current++;
    renderSettings(next);
    schedule();
    try { cache(); } catch (error) { reportError(error); }
  }, [cache, schedule, reportError]);

  const load = useCallback((): Promise<void> => {
    if (loading.current) return loading.current;
    const token = loadToken.current;
    const run = async () => {
      setSaveStatus("loading"); setSaveError(null);
      // 1) Dauerhafter lokaler Stand zuerst. Der Zettel ist damit auch ohne Netz
      //    benutzbar; wartende Fassungen bleiben sichtbar vorgemerkt.
      try {
        const snapshot = await (await offline).read();
        if (!active.current || token !== loadToken.current) return;
        if (snapshot) {
          storeRef.current = { ...normalizeStore(snapshot.store), ...storeRef.current };
          renderStore(storeRef.current);
          snapshot.queue.forEach(entry => {
            pendingWrites.current.set(entry.key, entry);
            dirty.current.set(entry.key, Math.max(dirty.current.get(entry.key) ?? 0, entry.version));
          });
          readyRef.current = true;
          setReady(true);
          if (active.current) setSaveStatus(dirty.current.size ? "saving" : "saved");
        }
      } catch { /* Die dauerhafte Ablage ist optional; der localStorage-Stand bleibt. */ }
      // 2) Serverstand abgleichen. Schlägt er fehl, bleibt der lokale Stand nutzbar.
      try {
        const todayKey = toDayKey(new Date());
        const [days, unfinished, preferences] = await Promise.all([
          // Bedarfsgerecht: nur das Arbeitsfenster statt des gesamten mehrjährigen Bestands.
          fetchDaySlipWindow(userId, tenantId, todayKey),
          // Offene Vortage bleiben unabhängig vom Alter sichtbar, damit nichts still
          // aus der Übernahme fällt; abgeschlossene alte Tage kommen aus dem Archiv.
          fetchUnfinishedDaySlips(userId, tenantId, daySlipWindowStart(todayKey)),
          supabase.from("user_preferences").select("key, value").eq("user_id", userId).eq("tenant_id", tenantId).in("key", ["dayslip_settings_v3", "dayslip_recurring", "dayslip_day_templates", "dayslip_week_plan"]),
        ]);
        // Nach einem Wechsel gehört diese Antwort zu einem anderen Büro: verwerfen.
        if (!active.current || token !== loadToken.current) return;
        if (preferences.error) throw preferences.error;
        const loadedRows = [...days, ...unfinished.filter(row => !days.some(day => day.dayKey === row.dayKey))];
        const db = normalizeStore(Object.fromEntries(loadedRows.map(row => [row.dayKey, row.data])));
        revisions.current = new Map(loadedRows.map(row => [row.dayKey, row.revision]));
        // A dirty local day is newer than the last acknowledged DB write. Never replace it on reload.
        const merged = { ...storeRef.current, ...db };
        dirty.current.forEach((_, key) => { if (storeRef.current[key]) merged[key] = storeRef.current[key]; });
        // Geladene Altseiten und Cache-Reste außerhalb des Fensters werden nicht mitgeschleppt;
        // offene Vortage bleiben als Übernahmekandidaten bestehen.
        storeRef.current = pruneDaySlipStore(merged, {
          todayKey,
          keep: [...dirty.current.keys(), ...unfinished.map(row => row.dayKey)],
        }).store;
        renderStore(merged);
        if (!settingsVersion.current) {
          const prefs = new Map((preferences.data ?? []).map(row => [row.key, row.value]));
          const v3 = prefs.get("dayslip_settings_v3") as unknown as DaySlipSettings | undefined;
          const dayTemplates = normalizeDayTemplates(v3 ? v3.dayTemplates : prefs.get("dayslip_day_templates"));
          const next: DaySlipSettings = v3 ? {
            ...defaultSettings(),
            ...v3,
            dayTemplates,
            weekdayTemplates: normalizeWeekdayTemplates(v3.weekdayTemplates, dayTemplates),
          } : {
            recurringItems: Array.isArray(prefs.get("dayslip_recurring")) ? prefs.get("dayslip_recurring") as unknown as DaySlipSettings["recurringItems"] : [],
            dayTemplates,
            weekdayTemplates: normalizeWeekdayTemplates(undefined, dayTemplates),
            weekPlan: (prefs.get("dayslip_week_plan") as unknown as DaySlipSettings["weekPlan"]) ?? null,
          };
          settingsRef.current = next; renderSettings(next);
        }
        readyRef.current = true;
        setReady(true);
        cache();
        setSaveStatus(dirty.current.size || settingsVersion.current ? "saving" : "saved");
      } catch (error) {
        // Offline-Start: Der Serverabgleich fehlt, aber der Zettel ist lokal da und
        // bearbeitbar. Ein späterer Verbindungsaufbau holt den Abgleich nach.
        reportError(error);
        if (!readyRef.current) {
          readyRef.current = true;
          setReady(true);
          if (active.current) setSaveStatus(dirty.current.size ? "saving" : "saved");
        }
      }
      finally { if (token === loadToken.current) loading.current = null; }
    };
    loading.current = run();
    return loading.current;
  }, [userId, tenantId, cache, offline, reportError]);

  useEffect(() => {
    active.current = true;
    if (cacheKeyRef.current !== cacheKey) {
      // Kontowechsel oder Mandantenwechsel: Der Zustand des vorherigen Büros wird nicht
      // weiterverwendet. Der Aufräumlauf des vorherigen Effekts hat seine wartenden Tage
      // bereits unter dem alten Konto und Mandanten geschrieben.
      cacheKeyRef.current = cacheKey;
      loadToken.current += 1;
      loading.current = null;
      const next = readCache(cacheKey);
      storeRef.current = next.store;
      settingsRef.current = next.settings;
      renderStore(next.store);
      renderSettings(next.settings);
      dirty.current = new Map(next.dirtyDays.map(key => [key, 1]));
      settingsVersion.current = next.settingsDirty ? 1 : 0;
      revisions.current = new Map();
      readyRef.current = false;
      setReady(false);
      setMergeVersion(0);
    }
    void load();
    return () => {
      active.current = false;
      if (timer.current) clearTimeout(timer.current);
      // Queue has already been written synchronously to this account's local cache.
      void flush();
      // Abmeldung oder Sitzungsende: Die dauerhafte Kopie dieses Kontos verschwindet mit.
      if (!localWritesAllowed()) void offline.then(target => target.clear()).catch(() => undefined);
    };
  }, [load, flush, cacheKey, offline]);

  useEffect(() => {
    if (ready && (dirty.current.size || settingsVersion.current)) schedule();
  }, [ready, schedule]);

  useEffect(() => {
    if (saveStatus !== "error" || !ready || retryCount.current >= 3) return;
    const retry = setTimeout(() => { retryCount.current++; void flush(); }, 2000 * 2 ** retryCount.current);
    return () => clearTimeout(retry);
  }, [saveStatus, ready, flush]);

  useEffect(() => {
    const retry = () => { retryCount.current = 0; if (readyRef.current) void flush(); else void load(); };
    const leave = () => { try { cache(); } catch { /* Reported on the preceding write. */ } void flush(); };
    const visibility = () => { if (document.visibilityState === "hidden") leave(); };
    // Rückkehr ins Fenster ist der häufigste Moment, in dem das Netz wieder da ist.
    const focus = () => { if (readyRef.current) void flush(); };
    window.addEventListener("online", retry);
    window.addEventListener("focus", focus);
    window.addEventListener("pagehide", leave);
    document.addEventListener("visibilitychange", visibility);
    return () => { window.removeEventListener("online", retry); window.removeEventListener("focus", focus); window.removeEventListener("pagehide", leave); document.removeEventListener("visibilitychange", visibility); };
  }, [cache, flush, load]);

  const retrySave = useCallback(async () => { retryCount.current = 0; if (!readyRef.current) await load(); return flush(); }, [load, flush]);

  // Archiv: seitenweise ältere abgeschlossene Tage, ohne den Bestand vollständig zu laden.
  const [archiveLoading, setArchiveLoading] = useState(false);
  const [archiveHasMore, setArchiveHasMore] = useState(true);
  const archiveCursor = useRef<string | null>(null);
  const archiveLoadingRef = useRef(false);
  const loadArchivePage = useCallback(async (): Promise<number> => {
    if (!readyRef.current || archiveLoadingRef.current) return 0;
    archiveLoadingRef.current = true;
    if (active.current) setArchiveLoading(true);
    try {
      const before = archiveCursor.current ?? oldestCompletedDayKey(storeRef.current) ?? toDayKey(new Date());
      const rows = await fetchDaySlipArchivePage(userId, tenantId, before, DAY_SLIP_ARCHIVE_PAGE_SIZE);
      if (!active.current) return 0;
      const unseen = rows.filter(row => !storeRef.current[row.dayKey]);
      if (unseen.length) {
        const loaded = normalizeStore(Object.fromEntries(unseen.map(row => [row.dayKey, row.data])));
        unseen.forEach(row => revisions.current.set(row.dayKey, row.revision));
        storeRef.current = { ...storeRef.current, ...loaded };
        renderStore(storeRef.current);
        cache();
      }
      if (rows.length) archiveCursor.current = rows[rows.length - 1].dayKey;
      setArchiveHasMore(archivePageHasMore(rows.length, DAY_SLIP_ARCHIVE_PAGE_SIZE));
      return unseen.length;
    } catch (error) {
      reportError(error);
      return 0;
    } finally {
      archiveLoadingRef.current = false;
      if (active.current) setArchiveLoading(false);
    }
  }, [cache, reportError, tenantId, userId]);

  // Direktsprung zu einem Datum: genau ein Tag, keine Seiten davor.
  const loadArchiveDay = useCallback(async (dayKey: string): Promise<boolean> => {
    if (storeRef.current[dayKey]) return true;
    try {
      const row = await fetchDaySlipDay(userId, tenantId, dayKey);
      if (!row) return false;
      const loaded = normalizeStore({ [dayKey]: row.data })[dayKey];
      if (!loaded) return false;
      revisions.current.set(dayKey, row.revision);
      storeRef.current = { ...storeRef.current, [dayKey]: loaded };
      renderStore(storeRef.current);
      cache();
      return true;
    } catch (error) {
      reportError(error);
      return false;
    }
  }, [cache, reportError, tenantId, userId]);
  // Die Abmeldung überträgt wartende Tageszettel begrenzt, bevor sie den
  // verbleibenden Verlust zählt.
  useEffect(() => registerLocalFlush({
    id: `day-slip:${userId}:${tenantId}`,
    label: "Tageszettel",
    // Das Ergebnis muss durchgereicht werden: `false` heißt "nicht übertragen" und
    // darf bei der Abmeldung nicht als Erfolg erscheinen.
    flush: signal => flush(signal),
  }), [userId, tenantId, flush]);
  return { store, storeRef, setStore, settings, setSettings, ready, saveStatus, saveError, flush, retrySave, mergeVersion, archiveLoading, archiveHasMore, loadArchivePage, loadArchiveDay };
}
