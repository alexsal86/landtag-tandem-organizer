import { useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { WorkspaceToolbar } from "@/components/layout/WorkspaceToolbar";
import { OnboardingChecklistCard } from "@/components/onboarding/OnboardingChecklistCard";
import { ErrorBoundary } from "@/components/shared/ErrorBoundary";
import { Button } from "@/components/ui/button";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { QuickNotesWorkspace } from "@/features/quick-notes/components/QuickNotesWorkspace";
import { purgeLocalUserData } from "@/features/privacy/localCleanup";
import { useAuth } from "@/hooks/useAuth";
import { removePendingCleanup } from "@/features/privacy/pendingCleanup";
import { trackPageVisit } from "@/hooks/useRecentlyVisited";
import { notify } from "@/lib/notify";
import { getErrorMessage } from "@/utils/errorHandler";

/**
 * Eigene Notizseite. Alle Notiz-Deep-Links (Benachrichtigungen, Tageszettel,
 * Suche) landen hier; ?highlight=<noteId> hebt die Zielnotiz hervor.
 */
export default function QuickNotes() {
  const { user } = useAuth();
  const client = useQueryClient();
  const [purgeOpen, setPurgeOpen] = useState(false);
  const [purging, setPurging] = useState(false);

  useEffect(() => {
    trackPageVisit("notes", "Notizen", "StickyNote", "/notes");
  }, []);

  const purge = async () => {
    if (!user?.id) return;
    setPurging(true);
    try {
      const result = await purgeLocalUserData(user.id);
      client.removeQueries({ queryKey: ["quick-notes"] });
      setPurgeOpen(false);
      const further = result.entries.reduce((sum, entry) => sum + entry.removed, 0);
      notify.success(`Lokale Daten gelöscht: ${result.notes.snapshotScopes} Arbeitsbereiche, ${result.notes.outboxWrites} wartende Änderungen, ${result.notes.drafts} Entwürfe, ${further} weitere Bestände, ${result.matrixStores} Matrix-Speicher.`);
      if (result.notesError) {
        // Ein ausstehender Auftrag bleibt dann für den nächsten Start stehen.
        notify.warning("Die Notiz-Kopie konnte nicht vollständig gelöscht werden.", { description: result.notesError });
      } else {
        removePendingCleanup(user.id);
      }
    } catch (error) {
      notify.error(getErrorMessage(error));
    } finally {
      setPurging(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-8rem)] w-full">
      <WorkspaceToolbar
        className="mx-auto w-full max-w-6xl pb-0"
        actions={user?.id ? (
          <Button type="button" variant="ghost" size="sm" onClick={() => setPurgeOpen(true)}
            title="Entfernt Offline-Kopien, Entwürfe, Matrix-Zugang, Tageszettel, Suchverlauf und weitere lokale Bestände aus diesem Browser">
            <Trash2 aria-hidden="true" />
            <span className="hidden lg:inline">Lokale Kopie löschen</span>
          </Button>
        ) : undefined}
      >
        <div className="min-w-0">
          <h1 className="text-lg font-semibold text-foreground">Notizen</h1>
          <p className="text-sm text-muted-foreground">
            Schnell erfassen, wiederfinden und mit Aufgabe, Vorgang oder Jour fixe verknüpfen.
          </p>
        </div>
      </WorkspaceToolbar>
      <div className="mx-auto w-full max-w-6xl px-4 py-6 md:px-6 lg:px-8">
        <OnboardingChecklistCard className="mb-4" />
        <ErrorBoundary fallbackMessage="Notizen konnten nicht geladen werden. Bitte die Seite neu laden.">
          <QuickNotesWorkspace />
        </ErrorBoundary>
      </div>
      <AlertDialog open={purgeOpen} onOpenChange={open => { if (!purging) setPurgeOpen(open); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Lokale Daten von diesem Gerät löschen?</AlertDialogTitle>
            <AlertDialogDescription>
              Entfernt aus diesem Browser: die Offline-Kopien aller Arbeitsbereiche, noch nicht übertragene Änderungen, gespeicherte Entwürfe, den Matrix-Wiederherstellungsschlüssel samt Matrix-Schlüsselspeicher, Tageszettel-Kopien (auch ältere ohne Kontobezug), letzte Suchbegriffe, zuletzt besuchte Seiten und den eigenen Benachrichtigungston. Die Daten in den Arbeitsbereichen bleiben erhalten. Auf einem geteilten oder verlorenen Gerät ist das der richtige Schritt; melde dich danach ab.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={purging}>Abbrechen</AlertDialogCancel>
            <AlertDialogAction disabled={purging} className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={event => { event.preventDefault(); void purge(); }}>
              {purging ? "Wird gelöscht…" : "Lokale Kopie löschen"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
