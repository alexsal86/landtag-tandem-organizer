import { useCallback, useState } from "react";
import { loadDecisionOverview } from "@/features/decisions/api";
import type { DecisionRequest } from "@/features/decisions/model";

/**
 * Nur noch Zustand über der zentralen Datenquelle `loadDecisionOverview`.
 * Abfragen, Sortierung und Profil-/Teilnehmerzuordnung liegen in
 * src/features/decisions/api.ts.
 */
export const useDecisionOverviewData = () => {
  const [decisions, setDecisions] = useState<DecisionRequest[]>([]);

  const loadDecisionRequests = useCallback(async (currentUserId: string) => {
    setDecisions(await loadDecisionOverview(currentUserId));
  }, []);

  return { decisions, setDecisions, loadDecisionRequests };
};
