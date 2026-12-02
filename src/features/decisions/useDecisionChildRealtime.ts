import { useEffect, useId } from "react";
import { supabase } from "@/integrations/supabase/client";

/**
 * Kindtabellen der Entscheidungen ohne eigene tenant_id.
 * Sie dürfen nur mit bekannten Entscheidungs-IDs abonniert werden.
 */
export const DECISION_CHILD_TABLES = [
  "task_decision_responses",
  "task_decision_participants",
  "task_decision_attachments",
] as const;

/** Obergrenze für den `in.(...)`-Filter; darüber wird nicht abonniert. */
export const MAX_DECISION_CHILD_FILTER_IDS = 100;

const REFRESH_DEBOUNCE_MS = 250;

/**
 * Baut den Realtime-Filter für Kindtabellen aus den geladenen Entscheidungs-IDs.
 * Ohne IDs oder oberhalb der Obergrenze gibt es keinen Filter – dann wird die
 * Tabelle bewusst nicht abonniert, statt ungefiltert alle Zeilen zu erhalten.
 */
export function decisionChildRealtimeFilter(decisionIds: string[]): string | null {
  const ids = [...new Set(decisionIds.filter(Boolean))];
  if (ids.length === 0 || ids.length > MAX_DECISION_CHILD_FILTER_IDS) return null;
  return `decision_id=in.(${ids.join(",")})`;
}

interface UseDecisionChildRealtimeOptions {
  tenantId?: string;
  decisionIds: string[];
  enabled?: boolean;
  onChange: () => void;
}

/**
 * Aktualisiert eine Entscheidungsansicht, wenn sich Antworten, Teilnehmende oder
 * Anhänge einer bereits geladenen Entscheidung ändern.
 *
 * Ein Abonnement nur auf `task_decisions` reicht dafür nicht: Die Trigger auf
 * diesen Kindtabellen aktualisieren die Entscheidungszeile nicht zuverlässig
 * (Anhänge und Teilnehmende gar nicht), die Änderung käme sonst stillschweigend
 * nie im Client an. Der Filter enthält deshalb genau die angezeigten IDs.
 */
export function useDecisionChildRealtime({
  tenantId,
  decisionIds,
  enabled = true,
  onChange,
}: UseDecisionChildRealtimeOptions): void {
  const subscriptionId = useId();
  const filter = decisionChildRealtimeFilter(decisionIds);

  useEffect(() => {
    if (!enabled || !tenantId || !filter) return;

    let timer: ReturnType<typeof setTimeout> | undefined;
    const scheduleRefresh = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(onChange, REFRESH_DEBOUNCE_MS);
    };

    let channel = supabase.channel(`decision-children-${tenantId}-${subscriptionId}`);
    for (const table of DECISION_CHILD_TABLES) {
      channel = channel.on(
        "postgres_changes",
        { event: "*", schema: "public", table, filter },
        scheduleRefresh,
      );
    }
    channel.subscribe();

    return () => {
      if (timer) clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [enabled, filter, onChange, subscriptionId, tenantId]);
}
