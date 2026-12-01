import { useCallback, useEffect, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { useTenant } from "@/hooks/useTenant";
import { supabase } from "@/integrations/supabase/client";
import { debugConsole } from "@/utils/debugConsole";
import { feedbackDraftRef, listLocalFeedbackDrafts } from "./feedbackDraftStore";

/**
 * Geräteübergreifende, private Rückmeldungsentwürfe der angemeldeten Person.
 * Die Datenbank ist die gemeinsame Quelle; lokale Entwürfe werden beim ersten
 * Laden einmalig übernommen. Fehler beim Sync lassen den lokalen Text stehen.
 */
export function useOfficeFeedbackDrafts(enabled = true) {
  const { user } = useAuth();
  const { currentTenant } = useTenant();
  const tenant = currentTenant?.id;
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ["office-feedback-drafts", tenant, user?.id],
    enabled: enabled && !!tenant && !!user?.id,
    staleTime: 60_000,
    queryFn: async (): Promise<Record<string, string>> => {
      const { data, error } = await supabase.from("appointment_feedback_drafts")
        .select("event_key,content")
        .eq("tenant_id", tenant!).eq("user_id", user!.id);
      if (error) throw error;
      return Object.fromEntries((data ?? []).map(row => [row.event_key, row.content]));
    },
  });

  const save = useCallback(async (eventKey: string, value: string) => {
    if (!tenant || !user?.id) throw new Error("Nicht angemeldet.");
    const ref = feedbackDraftRef(eventKey);
    if (!ref) throw new Error("Unbekannter Terminbezug.");
    if (!value.trim()) {
      const { error } = await supabase.from("appointment_feedback_drafts")
        .delete().eq("tenant_id", tenant).eq("user_id", user.id).eq("event_key", eventKey);
      if (error) throw error;
    } else {
      const { error } = await supabase.from("appointment_feedback_drafts").upsert({
        tenant_id: tenant,
        user_id: user.id,
        event_key: eventKey,
        appointment_id: ref.appointmentId,
        external_event_id: ref.externalEventId,
        content: value,
      }, { onConflict: "tenant_id,user_id,event_key" });
      if (error) throw error;
    }
    queryClient.setQueryData<Record<string, string>>(["office-feedback-drafts", tenant, user?.id], previous => {
      const next = { ...(previous ?? {}) };
      if (value.trim()) next[eventKey] = value;
      else delete next[eventKey];
      return next;
    });
  }, [tenant, user?.id, queryClient]);

  // Einmal pro Konto lokale Entwürfe in die Datenbank heben.
  const migrated = useRef<string | null>(null);
  useEffect(() => {
    if (!enabled || !query.isSuccess || !tenant || !user?.id) return;
    const scope = `${tenant}:${user.id}`;
    if (migrated.current === scope) return;
    migrated.current = scope;
    const local = listLocalFeedbackDrafts(tenant, user.id);
    for (const [eventKey, value] of Object.entries(local)) {
      if (query.data?.[eventKey]) continue;
      void save(eventKey, value).catch(error => {
        debugConsole.error("Entwurf konnte nicht synchronisiert werden:", error);
      });
    }
  }, [enabled, query.isSuccess, query.data, tenant, user?.id, save]);

  return {
    drafts: query.data ?? {},
    loading: query.isPending,
    save,
    error: query.isError,
  };
}
