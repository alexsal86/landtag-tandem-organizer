import type { AdminActUsage } from "../types";

/**
 * Gemeinsame Ein-/Mehrzahl-Formatierung der Verwaltungszähler, damit Archiv-
 * und Purge-Dialog dieselbe Schreibweise nutzen.
 */
export const countLabel = (
  count: number,
  singular: string,
  plural: string,
): string => `${count} ${count === 1 ? singular : plural}`;

/** Sicht auf den Zählerabruf; der Abruf selbst bleibt im Detailbereich. */
export interface ActUsageView {
  isLoading: boolean;
  isError: boolean;
  data: AdminActUsage | undefined;
  refetch: () => unknown;
}
