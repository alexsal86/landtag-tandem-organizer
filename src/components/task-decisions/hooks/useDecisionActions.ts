import { useState } from "react";
import type { User } from "@supabase/supabase-js";
import { debugConsole } from "@/utils/debugConsole";
import {
  archiveDecision as archiveDecisionRequest,
  createDecisionTask,
  decideDecision as decideDecisionRequest,
  deleteDecision as deleteDecisionRequest,
  replyToDecisionResponse,
  restoreDecision as restoreDecisionRequest,
  setDecisionCreatorResponse,
  startDecisionImplementation,
} from "@/features/decisions/api";
import type { DecisionRequest } from "@/features/decisions/model";
import { notify } from "@/lib/notify";

interface UseDecisionActionsOptions {
  user: User | null;
  currentTenant: { id: string } | null;
  onRefresh: (userId: string) => void;
}

export function useDecisionActions({
  user,
  currentTenant,
  onRefresh,
}: UseDecisionActionsOptions) {
  const [isLoading, setIsLoading] = useState(false);
  const [creatorResponses, setCreatorResponses] = useState<Record<string, string>>({});
  const [creatingTaskFromDecisionId, setCreatingTaskFromDecisionId] = useState<string | null>(null);

  const refresh = () => {
    if (user?.id) onRefresh(user.id);
  };

  const sendCreatorResponse = async (
    responseId: string,
    responseText?: string,
    mode: "creator_response" | "participant_followup" = "creator_response",
    tenantId?: string,
  ) => {
    const text = responseText || creatorResponses[responseId];
    if (!text?.trim()) return;

    setIsLoading(true);

    try {
      // Ersteller-Antwort und Rückfrage laufen über die serverseitigen
      // Antwortfunktionen; Rollen- und Teilnehmerprüfung liegen dort.
      const context = tenantId ? { tenantId } : undefined;
      if (mode === "creator_response") {
        await setDecisionCreatorResponse(responseId, text.trim(), context);
      } else {
        await replyToDecisionResponse(responseId, text.trim(), context);
      }

      notify.success("Erfolgreich", {
        description:
          mode === "creator_response"
            ? "Antwort wurde gesendet."
            : "Rückmeldung wurde gesendet.",
        category: "decisions",
});

      setCreatorResponses((prev) => ({ ...prev, [responseId]: "" }));
      refresh();

      // Die Ersteller-Antwort meldet der Trigger auf task_decision_responses im
      // Mandanten der Entscheidung.
    } catch (error) {
      debugConsole.error("Creator response core action failed:", error);
      notify.error("Fehler", {
        description: "Antwort konnte nicht gesendet werden.",
        category: "decisions",
});
    } finally {
      setIsLoading(false);
    }
  };

  const archiveDecision = async (decisionId: string) => {
    if (!user?.id) {
      notify.error("Fehler", { description: "Nicht angemeldet."
});
      return;
    }

    try {
      // Statuswechsel prüft die Datenbank (Ersteller/Büroleitung, zulässiger
      // Übergang) und setzt die Archivierungsfelder selbst.
      await archiveDecisionRequest(decisionId);

      notify.success("Archiviert", { description: "Entscheidung wurde archiviert." 
});
      refresh();
    } catch (error) {
      debugConsole.error("Error archiving decision:", error);
      notify.error("Fehler", {
        description: "Entscheidung konnte nicht archiviert werden."
});
    }
  };

  const decideDecision = async (decisionId: string) => {
    try {
      await decideDecisionRequest(decisionId);
      notify.success("Beschluss gefasst", {
        description: "Der Beschluss ist verbindlich; Voten und Inhalte sind eingefroren.",
        category: "decisions",
      });
      refresh();
    } catch (error) {
      debugConsole.error("Decision decide failed:", error);
      notify.error("Beschluss nicht möglich", {
        description: error instanceof Error ? error.message : "Bitte offene Rückfragen und fehlende Voten prüfen.",
        category: "decisions",
      });
    }
  };

  const startImplementation = async (decisionId: string) => {
    try {
      await startDecisionImplementation(decisionId);
      notify.success("Umsetzung gestartet", {
        description: "Die Entscheidung ist jetzt in Umsetzung.",
        category: "decisions",
      });
      refresh();
    } catch (error) {
      debugConsole.error("Decision implementation start failed:", error);
      notify.error("Umsetzung nicht gestartet", {
        description: error instanceof Error ? error.message : "Bitte den Beschluss prüfen.",
        category: "decisions",
      });
    }
  };

  const deleteDecision = async (decisionId: string) => {
    try {
      await deleteDecisionRequest(decisionId);

      notify.success("Gelöscht", { description: "Entscheidung wurde endgültig gelöscht." 
});
      refresh();
    } catch (error) {
      debugConsole.error("Error deleting decision:", error);
      const message = error && typeof error === "object" && "message" in error
        ? String((error as { message?: unknown }).message ?? "")
        : "";
      notify.error("Nicht gelöscht", {
        description: message || "Entscheidung konnte nicht gelöscht werden."
});
    }
  };

  const restoreDecision = async (decisionId: string) => {
    try {
      await restoreDecisionRequest(decisionId);

      notify.success("Erfolgreich", { description: "Entscheidung wurde wiederhergestellt." 
});
      refresh();
    } catch (error) {
      debugConsole.error("Error restoring decision:", error);
      notify.error("Fehler", {
        description: "Entscheidung konnte nicht wiederhergestellt werden."
});
    }
  };

  const createTaskFromDecision = async (decision: DecisionRequest) => {
    if (!user?.id || !currentTenant?.id) {
      notify.error("Fehler", { description: "Nicht angemeldet"
});
      return;
    }

    setCreatingTaskFromDecisionId(decision.id);
    try {
      await createDecisionTask(decision.id);

      notify.success("Aufgabe erstellt", { description: "Die Aufgabe wurde aus der Entscheidung erstellt." 
});
      setCreatingTaskFromDecisionId(null);
      refresh();
    } catch (error) {
      debugConsole.error("Error creating task from decision:", error);
      notify.error("Fehler", {
        description: "Aufgabe konnte nicht erstellt werden."
});
      setCreatingTaskFromDecisionId(null);
    }
  };

  return {
    isLoading,
    creatorResponses,
    creatingTaskFromDecisionId,
    sendCreatorResponse,
    archiveDecision,
    decideDecision,
    startImplementation,
    deleteDecision,
    restoreDecision,
    createTaskFromDecision,
  };
}
