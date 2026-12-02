import { useState } from "react";
import type { User } from "@supabase/supabase-js";
import { debugConsole } from "@/utils/debugConsole";
import { supabase } from "@/integrations/supabase/client";
import type { DecisionRequest } from "../utils/decisionOverview";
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
  ) => {
    const text = responseText || creatorResponses[responseId];
    if (!text?.trim()) return;

    setIsLoading(true);

    try {
      // Ersteller-Antwort und Rückfrage laufen über die serverseitigen
      // Antwortfunktionen; Rollen- und Teilnehmerprüfung liegen dort.
      const { error: actionError } = mode === "creator_response"
        ? await supabase.rpc("set_decision_creator_response", {
            _response_id: responseId,
            _response: text.trim(),
          })
        : await supabase.rpc("reply_to_decision_response", {
            _response_id: responseId,
            _comment: text.trim(),
          });

      if (actionError) throw actionError;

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
      const { error } = await supabase.rpc("set_decision_status", {
        _decision_id: decisionId,
        _status: "archived",
      });

      if (error) throw error;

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

  const deleteDecision = async (decisionId: string) => {
    try {
      const { error } = await supabase
        .from("task_decisions")
        .delete()
        .eq("id", decisionId);

      if (error) throw error;

      notify.success("Gelöscht", { description: "Entscheidung wurde endgültig gelöscht." 
});
      refresh();
    } catch (error) {
      debugConsole.error("Error deleting decision:", error);
      notify.error("Fehler", {
        description: "Entscheidung konnte nicht gelöscht werden."
});
    }
  };

  const restoreDecision = async (decisionId: string) => {
    try {
      const { error } = await supabase.rpc("set_decision_status", {
        _decision_id: decisionId,
        _status: "active",
      });

      if (error) throw error;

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
      const { error } = await supabase.rpc("create_decision_task", { p_decision_id: decision.id });

      if (error) throw error;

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
    deleteDecision,
    restoreDecision,
    createTaskFromDecision,
  };
}
