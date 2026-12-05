import type { User } from "@supabase/supabase-js";
import type { Tenant } from "@/hooks/useTenant";
import { notify } from "@/lib/notify";
import { debugConsole } from "@/utils/debugConsole";
import { getErrorMessage } from "@/utils/errorHandler";
import type { QuickNote } from "./types";
import type { NotePatch } from "./repository";
import { extractBulletItems, splitNoteTitle } from "./splitBullets";
import type { useQuickNotesData } from "./useQuickNotesData";
import type { useQuickNoteDialogs } from "./useQuickNoteDialogs";

export function useQuickNoteLinks(data: ReturnType<typeof useQuickNotesData>, dialogs: ReturnType<typeof useQuickNoteDialogs>, user: User | null, currentTenant: Tenant | null) {
  const { repository, gateway } = data;
  const { setConfirmRemoveDecision, setConfirmDeleteTaskNote, setMeetingSelectorOpen, setNoteForMeeting, setConfirmRemoveCaseItem } = dialogs;
  /**
   * Verknüpfungen sind Metadaten und laufen wie Text über den lokalen Ausgangskorb:
   * sofort sichtbar, auch ohne Verbindung, mit Revisionsvergleich und Quittung.
   * Die Erfolgsmeldung erscheint erst, nachdem der lokale Commit bestätigt ist –
   * eine abgelehnte oder unbekannte Notiz meldet einen Fehler statt Erfolg.
   */
  const patchLink = async (noteId: string, patch: NotePatch, successMessage: string) => {
    try {
      await gateway.patchMetadata(noteId, patch);
      notify.success(successMessage);
      return true;
    } catch (error) {
      debugConsole.error('Error updating note link:', error);
      notify.actionError("Verknüpfung ändern", {
        error,
        impact: "Die Notiz bleibt unverändert; die Verknüpfung wurde nicht gespeichert.",
        nextStep: "Prüfen Sie die Verbindung und versuchen Sie es erneut.",
      });
      return false;
    }
  };
  const removeDecisionFromNote = async (note: QuickNote) => {
    if (!note.decision_id || !user?.id) return;
    if (await patchLink(note.id, { decision_id: null }, "Verknüpfung zur Entscheidung entfernt")) {
      setConfirmRemoveDecision(null);
    }
  };
  const createTaskFromNote = async (note: QuickNote) => {
    if (!user || !currentTenant) { notify.error("Nicht angemeldet"); return; }
    try {
      await repository.sync();
      if (repository.getSnapshot().writes.some(write => write.noteId === note.id)) throw new Error("Bitte die Notiz vor dem Übernehmen synchronisieren");
      await gateway.createWork(note.id, "task");
      notify.success("Aufgabe erstellt");
      await repository.refreshNote(note.id);
    } catch (error) {
      debugConsole.error('Error creating task from note:', error);
      notify.error("Fehler beim Erstellen der Aufgabe");
    }
  };
  const removeTaskFromNote = async (note: QuickNote) => {
    if (!note.task_id || !user?.id) return;
    if (await patchLink(note.id, { task_id: null }, "Aufgabe entfernt")) {
      setConfirmDeleteTaskNote(null);
    }
  };
  const addNoteToMeeting = async (noteId: string, meetingId: string, meetingTitle: string, meetingDate?: string) => {
    if (!user?.id) { notify.error("Nicht angemeldet"); return; }
    const added = await patchLink(noteId, {
      meeting_id: meetingId, added_to_meeting_at: new Date().toISOString(), pending_for_jour_fixe: false,
    }, "Notiz zum Jour Fixe hinzugefügt");
    if (!added) return;
    // Titel und Datum kennt nur die Auswahl; der Server liefert die eingebettete
    // Sitzung erst mit der nächsten Listenabfrage. Sie wird deshalb nach dem
    // lokal bestätigten Patch gesetzt – die Erfolgsmeldung hängt nicht am Sync.
    if (meetingDate) await repository.setMeetingPreview(noteId, { title: meetingTitle, meeting_date: meetingDate });
    setMeetingSelectorOpen(false); setNoteForMeeting(null);
  };
  const markForNextJourFixe = async (noteId: string) => {
    if (!user?.id) { notify.error("Nicht angemeldet"); return; }
    await patchLink(noteId, { pending_for_jour_fixe: true }, "Notiz für nächsten Jour Fixe vorgemerkt");
  };
  const removeFromJourFixeQueue = async (noteId: string) => {
    if (!user?.id) { notify.error("Nicht angemeldet"); return; }
    await patchLink(noteId, { pending_for_jour_fixe: false }, "Vormerkung entfernt");
  };
  const removeNoteFromMeeting = async (noteId: string) => {
    if (!user?.id) { notify.error("Nicht angemeldet"); return; }
    const removed = await patchLink(noteId, { meeting_id: null, added_to_meeting_at: null }, "Notiz vom Jour Fixe entfernt");
    if (removed) await repository.setMeetingPreview(noteId, null);
  };
  const createCaseItemFromNote = async (note: QuickNote) => {
    if (!user || !currentTenant) { notify.error("Nicht angemeldet"); return; }
    try {
      await repository.sync();
      if (repository.getSnapshot().writes.some(write => write.noteId === note.id)) throw new Error("Bitte die Notiz vor dem Übernehmen synchronisieren");
      await gateway.createWork(note.id, "case");
      notify.success("Vorgang erstellt");
      await repository.refreshNote(note.id);
    } catch (error) {
      debugConsole.error('Error creating case item from note:', error);
      notify.error(getErrorMessage(error));
    }
  };
  const removeCaseItemFromNote = async (note: QuickNote) => {
    if (!note.case_item_id || !user?.id) return;
    if (await patchLink(note.id, { case_item_id: null }, "Verknüpfung zum Vorgang entfernt")) {
      setConfirmRemoveCaseItem(null);
    }
  };
  const splitNoteIntoBullets = async (note: QuickNote) => {
    if (!user || !currentTenant) { notify.error("Nicht angemeldet"); return; }
    const items = extractBulletItems(note.content);
    if (items.length <= 1) {
      notify.info("Keine Aufzählungspunkte gefunden", { description: "Die Notiz enthält keine Aufzählung oder Liste zum Aufteilen." });
      return;
    }
    // Jeder Punkt läuft über den zentralen Schreibpfad: lokal in den Ausgangskorb,
    // danach synchronisiert save_quick_note mit eigener Quittung. Das funktioniert
    // ohne Verbindung, und ein wiederholter Vorgang erzeugt keine zweite Notiz.
    const created: string[] = [];
    try {
      for (const content of items) {
        const { id } = await gateway.saveText({ title: splitNoteTitle(content), content, color: note.color });
        created.push(id);
      }
    } catch (error) {
      debugConsole.error('Error splitting note:', error);
      notify.error(created.length > 0
        ? `Aufteilen unvollständig: ${created.length} von ${items.length} Notizen wurden angelegt`
        : "Fehler beim Aufteilen der Notiz");
      return;
    }
    // Die Prioritätsstufe erbt weiterhin jeder Punkt; sie ist Metadatum und läuft
    // als verketteter Vorgang hinter der Anlage.
    if (note.priority_level) {
      const level = note.priority_level;
      await Promise.all(created.map(id => gateway.patchMetadata(id, { priority_level: level })
        .catch(error => debugConsole.error('Error splitting note priority:', error))));
    }
    notify.success(`${items.length} Notizen erstellt`, { description: "Die Aufzählungspunkte wurden in separate Notizen aufgeteilt." });
  };
  return { removeDecisionFromNote, createTaskFromNote, removeTaskFromNote, addNoteToMeeting, markForNextJourFixe, removeFromJourFixeQueue, removeNoteFromMeeting, createCaseItemFromNote, removeCaseItemFromNote, splitNoteIntoBullets };
}
