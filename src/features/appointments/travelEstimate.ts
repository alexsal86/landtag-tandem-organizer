// Nachvollziehbare Fahrtzeit-Schätzung aus zwei Koordinaten.
//
// Es handelt sich ausdrücklich um eine Schätzung, keine Route: Luftlinie mal
// Straßenfaktor, geteilt durch eine durchschnittliche Reisegeschwindigkeit,
// plus Grundzeit. Das Ergebnis wird auf fünf Minuten aufgerundet, damit es
// nicht wie eine exakte Navigation wirkt. Manuelle Korrekturen am Termin
// haben immer Vorrang.

export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface TravelEstimate {
  minutes: number;
  distanceKm: number;
  originLabel: string;
  destinationLabel: string;
  /** Aus der Liste bekannter Büro-Achsen; keine Geokodierung, keine Schätzung. */
  verified?: boolean;
  /** Kennung der hinterlegten Achse (Nachvollziehbarkeit). */
  axis?: string;
  /** Hinterlegte Bahnzeit, z. B. 51 Min. mit dem IRE 1. */
  transitMinutes?: number;
  transitLine?: string;
}

/** Straßenfaktor gegenüber der Luftlinie (Umwege, Ortsdurchfahrten). */
export const travelRoadFactor = 1.3;
/** Durchschnittliche Reisegeschwindigkeit inkl. Stadtverkehr. */
export const travelAverageSpeedKmh = 50;
/** Grundzeit für Rüsten, Parken, Fußweg. */
export const travelBaseMinutes = 5;

export function haversineKm(from: GeoPoint, to: GeoPoint): number {
  const radius = 6371;
  const toRadians = (value: number) => value * Math.PI / 180;
  const dLat = toRadians(to.lat - from.lat);
  const dLng = toRadians(to.lng - from.lng);
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(toRadians(from.lat)) * Math.cos(toRadians(to.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * radius * Math.asin(Math.sqrt(a));
}

/** Minuten aus der Luftlinien-Distanz; auf fünf Minuten aufgerundet, 5–1440. */
export function estimateTravelMinutes(distanceKm: number): number {
  if (!Number.isFinite(distanceKm) || distanceKm < 0) return travelBaseMinutes;
  const minutes = travelBaseMinutes + (distanceKm * travelRoadFactor / travelAverageSpeedKmh) * 60;
  const rounded = Math.ceil(minutes / 5) * 5;
  return Math.min(1440, Math.max(travelBaseMinutes, rounded));
}

export function travelEstimateFrom(
  origin: GeoPoint,
  destination: GeoPoint,
  labels: { originLabel: string; destinationLabel: string },
): TravelEstimate {
  const distanceKm = haversineKm(origin, destination);
  return {
    distanceKm: Math.round(distanceKm * 10) / 10,
    minutes: estimateTravelMinutes(distanceKm),
    originLabel: labels.originLabel,
    destinationLabel: labels.destinationLabel,
  };
}

/* ------------------------------------------------------------------------- *
 * Bekannte Büro-Achsen
 *
 * Für die typischen Wege des Mandanten (z. B. Wahlkreisbüro ↔ Landtag Stuttgart
 * bzw. Haus der Abgeordneten) ist die Reisezeit verifiziert hinterlegt. Sie gilt
 * sofort – ohne Geokodierung und ohne Luftlinien-Schätzung. Die Liste ist rein
 * fachlich und bewusst klein: nur geprüfte Achsen, keine Vermutungen.
 * ------------------------------------------------------------------------- */

export interface KnownTravelAxis {
  id: string;
  label: string;
  /** Schreibweisen des Büros (Wahlkreisbüro, Landtagsbüro …). */
  office: readonly string[];
  /** Schreibweisen des Zielorts (Landtag Stuttgart, Haus der Abgeordneten …). */
  venue: readonly string[];
  /** Verifizierte PKW-Reisezeit in Minuten. */
  carMinutes: number;
  /** Verifizierte Bahnzeit auf dieser Achse, falls bekannt. */
  transit?: { minutes: number; line: string; lineType: string };
  /** Nachweis der Verifizierung. */
  verified: string;
}

export const knownTravelAxes: readonly KnownTravelAxis[] = [
  {
    id: "wahlkreisbuero-landtag-stuttgart",
    label: "Wahlkreisbüro ↔ Landtag Stuttgart (Haus der Abgeordneten)",
    office: ["wahlkreisbüro", "wahlkreis", "büro"],
    venue: ["landtag stuttgart", "landtag", "haus der abgeordneten", "haus des landtags", "konrad-adenauer"],
    carMinutes: 65,
    transit: { minutes: 51, line: "IRE 1", lineType: "IRE" },
    verified: "verifiziert am 06.12.2026 (Büro und Landtag)",
  },
];

export interface KnownTravelAxisMatch {
  axis: KnownTravelAxis;
  /** true, wenn der Start am Zielort und das Ziel am Büro liegt. */
  reverse: boolean;
}

/** Vergleichsform: Kleinschreibung, ohne Umlaute, nur Wörter und Ziffern. */
const normalizePlace = (value: unknown): string => typeof value === "string"
  ? value.normalize("NFKD").replace(/\p{Diacritic}/gu, "").replace(/ß/g, "ss")
    .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()
  : "";

const placeMatches = (value: string, aliases: readonly string[]): boolean =>
  aliases.some(alias => value.includes(normalizePlace(alias)));

/** Erkennt eine hinterlegte Büro-Achse in beiden Richtungen; sonst `null`. */
export function matchKnownTravelAxis(
  from?: string | null,
  to?: string | null,
): KnownTravelAxisMatch | null {
  const origin = normalizePlace(from);
  const destination = normalizePlace(to);
  if (!origin || !destination) return null;
  for (const axis of knownTravelAxes) {
    if (placeMatches(origin, axis.office) && placeMatches(destination, axis.venue)) {
      return { axis, reverse: false };
    }
    if (placeMatches(origin, axis.venue) && placeMatches(destination, axis.office)) {
      return { axis, reverse: true };
    }
  }
  return null;
}

/** Verifizierte Reisezeit der Achse – ohne Geokodierung, sofort verfügbar. */
export function knownTravelEstimate(
  match: KnownTravelAxisMatch | null,
  labels: { originLabel: string; destinationLabel: string },
): TravelEstimate | null {
  if (!match) return null;
  return {
    minutes: match.axis.carMinutes,
    distanceKm: 0,
    originLabel: labels.originLabel,
    destinationLabel: labels.destinationLabel,
    verified: true,
    axis: match.axis.id,
    transitMinutes: match.axis.transit?.minutes,
    transitLine: match.axis.transit?.line,
  };
}

/** Nachvollziehbare Quellenangabe für den Vorschlag. */
export function travelEstimateSource(estimate: TravelEstimate): string {
  if (estimate.verified) {
    return `Hinterlegte, verifizierte Büro-Achse ${estimate.originLabel} → ${estimate.destinationLabel}: `
      + `${estimate.minutes} Min. PKW`
      + (estimate.transitMinutes && estimate.transitLine ? ` / ${estimate.transitMinutes} Min. ${estimate.transitLine}` : "")
      + " – ohne Geokodierung.";
  }
  return `Schätzung aus Luftlinie ${estimate.originLabel} → ${estimate.destinationLabel}: `
    + `ca. ${estimate.distanceKm.toFixed(1)} km, ${estimate.minutes} Min. inkl. Puffer – keine Route.`;
}
