import { useCallback, useMemo, useState } from "react";
import { archiveNeighbours, buildArchiveEntry, filterArchive } from "../daySlipArchive";
import { formatDate, type DaySlipStore } from "../dayslipTypes";

type ArchiveViewOptions = {
  store: DaySlipStore;
  /** Abgeschlossene Tage, die aktuell geladen sind — neueste zuerst. */
  archiveDays: string[];
  hasMore: boolean;
  loading: boolean;
  /** Lädt genau einen Tag nach; false, wenn dort kein Zettel liegt. */
  loadDay: (key: string) => Promise<boolean>;
  /** Lädt die nächste Archivseite; liefert die Zahl neu geladener Tage. */
  loadPage: () => Promise<number>;
  /** Öffnet einen bereits geladenen Tag in der Tagesansicht. */
  onOpenDay: (key: string) => void;
};

/**
 * Zustand und Regeln der Archivansicht: Suche, Cursor, Nachladen älterer Seiten
 * und der Direktsprung auf ein Datum.
 */
export function useDaySlipArchiveView({
  store,
  archiveDays,
  hasMore,
  loading,
  loadDay,
  loadPage,
  onOpenDay,
}: ArchiveViewOptions) {
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const entries = useMemo(
    () => archiveDays.map(key => buildArchiveEntry(key, store[key])),
    [archiveDays, store],
  );
  const filtered = useMemo(() => filterArchive(entries, query), [entries, query]);
  const cursorKey = filtered.some(entry => entry.key === cursor) ? cursor! : filtered[0]?.key;
  const neighbours = archiveNeighbours(filtered, cursorKey ?? "");

  const openDay = useCallback((key: string) => {
    setNotice(null);
    onOpenDay(key);
  }, [onOpenDay]);

  // Direktsprung: genau dieser Tag wird nachgeladen, keine Seiten davor.
  const openDate = useCallback(async (key: string) => {
    if (!await loadDay(key)) {
      setNotice(`Kein Zettel am ${formatDate(key)}.`);
      return;
    }
    openDay(key);
  }, [loadDay, openDay]);

  const loadOlder = useCallback(async () => {
    const added = await loadPage();
    setNotice(added ? null : "Keine weiteren abgeschlossenen Tage gefunden.");
  }, [loadPage]);

  return {
    store,
    query,
    setQuery,
    cursorKey,
    selectCursor: setCursor,
    neighbours,
    notice,
    entries,
    filtered,
    hasMore,
    loading,
    openDay,
    openDate,
    loadOlder,
  };
}
