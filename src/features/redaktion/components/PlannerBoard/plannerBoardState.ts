export type PlannerLoadState = "loading" | "error" | "empty" | "ready";

/**
 * Ein Ladefehler darf nicht als leeres Board erscheinen: Solange ein Fehler
 * anliegt, gewinnt er gegen Leer- und Ladezustand. Erst wenn kein Fehler mehr
 * anliegt, unterscheidet das Board zwischen leerer Planung und geladenen Daten.
 */
export function derivePlannerLoadState({
  loading,
  error,
  itemCount,
}: {
  loading: boolean;
  error: string | null | undefined;
  itemCount: number;
}): PlannerLoadState {
  if (error) return "error";
  if (loading) return "loading";
  return itemCount === 0 ? "empty" : "ready";
}
