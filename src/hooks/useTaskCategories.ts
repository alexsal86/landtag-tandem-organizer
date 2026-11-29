import { useQuery } from "@tanstack/react-query";
import { useTenant } from "@/hooks/useTenant";
import { supabase } from "@/integrations/supabase/client";
import { STALE_TIME } from "@/lib/query-cache";

export interface TaskCategoryOption {
  name: string;
  label: string;
  /** Mandantenfarbe aus task_categories; die Chips der Einzeiler-Erfassung nutzen sie. */
  color?: string | null;
}

export const DEFAULT_TASK_CATEGORIES: TaskCategoryOption[] = [
  { name: "legislation", label: "Gesetzgebung", color: "#3b82f6" },
  { name: "committee", label: "Ausschuss", color: "#8b5cf6" },
  { name: "constituency", label: "Wahlkreis", color: "#22c55e" },
  { name: "personal", label: "Persönlich", color: "#6b7280" },
];

export function useTaskCategories() {
  const { currentTenant } = useTenant();

  const query = useQuery({
    queryKey: ["task-categories", currentTenant?.id],
    enabled: Boolean(currentTenant?.id),
    staleTime: STALE_TIME.LOOKUP,
    gcTime: STALE_TIME.LOOKUP * 2,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("task_categories")
        .select("name, label, color")
        .eq("tenant_id", currentTenant!.id)
        .eq("is_active", true)
        .order("order_index");

      if (error) throw error;
      return (data ?? []) as TaskCategoryOption[];
    },
  });

  return {
    data: query.data && query.data.length > 0 ? query.data : DEFAULT_TASK_CATEGORIES,
    isLoading: query.isLoading,
    error: query.error,
  };
}
