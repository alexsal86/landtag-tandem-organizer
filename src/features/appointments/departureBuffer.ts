// Persönlicher Abfahrtspuffer: eine Nutzereinstellung, kein Termin-Datensatz.
// Dashboard-Karte, Editor-Vorschau und Einstellungsseite lesen denselben Wert.
import { useUserPreference } from "@/hooks/useUserPreference";
import { departureBufferMinutes, normalizeDepartureBuffer } from "./dashboardFocus";

export const departureBufferPreferenceKey = "appointment_departure_buffer_minutes";
export const departureBufferOptions = [0, 5, 10, 15, 20, 30] as const;

/** Liefert den Puffer und einen Setter; ungültige Werte fallen auf 5 Minuten zurück. */
export function useDepartureBufferPreference() {
  const [stored, setStored] = useUserPreference<number>(departureBufferPreferenceKey, departureBufferMinutes);
  return [
    normalizeDepartureBuffer(stored),
    (next: number) => setStored(normalizeDepartureBuffer(next)),
  ] as const;
}

export function useDepartureBuffer() {
  return useDepartureBufferPreference()[0];
}
