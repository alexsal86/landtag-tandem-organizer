import { useCallback, useEffect, useId } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useTenant } from "@/hooks/useTenant";
import type { Database } from "@/integrations/supabase/types";
import { useDecisionChildRealtime } from "./useDecisionChildRealtime";
import { decisionQueryKey, type DecisionRequestContext } from "./api";

/** Bestehender Abgeordneten-Pfad: Entscheidungen ohne Antwort, mit `_decision_ids`. */
export type DeputyDashboardDecision = Database["public"]["Functions"]["get_deputy_dashboard_decisions"]["Returns"][number];
/** Eintrag der Mitarbeiter-Kachel aus der eigenen Queue-Funktion. */
export type DeputyDashboardEntry = Database["public"]["Functions"]["get_deputy_dashboard_queue"]["Returns"][number];

/**
 * Entscheidungen für das Abgeordneten-Dashboard. `decisionIds` grenzt gezielt ein;
 * die Rückgabe bleibt die unveränderte Entscheidungsliste.
 */
export function useDeputyDashboardDecisions(
  decisionIds?: string[],
  context?: DecisionRequestContext,
) {
  const { user } = useAuth();
  const { currentTenant } = useTenant();
  const tenantId = context?.tenantId?.trim() || currentTenant?.id;
  const qc = useQueryClient();
  const subscriptionId = useId();
  const enabled = !!user?.id && !!tenantId && (!decisionIds || decisionIds.length > 0);
  const query = useQuery<DeputyDashboardDecision[]>({
    queryKey: tenantId
      ? decisionQueryKey(context, tenantId, "deputy-dashboard-decisions", user?.id, decisionIds ?? null)
      : ["deputy-dashboard-decisions", tenantId, user?.id, decisionIds ?? null],
    enabled,
    // Kein Polling: der Realtime-Channel unten invalidiert bei jeder Änderung an Nudges,
    // Antworten und Entscheidungen dieses Mandanten.
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_deputy_dashboard_decisions", {
        _tenant_id: tenantId!, _decision_ids: decisionIds,
      });
      if (error) throw error;
      return data ?? [];
    },
  });
  useEffect(() => {
    if (!enabled || !tenantId) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        void qc.invalidateQueries({ queryKey: ["deputy-dashboard-decisions", tenantId] });
      }, 200);
    };
    const channel = supabase.channel(`deputy-dashboard-nudges-${tenantId}-${subscriptionId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "dashboard_decision_nudges", filter: `tenant_id=eq.${tenantId}` }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "task_decisions", filter: `tenant_id=eq.${tenantId}` }, refresh)
      .subscribe();
    return () => {
      if (timer) clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [enabled, tenantId, subscriptionId, qc]);

  // Kindtabellen ohne tenant_id: nur mit den ausdrücklich gewählten
  // Entscheidungs-IDs abonnieren. Ohne IDs bleibt es beim Kanal oben.
  const refreshDecisions = useCallback(() => {
    void qc.invalidateQueries({ queryKey: ["deputy-dashboard-decisions", tenantId] });
  }, [qc, tenantId]);
  useDecisionChildRealtime({
    tenantId,
    decisionIds: decisionIds ?? [],
    enabled,
    onChange: refreshDecisions,
  });
  return query;
}

/**
 * Warteschlange der Kachel „Beim Abgeordneten“: Entscheidungen, Aufgaben der Stafette
 * und die übrigen Handlungen, die tatsächlich beim Abgeordneten liegen.
 */
export function useDeputyDashboardQueue() {
  const { user } = useAuth();
  const { currentTenant } = useTenant();
  const tenantId = currentTenant?.id;
  const qc = useQueryClient();
  const subscriptionId = useId();
  const enabled = !!user?.id && !!tenantId;
  const queryKey = ["deputy-dashboard-queue", tenantId, user?.id] as const;
  const query = useQuery<DeputyDashboardEntry[]>({
    queryKey,
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_deputy_dashboard_queue", { _tenant_id: tenantId! });
      if (error) throw error;
      return data ?? [];
    },
  });
  useEffect(() => {
    if (!enabled || !tenantId) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        void qc.invalidateQueries({ queryKey: ["deputy-dashboard-queue", tenantId] });
      }, 200);
    };
    const filter = `tenant_id=eq.${tenantId}`;
    const channel = supabase.channel(`deputy-dashboard-queue-${tenantId}-${subscriptionId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "dashboard_decision_nudges", filter }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "task_decisions", filter }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "tasks", filter }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "appointment_requests", filter }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "deputy_dashboard_item_nudges", filter }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "case_items", filter }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "employee_meeting_requests", filter }, refresh)
      .subscribe();
    return () => {
      if (timer) clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [enabled, tenantId, subscriptionId, qc]);
  return query;
}
