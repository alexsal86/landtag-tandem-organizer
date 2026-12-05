import { useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { queryClient } from "@/providers/queryClient";

const REALTIME_REFRESH_DEBOUNCE_MS = 250;

/**
 * Tabellen, deren Änderungen Dashboard-Caches invalidieren. Jede Subscription
 * trägt den ausdrücklich gewählten Mandanten als Filter; Tabellen ohne
 * tenant_id (Antworten, Teilnehmende, Anhänge) werden nicht mehr ungefiltert
 * abonniert. Ihre Änderungen aktualisieren über Trigger die Entscheidung selbst,
 * die über task_decisions mit tenant_id ankommt.
 */
export const DASHBOARD_QUERY_KEYS_BY_TABLE = {
  appointments: [["dashboard-rpc-data"], ["dashboard-day-summary"], ["appointment-briefing"]],
  // external_events hat keine eigene tenant_id; der zugehörige Kalender wird
  // beim Laden mandantenweit aufgelöst. Ohne expliziten Filter wird die Tabelle
  // daher nicht abonniert.
  tasks: [["dashboard-rpc-data"], ["dashboard-deadlines"]],
  quick_notes: [["dashboard-deadlines"]],
  case_items: [["dashboard-deadlines"], ["today-priority-cases"]],
  task_decisions: [["my-work-decisions"], ["today-priority-decisions"], ["dashboard-deadlines"]],
  event_planning_timeline_assignments: [["dashboard-deadlines"]],
  event_planning_checklist_items: [["dashboard-deadlines"], ["today-priority-planning-steps"]],
  event_plannings: [["dashboard-deadlines"], ["today-priority-planning-steps"]],
  press_releases: [["today-priority-publications"]],
  letters: [["today-priority-publications"]],
  // Terminänderungs-Alarme: ersetzt das 60-Sekunden-Polling im Dashboard
  // (AppointmentChangeAlerts.useAlerts) durch ereignisbasierte Invalidation.
  appointment_change_alerts: [["appointment-change-alerts"]],
} as const;

type DashboardTable = keyof typeof DASHBOARD_QUERY_KEYS_BY_TABLE;
type SubscriptionEntry = {
  references: number;
  channel: ReturnType<typeof supabase.channel>;
  timer: ReturnType<typeof setTimeout> | null;
  pending: Set<DashboardTable>;
};

const subscriptions = new Map<string, SubscriptionEntry>();

function scheduleInvalidation(entry: SubscriptionEntry, table: DashboardTable, tenantId: string) {
  entry.pending.add(table);
  if (entry.timer) return;
  entry.timer = setTimeout(() => {
    entry.timer = null;
    const keys = new Set([...entry.pending].flatMap(source => DASHBOARD_QUERY_KEYS_BY_TABLE[source].map(([key]) => key)));
    entry.pending.clear();
    for (const key of keys) {
      // Nur Caches mit genau diesem Mandanten invalidieren. Ein Wechsel des
      // Mandanten leert den QueryClient bereits vollständig.
      void queryClient.invalidateQueries({
        predicate: (query) => query.queryKey[0] === key && query.queryKey.includes(tenantId),
      });
    }
  }, REALTIME_REFRESH_DEBOUNCE_MS);
}

function acquireSubscription(key: string, tenantId: string): SubscriptionEntry {
  const existing = subscriptions.get(key);
  if (existing) {
    existing.references += 1;
    return existing;
  }

  const entry: SubscriptionEntry = {
    references: 1,
    channel: supabase.channel(`dashboard-live-${key}-${crypto.randomUUID()}`),
    timer: null,
    pending: new Set(),
  };

  const filter = `tenant_id=eq.${tenantId}`;
  for (const table of Object.keys(DASHBOARD_QUERY_KEYS_BY_TABLE) as DashboardTable[]) {
    entry.channel = entry.channel.on(
      "postgres_changes",
      { event: "*", schema: "public", table, filter },
      () => scheduleInvalidation(entry, table, tenantId),
    );
  }
  entry.channel.subscribe();
  subscriptions.set(key, entry);
  return entry;
}

/**
 * Shares one realtime channel and one invalidation scheduler per user and
 * tenant. Mehrere Mandanten werden parallel abonniert, ohne den global aktiven
 * Büromandanten zu wechseln; jede Subscription invalidiert nur ihre eigenen
 * Query-Keys.
 */
export function useDashboardRealtime(userId?: string, tenantId?: string | string[]) {
  const tenantIds = [...new Set((Array.isArray(tenantId) ? tenantId : tenantId ? [tenantId] : []).filter(Boolean))].sort();
  const tenantKey = tenantIds.join("|");

  useEffect(() => {
    if (!userId || tenantIds.length === 0) return;
    const entries = tenantIds.map((id) => ({
      key: `${userId}:${id}`,
      entry: acquireSubscription(`${userId}:${id}`, id),
    }));

    return () => {
      for (const { key, entry } of entries) {
        entry.references -= 1;
        if (entry.references > 0) continue;
        if (entry.timer) clearTimeout(entry.timer);
        subscriptions.delete(key);
        void supabase.removeChannel(entry.channel);
      }
    };
  // tenantKey ist die stabile, sortierte Identität der Mandantenliste.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, tenantKey]);
}
