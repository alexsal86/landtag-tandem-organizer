import { useEffect } from "react";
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

interface ListenerEntry {
  onChange: () => void;
  timer: ReturnType<typeof setTimeout> | null;
}

interface SubscriptionEntry {
  references: number;
  channel: ReturnType<typeof supabase.channel>;
  listeners: Set<ListenerEntry>;
}

/**
 * Ein Kanal pro Mandant und Filter, den sich alle Ansichten teilen. Ansichten mit
 * denselben geladenen Entscheidungs-IDs (etwa Übersicht und Mein Arbeitsbereich)
 * hören so auf einen einzigen Kanal; erst der letzte Abnehmer entfernt ihn.
 */
const subscriptions = new Map<string, SubscriptionEntry>();

function scheduleListenerRefresh(listener: ListenerEntry) {
  if (listener.timer) clearTimeout(listener.timer);
  listener.timer = setTimeout(() => {
    listener.timer = null;
    listener.onChange();
  }, REFRESH_DEBOUNCE_MS);
}

function notifyListeners(entry: SubscriptionEntry) {
  for (const listener of entry.listeners) scheduleListenerRefresh(listener);
}

function acquireSubscription(tenantId: string, filter: string, listener: ListenerEntry): string {
  const key = `${tenantId}|${filter}`;
  const existing = subscriptions.get(key);
  if (existing) {
    existing.references += 1;
    existing.listeners.add(listener);
    return key;
  }

  const entry: SubscriptionEntry = {
    references: 1,
    channel: supabase.channel(`decision-children-${tenantId}-${crypto.randomUUID()}`),
    listeners: new Set([listener]),
  };
  for (const table of DECISION_CHILD_TABLES) {
    entry.channel = entry.channel.on(
      "postgres_changes",
      { event: "*", schema: "public", table, filter },
      () => notifyListeners(entry),
    );
  }
  entry.channel.subscribe();
  subscriptions.set(key, entry);
  return key;
}

function releaseSubscription(key: string, listener: ListenerEntry) {
  const entry = subscriptions.get(key);
  if (!entry) return;
  entry.listeners.delete(listener);
  entry.references -= 1;
  if (entry.references > 0) return;
  subscriptions.delete(key);
  void supabase.removeChannel(entry.channel);
}

interface UseDecisionChildRealtimeOptions {
  tenantId?: string;
  /** Mehrere persönliche Kontexte parallel; jeder erhält einen eigenen Kanal. */
  tenantIds?: string[];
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
 *
 * Der Kanal wird mandanten- und filterweise mit Referenzzählung geteilt; jede
 * Ansicht entprellt ihre eigene Aktualisierung weiterhin für sich.
 */
export function useDecisionChildRealtime({
  tenantId,
  tenantIds,
  decisionIds,
  enabled = true,
  onChange,
}: UseDecisionChildRealtimeOptions): void {
  const filter = decisionChildRealtimeFilter(decisionIds);
  const scopedTenantIds = [...new Set([
    ...(tenantIds ?? []),
    ...(tenantId ? [tenantId] : []),
  ].filter(Boolean))].sort();
  const tenantKey = scopedTenantIds.join("|");

  useEffect(() => {
    if (!enabled || !filter || scopedTenantIds.length === 0) return;

    const listener: ListenerEntry = { onChange, timer: null };
    const keys = scopedTenantIds.map((id) => acquireSubscription(id, filter, listener));

    return () => {
      if (listener.timer) clearTimeout(listener.timer);
      // acquireSubscription zählt pro Mandant; beim Freigeben müssen alle
      // Referenzen dieses Listeners wieder abgezogen werden.
      for (const key of keys) releaseSubscription(key, listener);
    };
  // tenantKey ist die stabile, sortierte Identität der Mandantenliste.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, filter, onChange, tenantKey]);
}
