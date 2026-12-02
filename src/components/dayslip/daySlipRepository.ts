import { supabase } from "@/integrations/supabase/client";
import { DAY_SLIP_ARCHIVE_PAGE_SIZE, daySlipWindowStart } from "./daySlipWindow";

/**
 * Die einzigen Lesezugriffe auf `day_slips`. Sie laden bewusst nicht mehr den ganzen
 * Bestand: das Arbeitsfenster beim Öffnen, abgeschlossene Tage seitenweise im Archiv und
 * einen einzelnen Tag, wenn jemand direkt zu einem Datum springt.
 */

export type LoadedDaySlipRow = { dayKey: string; data: unknown; revision: number };

type Row = { day_key: string; data: unknown; revision?: number | string | null };

const toRows = (rows: Row[] | null): LoadedDaySlipRow[] => (rows ?? [])
  .filter(row => typeof row.day_key === "string")
  .map(row => ({ dayKey: row.day_key, data: row.data, revision: Number(row.revision ?? 0) }));

/** Arbeitsfenster: heute und die Vortage, aus denen offene Punkte übernommen werden. */
export async function fetchDaySlipWindow(userId: string, tenantId: string, todayKey: string): Promise<LoadedDaySlipRow[]> {
  const { data, error } = await supabase.from("day_slips")
    .select("day_key, data, revision")
    .eq("user_id", userId)
    .eq("tenant_id", tenantId)
    .gte("day_key", daySlipWindowStart(todayKey));
  if (error) throw error;
  return toRows(data as Row[] | null);
}

/**
 * Offene Vortage außerhalb des Arbeitsfensters: nicht abgeschlossen, neueste zuerst,
 * begrenzt. Sie sind die einzige Ausnahme vom Fenster, damit offene Punkte nicht mit
 * dem Alter verschwinden; abgeschlossene Tage deckt das Archiv ab.
 */
export const DAY_SLIP_UNFINISHED_LIMIT = 120;

export async function fetchUnfinishedDaySlips(
  userId: string,
  tenantId: string,
  beforeDayKey: string,
  limit = DAY_SLIP_UNFINISHED_LIMIT,
): Promise<LoadedDaySlipRow[]> {
  const { data, error } = await supabase.from("day_slips")
    .select("day_key, data, revision")
    .eq("user_id", userId)
    .eq("tenant_id", tenantId)
    .is("data->>completedAt", null)
    .lt("day_key", beforeDayKey)
    .order("day_key", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return toRows(data as Row[] | null);
}

/**
 * Eine Archivseite: nur abgeschlossene Tage, neueste zuerst, ausschließlich älter als der
 * Anker. Die Datenbank filtert und begrenzt; der Client hält nie den ganzen Bestand.
 */
export async function fetchDaySlipArchivePage(
  userId: string,
  tenantId: string,
  beforeDayKey: string,
  limit = DAY_SLIP_ARCHIVE_PAGE_SIZE,
): Promise<LoadedDaySlipRow[]> {
  const { data, error } = await supabase.from("day_slips")
    .select("day_key, data, revision")
    .eq("user_id", userId)
    .eq("tenant_id", tenantId)
    .not("data->>completedAt", "is", null)
    .lt("day_key", beforeDayKey)
    .order("day_key", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return toRows(data as Row[] | null);
}

/** Direktsprung zu einem Datum, ohne dafür Seiten davor zu laden. */
export async function fetchDaySlipDay(userId: string, tenantId: string, dayKey: string): Promise<LoadedDaySlipRow | null> {
  const { data, error } = await supabase.from("day_slips")
    .select("day_key, data, revision")
    .eq("user_id", userId)
    .eq("tenant_id", tenantId)
    .eq("day_key", dayKey)
    .maybeSingle();
  if (error) throw error;
  const rows = toRows(data ? [data as Row] : null);
  return rows[0] ?? null;
}
