import { useQuickNoteLinks } from "@/features/quick-notes/useQuickNoteLinks";
import { useQuickNoteDeletion } from "@/features/quick-notes/useQuickNoteDeletion";
import { useQuickNoteEditor } from "@/features/quick-notes/useQuickNoteEditor";
import { useQuickNotesData } from "@/features/quick-notes/useQuickNotesData";
import { useQuickNoteSearch } from "@/features/quick-notes/useQuickNoteSearch";
import { noteMatchesSearch } from "@/features/quick-notes/search";
import { useQuickNoteDialogs } from "@/features/quick-notes/useQuickNoteDialogs";
import { useQuickNoteActions } from "@/features/quick-notes/useQuickNoteActions";
import { useQuickNoteFollowUps } from "@/features/quick-notes/useQuickNoteFollowUps";
import { groupNotesByPriority } from "@/features/quick-notes/selectors";
import { useState, useMemo } from "react";
import { useAuth } from "@/hooks/useAuth";
import { useTenant } from "@/hooks/useTenant";
import { noteColors } from "./quickNotes/constants";
import {
  stripHtml,
  toEditorHtml,
  getCardBackground,
} from "./quickNotes/utils";
import type { GroupedNotes } from "./quickNotes/types";

// Re-exports for backwards compatibility
export { noteColors, stripHtml, toEditorHtml, getCardBackground };
export type { GroupedNotes };

export function useQuickNotes(refreshTrigger?: number, controlledSearchQuery?: string) {
  const { user } = useAuth();
  const { currentTenant } = useTenant();

  const data = useQuickNotesData(refreshTrigger);
  const { notes, loading, loadNotes, repository, counts, loadNote } = data;
  const [internalSearchQuery, setInternalSearchQuery] = useState("");
  const [expandedNotes, setExpandedNotes] = useState<Set<string>>(new Set());
  const [expandedDetails, setExpandedDetails] = useState<Set<string>>(new Set());
  const [followUpExpanded, setFollowUpExpanded] = useState(true);
  const [scheduledFollowUpsExpanded, setScheduledFollowUpsExpanded] = useState(false);

  const dialogs = useQuickNoteDialogs();

  useQuickNoteFollowUps(notes, user?.id, currentTenant?.id);

  // ── Grouping & Filtering ─────────────────────────────────────────────

  const searchQuery = controlledSearchQuery ?? internalSearchQuery;
  const searchActive = Boolean(searchQuery.trim());
  // Serverseitige Volltextsuche über alle berechtigt sichtbaren Notizen
  // (Auftrag 23 / FG-1) statt eines Filters über die geladenen Seiten.
  const search = useQuickNoteSearch(searchQuery);
  // Solange der Begriff entprellt oder die erste Seite lädt, bleibt die bisherige
  // lokale Filterung sichtbar: kein Aufblitzen einer leeren Liste beim Tippen.
  const localSearchFallback = useMemo(() => {
    if (!searchActive) return notes;
    return notes.filter(note => noteMatchesSearch(note, searchQuery));
  }, [notes, searchActive, searchQuery]);
  const searchPending = searchActive && search.pending;
  const filteredNotes = searchActive ? (searchPending ? localSearchFallback : search.notes) : notes;

  const { groups, followUpNotes, scheduledFollowUps } = groupNotesByPriority(filteredNotes);

  // ── Action Handlers ───────────────────────────────────────────────────

  const actions = useQuickNoteActions(data, dialogs, user?.id);

  const links = useQuickNoteLinks(data, dialogs, user, currentTenant);
  const deletion = useQuickNoteDeletion(data, dialogs, actions, user?.id);

  const editor = useQuickNoteEditor(data, dialogs);

  const toggleNoteExpand = (noteId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setExpandedNotes(prev => {
      const newSet = new Set(prev);
      if (newSet.has(noteId)) newSet.delete(noteId); else newSet.add(noteId);
      return newSet;
    });
  };

  const toggleDetailsExpand = (noteId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setExpandedDetails(prev => {
      const newSet = new Set(prev);
      if (newSet.has(noteId)) newSet.delete(noteId); else newSet.add(noteId);
      return newSet;
    });
  };

  return {
    ...dialogs, ...actions, ...links, ...deletion, ...editor,
    user, notes, loading, searchQuery, setSearchQuery: setInternalSearchQuery,
    filteredNotes, groups, followUpNotes, scheduledFollowUps,
    expandedNotes, expandedDetails, followUpExpanded, setFollowUpExpanded,
    scheduledFollowUpsExpanded, setScheduledFollowUpsExpanded,
    toggleNoteExpand, toggleDetailsExpand, loadNotes, patchNote: data.patchNote,
    noteCounts: counts,
    hasMore: searchActive ? search.hasMore : data.hasMore,
    loadingMore: searchActive ? search.loadingMore : data.loadingMore,
    loadMoreNotes: searchActive ? search.loadMore : data.loadMore,
    searchActive,
    searchPending,
    searchTotal: search.total,
    loadNoteById: loadNote,
    toggleChecklist: (id: string, index: number) => repository.toggleChecklist(id, index),
  };
}
