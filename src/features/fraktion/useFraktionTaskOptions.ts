import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type FraktionTaskOption = { id: string; title: string };

/**
 * Aufgaben des Fraktionsmandanten als Auswahl für Verknüpfungen. Reiner Lesepfad
 * mit ausdrücklichem Mandantenfilter; die Aufgabenlogik bleibt in der Stafette.
 */
export function useFraktionTaskOptions(tenantId: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ["fraktion-task-options", tenantId],
    enabled: Boolean(tenantId && enabled),
    queryFn: async (): Promise<FraktionTaskOption[]> => {
      const { data, error } = await supabase
        .from("tasks").select("id, title")
        .eq("tenant_id", tenantId!)
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return (data ?? []) as FraktionTaskOption[];
    },
  });
}
