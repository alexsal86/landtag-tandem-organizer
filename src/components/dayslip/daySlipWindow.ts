import { toDayKey, type DaySlipStore } from "./dayslipTypes";

/**
 * Der Tageszettel wird über Jahre täglich gefüllt. Deshalb wird beim Öffnen nicht mehr der
 * gesamte Bestand geladen, sondern nur das Arbeitsfenster: heute plus die Vortage, aus denen
 * offene Punkte übernommen werden können. Ältere abgeschlossene Tage kommen seitenweise aus
 * dem Archiv, wenn jemand sie tatsächlich ansieht.
 *
 * Die Grenzen liegen hier als reine Regeln, damit Laden, Cache, Offline-Ablage und Archiv
 * dieselben Zahlen verwenden.
 */

/** So weit reicht das direkte Arbeitsfenster zurück (offene Punkte/Übernahme). */
export const DAY_SLIP_LOAD_WINDOW_DAYS = 45;
/** Ein Archivabruf liefert höchstens so viele abgeschlossene Tage. */
export const DAY_SLIP_ARCHIVE_PAGE_SIZE = 30;

export const dayKeyDaysBefore = (todayKey: string, days: number): string => {
  const date = new Date(`${todayKey}T12:00:00`);
  date.setDate(date.getDate() - days);
  return toDayKey(date);
};

export const daySlipWindowStart = (todayKey: string): string => dayKeyDaysBefore(todayKey, DAY_SLIP_LOAD_WINDOW_DAYS);

/** Zukünftige Tage (Vorplanung) bleiben im Fenster, Vergangenes außerhalb nicht. */
export const isInDaySlipWindow = (dayKey: string, todayKey: string): boolean => dayKey >= daySlipWindowStart(todayKey);

/**
 * Begrenzt den lokalen Stand auf das Arbeitsfenster. Ausnahmen sind ausdrücklich erlaubt:
 * ungespeicherte Tage (`keep`) dürfen nie verschwinden, nur weil sie älter sind.
 */
export function pruneDaySlipStore(
  store: DaySlipStore,
  options: { todayKey: string; keep?: Iterable<string> },
): { store: DaySlipStore; removed: number } {
  const keep = new Set(options.keep ?? []);
  const next: DaySlipStore = {};
  let removed = 0;
  for (const [key, day] of Object.entries(store)) {
    if (keep.has(key) || isInDaySlipWindow(key, options.todayKey)) next[key] = day;
    else removed += 1;
  }
  return { store: next, removed };
}

/** Der älteste geladene abgeschlossene Tag ist der Anker für die nächste Archivseite. */
export function oldestCompletedDayKey(store: DaySlipStore): string | undefined {
  return Object.keys(store)
    .filter(key => typeof store[key]?.completedAt === "string")
    .sort()[0];
}

/** Eine volle Seite bedeutet: Es kann weitere ältere Tage geben. */
export const archivePageHasMore = (loadedCount: number, pageSize = DAY_SLIP_ARCHIVE_PAGE_SIZE): boolean => loadedCount >= pageSize;
