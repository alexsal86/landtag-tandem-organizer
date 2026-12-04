import { supabase } from "@/integrations/supabase/client";
import type { MinistryMappings } from "./ministryAdminModel";

export const ministryMappingsKey = (tenantId: string) => ["parlis-ministry-mappings", tenantId];

export async function readMinistryMappings(tenantId: string, signal: AbortSignal): Promise<MinistryMappings> {
  const [sources, assignments, links, suggestions, periods] = await Promise.all([
    supabase.rpc("get_parlis_ministry_sources").abortSignal(signal),
    supabase.from("parlis_ministry_assignments").select("legislature,ressort,line_id")
      .eq("tenant_id", tenantId).abortSignal(signal),
    supabase.from("parlis_ministry_topics").select("line_id,topic_id")
      .eq("tenant_id", tenantId).abortSignal(signal),
    supabase.from("parlis_ministry_suggestions").select("legislature,ressort,line_id").abortSignal(signal),
    supabase.from("election_history_periods").select("number,starts_on,ends_on,is_current")
      .order("number", { ascending: false }).abortSignal(signal),
  ]);
  for (const response of [sources, assignments, links, suggestions]) {
    if (response.error) throw response.error;
  }
  return {
    sources: sources.data ?? [],
    assignments: assignments.data ?? [],
    links: links.data ?? [],
    suggestions: suggestions.data ?? [],
    periods: periods.error ? [] : periods.data ?? [],
  };
}
