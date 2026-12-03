import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { normalizeDaySlipDay } from "../daySlipDocument";
import { fetchDaySlipSearchPage } from "../daySlipSearchRepository";
import {
  DAY_SLIP_SEARCH_MAX_PAGES,
  DAY_SLIP_SEARCH_PAGE_SIZE,
  groupSearchHits,
  searchDayLines,
  type DaySlipSearchEntityType,
  type DaySlipSearchFilters,
  type DaySlipSearchHit,
  type DaySlipSearchStatus,
} from "../daySlipSearch";
import type { DaySlipStore } from "../dayslipTypes";

const errorMessage = (error: unknown) => error && typeof error === "object" && "message" in error ? String(error.message) : String(error);

/** Kurze Pause, damit nicht jeder Tastendruck eine Datenbankabfrage auslöst. */
export const DAY_SLIP_SEARCH_DEBOUNCE_MS = 250;

/**
 * Tagesübergreifende Suche. Die Datenbank sucht im gespeicherten Klartext aller Tage,
 * der Client bestätigt die Treffer je Zeile und wendet Status- und Entitätsfilter an.
 * Geladen wird nur seitenweise; ältere Treffer kommen auf Anforderung nach.
 */
export function useDaySlipSearch({ tenantId, ready, store, online }: {
  tenantId: string;
  ready: boolean;
  /** Lokaler Bestand für die Suche ohne Verbindung. */
  store: DaySlipStore;
  online: boolean;
}) {
  const [query, setQuery] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [status, setStatus] = useState<DaySlipSearchStatus | "">("");
  const [entity, setEntity] = useState<DaySlipSearchEntityType | "">("");
  const [hits, setHits] = useState<DaySlipSearchHit[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  /** true = Treffer stammen nur aus den auf diesem Gerät vorhandenen Tagen. */
  const [localOnly, setLocalOnly] = useState(false);
  const offset = useRef(0);
  const request = useRef(0);
  // Der Bestand ändert sich mit jedem Tastendruck; die Suche soll trotzdem nur auf
  // Filteränderungen reagieren, nicht auf jede Bearbeitung neu laufen.
  const storeRef = useRef(store);
  useEffect(() => { storeRef.current = store; }, [store]);

  const filters = useMemo<DaySlipSearchFilters>(() => ({
    query: query.trim(),
    from: from || undefined,
    to: to || undefined,
    status: status || undefined,
    entity: entity || undefined,
  }), [entity, from, query, status, to]);

  const active = filters.query.length > 0 || !!filters.from || !!filters.to || !!filters.status || !!filters.entity;

  /** Dieselben Regeln wie die Datenbank, nur über die lokal vorhandenen Tage. */
  const searchLocal = useCallback((): DaySlipSearchHit[] => {
    const local: DaySlipSearchHit[] = [];
    for (const key of Object.keys(storeRef.current).sort().reverse()) {
      const day = storeRef.current[key];
      if (day) local.push(...searchDayLines(key, day, filters));
    }
    return local;
  }, [filters]);

  const load = useCallback(async (reset: boolean) => {
    const id = ++request.current;
    if (!ready || !active) {
      setHits([]);
      setHasMore(false);
      setError(null);
      setLoading(false);
      setLocalOnly(false);
      offset.current = 0;
      return;
    }
    // Offline bleibt die Suche nutzbar, aber nur über die auf diesem Gerät
    // vorhandenen Tage. Das wird in der Ansicht ausdrücklich gesagt.
    if (!online) {
      const local = searchLocal();
      setHits(local);
      setHasMore(false);
      setError(null);
      setLoading(false);
      setLocalOnly(true);
      offset.current = local.length;
      return;
    }
    setLoading(true);
    setError(null);
    setLocalOnly(false);
    const collected: DaySlipSearchHit[] = [];
    let position = reset ? 0 : offset.current;
    let more = false;
    try {
      // Filter können ganze Tage ausblenden; deshalb mehrere Datenseiten bündeln.
      for (let page = 0; page < DAY_SLIP_SEARCH_MAX_PAGES; page += 1) {
        const result = await fetchDaySlipSearchPage({
          tenantId,
          query: filters.query,
          from: filters.from,
          to: filters.to,
          limit: DAY_SLIP_SEARCH_PAGE_SIZE,
          offset: position,
        });
        if (id !== request.current) return;
        for (const row of result.rows) {
          collected.push(...searchDayLines(row.dayKey, normalizeDaySlipDay(row.data), filters));
        }
        position += result.rows.length;
        more = result.hasMore;
        if (!more || collected.length >= DAY_SLIP_SEARCH_PAGE_SIZE) break;
      }
      if (id !== request.current) return;
      offset.current = position;
      setHits(previous => reset ? collected : [...previous, ...collected]);
      setHasMore(more);
    } catch (caught) {
      if (id !== request.current) return;
      // Ein Netzfehler ist kein Suchfehler: lokal weitersuchen statt leer bleiben.
      if (!navigator.onLine) {
        const local = searchLocal();
        setHits(previous => (reset ? local : [...previous, ...local]));
        setLocalOnly(true);
        setError(null);
        setHasMore(false);
        offset.current = local.length;
        return;
      }
      setError(errorMessage(caught));
      if (reset) setHits([]);
      setHasMore(false);
    } finally {
      if (id === request.current) setLoading(false);
    }
  }, [active, filters, online, ready, searchLocal, tenantId]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(true); }, DAY_SLIP_SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [load]);

  const loadMore = useCallback(() => { void load(false); }, [load]);

  const resetFilters = useCallback(() => {
    setQuery("");
    setFrom("");
    setTo("");
    setStatus("");
    setEntity("");
  }, []);

  const groups = useMemo(() => groupSearchHits(hits), [hits]);

  return {
    query, setQuery,
    from, setFrom,
    to, setTo,
    status, setStatus,
    entity, setEntity,
    filters, active,
    hits, groups,
    loading, error, hasMore, localOnly,
    loadMore, resetFilters,
  };
}
