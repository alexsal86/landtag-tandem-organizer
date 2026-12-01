import { useState } from "react";
import { format, addDays } from "date-fns";
import { de } from "date-fns/locale";
import type { DropResult } from "@hello-pangea/dnd";
import { notify } from "@/lib/notify";
import { useInlineActionFeedback } from "@/components/ui/inline-action-feedback";
import type { QuickNote } from "./types";
import type { useQuickNotesData } from "./useQuickNotesData";
import type { useQuickNoteDialogs } from "./useQuickNoteDialogs";
import type { NotePatch } from "./repository";

export function useQuickNoteActions(data: ReturnType<typeof useQuickNotesData>, dialogs: ReturnType<typeof useQuickNoteDialogs>, userId?: string) {
  const [colorModeUpdating, setColorModeUpdating] = useState<string | null>(null);
  const [feedbackNoteId, setFeedbackNoteId] = useState<string | null>(null);
  const { message: feedbackMessage, show: showFeedback } = useInlineActionFeedback();
  const apply = async (id: string, patch: NotePatch, message: string, options?: { inline?: boolean; toast?: boolean }) => {
    try {
      await data.patchNote({ id, patch });
      if (options?.toast) notify.success(message);
      else if (options?.inline) { setFeedbackNoteId(id); showFeedback(message); }
      return true;
    } catch (error) {
      notify.actionError("Notiz speichern", {
        error,
        impact: "Die Änderung wurde nicht gespeichert.",
        nextStep: "Prüfen Sie die Verbindung und versuchen Sie es erneut.",
      });
      return false;
    }
  };
  const handleArchive = async (id: string) => {
    const archived = await apply(id, { is_archived: true, archived_at: new Date().toISOString() }, "Notiz archiviert", { inline: false });
    if (archived) notify.success("Notiz im Archiv", { action: { label: "Rückgängig", onClick: () => {
      void (async () => {
        await data.patchNote({ id, patch: { is_archived: false, archived_at: null } });
        await data.repository.refreshNote(id);
      })().catch(error => notify.actionError("Archivierung rückgängig machen", {
        error,
        impact: "Die Notiz bleibt im Archiv.",
        nextStep: "Öffnen Sie das Archiv und versuchen Sie es erneut.",
      }));
    } } });
  };
  const handleSetFollowUp = async (id: string, date: Date | null) => {
    if (await apply(id, { follow_up_date: date?.toISOString() ?? null }, date ? `Wiedervorlage für ${format(date, "dd.MM.yyyy", { locale: de })}` : "Wiedervorlage entfernt", { inline: true })) {
      dialogs.setDatePickerOpen(false); dialogs.setNoteForDatePicker(null);
    }
  };
  const handleSetColorMode = async (id: string, full: boolean) => {
    if (colorModeUpdating) return;
    setColorModeUpdating(id);
    try { await apply(id, { color_full_card: full }, full ? "Ganze Card eingefärbt" : "Nur Kante eingefärbt", { inline: true }); }
    finally { setColorModeUpdating(null); }
  };
  const handleNoteDragEnd = async (result: DropResult) => {
    if (!result.destination) return;
    if (data.notes.find(note => note.id === result.draggableId)?.user_id !== userId) { notify.error("Nur eigene Notizen können verschoben werden"); return; }
    const level = Number(result.destination.droppableId.replace("level-", ""));
    if (!Number.isInteger(level) || level < 0 || level > 3) return;
    await apply(result.draggableId, { priority_level: level }, "Priorität geändert", { inline: true });
  };
  return {
    colorModeUpdating,
    actionFeedback: feedbackMessage && feedbackNoteId ? { noteId: feedbackNoteId, message: feedbackMessage } : null,
    showActionFeedback: (noteId: string, message: string) => { setFeedbackNoteId(noteId); showFeedback(message); },
    handleArchive, handleSetFollowUp, handleSetColorMode, handleNoteDragEnd,
    handleTogglePin: (note: QuickNote) => apply(note.id, { is_pinned: !note.is_pinned }, note.is_pinned ? "Notiz losgelöst" : "Notiz angepinnt", { inline: true }),
    handleDelete: (id: string) => apply(id, { deleted_at: new Date().toISOString(), permanent_delete_at: addDays(new Date(), 30).toISOString() }, "Notiz in den Papierkorb verschoben", { toast: true }),
    handleSetPriority: (id: string, level: number) => apply(id, { priority_level: level }, "Priorität geändert", { inline: true }),
    handleSetColor: (id: string, color: string | null) => apply(id, { color }, "Farbe geändert", { inline: true }),
  };
}
