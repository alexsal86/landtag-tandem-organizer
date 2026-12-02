import { useCallback, useMemo, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import type { User } from "@supabase/supabase-js";
import { debugConsole } from "@/utils/debugConsole";
import {
  addDecisionParticipants,
  archiveDecision as archiveDecisionRequest,
  createDecisionTask,
  deleteDecision,
  removeDecisionParticipant,
  replyToDecisionResponse,
  setDecisionCreatorResponse,
  updateDecisionFields,
} from "@/features/decisions/api";
import type { MyWorkDecision } from "../types";
import { notify } from "@/lib/notify";

interface UseDecisionActionsOptions {
  currentTenantId: string | null | undefined;
  decisions: MyWorkDecision[];
  scheduleRefresh: (delayMs?: number) => void;
  setDecisions: Dispatch<SetStateAction<MyWorkDecision[]>>;
  user: User | null;
}

interface ReplyPayload {
  mode: "creator_response" | "participant_followup";
  responseId: string;
  text: string;
}

export function useDecisionActions({
  currentTenantId,
  decisions,
  scheduleRefresh,
  setDecisions,
  user,
}: UseDecisionActionsOptions) {
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [editingDecisionId, setEditingDecisionId] = useState<string | null>(null);
  const [deletingDecisionId, setDeletingDecisionId] = useState<string | null>(null);
  const [archivingDecisionId, setArchivingDecisionId] = useState<string | null>(null);
  const [creatingTaskId, setCreatingTaskId] = useState<string | null>(null);
  const [commentsDecisionId, setCommentsDecisionId] = useState<string | null>(null);
  const [commentsDecisionTitle, setCommentsDecisionTitle] = useState("");
  const [meetingSelectorOpen, setMeetingSelectorOpen] = useState(false);
  const [meetingSelectorDecisionId, setMeetingSelectorDecisionId] = useState<string | null>(null);

  const refreshNow = useCallback(() => scheduleRefresh(0), [scheduleRefresh]);

  const openCreate = useCallback(() => setIsCreateOpen(true), []);
  const setCreateOpen = useCallback((open: boolean) => setIsCreateOpen(open), []);
  const handleDecisionCreated = useCallback(() => {
    setIsCreateOpen(false);
    refreshNow();
  }, [refreshNow]);

  const openEdit = useCallback((decisionId: string) => setEditingDecisionId(decisionId), []);
  const closeEdit = useCallback(() => setEditingDecisionId(null), []);
  const handleDecisionUpdated = useCallback(() => {
    setEditingDecisionId(null);
    refreshNow();
  }, [refreshNow]);

  const requestDelete = useCallback((decisionId: string) => setDeletingDecisionId(decisionId), []);
  const setDeleteDialogOpen = useCallback((open: boolean) => {
    if (!open) setDeletingDecisionId(null);
  }, []);

  const openComments = useCallback((decisionId: string, title: string) => {
    setCommentsDecisionId(decisionId);
    setCommentsDecisionTitle(title);
  }, []);
  const closeComments = useCallback(() => setCommentsDecisionId(null), []);
  const handleCommentsAdded = useCallback(() => refreshNow(), [refreshNow]);

  const openMeetingSelector = useCallback((decisionId: string) => {
    setMeetingSelectorDecisionId(decisionId);
    setMeetingSelectorOpen(true);
  }, []);
  const setMeetingDialogOpen = useCallback((open: boolean) => {
    setMeetingSelectorOpen(open);
    if (!open) setMeetingSelectorDecisionId(null);
  }, []);

  const archiveDecision = async (decisionId: string) => {
    if (!user?.id) return;

    setArchivingDecisionId(decisionId);
    const previousDecisions = decisions;
    setDecisions((current) => current.filter((decision) => decision.id !== decisionId));

    try {
      // Statuswechsel prüft die Datenbank (Ersteller/Büroleitung, zulässiger
      // Übergang) und setzt die Archivierungsfelder selbst.
      await archiveDecisionRequest(decisionId);

      notify.success("Archiviert", { description: "Entscheidung wurde archiviert." 
});
      refreshNow();
    } catch (error) {
      setDecisions(previousDecisions);
      debugConsole.error("Error archiving decision:", error);
      notify.error("Fehler", {
        description: "Archivierung fehlgeschlagen."
});
    } finally {
      setArchivingDecisionId(null);
    }
  };

  const confirmDelete = async () => {
    if (!deletingDecisionId) return;

    const decisionId = deletingDecisionId;
    const previousDecisions = decisions;
    setDecisions((current) => current.filter((decision) => decision.id !== decisionId));

    try {
      await deleteDecision(decisionId);

      notify.success("Gelöscht", { description: "Entscheidung wurde gelöscht." 
});
      setDeletingDecisionId(null);
      refreshNow();
    } catch (error) {
      setDecisions(previousDecisions);
      debugConsole.error("Error deleting decision:", error);
      const message = error && typeof error === "object" && "message" in error
        ? String((error as { message?: unknown }).message ?? "")
        : "";
      notify.error("Nicht gelöscht", {
        description: message || "Löschen fehlgeschlagen."
});
    }
  };

  const createTaskFromDecision = async (decision: MyWorkDecision) => {
    if (!user?.id || !currentTenantId) return;

    setCreatingTaskId(decision.id);
    try {
      await createDecisionTask(decision.id);

      notify.success("Aufgabe erstellt", {
        description: "Aufgabe wurde aus der Entscheidung erstellt."
});
    } catch (error) {
      debugConsole.error("Error creating task from decision:", error);
      notify.error("Fehler", {
        description: "Aufgabe konnte nicht erstellt werden."
});
    } finally {
      setCreatingTaskId(null);
    }
  };

  const assignMeeting = async (meetingId: string) => {
    if (!meetingSelectorDecisionId) return;

    try {
      await updateDecisionFields(meetingSelectorDecisionId, {
        meeting_id: meetingId,
        pending_for_jour_fixe: false,
      });

      notify.success("Zugeordnet", { description: "Entscheidung wurde dem Jour Fixe zugeordnet." 
});
      refreshNow();
    } catch (error) {
      debugConsole.error("Error assigning decision to meeting:", error);
      notify.error("Fehler", {
        description: "Zuordnung fehlgeschlagen."
});
    } finally {
      setMeetingSelectorDecisionId(null);
    }
  };

  const markForNextJourFixe = async () => {
    if (!meetingSelectorDecisionId) return;

    try {
      await updateDecisionFields(meetingSelectorDecisionId, {
        pending_for_jour_fixe: true,
        meeting_id: null,
      });

      notify.success("Vorgemerkt", {
        description: "Entscheidung wurde für den nächsten Jour Fixe vorgemerkt."
});
      refreshNow();
    } catch (error) {
      debugConsole.error("Error marking decision for jour fixe:", error);
      notify.error("Fehler", {
        description: "Vormerkung fehlgeschlagen."
});
    } finally {
      setMeetingSelectorDecisionId(null);
    }
  };

  const sendActivityReply = async ({ responseId, text, mode }: ReplyPayload) => {
    if (!text.trim()) return;

    try {
      // Ersteller-Antwort und Rückfrage schreibt nur der serverseitige
      // Antwortweg; er entscheidet auch, ob eine bestehende Rückfrage geändert
      // oder eine neue angehängt wird.
      if (mode === "creator_response") {
        await setDecisionCreatorResponse(responseId, text.trim());
      } else {
        await replyToDecisionResponse(responseId, text.trim());
      }

      notify.success("Erfolgreich", {
        description:
          mode === "creator_response"
            ? "Antwort wurde gesendet."
            : "Deine Rückfrage wurde gesendet."
});
      refreshNow();
    } catch (error) {
      debugConsole.error("Error sending activity reply:", error);
      notify.error("Fehler", {
        description: "Antwort konnte nicht gesendet werden."
});
      throw error;
    }
  };

  const updateDeadline = async (decisionId: string, date: string | null) => {
    const previousDecisions = decisions;
    setDecisions((current) => current.map((decision) => (
      decision.id === decisionId ? { ...decision, response_deadline: date } : decision
    )));

    try {
      await updateDecisionFields(decisionId, { response_deadline: date });

      notify.success("Gespeichert", {
        description: date ? "Antwortfrist wurde geändert." : "Antwortfrist wurde entfernt."
});
    } catch (error) {
      setDecisions(previousDecisions);
      debugConsole.error("Error updating deadline:", error);
      notify.error("Fehler", {
        description: "Frist konnte nicht geändert werden."
});
    }
  };

  const togglePublic = async (decisionId: string, currentValue: boolean) => {
    const newValue = !currentValue;
    const previousDecisions = decisions;
    setDecisions((current) => current.map((decision) => (
      decision.id === decisionId ? { ...decision, visible_to_all: newValue } : decision
    )));

    try {
      await updateDecisionFields(decisionId, { visible_to_all: newValue });

      notify.success(newValue ? "Öffentlich" : "Nicht öffentlich", {
        description: newValue
          ? "Entscheidung ist jetzt öffentlich."
          : "Entscheidung ist jetzt nicht mehr öffentlich."
});
    } catch (error) {
      setDecisions(previousDecisions);
      debugConsole.error("Error toggling decision visibility:", error);
      notify.error("Fehler", {
        description: "Sichtbarkeit konnte nicht geändert werden."
});
    }
  };

  const addParticipants = async (decisionId: string, userIds: string[]) => {
    if (userIds.length === 0) return;

    try {
      // Serverseitig: Bürozugehörigkeit prüfen und doppelte Einträge vermeiden.
      const added = await addDecisionParticipants(decisionId, userIds);
      notify.success("Hinzugefügt", {
        description: `${added} Teilnehmer hinzugefügt.`
});
      refreshNow();
    } catch (error) {
      debugConsole.error("Error adding participants:", error);
      notify.error("Fehler", {
        description: "Teilnehmer konnten nicht hinzugefügt werden."
});
    }
  };

  const removeParticipant = async (decisionId: string, userId: string) => {
    try {
      // Serverseitig: Wer bereits abgestimmt hat, bleibt Teil der Entscheidung.
      await removeDecisionParticipant(decisionId, userId);

      notify.success("Entfernt", { description: "Teilnehmer wurde entfernt." 
});
      refreshNow();
    } catch (error) {
      debugConsole.error("Error removing participant:", error);
      const message = error && typeof error === "object" && "message" in error
        ? String((error as { message?: unknown }).message ?? "")
        : "";
      notify.error("Fehler", {
        description: message || "Teilnehmer konnte nicht entfernt werden."
});
    }
  };

  const togglePriority = async (decisionId: string, currentPriority: number) => {
    const newPriority = currentPriority > 0 ? 0 : 1;
    const previousDecisions = decisions;
    setDecisions((current) => current.map((decision) => (
      decision.id === decisionId ? { ...decision, priority: newPriority } : decision
    )));

    try {
      await updateDecisionFields(decisionId, { priority: newPriority });

      notify.success(newPriority > 0 ? "Prioritär" : "Priorität entfernt");
    } catch (error) {
      setDecisions(previousDecisions);
      debugConsole.error("Error toggling priority:", error);
      notify.error("Fehler", {
        description: "Priorität konnte nicht geändert werden."
});
    }
  };

  const actions = useMemo(() => ({
      addParticipants,
      archiveDecision,
      assignMeeting,
      confirmDelete,
      createTaskFromDecision,
      handleCommentsAdded,
      handleDecisionCreated,
      handleDecisionUpdated,
      markForNextJourFixe,
      openComments,
      openCreate,
      openEdit,
      openMeetingSelector,
      removeParticipant,
      requestDelete,
      sendActivityReply,
      setCreateOpen,
      setDeleteDialogOpen,
      setMeetingDialogOpen,
      togglePriority,
      togglePublic,
      updateDeadline,
      closeComments,
      closeEdit,
    }), [
      addParticipants,
      archiveDecision,
      assignMeeting,
      closeComments,
      closeEdit,
      confirmDelete,
      createTaskFromDecision,
      handleCommentsAdded,
      handleDecisionCreated,
      handleDecisionUpdated,
      markForNextJourFixe,
      openComments,
      openCreate,
      openEdit,
      openMeetingSelector,
      removeParticipant,
      requestDelete,
      sendActivityReply,
      setCreateOpen,
      setDeleteDialogOpen,
      setMeetingDialogOpen,
      togglePriority,
      togglePublic,
      updateDeadline,
    ]);

  return {
    actions,
    state: {
      archivingDecisionId,
      commentsDecisionId,
      commentsDecisionTitle,
      creatingTaskId,
      deletingDecisionId,
      editingDecisionId,
      isCreateOpen,
      meetingSelectorOpen,
    },
  };
}
