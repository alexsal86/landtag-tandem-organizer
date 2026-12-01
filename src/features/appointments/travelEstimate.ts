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

/** Nachvollziehbare Quellenangabe für den Vorschlag. */
export function travelEstimateSource(estimate: TravelEstimate): string {
  return `Schätzung aus Luftlinie ${estimate.originLabel} → ${estimate.destinationLabel}: `
    + `ca. ${estimate.distanceKm.toFixed(1)} km, ${estimate.minutes} Min. inkl. Puffer – keine Route.`;
}
