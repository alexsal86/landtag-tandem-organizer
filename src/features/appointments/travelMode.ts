// Verkehrsmittel eines Termins. Die Spalte `appointments.travel_mode` ist frei
// als text mit CHECK ('car','train') angelegt; alles Unbekannte fällt lesend auf
// „Auto“ zurück, statt still zu verschwinden.
export const travelModes = ["car", "train"] as const;
export type TravelMode = typeof travelModes[number];

export const defaultTravelMode: TravelMode = "car";

export const travelModeLabels: Record<TravelMode, string> = {
  car: "Auto",
  train: "Bahn",
};

export const travelModeIcons: Record<TravelMode, string> = {
  car: "🚗",
  train: "🚆",
};

export function normalizeTravelMode(value: unknown): TravelMode {
  return value === "train" ? "train" : defaultTravelMode;
}
