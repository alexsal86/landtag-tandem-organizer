import { supabase } from "@/integrations/supabase/client";
import { sendWrite } from "./api";
import type { NotePatch, QuickNotesRepository } from "./repository";
import { scopeKey } from "./storage";
import type { QuickNote } from "./types";

/**
 * Einziger Schreibzugriff auf Quick Notes (Audit QN-11).
 *
 * Oberfläche und Hooks schreiben nie selbst in `quick_notes` und rufen keine
 * Schreib-RPC dieser Domäne direkt auf; sie gehen durch dieses Gateway. Darin
 * bleiben die fachlichen Transaktionsgrenzen erhalten:
 *
 * - Text und Metadaten laufen über `repository` (lokaler Ausgangskorb →
 *   `save_quick_note` / `update_quick_note`, Revisionsvergleich, Quittung).
 * - Aufgaben- und Vorgangserzeugung sowie Löschen mit Verknüpfungen und
 *   endgültiges Löschen bleiben die atomaren Server-RPCs. Ihre Prüfungen
 *   (Berechtigung, Papierkorb-Zustand, Verknüpfungen) liegen in der Datenbank.
 * - Wiederherstellen aus dem Papierkorb und die Löschfrist bleiben schmale
 *   Spaltenupdates, weil `update_quick_note` gelöschte Notizen ausschließt; sie
 *   filtern auf Eigentümer und Mandant und melden den tatsächlichen Zeilentreffer.
 *
 * Fehler werden weitergereicht, damit keine Oberfläche Erfolg meldet, wenn die
 * Mutation abgelehnt wurde.
 */
export type QuickNoteScopeIds = { userId: string; tenantId: string };
export type NoteWorkKind = "task" | "case";
export type DeleteWithLinksOptions = {
  deleteTask: boolean;
  deleteDecision: boolean;
  archiveCaseItem: boolean;
  removeMeeting: boolean;
};

export interface QuickNoteGateway {
  /** Text oder Neuanlage über den lokalen Ausgangskorb. */
  saveText(input: Parameters<QuickNotesRepository["queue"]>[0]): ReturnType<QuickNotesRepository["queue"]>;
  /** Metadaten über den lokalen Ausgangskorb; `known` erlaubt Notizen außerhalb der geladenen Seite. */
  patchMetadata(noteId: string, patch: NotePatch, known?: QuickNote): ReturnType<QuickNotesRepository["patch"]>;
  /**
   * Legt eine Notiz sofort auf dem Server an (ohne Ausgangskorb). Der Tageszettel zeigt
   * einen fehlgeschlagenen Export direkt an der Zeile; ein nur lokal eingereihter
   * Vorgang würde dort fälschlich Erfolg melden. Über die vorgegebene ID idempotent.
   */
  createNow(noteId: string, input: { title: string; content: string }, scope: QuickNoteScopeIds): Promise<void>;
  /** Archiv-Wiederherstellung über den zentralen Schreibpfad. */
  restoreArchived(note: QuickNote): Promise<void>;
  /** Atomare RPC: erzeugt Aufgabe oder Vorgang aus einer synchronisierten Notiz. */
  createWork(noteId: string, kind: NoteWorkKind): Promise<void>;
  /** Atomare RPC: löscht Notiz samt ausgewählter Verknüpfungen. */
  deleteWithLinks(noteId: string, options: DeleteWithLinksOptions): Promise<void>;
  /** Atomare RPC: endgültig löschen, nur eigene Notiz im Papierkorb. */
  purge(noteId: string): Promise<void>;
  /** `false`, wenn keine eigene Notiz im Papierkorb des Mandanten getroffen wurde. */
  restoreTrashed(noteId: string, scope: QuickNoteScopeIds): Promise<boolean>;
  /** `false`, wenn keine eigene Notiz im Papierkorb des Mandanten getroffen wurde. */
  changeDeleteDeadline(noteId: string, date: Date, scope: QuickNoteScopeIds): Promise<boolean>;
}

export function createQuickNoteGateway(repository: QuickNotesRepository): QuickNoteGateway {
  return {
    saveText: input => repository.queue(input),
    patchMetadata: (noteId, patch, known) => known ? repository.patch(noteId, patch, known) : repository.patch(noteId, patch),
    createNow: async (noteId, input, scope) => {
      await sendWrite(scope, {
        id: crypto.randomUUID(), scope: scopeKey(scope), noteId, kind: "create",
        title: input.title, content: input.content, createdAt: new Date().toISOString(), status: "pending",
      });
    },
    restoreArchived: async note => {
      await repository.patch(note.id, { is_archived: false, archived_at: null }, note);
    },
    async createWork(noteId, kind) {
      const { error } = await supabase.rpc("create_note_work", { p_note_id: noteId, p_kind: kind });
      if (error) throw error;
    },
    async deleteWithLinks(noteId, options) {
      const { error } = await supabase.rpc("delete_quick_note_with_links", {
        p_note_id: noteId,
        p_delete_task: options.deleteTask,
        p_delete_decision: options.deleteDecision,
        p_archive_case_item: options.archiveCaseItem,
        p_remove_meeting: options.removeMeeting,
      });
      if (error) throw error;
      // Erst die erfolgreiche RPC bestätigt die Löschung; ein lokaler Fehlschlag
      // vorher darf den Entwurf nicht entwerten.
      repository.forgetEditorDraft(noteId);
    },
    async purge(noteId) {
      const { error } = await supabase.rpc("purge_quick_note_with_links", { p_note_id: noteId });
      if (error) throw error;
      repository.forgetEditorDraft(noteId);
    },
    async restoreTrashed(noteId, scope) {
      const { data, error } = await supabase.from("quick_notes")
        .update({ deleted_at: null, permanent_delete_at: null })
        .eq("id", noteId).eq("user_id", scope.userId).eq("tenant_id", scope.tenantId)
        .select("id");
      if (error) throw error;
      return Boolean(data && data.length > 0);
    },
    async changeDeleteDeadline(noteId, date, scope) {
      const { data, error } = await supabase.from("quick_notes")
        .update({ permanent_delete_at: date.toISOString() })
        .eq("id", noteId).eq("user_id", scope.userId).eq("tenant_id", scope.tenantId)
        .select("id");
      if (error) throw error;
      return Boolean(data && data.length > 0);
    },
  };
}
