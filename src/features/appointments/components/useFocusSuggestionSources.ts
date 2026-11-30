import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useTenant } from "@/hooks/useTenant";
import type { FocusSuggestionPreparation } from "@/features/appointments/focusSuggestions";

export interface FocusSuggestionContact {
  id: string;
  name: string | null;
}

/**
 * Quellen für die Vorschläge im Editor „Für den Abgeordneten“: verknüpfte
 * Kontakte des Termins und der neueste nicht archivierte Briefing-Datensatz.
 * Rein lesend und tenant-gescoped; es entstehen keine Datensätze.
 */
export function useFocusSuggestionSources(appointmentId: string | null | undefined) {
  const { currentTenant } = useTenant();
  const tenant = currentTenant?.id;
  const enabled = !!tenant && !!appointmentId && !appointmentId.startsWith("external-");
  const query = useQuery({
    queryKey: ["appointment-focus-suggestions", tenant, appointmentId],
    enabled,
    staleTime: 30_000,
    queryFn: async (): Promise<{ contacts: FocusSuggestionContact[]; preparation: FocusSuggestionPreparation | null }> => {
      const [links, preparation] = await Promise.all([
        supabase.from("appointment_contacts").select("contact_id, contacts!inner(id,name,tenant_id)")
          .eq("appointment_id", appointmentId!).eq("contacts.tenant_id", tenant!).order("contact_id"),
        supabase.from("appointment_preparations").select("preparation_data")
          .eq("tenant_id", tenant!).eq("appointment_id", appointmentId!).eq("is_archived", false)
          .order("updated_at", { ascending: false }).limit(1).maybeSingle(),
      ]);
      if (links.error) throw links.error;
      const contacts = new Map<string, string | null>();
      for (const row of links.data ?? []) {
        const joined = Array.isArray(row.contacts) ? row.contacts[0] : row.contacts;
        const contact = joined as { id?: string; name?: string | null } | null | undefined;
        const id = contact?.id ?? row.contact_id;
        if (id && !contacts.has(id)) contacts.set(id, contact?.name ?? null);
      }
      return {
        contacts: [...contacts].map(([id, name]) => ({ id, name })),
        preparation: (preparation.data?.preparation_data ?? null) as FocusSuggestionPreparation | null,
      };
    },
  });
  return {
    contacts: query.data?.contacts ?? [],
    preparation: query.data?.preparation ?? null,
    loaded: query.isSuccess,
  };
}
