import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useTenant } from "@/hooks/useTenant";
import {
  focusTemplateStoredValues, type FocusTemplateRow, type FocusTemplateValues,
} from "@/features/appointments/focusTemplates";

/**
 * Liest die aktiven Terminvorlagen des Mandanten, legt neue an und aktualisiert
 * bestehende. Schreiben erlaubt die Datenbank nur Mandanten-Admins; die
 * Oberfläche zeigt die Aktionen entsprechend nur ihnen. Es entstehen keine
 * Termin-Datensätze.
 */
export function useFocusTemplates() {
  const { currentTenant } = useTenant();
  const { user } = useAuth();
  const tenant = currentTenant?.id;
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["appointment-focus-templates", tenant],
    enabled: !!tenant,
    staleTime: 60_000,
    queryFn: async (): Promise<FocusTemplateRow[]> => {
      const { data, error } = await supabase.from("appointment_focus_templates")
        .select("id,name,dashboard_contribution,dashboard_contribution_minutes,dashboard_dress_code,dashboard_focus,departure_buffer_minutes")
        .eq("tenant_id", tenant!).eq("is_active", true).order("name");
      if (error) throw error;
      return data ?? [];
    },
  });

  const save = async (name: string, values: FocusTemplateValues) => {
    if (!tenant || !user) throw new Error("Nicht angemeldet.");
    const { error } = await supabase.from("appointment_focus_templates").insert({
      tenant_id: tenant,
      created_by: user.id,
      name: name.trim(),
      ...values,
    });
    if (error) throw error;
    await queryClient.invalidateQueries({ queryKey: ["appointment-focus-templates", tenant] });
  };

  const update = async (id: string, name: string, values: FocusTemplateValues) => {
    if (!tenant) throw new Error("Kein Mandant ausgewählt.");
    const { error } = await supabase.from("appointment_focus_templates").update({
      name: name.trim(),
      ...focusTemplateStoredValues(values),
    }).eq("tenant_id", tenant).eq("id", id);
    if (error) throw error;
    await queryClient.invalidateQueries({ queryKey: ["appointment-focus-templates", tenant] });
  };

  return { templates: query.data ?? [], loading: query.isPending, save, update };
}
