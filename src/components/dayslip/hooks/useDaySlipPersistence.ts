import { useCallback, useEffect, useRef, useState, type SetStateAction } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { DEFAULT_DAY_TEMPLATES, DEFAULT_WEEKDAY_TEMPLATES, STORAGE_KEY, normalizeDayTemplates, normalizeWeekdayTemplates, type DaySlipSettings, type DaySlipStore } from "../dayslipTypes";
import { normalizeStore } from "../daySlipState";
import { mergeDaySlips } from "../daySlipMerge";
import { registerLocalFlush } from "@/features/privacy/localSync";
import { localWritesAllowed } from "@/features/privacy/localWriteLock";
import { syncWriteAllowedNow, trackLocalSync } from "@/features/privacy/syncSessionState";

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

  const cache = useCallback(() => {
    // Während einer Abmeldung entsteht keine neue Tageszettel-Kopie.
    if (!localWritesAllowed()) return;
    localStorage.setItem(cacheKey, JSON.stringify({ store: storeRef.current, settings: settingsRef.current, dirtyDays: [...dirty.current.keys()], settingsDirty: settingsVersion.current > 0 } satisfies Cache));
  }, [cacheKey]);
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
            if (!await saveDay(key, abortSignal)) { allSaved = false; break; }
          }
          // Ein Tag ohne Serverbestätigung bleibt in der Warteschlange und der Lauf meldet
          // "nicht übertragen" – sonst meldet die Abmeldung Erfolg für Daten, die noch hier liegen.
          if (!allSaved) return false;
          if (!syncWriteAllowedNow(userId, abortSignal)) return false;
          versions.forEach((version, key) => { if (dirty.current.get(key) === version) dirty.current.delete(key); });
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
        reportError(error);
        // The local queue is retained for manual retry, reconnect and the next session.
        return false;
      } finally { saving.current = null; savingAbort.current = null; untrack(); }
    };
    saving.current = run();
    return saving.current;
  }, [cache, reportError, userId, tenantId, saveDay]);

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
      if (next[key] !== prev[key]) dirty.current.set(key, (dirty.current.get(key) ?? 0) + 1);
    }
    storeRef.current = next;
    renderStore(next);
    schedule();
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
      try {
        setSaveStatus("loading"); setSaveError(null);
        const [days, preferences] = await Promise.all([
          supabase.from("day_slips").select("day_key, data, revision").eq("user_id", userId).eq("tenant_id", tenantId),
          supabase.from("user_preferences").select("key, value").eq("user_id", userId).eq("tenant_id", tenantId).in("key", ["dayslip_settings_v3", "dayslip_recurring", "dayslip_day_templates", "dayslip_week_plan"]),
        ]);
        // Nach einem Wechsel gehört diese Antwort zu einem anderen Büro: verwerfen.
        if (!active.current || token !== loadToken.current) return;
        if (days.error) throw days.error;
        if (preferences.error) throw preferences.error;
        const db = normalizeStore(Object.fromEntries((days.data ?? []).map(row => [row.day_key, row.data])));
        revisions.current = new Map((days.data ?? []).map(row => [row.day_key, Number(row.revision ?? 0)]));
        // A dirty local day is newer than the last acknowledged DB write. Never replace it on reload.
        const merged = { ...storeRef.current, ...db };
        dirty.current.forEach((_, key) => { if (storeRef.current[key]) merged[key] = storeRef.current[key]; });
        storeRef.current = merged;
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
      } catch (error) { reportError(error); }
      finally { if (token === loadToken.current) loading.current = null; }
    };
    loading.current = run();
    return loading.current;
  }, [userId, tenantId, cache, reportError]);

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
    };
  }, [load, flush, cacheKey]);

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
    window.addEventListener("online", retry);
    window.addEventListener("pagehide", leave);
    document.addEventListener("visibilitychange", visibility);
    return () => { window.removeEventListener("online", retry); window.removeEventListener("pagehide", leave); document.removeEventListener("visibilitychange", visibility); };
  }, [cache, flush, load]);

  const retrySave = useCallback(async () => { retryCount.current = 0; if (!readyRef.current) await load(); return flush(); }, [load, flush]);
  // Die Abmeldung überträgt wartende Tageszettel begrenzt, bevor sie den
  // verbleibenden Verlust zählt.
  useEffect(() => registerLocalFlush({
    id: `day-slip:${userId}:${tenantId}`,
    label: "Tageszettel",
    // Das Ergebnis muss durchgereicht werden: `false` heißt "nicht übertragen" und
    // darf bei der Abmeldung nicht als Erfolg erscheinen.
    flush: signal => flush(signal),
  }), [userId, tenantId, flush]);
  return { store, storeRef, setStore, settings, setSettings, ready, saveStatus, saveError, flush, retrySave, mergeVersion };
}
