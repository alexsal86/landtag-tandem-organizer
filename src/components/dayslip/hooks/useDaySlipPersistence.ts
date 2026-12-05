import { useCallback, useEffect, useMemo, useRef, useState, type SetStateAction } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { DEFAULT_DAY_TEMPLATES, DEFAULT_WEEKDAY_TEMPLATES, STORAGE_KEY, normalizeDayTemplates, normalizeWeekdayTemplates, toDayKey, type DaySlipDayData, type DaySlipSettings, type DaySlipStore } from "../dayslipTypes";
import { normalizeStore } from "../daySlipState";
import { archivePageHasMore, DAY_SLIP_ARCHIVE_PAGE_SIZE, daySlipWindowStart, oldestCompletedDayKey, pruneDaySlipStore } from "../daySlipWindow";
import { fetchDaySlipArchivePage, fetchDaySlipDay, fetchDaySlipWindow, fetchUnfinishedDaySlips } from "../daySlipRepository";
import { mergeDaySlipsWithBase } from "../daySlipMerge";
import { registerLocalFlush } from "@/features/privacy/localSync";
import { localWritesAllowed } from "@/features/privacy/localWriteLock";
import { syncWriteAllowedNow, trackLocalSync } from "@/features/privacy/syncSessionState";
import { acknowledgeWrite, pendingKeys, recordFailure, shouldRetryAutomatically, writeBaseRevision, type PendingWrite } from "../offline/changeQueue";
import { createDaySlipOfflineStore, type DaySlipLinkStateSnapshot } from "../offline/offlineStore";

export type SaveStatus = "loading" | "saving" | "saved" | "error";
interface Cache {
  store: DaySlipStore;
  settings: DaySlipSettings;
  dirtyDays: string[];
  settingsDirty: boolean;
  /** Zuletzt bestätigte Serverrevision je Tag; überlebt einen Neustart. */
  revisions?: Record<string, number>;
  /** Wartende Fassungen samt echter Grundlage und Ausgangsstand. */
  queue?: PendingWrite[];
}
/** Nach einem Konflikt wird zusammengeführt und erneut geschrieben; drei Anläufe reichen für jedes realistische Maß an Parallelität. */
const MAX_MERGE_ATTEMPTS = 3;

/** Gleiche Warteschlange? Verhindert, dass jede Tasteneingabe die Anzeige neu rendert. */
const samePending = (left: readonly PendingWrite[], right: readonly PendingWrite[]): boolean =>
  left.length === right.length && left.every((entry, index) => {
    const other = right[index];
    return entry.key === other?.key && entry.version === other.version
      && entry.attempts === other.attempts && entry.lastError === other.lastError;
  });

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
      const revisions = parsed.revisions && typeof parsed.revisions === "object"
        ? Object.fromEntries(Object.entries(parsed.revisions)
          .filter(([, value]) => Number.isFinite(Number(value)))
          .map(([key, value]) => [key, Number(value)]))
        : {};
      const queue = Array.isArray(parsed.queue)
        ? parsed.queue
          .filter(entry => entry && typeof entry.key === "string" && Number.isFinite(Number(entry.version)))
          .map(entry => ({
            key: entry.key,
            version: Math.max(1, Number(entry.version)),
            enqueuedAt: Number.isFinite(Number(entry.enqueuedAt)) ? Number(entry.enqueuedAt) : 0,
            attempts: Number.isFinite(Number(entry.attempts)) ? Number(entry.attempts) : 0,
            lastError: typeof entry.lastError === "string" ? entry.lastError : undefined,
            baseRevision: typeof entry.baseRevision === "number" ? entry.baseRevision : entry.baseRevision === null ? null : undefined,
            baseData: entry.baseData && typeof entry.baseData === "object" ? entry.baseData as DaySlipDayData : null,
          }))
        : [];
      return {
        store: normalizeStore(parsed.store),
        settings: { ...merged, dayTemplates, weekdayTemplates: normalizeWeekdayTemplates(merged.weekdayTemplates, dayTemplates) },
        dirtyDays: Array.isArray(parsed.dirtyDays) ? parsed.dirtyDays : [],
        settingsDirty: !!parsed.settingsDirty,
        revisions,
        queue,
      };
    }
  } catch { /* A broken cache must never be uploaded. */ }
  return { store: {}, settings: defaultSettings(), dirtyDays: [], settingsDirty: false, revisions: {}, queue: [] };
}

/** Mount under a user/tenant key. All writes, including metadata, go through this queue. */
export function useDaySlipPersistence(userId: string, tenantId: string) {
  const cacheKey = daySlipCacheKey(userId, tenantId);
  const [initial] = useState(() => readCache(cacheKey));
  const [store, renderStore] = useState(initial.store);
  const [settings, renderSettings] = useState(initial.settings);
  const storeRef = useRef(store);
  const settingsRef = useRef(settings);
  const dirty = useRef(new Map(initial.dirtyDays.map(key => [
    key,
    // Die persistierte Fassung zählt weiter; sonst würde ein Neustart neuere
    // Bearbeitungen als bereits übertragen behandeln.
    Math.max(1, initial.queue?.find(entry => entry.key === key)?.version ?? 1),
  ])));
  const settingsVersion = useRef(initial.settingsDirty ? 1 : 0);
  const [ready, setReady] = useState(false);
  const readyRef = useRef(false);
  // Ob das Arbeitsfenster in dieser Sitzung erfolgreich geladen wurde. Nur dann ist
  // das Fehlen einer Revision ein belastbarer Hinweis auf eine wirklich neue Zeile.
  const windowKnown = useRef(false);
  // Ob der Serverstand in dieser Sitzung erfolgreich geladen wurde. Der lokale
  // Cache kann auch ohne Server bereit sein; dann muss „Erneut versuchen“ laden,
  // nicht den unvollständigen lokalen Stand speichern.
  const serverLoaded = useRef(false);
  const [serverSynced, setServerSynced] = useState(false);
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
  // Serverstand je Tag, den der lokale Inhalt zuletzt kannte. Überlebt einen Neustart,
  // damit ein ungespeicherter Tag nicht plötzlich auf einer fremden Revision aufsetzt.
  const revisions = useRef(new Map(Object.entries(initial.revisions ?? {})));
  const [mergeVersion, setMergeVersion] = useState(0);
  // Netz und Warteschlange als sichtbarer Zustand: Die Anzeige behauptet nie
  // "Gespeichert", solange noch Fassungen auf diesem Gerät liegen.
  const [online, setOnline] = useState(() => (typeof navigator === "undefined" ? true : navigator.onLine));
  const [pending, setPending] = useState<PendingWrite[]>(initial.queue ?? []);
  // Letzte Zusammenführung mit einem anderen Gerät: sichtbar machen, statt sie still zu vollziehen.
  const [lastMerge, setLastMerge] = useState<{ conflicts: number; at: number } | null>(null);
  // Letzter bekannter Verknüpfungsstand; offline nur zur Anzeige.
  const linkStates = useRef<DaySlipLinkStateSnapshot>({});
  const [linkStatesAt, setLinkStatesAt] = useState<number | null>(null);

  // Dauerhafte Ablage (IndexedDB, sonst localStorage): startet offline und hält die
  // Warteschlange über Neustarts. Der synchrone localStorage-Stand bleibt für den
  // schnellen Start und die Verlustzählung bei der Abmeldung erhalten.
  const offline = useMemo(() => createDaySlipOfflineStore(cacheKey), [cacheKey]);
  const pendingWrites = useRef<Map<string, PendingWrite>>(new Map(
    (initial.queue ?? []).map(entry => [entry.key, entry]),
  ));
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
  const reportError = useCallback((error: unknown) => {
    if (!active.current) return;
    setSaveStatus("error");
    setSaveError(error && typeof error === "object" && "message" in error ? String(error.message) : String(error));
  }, []);
  const publishPending = useCallback(() => {
    const next = [...pendingWrites.current.values()];
    setPending(previous => (samePending(previous, next) ? previous : next));
  }, []);
  const persistOffline = useCallback(() => {
    const snapshot = {
      store: boundedStore(),
      settings: settingsRef.current,
      // Bestätigte Revisionen und je wartender Fassung die echte Basisrevision
      // samt Ausgangsstand bleiben damit auch ohne localStorage erhalten.
      revisions: Object.fromEntries(revisions.current),
      queue: [...pendingWrites.current.values()],
      linkStates: linkStates.current,
      savedAt: Date.now(),
    };
    // Ein IndexedDB-Fehler ist ein echter Dauerhaftigkeitsfehler und wird gemeldet,
    // statt einen gespeicherten Stand vorzutäuschen.
    void offline.then(target => target.write(snapshot)).catch(reportError);
  }, [offline, boundedStore, reportError]);
  const clearMergeNotice = useCallback(() => setLastMerge(null), []);
  const saveLinkStates = useCallback((entries: DaySlipLinkStateSnapshot) => {
    linkStates.current = entries;
    const lastCheck = Math.max(0, ...Object.values(entries).map(entry => Number(entry.checkedAt) || 0));
    setLinkStatesAt(lastCheck || null);
    persistOffline();
  }, [persistOffline]);
  const cache = useCallback(() => {
    // Die Anzeige folgt der dauerhaften Warteschlange, auch wenn localStorage voll ist.
    publishPending();
    // Während einer Abmeldung entsteht keine neue Tageszettel-Kopie.
    if (!localWritesAllowed()) return;
    try {
      localStorage.setItem(cacheKey, JSON.stringify({
        store: boundedStore(),
        settings: settingsRef.current,
        dirtyDays: [...dirty.current.keys()],
        settingsDirty: settingsVersion.current > 0,
        revisions: Object.fromEntries(revisions.current),
        queue: [...pendingWrites.current.values()],
      } satisfies Cache));
    } catch {
      // localStorage ist nur der schnelle Spiegel (z. B. volle Quota). Die
      // dauerhafte IndexedDB-Kopie wird davon unabhängig geschrieben.
    }
    persistOffline();
  }, [cacheKey, persistOffline, boundedStore, publishPending]);


  const saveDay = useCallback(async (key: string, signal: AbortSignal): Promise<boolean> => {
    for (let attempt = 0; attempt < MAX_MERGE_ATTEMPTS; attempt += 1) {
      // Wurde inzwischen das Konto oder der Mandant gewechselt, gehört dieser Tag nicht mehr
      // hierher: er bleibt im lokalen Cache des alten Büros und wird dort beim nächsten
      // Öffnen geschrieben, statt in den neuen Mandanten zu rutschen.
      if (cacheKeyRef.current !== cacheKey) return false;
      // Grundlage ist die Revision, auf der die ungespeicherte Änderung tatsächlich
      // aufsetzt – nicht die zuletzt vom Server geladene. Ist sie unbekannt, erzwingt
      // der Aufruf einen Konflikt, statt veralteten Inhalt ungeprüft zu schreiben.
      const pending = pendingWrites.current.get(key);
      const base = writeBaseRevision(pending);
      // Der gesendete Stand wird bei Erfolg zur Grundlage der nächsten Fassung.
      const sent = storeRef.current[key];
      // Das Signal bricht die Anfrage selbst ab, nicht nur das Warten.
      const { data, error } = await supabase.rpc("save_day_slip", {
        p_day_key: key,
        p_data: sent as unknown as Json,
        // Die generierten RPC-Typen führen die SQL-Nullability nicht; NULL legt neu an.
        p_base_revision: base as unknown as number,
        p_tenant_id: tenantId,
      }).abortSignal(signal);
      if (error) throw error;
      const result = (data ?? {}) as SaveResult;
      if (result.status === "saved") {
        const confirmed = Number(result.revision ?? base ?? 0);
        revisions.current.set(key, confirmed);
        // Während des Schreibens kann eine neuere lokale Fassung entstanden sein. Sie
        // setzt auf dem gerade bestätigten Stand auf – nicht auf der alten Grundlage.
        const current = pendingWrites.current.get(key);
        if (current) pendingWrites.current.set(key, { ...current, baseRevision: confirmed, baseData: sent ?? null });
        return true;
      }
      if (result.status !== "conflict") throw new Error("Tageszettel konnte nicht gespeichert werden.");
      // Ein anderes Gerät war schneller: dessen Stand übernehmen, dreiseitig mit dem
      // lokalen Ausgangsstand zusammenführen und auf der neuen Revision erneut schreiben.
      const remote = result.data ? normalizeStore({ [key]: result.data })[key] : undefined;
      const local = storeRef.current[key];
      const merge = remote
        ? mergeDaySlipsWithBase(pending?.baseData ?? null, local, remote)
        : { day: local, stats: { added: 0, conflicts: 0 } };
      const merged = merge.day;
      if (merge.stats.conflicts > 0) setLastMerge({ conflicts: merge.stats.conflicts, at: Date.now() });
      const confirmed = Number(result.revision ?? 0);
      storeRef.current = { ...storeRef.current, [key]: merged };
      if (active.current) renderStore(storeRef.current);
      revisions.current.set(key, confirmed);
      // Die zusammengeführte Fassung setzt auf dem Serverstand auf. Diese neue
      // Grundlage gehört in die Warteschlange, damit ein Neustart sie wiederfindet.
      pendingWrites.current.set(key, {
        ...(pendingWrites.current.get(key) ?? { key, version: dirty.current.get(key) ?? 1, enqueuedAt: Date.now(), attempts: 0 }),
        baseRevision: confirmed,
        baseData: remote ?? null,
      });
      setMergeVersion(version => version + 1);
      cache();
    }
    throw new Error("Der Tageszettel wurde parallel zu oft geändert. Bitte erneut speichern.");
  }, [cache, cacheKey, tenantId]);

  const flush = useCallback((signal?: AbortSignal, options?: { force?: boolean }): Promise<boolean> => {
    // Automatische Läufe respektieren die Versuchsgrenze; nur ein ausdrücklicher
    // Wiederholversuch startet aufgegebene Fassungen erneut.
    const force = options?.force ?? false;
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
      // Auch ohne Schreibvorgang gilt der aktuelle Warteschlangenstand sofort.
      publishPending();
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
          // Reihenfolge aus der dauerhaften Warteschlange (FIFO nach erstem Eintrag),
          // nicht aus der zufälligen Reihenfolge der Dirty-Map.
          const keys = pendingKeys([...pendingWrites.current.values()])
            .filter(key => versions.has(key) && storeRef.current[key]);
          for (const key of versions.keys()) {
            if (storeRef.current[key] && !keys.includes(key)) keys.push(key);
          }
          let allSaved = true;
          let skipped = 0;
          for (const key of keys) {
            if (!syncWriteAllowedNow(userId, abortSignal)) return false;
            const entry = pendingWrites.current.get(key);
            if (!force && entry && !shouldRetryAutomatically(entry)) {
              skipped += 1;
              allSaved = false;
              continue;
            }
            attemptedKey = key;
            if (!await saveDay(key, abortSignal)) { allSaved = false; break; }
          }
          // Ein Tag ohne Serverbestätigung bleibt in der Warteschlange und der Lauf meldet
          // "nicht übertragen" – sonst meldet die Abmeldung Erfolg für Daten, die noch hier liegen.
          if (!allSaved) {
            if (skipped > 0) {
              reportError(new Error(`${skipped === 1 ? "Ein Tag" : `${skipped} Tage`} konnten nicht übertragen werden. „Erneut versuchen“ startet einen neuen Lauf.`));
            }
            // Aufgegebene oder übersprungene Fassungen stehen sofort mit Versuch und Fehler da.
            publishPending();
            return false;
          }
          if (!syncWriteAllowedNow(userId, abortSignal)) return false;
          versions.forEach((version, key) => {
            if (dirty.current.get(key) !== version) return;
            dirty.current.delete(key);
            // Bestätigte Fassung verlässt die dauerhafte Warteschlange.
            pendingWrites.current.delete(key);
          });
          // Der Erfolg ist sofort sichtbar, nicht erst bei der nächsten Bearbeitung.
          publishPending();
          persistOffline();
          const preferenceVersion = settingsVersion.current;
          if (preferenceVersion) {
            // Ohne bekannten Serverstand würden Einstellungen auf gut Glück das
            // vollständige Objekt überschreiben. Bis zum erfolgreichen Abgleich
            // bleibt die Einstellungsoberfläche gesperrt und der Stand wartet.
            if (!serverLoaded.current) {
              if (active.current) {
                setSaveError("Einstellungen warten auf den Serverabgleich. Bitte zuerst erneut verbinden.");
                setSaveStatus("error");
              }
              return false;
            }
            const { error } = await supabase.from("user_preferences").upsert({ user_id: userId, tenant_id: tenantId, key: "dayslip_settings_v3", value: settingsRef.current as unknown as NonNullable<Json>, updated_at: new Date().toISOString() }, { onConflict: "user_id,tenant_id,key" }).abortSignal(abortSignal);
            if (error) throw error;
            if (settingsVersion.current === preferenceVersion) settingsVersion.current = 0;
          }
          // Once the server acknowledged everything, a full browser cache must not turn
          // a successful remote save into a failed completion.
          try { cache(); } catch (error) { if (dirty.current.size || settingsVersion.current) throw error; }
        }
        retryCount.current = 0;
        publishPending();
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
          // Versuchszähler und letzter Fehler gehen sofort in die Anzeige und den lokalen
          // Spiegel; sonst stünde nach dem Fehlschlag weiterhin „wartend“ da.
          cache();
        }
        publishPending();
        reportError(error);
        // The local queue is retained for manual retry, reconnect and the next session.
        return false;
      } finally { saving.current = null; savingAbort.current = null; untrack(); }
    };
    saving.current = run();
    return saving.current;
  }, [cache, persistOffline, publishPending, reportError, userId, tenantId, saveDay]);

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
      const wasDirty = dirty.current.has(key);
      dirty.current.set(key, (dirty.current.get(key) ?? 0) + 1);
      // Jede Bearbeitung wird als dauerhafte Fassung vorgemerkt; die Warteschlange
      // wächst dabei nicht, weil derselbe Tag an seiner Stelle bleibt. Die Grundlage
      // (Revision und Ausgangsstand) wird nur beim ersten Bearbeiten festgehalten und
      // danach unverändert mitgeschrieben – auch über einen Neustart hinweg.
      const version = dirty.current.get(key) ?? 0;
      const previous = pendingWrites.current.get(key);
      const baseRevision = previous
        ? previous.baseRevision
        : wasDirty
          ? undefined
          : revisions.current.has(key)
            ? revisions.current.get(key)
            // Nur ein erfolgreich geladenes Arbeitsfenster darf eine fehlende
            // Revision als "neue Zeile" deuten. Sonst bleibt die Grundlage unbekannt.
            : windowKnown.current ? null : undefined;
      pendingWrites.current.set(key, {
        key,
        version,
        enqueuedAt: previous?.enqueuedAt ?? Date.now(),
        attempts: previous?.attempts ?? 0,
        baseRevision,
        baseData: previous ? previous.baseData : wasDirty ? null : prev[key] ?? null,
      });
    }
    storeRef.current = next;
    renderStore(next);
    schedule();
    // Der lokale Stand bleibt synchron lesbar (Verlustzählung, Neustart); begrenzt ist er
    // durch das Arbeitsfenster, nicht durch eine Verzögerung.
    try { cache(); } catch (error) { reportError(error); }
  }, [cache, schedule, reportError]);

  const setSettings = useCallback((action: SetStateAction<DaySlipSettings>) => {
    // Einstellungen sind nur mit bekanntem Serverstand bearbeitbar; die
    // Oberfläche ist bis zum erfolgreichen Abgleich gesperrt.
    if (!serverLoaded.current) return;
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
          Object.entries(snapshot.revisions ?? {}).forEach(([key, revision]) => {
            const value = Number(revision);
            if (!Number.isFinite(value)) return;
            const current = revisions.current.get(key);
            if (current === undefined || value > current) revisions.current.set(key, value);
          });
          linkStates.current = snapshot.linkStates ?? {};
          const lastLinkCheck = Math.max(0, ...Object.values(linkStates.current).map(entry => Number(entry.checkedAt) || 0));
          setLinkStatesAt(lastLinkCheck || null);
          publishPending();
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
        // Ein ungespeicherter Tag behält seine tatsächliche Basisrevision. Die frisch
        // geladene Serverrevision darf nicht als Grundlage gelten, sonst würde der
        // veraltete lokale Inhalt sie ungeprüft überschreiben.
        loadedRows.forEach(row => {
          if (!dirty.current.has(row.dayKey)) revisions.current.set(row.dayKey, row.revision);
        });
        windowKnown.current = true;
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
        serverLoaded.current = true;
        if (active.current) setServerSynced(true);
        readyRef.current = true;
        setReady(true);
        cache();
        setSaveStatus(dirty.current.size || settingsVersion.current ? "saving" : "saved");
      } catch (error) {
        // Offline-Start: Der Serverabgleich fehlt, aber der Zettel ist lokal da und
        // bearbeitbar. Der Fehler bleibt sichtbar; „Erneut versuchen“ lädt zuerst
        // den Serverstand nach und speichert nicht den unvollständigen lokalen Stand.
        serverLoaded.current = false;
        if (active.current) setServerSynced(false);
        reportError(error);
        if (!readyRef.current) {
          readyRef.current = true;
          setReady(true);
          if (active.current) setSaveStatus("error");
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
      dirty.current = new Map(next.dirtyDays.map(key => [
        key,
        Math.max(1, next.queue?.find(entry => entry.key === key)?.version ?? 1),
      ]));
      settingsVersion.current = next.settingsDirty ? 1 : 0;
      revisions.current = new Map(Object.entries(next.revisions ?? {}));
      pendingWrites.current = new Map((next.queue ?? []).map(entry => [entry.key, entry]));
      linkStates.current = {};
      setLinkStatesAt(null);
      publishPending();
      windowKnown.current = false;
      serverLoaded.current = false;
      setServerSynced(false);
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
    const retry = setTimeout(() => {
      retryCount.current++;
      if (!serverLoaded.current) void load(); else void flush();
    }, 2000 * 2 ** retryCount.current);
    return () => clearTimeout(retry);
  }, [saveStatus, ready, flush, load]);

  useEffect(() => {
    const retry = () => {
      retryCount.current = 0;
      if (!serverLoaded.current || !readyRef.current) void load();
      else void flush();
    };
    const leave = () => { try { cache(); } catch { /* Reported on the preceding write. */ } void flush(); };
    const visibility = () => { if (document.visibilityState === "hidden") leave(); };
    // Rückkehr ins Fenster ist der häufigste Moment, in dem das Netz wieder da ist.
    const focus = () => { if (!serverLoaded.current) void load(); else if (readyRef.current) void flush(); };
    window.addEventListener("online", retry);
    window.addEventListener("focus", focus);
    window.addEventListener("pagehide", leave);
    document.addEventListener("visibilitychange", visibility);
    return () => { window.removeEventListener("online", retry); window.removeEventListener("focus", focus); window.removeEventListener("pagehide", leave); document.removeEventListener("visibilitychange", visibility); };
  }, [cache, flush, load]);

  const retrySave = useCallback(async () => {
    retryCount.current = 0;
    if (!serverLoaded.current) {
      await load();
      // Ein erneuter Ladefehler ist kein Speicherversuch: sonst würde der leere
      // lokale Stand als Erfolg gemeldet und der Serverstand bliebe unbekannt.
      if (!serverLoaded.current) return false;
    }
    return flush(undefined, { force: true });
  }, [load, flush]);

  // Offene Fassungen werden auch ohne Ereignis regelmäßig versucht: Wer den Tab
  // offen lässt, soll nicht erst beim nächsten Fokus übertragen.
  useEffect(() => {
    if (!ready) return;
    const timer = setInterval(() => {
      if (!pendingWrites.current.size && !dirty.current.size && !settingsVersion.current) return;
      void flush();
    }, 60000);
    return () => clearInterval(timer);
  }, [ready, flush]);

  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
    };
  }, []);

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
  return {
    store, storeRef, setStore, settings, setSettings, ready, serverSynced, saveStatus, saveError,
    flush, retrySave, mergeVersion, archiveLoading, archiveHasMore, loadArchivePage, loadArchiveDay,
    online, pending, linkStatesAt, saveLinkStates, lastMerge, clearMergeNotice,
  };
}
