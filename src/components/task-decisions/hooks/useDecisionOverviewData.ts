import { useCallback, useEffect, useRef, useState } from "react";
import { loadDecisionOverview } from "@/features/decisions/api";
import type { DecisionRequest } from "@/features/decisions/model";
import { supabase } from "@/integrations/supabase/client";
import { useTenant } from "@/hooks/useTenant";

const ARCHIVED_PAGE_SIZE = 30;
const REALTIME_REFRESH_DEBOUNCE_MS = 300;

/**
 * Zustand über der zentralen Datenquelle `loadDecisionOverview`.
 * Abfragen, Limits und Profil-/Teilnehmerzuordnung liegen in
 * src/features/decisions/api.ts.
 *
 * - Offene Entscheidungen sind auf 200 begrenzt, das Archiv lädt seitenweise
 *   (30 pro Seite) über `loadMoreArchived`.
 * - Ein mandantenspezifischer Realtime-Kanal aktualisiert die Liste gedebounced,
 *   statt bei jeder Änderung eine neue Abfrage auszulösen.
 */
export const useDecisionOverviewData = () => {
  const { currentTenant } = useTenant();
  const tenantId = currentTenant?.id;
  const [decisions, setDecisions] = useState<DecisionRequest[]>([]);
  const [archivedLimit, setArchivedLimit] = useState(ARCHIVED_PAGE_SIZE);
  const [lastUserId, setLastUserId] = useState<string | null>(null);
  const loadRef = useRef<(userId: string) => Promise<void>>(async () => {});

  const loadDecisionRequests = useCallback(async (currentUserId: string) => {
    setLastUserId(currentUserId);
    setDecisions(await loadDecisionOverview(currentUserId, { tenantId, archivedLimit }));
  }, [tenantId, archivedLimit]);

  loadRef.current = loadDecisionRequests;

  const loadMoreArchived = useCallback(() => {
    setArchivedLimit((limit) => limit + ARCHIVED_PAGE_SIZE);
  }, []);

  useEffect(() => {
    if (!tenantId || !lastUserId || archivedLimit === ARCHIVED_PAGE_SIZE) return;
    void loadRef.current(lastUserId);
  }, [archivedLimit, tenantId, lastUserId]);

  useEffect(() => {
    if (!tenantId) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        if (lastUserId) void loadRef.current(lastUserId);
      }, REALTIME_REFRESH_DEBOUNCE_MS);
    };
    const channel = supabase
      .channel(`decision-overview-${tenantId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "task_decisions", filter: `tenant_id=eq.${tenantId}` },
        refresh,
      )
      .subscribe();

    return () => {
      if (timer) clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [tenantId, lastUserId]);

  const archivedCount = decisions.filter((decision) => decision.status === "archived").length;

  return {
    decisions,
    setDecisions,
    loadDecisionRequests,
    loadMoreArchived,
    archivedLimit,
    hasMoreArchived: archivedCount >= archivedLimit,
  };
};
