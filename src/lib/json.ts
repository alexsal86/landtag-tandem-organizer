import type { Json } from '@/integrations/supabase/types';

/**
 * Grenze zu jsonb-Spalten: Fachliche Payload-Typen (etwa Interfaces mit `extends`)
 * sind strukturell JSON, erfüllen TypeScripts `Json`-Union aber nicht, weil
 * Interfaces keine implizite Index-Signatur erhalten. Der Cast bleibt auf diese
 * eine Stelle begrenzt, statt an jeder Schreibstelle ein `as unknown as Json` zu setzen.
 *
 * Geschrieben wird eine konkrete Nutzlast, nie `null`: Die generierten Typen führen
 * nicht-nullbare jsonb-Spalten als `NonNullable<Json>`, und `null` selbst lehnt die
 * Datenbank dort ab. Der Rückgabewert ist deshalb `NonNullable<Json>`; das passt
 * zugleich auf nullable jsonb-Spalten, die `Json` erwarten.
 */
export function asJson(value: unknown): NonNullable<Json> {
  return value as NonNullable<Json>;
}
