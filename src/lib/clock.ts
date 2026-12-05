import { useEffect, useState } from "react";

/**
 * Zentraler, geteilter Ticker für zeitabhängige Dashboard-Anzeigen.
 *
 * Statt dass jedes Widget (Header, Terminliste, Tagesschau …) seinen eigenen
 * setInterval besitzt, teilen sich alle Abonnenten einen einzigen Timer.
 * Der Tick liefert immer dieselbe Date-Instanz, wodurch React-Query-Caches
 * und Render-Läufe synchron bleiben und die Anzahl paralleler Timer von
 * O(Widgets) auf O(1) fällt.
 */
const subscribers = new Set<(now: Date) => void>();
let timer: ReturnType<typeof setInterval> | null = null;
let lastNow: Date | null = null;

function ensureTimer() {
  if (timer) return;
  lastNow = new Date();
  timer = setInterval(() => {
    const now = new Date();
    lastNow = now;
    for (const notify of subscribers) notify(now);
  }, 30_000);
}

function maybeStopTimer() {
  if (timer && subscribers.size === 0) {
    clearInterval(timer);
    timer = null;
    lastNow = null;
  }
}

/** Einmaliger, global geteilter Zeittick – alle Aufrufer erhalten dieselbe Instanz. */
export function getSharedNow(): Date {
  if (!lastNow) lastNow = new Date();
  return lastNow;
}

/** Hook-Variante: re-rendert beim nächsten gemeinsamen Tick (max. 30 s alt). */
export function useSharedNow(): Date {
  const [now, setNow] = useState<Date>(getSharedNow);

  useEffect(() => {
    ensureTimer();
    // Nach dem Mount ggf. frischer als der letzte Tick -> direkt übernehmen.
    setNow(getSharedNow());
    const notify = (next: Date) => setNow(next);
    subscribers.add(notify);
    return () => {
      subscribers.delete(notify);
      maybeStopTimer();
    };
  }, []);

  return now;
}
