// Kostenfreie Bahn-/ÖPNV-Verbindungen über https://v6.db.transport.rest – ohne
// API-Key. Bewusst eine leise Zusatzquelle: ohne Antwort bleibt der Aufrufer bei
// der Fahrtzeit-Schätzung (PKW/Luftlinie). Es werden nie Fehler nach oben
// geworfen, damit ein Netzwerkausfall nur die Anzeige vereinfacht.

import { berlinClock, berlinDayKey } from "@/utils/berlinDate";

const JOURNEYS_URL = "https://v6.db.transport.rest/journeys";
/** Harte Obergrenze pro Anfrage: die Karte wartet nie länger als zwei Sekunden. */
export const transitRequestTimeoutMs = 2_000;
/** Kurzlebiger Cache: dieselbe Verbindung wird nicht mehrfach abgefragt. */
export const transitCacheTtlMs = 5 * 60_000;

export interface TransitConnection {
  from: string;
  to: string;
  departure: Date;
  arrival: Date;
  /** Reine Fahrtdauer in Minuten (Ankunft − Abfahrt). */
  minutes: number;
  /** Zugnummer(n), z. B. „IRE 1“ oder „IRE 1 + S 2“. */
  line: string;
  /** Zugtyp, z. B. „IRE“, „RE“, „ICE“, „S-Bahn“. */
  lineType: string;
  /** Abfahrtsgleis, falls die Quelle es nennt. */
  platform: string | null;
  transfers: number;
  /** Aktuelle Verspätung in Minuten (0 = pünktlich). */
  delayMinutes: number;
  /** Live-Status: „Pünktlich“, „+10 Min.“ oder „Fällt aus“. */
  status: string;
  cancelled: boolean;
  /** DB-Navigator-Deeplink für den mobilen Abruf. */
  navigatorUrl: string;
}

/* ------------------------------------------------------------------------- *
 * Antwort lesen
 * ------------------------------------------------------------------------- */

type JsonRecord = Record<string, unknown>;

const asRecord = (value: unknown): JsonRecord | null =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? value as JsonRecord : null;
const asText = (value: unknown): string => typeof value === "string" ? value.trim() : "";
const asNumber = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;
const asDate = (value: unknown): Date | null => {
  const date = typeof value === "string" ? new Date(value) : null;
  return date && Number.isFinite(date.getTime()) ? date : null;
};

/** Zugtyp aus Produktkennung oder Linienname („IRE 1“ → „IRE“). */
const productLabels: Record<string, string> = {
  nationalExpress: "ICE",
  national: "IC",
  regionalExpress: "IRE",
  regional: "RE",
  suburban: "S-Bahn",
  tram: "Straßenbahn",
  bus: "Bus",
};

export function transitLineType(name: string, product?: string | null): string {
  if (product && productLabels[product]) return productLabels[product];
  const prefix = name.match(/^([A-Za-z]+)/)?.[1]?.toUpperCase() ?? "";
  if (prefix === "S") return "S-Bahn";
  if (prefix === "STR") return "Straßenbahn";
  return prefix || "Zug";
}

interface TransitLeg {
  lineName: string;
  lineType: string;
  platform: string | null;
  delaySeconds: number | null;
  cancelled: boolean;
}

interface TransitCandidate {
  from: string; to: string; departure: Date; arrival: Date; minutes: number;
  line: string; lineType: string; platform: string | null;
  transfers: number; delayMinutes: number; cancelled: boolean; cancelledCount: number;
}

function readLegs(journey: JsonRecord): TransitLeg[] {
  const legs = Array.isArray(journey.legs) ? journey.legs : [];
  const result: TransitLeg[] = [];
  for (const raw of legs) {
    const leg = asRecord(raw);
    if (!leg || leg.walking === true) continue;
    const line = asRecord(leg.line);
    const name = asText(line?.name);
    if (!line || !name) continue;
    result.push({
      lineName: name,
      lineType: transitLineType(name, asText(line.product) || asText(line.productName) || null),
      platform: asText(leg.departurePlatform) || asText(leg.plannedDeparturePlatform) || null,
      delaySeconds: asNumber(leg.departureDelay),
      cancelled: leg.cancelled === true,
    });
  }
  return result;
}

/**
 * Beste Verbindung aus einer transport.rest-Antwort: pünktlich vor verspätet,
 * wenige Umstiege vor vielen, frühe Ankunft vor später. Reine Funktion ohne
 * Netzwerk, damit sie auch im Selbsttest prüfbar ist.
 */
export function pickBestTransitConnection(
  payload: unknown,
  from: string,
  to: string,
  departure: Date,
): TransitConnection | null {
  const root = asRecord(payload);
  const journeys = Array.isArray(root?.journeys) ? root.journeys : [];
  const candidates: TransitCandidate[] = [];
  for (const raw of journeys) {
    const journey = asRecord(raw);
    if (!journey) continue;
    const legs = readLegs(journey);
    if (!legs.length) continue;
    const start = asDate(journey.departure);
    const end = asDate(journey.arrival);
    if (!start || !end) continue;
    const minutes = Math.round((end.getTime() - start.getTime()) / 60_000);
    if (minutes <= 0) continue;
    const cancelledCount = legs.filter(leg => leg.cancelled).length;
    const delaySeconds = legs[0]?.delaySeconds ?? asNumber(journey.departureDelay);
    const delayMinutes = Math.max(0, Math.round((delaySeconds ?? 0) / 60));
    const transfers = Math.max(0, legs.length - 1, asNumber(journey.transfers) ?? 0);
    candidates.push({
      from, to, departure: start, arrival: end, minutes,
      line: legs.map(leg => leg.lineName).join(" + "),
      lineType: legs[0]?.lineType ?? "Zug",
      platform: legs[0]?.platform ?? null,
      transfers, delayMinutes, cancelled: cancelledCount > 0, cancelledCount,
    });
  }
  candidates.sort((a, b) =>
    a.cancelledCount - b.cancelledCount
    || a.delayMinutes - b.delayMinutes
    || a.transfers - b.transfers
    || a.arrival.getTime() - b.arrival.getTime()
    || a.departure.getTime() - b.departure.getTime());
  const best = candidates[0];
  if (!best) return null;
  return {
    from: best.from, to: best.to, departure: best.departure, arrival: best.arrival, minutes: best.minutes,
    line: best.line, lineType: best.lineType, platform: best.platform, transfers: best.transfers,
    delayMinutes: best.delayMinutes, cancelled: best.cancelled,
    status: best.cancelled ? "Fällt aus" : best.delayMinutes <= 1 ? "Pünktlich" : `+${best.delayMinutes} Min.`,
    navigatorUrl: dbNavigatorLink(from, to, departure),
  };
}

/* ------------------------------------------------------------------------- *
 * DB-Navigator-Deeplink
 * ------------------------------------------------------------------------- */

const localMinute = (date: Date): string => `${berlinDayKey(date)}T${berlinClock(date)}:00`;

/** DB-Navigator/bahn.de-Deeplink; auf dem Mobilgerät öffnet er die DB Navigator App. */
export function dbNavigatorLink(from: string, to: string, departure: Date): string {
  const params = new URLSearchParams({
    sts: "true", so: from, zo: to, kl: "2", hd: localMinute(departure), hza: "D",
    ar: "false", s: "true", d: "false", vm: "00,01,02,03,04,05,06,07,08,09,10",
  });
  return `https://www.bahn.de/buchung/fahrplan/suche#${params.toString()}`;
}

/* ------------------------------------------------------------------------- *
 * Anfrage mit 2-Sekunden-Timeout, Bündelung (Debounce) und Cache
 * ------------------------------------------------------------------------- */

interface CacheEntry {
  at: number;
  pending: boolean;
  value: Promise<TransitConnection | null>;
}

const cache = new Map<string, CacheEntry>();

/** Nur für Tests und bewusstes Neuladen gedacht. */
export function clearTransitCache(): void {
  cache.clear();
}

const requestKey = (from: string, to: string, departure: Date): string =>
  `${from}→${to}@${Math.floor(departure.getTime() / 60_000)}`;

async function requestJourneys(from: string, to: string, departure: Date): Promise<TransitConnection | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), transitRequestTimeoutMs);
  try {
    const query = new URLSearchParams({
      from, to, departure: departure.toISOString(), results: "5", transfers: "true", language: "de",
    });
    const response = await fetch(`${JOURNEYS_URL}?${query}`, {
      signal: controller.signal, headers: { accept: "application/json" },
    });
    if (!response.ok) return null;
    const payload: unknown = await response.json();
    return pickBestTransitConnection(payload, from, to, departure);
  } catch {
    // Netzwerkfehler, Timeout oder kaputte Antwort: still auf die Schätzung zurückfallen.
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Verbindung zwischen zwei Orten/Bahnhöfen. Gleichzeitige Aufrufe (z. B. durch
 * einen Doppelklick) teilen sich dieselbe Anfrage – das ist die Bündelung –, und
 * das Ergebnis bleibt fünf Minuten im Cache. Ein Fehlschlag wird ebenfalls kurz
 * gemerkt, damit ein Ausfall von transport.rest nicht wiederholt bremst.
 */
export async function fetchTransitJourneys(
  from: string,
  to: string,
  departure: Date,
): Promise<TransitConnection | null> {
  const origin = from?.trim();
  const destination = to?.trim();
  if (!origin || !destination || origin === destination) return null;
  if (!(departure instanceof Date) || !Number.isFinite(departure.getTime())) return null;

  const key = requestKey(origin, destination, departure);
  const cached = cache.get(key);
  if (cached && (cached.pending || Date.now() - cached.at < transitCacheTtlMs)) return cached.value;

  const request = requestJourneys(origin, destination, departure);
  cache.set(key, { at: Date.now(), pending: true, value: request });
  const connection = await request;
  cache.set(key, { at: Date.now(), pending: false, value: Promise.resolve(connection) });
  if (cache.size > 50) {
    for (const [entryKey, entry] of cache) {
      if (!entry.pending && Date.now() - entry.at >= transitCacheTtlMs) cache.delete(entryKey);
    }
  }
  return connection;
}
