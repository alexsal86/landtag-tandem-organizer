import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useTenant } from "@/hooks/useTenant";
import { getErrorMessage } from "@/utils/errorHandler";
import { sortApprovalEventsNewestFirst } from "@/features/redaktion/approvalEvents";

export interface ApprovalEvent {
  id: string;
  action: string;
  from_state: string | null;
  to_state: string | null;
  actor_name: string | null;
  created_at: string;
}

/**
 * Liest das append-only-Protokoll eines Beitrags. Geschrieben wird es
 * ausschließlich vom Datenbank-Trigger; hier gibt es bewusst keine Schreibwege.
 */
export function useApprovalEvents(contentItemId: string | null) {
  const { currentTenant } = useTenant();
  const [events, setEvents] = useState<ApprovalEvent[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!contentItemId || !currentTenant?.id) {
      setEvents([]);
      setError(null);
      return;
    }

    try {
      setLoading(true);
      setError(null);
      const { data, error: loadError } = await supabase
        .from("social_content_approval_events")
        .select("id, action, from_state, to_state, actor_name, created_at")
        .eq("content_item_id", contentItemId)
        .eq("tenant_id", currentTenant.id)
        .order("created_at", { ascending: false });
      if (loadError) throw loadError;

      setEvents(sortApprovalEventsNewestFirst((data ?? []) as ApprovalEvent[]));
    } catch (loadError) {
      const message = getErrorMessage(loadError);
      console.error("Error loading social approval events:", message, loadError);
      setEvents([]);
      setError(message);
    } finally {
      setLoading(false);
    }
  }, [contentItemId, currentTenant?.id]);

  useEffect(() => {
    void load();
  }, [load]);

  return useMemo(() => ({ events, loading, error, reload: load }), [events, loading, error, load]);
}
