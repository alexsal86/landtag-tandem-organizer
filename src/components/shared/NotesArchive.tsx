import { useTenant } from "@/hooks/useTenant";
import { useState, useEffect, useCallback, useMemo } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { getNotesRepository } from "@/features/quick-notes/repository";
import type { QuickNote } from "@/features/quick-notes/types";
import { createQuickNoteGateway } from "@/features/quick-notes/gateway";
import { fetchTrashedNote, noteArchiveKey, type NoteArchiveBucket, type NoteArchiveFilter, type NoteArchiveItem } from "@/features/quick-notes/archive";
import { useNoteArchive } from "@/features/quick-notes/useNoteArchive";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Trash2, RotateCcw, Clock, ChevronDown, Archive, Calendar as CalendarIcon, Search, Loader2 } from "lucide-react";
import { debugConsole } from "@/utils/debugConsole";
import { useAuth } from "@/hooks/useAuth";
import { cn } from "@/lib/utils";
import { format, differenceInDays, addDays } from "date-fns";
import { de } from "date-fns/locale";
import { notify } from "@/lib/notify";

const toQuickNote = (note: NoteArchiveItem): QuickNote => ({
  id: note.id, user_id: note.user_id, tenant_id: note.tenant_id, revision: note.revision,
  title: note.title, content: note.content, color: note.color,
  is_pinned: Boolean(note.is_pinned), is_archived: true,
  created_at: note.created_at, updated_at: note.updated_at,
});

interface NotesArchiveProps {
  refreshTrigger?: number;
  onRestore?: () => void;
}

export function NotesArchive({ refreshTrigger, onRestore }: NotesArchiveProps) {
  const { user } = useAuth();
  const { currentTenant } = useTenant();
  const client = useQueryClient();
  // Derselbe Ausgangskorb wie in der Notizliste: Archiv-Wiederherstellungen gehen
  // über den zentralen Schreibpfad und nicht mehr als Spaltenupdate am Repository vorbei.
  const repository = useMemo(() => getNotesRepository(client, {
    userId: user?.id ?? "", tenantId: currentTenant?.id ?? "",
  }), [client, user?.id, currentTenant?.id]);
  const gateway = useMemo(() => createQuickNoteGateway(repository), [repository]);
  const [archiveSearch, setArchiveSearch] = useState("");
  const [archiveFilter, setArchiveFilter] = useState<NoteArchiveFilter>("all");
  const [trashSearch, setTrashSearch] = useState("");
  const [trashFilter, setTrashFilter] = useState<NoteArchiveFilter>("all");
  const [isExpanded, setIsExpanded] = useState(false);
  const [isArchivedExpanded, setIsArchivedExpanded] = useState(false);
  const [confirmDeleteNote, setConfirmDeleteNote] = useState<NoteArchiveItem | null>(null);

  const archive = useNoteArchive("archive", archiveSearch, archiveFilter);
  const trash = useNoteArchive("trash", trashSearch, trashFilter);

  const invalidateBucket = useCallback((bucket: NoteArchiveBucket) => {
    if (!user?.id || !currentTenant?.id) return Promise.resolve();
    return client.invalidateQueries({
      queryKey: noteArchiveKey({ userId: user.id, tenantId: currentTenant.id }, bucket),
    });
  }, [client, user?.id, currentTenant?.id]);

  useEffect(() => {
    if (!refreshTrigger) return;
    void invalidateBucket("archive");
    void invalidateBucket("trash");
  }, [refreshTrigger, invalidateBucket]);

  /**
   * Eine leere Antwort heißt nicht automatisch „keine Berechtigung“: Ein anderer
   * Tab kann die Notiz bereits wiederhergestellt haben. Deshalb gezielt den
   * Papierkorb-Stand dieser Notiz prüfen – unabhängig von Suche und Filter der
   * Liste, damit ein Filter die Berechtigungsmeldung nicht unterdrückt.
   */
  const stillInTrash = (noteId: string) =>
    user?.id && currentTenant?.id
      ? fetchTrashedNote({ userId: user.id, tenantId: currentTenant.id }, noteId)
      : Promise.resolve(false);

  const handleRestore = async (noteId: string) => {
    if (!user?.id) {
      notify.error("Nicht angemeldet");
      return;
    }

    try {
      const restored = await gateway.restoreTrashed(noteId, {
        userId: user.id, tenantId: currentTenant?.id ?? "",
      });
      if (!restored) {
        if (await stillInTrash(noteId)) {
          notify.error("Keine Berechtigung zum Wiederherstellen dieser Notiz");
        } else {
          // Bereits anderswo wiederhergestellt (oder endgültig entfernt): Liste
          // und Notizansicht nachziehen, ohne Berechtigungsfehler.
          onRestore?.();
        }
        return;
      }

      notify.success("Notiz wiederhergestellt");
      await invalidateBucket("trash");
      onRestore?.();
    } catch (error) {
      debugConsole.error("Error restoring note:", error);
      notify.error("Fehler beim Wiederherstellen");
      await invalidateBucket("trash");
    }
  };

  const handleRestoreFromArchive = async (note: NoteArchiveItem) => {
    if (!user?.id) {
      notify.error("Nicht angemeldet");
      return;
    }

    try {
      // Archivieren ist ein Metadatenfeld: Der Vorgang läuft über den lokalen
      // Ausgangskorb (Revisionsvergleich, Quittung, auch offline) und meldet
      // Erfolg erst nach dem bestätigten lokalen Commit.
      await gateway.restoreArchived(toQuickNote(note));

      notify.success("Notiz aus Archiv wiederhergestellt");
      await invalidateBucket("archive");
      onRestore?.();
    } catch (error) {
      debugConsole.error("Error restoring from archive:", error);
      notify.actionError("Notiz wiederherstellen", {
        error,
        impact: "Die Notiz bleibt im Archiv.",
        nextStep: "Laden Sie das Archiv neu und versuchen Sie es erneut.",
      });
      // On error: reload archive list to ensure consistent state
      await invalidateBucket("archive");
    }
  };

  const handlePermanentDelete = async (noteId: string) => {
    try {
      // Endgültig löschen geht nur über die RPC: Clients haben kein DELETE-Recht,
      // und die RPC prüft Eigentum und Papierkorb-Zustand.
      await gateway.purge(noteId);
      notify.success("Notiz endgültig gelöscht");
      setConfirmDeleteNote(null);
      await invalidateBucket("trash");
    } catch (error) {
      debugConsole.error("Error permanently deleting note:", error);
      notify.error("Fehler beim Löschen");
    }
  };

  const handleUpdateDeleteDate = async (noteId: string, newDate: Date) => {
    try {
      const changed = await gateway.changeDeleteDeadline(noteId, newDate, {
        userId: user?.id ?? "", tenantId: currentTenant?.id ?? "",
      });
      if (!changed) {
        // Gleiche Regel wie beim Wiederherstellen: erst der tatsächliche Stand
        // nach dem Neuladen entscheidet über den Berechtigungsfehler.
        if (await stillInTrash(noteId)) notify.error("Keine Berechtigung zum Ändern dieser Löschfrist");
        return;
      }

      notify.success(`Löschdatum geändert auf ${format(newDate, "dd.MM.yyyy", { locale: de })}`);
      await invalidateBucket("trash");
    } catch (error) {
      debugConsole.error("Error updating delete date:", error);
      notify.error("Fehler beim Ändern des Löschdatums");
      await invalidateBucket("trash");
    }
  };

  const getPreviewText = (html: string) => {
    return html.replace(/<[^>]*>/g, "").substring(0, 80);
  };

  const getDaysRemaining = (deleteDate: string) => {
    return differenceInDays(new Date(deleteDate), new Date());
  };

  const archiveActive = archiveSearch.trim() !== "" || archiveFilter !== "all";
  const trashActive = trashSearch.trim() !== "" || trashFilter !== "all";
  const loading = archive.initialLoading && trash.initialLoading && !archiveActive && !trashActive;
  const showArchive = archive.items.length > 0 || archiveActive || archive.pending || archive.isError;
  const showTrash = trash.items.length > 0 || trashActive || trash.pending || trash.isError;

  if (loading) {
    return (
      <div className="flex items-center justify-center py-8 text-muted-foreground">
        <span className="text-sm">Lädt...</span>
      </div>
    );
  }

  if (!showArchive && !showTrash) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-center">
        <Archive className="h-12 w-12 text-muted-foreground/50 mb-4" />
        <p className="text-muted-foreground text-sm">
          Keine archivierten oder gelöschten Notizen vorhanden.
        </p>
      </div>
    );
  }

  const renderLoadMore = (bucket: ReturnType<typeof useNoteArchive>) => (
    bucket.hasMore ? (
      <Button
        variant="outline"
        size="sm"
        className="w-full"
        onClick={() => void bucket.loadMore()}
        disabled={bucket.loadingMore}
      >
        {bucket.loadingMore && <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />}
        Mehr laden
      </Button>
    ) : null
  );

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      {/* Archived Notes Section */}
      {showArchive && (
        <Collapsible
          open={isArchivedExpanded}
          onOpenChange={setIsArchivedExpanded}
          className={cn("flex min-h-0 flex-col", isArchivedExpanded && "flex-1")}
        >
          <CollapsibleTrigger className="flex items-center justify-between w-full px-4 py-2 rounded hover:bg-muted/50 transition-colors">
            <div className="flex items-center gap-2">
              <ChevronDown
                className={cn(
                  "h-4 w-4 transition-transform",
                  !isArchivedExpanded && "-rotate-90"
                )}
              />
              <Archive className="h-4 w-4 text-muted-foreground" />
              <span className="text-sm font-medium text-muted-foreground">Archiv</span>
              <Badge variant="secondary" className="text-xs px-1.5 py-0">
                {archive.items.length}{archive.hasMore ? "+" : ""}
              </Badge>
            </div>
          </CollapsibleTrigger>

          <CollapsibleContent className="min-h-0 flex-1 overflow-hidden">
            <div className="flex h-full flex-col overflow-hidden pt-2">
              <div className="flex items-center gap-2 px-2 pb-2">
                <div className="relative flex-1">
                  <Search className="absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={archiveSearch}
                    onChange={(event) => setArchiveSearch(event.target.value)}
                    placeholder="Archiv durchsuchen..."
                    aria-label="Archiv durchsuchen"
                    className="h-8 pl-7 text-xs"
                  />
                </div>
                <Select value={archiveFilter} onValueChange={(value) => setArchiveFilter(value as NoteArchiveFilter)}>
                  <SelectTrigger className="h-8 w-[9.5rem] text-xs" aria-label="Archiv filtern">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Alle</SelectItem>
                    <SelectItem value="pinned">Angeheftet</SelectItem>
                    <SelectItem value="linked">Verknüpft</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto">
                <div className="space-y-2 px-2 pb-2">
                  {archive.isError ? (
                    <p className="px-1 py-2 text-xs text-destructive">Archiv konnte nicht geladen werden.</p>
                  ) : archive.items.length === 0 ? (
                    <p className="px-1 py-2 text-xs text-muted-foreground">
                      {archive.pending || archive.initialLoading ? "Lädt..." : "Keine Treffer im Archiv."}
                    </p>
                  ) : archive.items.map((note) => (
                    <div
                      key={note.id}
                      className="p-3 rounded-lg border bg-card/50 border-l-4 opacity-75"
                      style={{ borderLeftColor: note.color || "#94a3b8" }}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex-1 min-w-0">
                          {note.title && (
                            <h4 className="font-medium text-sm truncate mb-1">
                              {note.title}
                            </h4>
                          )}
                          <p className="text-sm text-muted-foreground line-clamp-1">
                            {getPreviewText(note.content)}
                          </p>
                          <span className="text-xs text-muted-foreground mt-1 block">
                            Archiviert: {format(new Date(note.archived_at ?? note.updated_at), "dd.MM.yyyy", { locale: de })}
                          </span>
                        </div>

                        <div className="flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-palette-green hover:text-palette-green hover:bg-palette-green/20"
                            onClick={() => handleRestoreFromArchive(note)}
                            title="Wiederherstellen"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  ))}
                  {renderLoadMore(archive)}
                </div>
              </div>
            </div>
          </CollapsibleContent>
        </Collapsible>
      )}

      {/* Trash Section */}
      {showTrash && (
        <Collapsible
          open={isExpanded}
          onOpenChange={setIsExpanded}
          className={cn("flex min-h-0 flex-col", isExpanded && "flex-1")}
        >
          <CollapsibleTrigger className="flex items-center justify-between w-full px-4 py-2 rounded hover:bg-muted/50 transition-colors">
            <div className="flex items-center gap-2">
              <ChevronDown
                className={cn(
                  "h-4 w-4 transition-transform",
                  !isExpanded && "-rotate-90"
                )}
              />
              <Trash2 className="h-4 w-4 text-muted-foreground" />
              <span className="text-sm font-medium text-muted-foreground">Papierkorb</span>
              <Badge variant="secondary" className="text-xs px-1.5 py-0">
                {trash.items.length}{trash.hasMore ? "+" : ""}
              </Badge>
            </div>
          </CollapsibleTrigger>

          <CollapsibleContent className="min-h-0 flex-1 overflow-hidden">
            <div className="flex h-full flex-col overflow-hidden pt-2">
              <div className="flex items-center gap-2 px-2 pb-2">
                <div className="relative flex-1">
                  <Search className="absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={trashSearch}
                    onChange={(event) => setTrashSearch(event.target.value)}
                    placeholder="Papierkorb durchsuchen..."
                    aria-label="Papierkorb durchsuchen"
                    className="h-8 pl-7 text-xs"
                  />
                </div>
                <Select value={trashFilter} onValueChange={(value) => setTrashFilter(value as NoteArchiveFilter)}>
                  <SelectTrigger className="h-8 w-[9.5rem] text-xs" aria-label="Papierkorb filtern">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Alle</SelectItem>
                    <SelectItem value="expiring">Läuft bald ab</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto">
                <div className="space-y-2 px-2 pb-2">
                  {trash.isError ? (
                    <p className="px-1 py-2 text-xs text-destructive">Papierkorb konnte nicht geladen werden.</p>
                  ) : trash.items.length === 0 ? (
                    <p className="px-1 py-2 text-xs text-muted-foreground">
                      {trash.pending || trash.initialLoading ? "Lädt..." : "Keine Treffer im Papierkorb."}
                    </p>
                  ) : trash.items.map((note) => {
                    const deletedAt = note.deleted_at ?? note.updated_at;
                    const deleteAt = note.permanent_delete_at ?? addDays(new Date(deletedAt), 30).toISOString();
                    const daysRemaining = getDaysRemaining(deleteAt);
                    const isUrgent = daysRemaining <= 3;

                    return (
                      <div
                        key={note.id}
                        className="p-3 rounded-lg border bg-card/50 border-l-4 opacity-75"
                        style={{ borderLeftColor: note.color || "#94a3b8" }}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex-1 min-w-0">
                            {note.title && (
                              <h4 className="font-medium text-sm truncate mb-1 line-through">
                                {note.title}
                              </h4>
                            )}
                            <p className="text-sm text-muted-foreground line-clamp-1">
                              {getPreviewText(note.content)}
                            </p>
                            <div className="flex items-center gap-2 mt-1">
                              <Badge
                                variant={isUrgent ? "destructive" : "secondary"}
                                className="text-xs px-1.5 py-0"
                              >
                                <Clock className="h-3 w-3 mr-1" />
                                {daysRemaining <= 0
                                  ? "Heute"
                                  : `${daysRemaining} ${daysRemaining === 1 ? "Tag" : "Tage"}`}
                              </Badge>
                              <span className="text-xs text-muted-foreground">
                                Gelöscht: {format(new Date(deletedAt), "dd.MM.yyyy", { locale: de })}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-palette-green hover:text-palette-green hover:bg-palette-green/20"
                              onClick={() => handleRestore(note.id)}
                              title="Wiederherstellen"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                            </Button>
                            <Popover>
                              <PopoverTrigger
                                className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "h-7 w-7")}
                                title="Löschdatum ändern"
                              >
                                <CalendarIcon className="h-3.5 w-3.5" />
                              </PopoverTrigger>
                              <PopoverContent className="w-auto p-0" align="end">
                                <Calendar
                                  mode="single"
                                  selected={new Date(deleteAt)}
                                  onSelect={(date) => {
                                    if (date) handleUpdateDeleteDate(note.id, date);
                                  }}
                                  disabled={(date) => date < new Date()}
                                  locale={de}
                                />
                              </PopoverContent>
                            </Popover>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-destructive hover:text-destructive"
                              onClick={() => setConfirmDeleteNote(note)}
                              title="Endgültig löschen"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                  {renderLoadMore(trash)}
                </div>
              </div>
            </div>
          </CollapsibleContent>
        </Collapsible>
      )}

      {/* Confirm Delete Dialog */}
      <AlertDialog
        open={!!confirmDeleteNote}
        onOpenChange={(open) => !open && setConfirmDeleteNote(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Notiz endgültig löschen?</AlertDialogTitle>
            <AlertDialogDescription>
              Diese Aktion kann nicht rückgängig gemacht werden. Die Notiz wird dauerhaft gelöscht.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Abbrechen</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => confirmDeleteNote && handlePermanentDelete(confirmDeleteNote.id)}
            >
              Endgültig löschen
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
