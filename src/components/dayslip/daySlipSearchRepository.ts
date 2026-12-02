import { supabase } from "@/integrations/supabase/client";
import { DAY_SLIP_SEARCH_PAGE_SIZE } from "./daySlipSearch";
import type { LoadedDaySlipRow } from "./daySlipRepository";

type SearchRow = { day_key?: unknown; data?: unknown; revision?: unknown };

export type DaySlipSearchPage = {
  rows: LoadedDaySlipRow[];
  /** true, wenn die Datenbank noch weitere Tage hinter dieser Seite hat. */
  hasMore: boolean;
};

/**
 * Eine Seite der Volltextsuche. Die Datenbank sucht im abgeleiteten Klartext aller
 * gespeicherten Tage des Kontos und Mandanten; der Client filtert danach die Zeilen.
 */
export async function fetchDaySlipSearchPage(params: {
  tenantId: string;
  query: string;
  from?: string;
  to?: string;
  limit?: number;
  offset?: number;
}): Promise<DaySlipSearchPage> {
  const limit = params.limit ?? DAY_SLIP_SEARCH_PAGE_SIZE;
  const { data, error } = await supabase.rpc("search_day_slips", {
    p_tenant_id: params.tenantId,
    p_query: params.query,
    p_from: params.from ?? null,
    p_to: params.to ?? null,
    p_limit: limit,
    p_offset: params.offset ?? 0,
  });
  if (error) throw error;
  const pageRows = ((data ?? []) as SearchRow[])
    .filter(row => typeof row.day_key === "string")
    .map(row => ({ dayKey: row.day_key as string, data: row.data, revision: Number(row.revision ?? 0) }));
  return { rows: pageRows, hasMore: pageRows.length === limit };
}
