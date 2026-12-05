import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useTenant } from "@/hooks/useTenant";
import { debugConsole } from "@/utils/debugConsole";
import type { DecisionContextSummary } from "./api";

type FraktionCapabilities = {
  read?: boolean;
  manage?: boolean;
  vote?: boolean;
  cosign?: boolean;
  approve?: boolean;
  finalize?: boolean;
};

const FACTION_CONTEXT_STALE_MS = 30_000;

/**
 * Persönliche Entscheidungskontexte parallel zum aktiven Büro.
 *
 * Die organisatorische Bürozuordnung bleibt der globale `currentTenant` und
 * wird nie umgeschaltet. Fraktionskontexte entstehen ausschließlich aus einer
 * aktiven persönlichen Mitgliedschaft und der serverseitigen Freigabe. Ohne
 * Freigabe (`read=false`) wird der Kontext gar nicht geladen; damit bleiben
 * Fraktionsdaten online-only und die bestehende Default-Deny-Sperre erhalten.
 */
export function usePersonalDecisionContexts() {
  const { user } = useAuth();
  const { currentTenant, memberships, loading: tenantLoading } = useTenant();
  const queryClient = useQueryClient();
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator === "undefined" ? true : navigator.onLine,
  );

  useEffect(() => {
    const update = () => setIsOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  const factionMemberships = useMemo(
    () => memberships.filter((membership) =>
      membership.is_active
      && membership.tenant?.tenant_type === "fraktion"
      && membership.tenant?.is_active !== false),
    [memberships],
  );
  const factionIds = useMemo(
    () => factionMemberships.map((membership) => membership.tenant_id).sort(),
    [factionMemberships],
  );

  const officeContext = useMemo<DecisionContextSummary | null>(() => {
    if (!currentTenant?.id || currentTenant.tenant_type === "fraktion") return null;
    return {
      tenantId: currentTenant.id,
      tenantName: currentTenant.name,
      tenantType: "buero",
      canVote: true,
      canCosign: false,
      canManage: true,
    };
  }, [currentTenant]);

  const factionQuery = useQuery({
    queryKey: ["personal-decision-contexts", user?.id, currentTenant?.id, factionIds],
    enabled: !!user?.id && isOnline && factionIds.length > 0,
    staleTime: FACTION_CONTEXT_STALE_MS,
    // Ein entzogener Aktionspfad oder eine beendete Freigabe wird auch ohne
    // Mitgliedschaftsänderung spätestens nach dieser Frist unsichtbar.
    refetchInterval: isOnline ? FACTION_CONTEXT_STALE_MS : false,
    refetchOnWindowFocus: true,
    queryFn: async (): Promise<DecisionContextSummary[]> => {
      const results = await Promise.all(factionMemberships.map(async (membership): Promise<DecisionContextSummary | null> => {
        const tenant = membership.tenant;
        if (!tenant?.id) return null;
        try {
          const { data, error } = await supabase
            .rpc("fraktion_decision_capabilities", { p_tenant_id: tenant.id })
            .setHeader("x-tenant-id", tenant.id);
          if (error) {
            debugConsole.warn("Fraktionskontext nicht verfügbar:", tenant.name, error.message);
            return null;
          }
          const capabilities = (data ?? {}) as FraktionCapabilities;
          if (capabilities.read !== true) return null;
          return {
            tenantId: tenant.id,
            tenantName: tenant.name,
            tenantType: "fraktion" as const,
            canVote: capabilities.vote === true,
            canCosign: capabilities.cosign === true,
            canManage: capabilities.manage === true,
          };
        } catch (error) {
          debugConsole.warn("Fraktionskontext konnte nicht geprüft werden:", tenant.name, error);
          return null;
        }
      }));

      return results.filter((context): context is DecisionContextSummary => context !== null);
    },
  });

  // Mitgliedschaftsentzug und Rollenwechsel müssen ohne globalen Mandanten-
  // wechsel wirken. Der Kanal ist auf die eigene Mitgliedschaftszeile gefiltert.
  useEffect(() => {
    if (!user?.id || !isOnline) return;
    const channel = supabase
      .channel(`personal-decision-contexts-${user.id}-${crypto.randomUUID()}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "user_tenant_memberships", filter: `user_id=eq.${user.id}` },
        () => {
          void queryClient.invalidateQueries({ queryKey: ["personal-decision-contexts", user.id] });
          void queryClient.invalidateQueries({ queryKey: ["my-work-decisions"] });
          void queryClient.invalidateQueries({ queryKey: ["today-priority-decisions"] });
          void queryClient.invalidateQueries({ queryKey: ["decision-overview"] });
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [isOnline, queryClient, user?.id]);

  const contexts = useMemo(() => {
    const seen = new Set<string>();
    return [
      ...(officeContext ? [officeContext] : []),
      ...(isOnline ? factionQuery.data ?? [] : []),
    ].filter((context) => {
      if (seen.has(context.tenantId)) return false;
      seen.add(context.tenantId);
      return true;
    });
  }, [factionQuery.data, isOnline, officeContext]);

  return {
    contexts,
    officeContext,
    factionContexts: contexts.filter((context) => context.tenantType === "fraktion"),
    isLoading: tenantLoading || factionQuery.isLoading,
    isOnline,
    error: factionQuery.error instanceof Error ? factionQuery.error.message : null,
    refetch: factionQuery.refetch,
  };
}
