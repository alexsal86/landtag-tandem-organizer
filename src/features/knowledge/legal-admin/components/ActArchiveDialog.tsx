import { useState } from "react";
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
import { Textarea } from "@/components/ui/textarea";
import { countLabel, type ActUsageView } from "./usageCounts";

const FALLBACK_ERROR = "Die Rechtsvorschrift konnte nicht archiviert werden.";

export interface ActArchiveDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  actTitle: string;
  usage: ActUsageView;
  isPending: boolean;
  /** Führt die Archivierung aus; ein abgelehntes Promise zeigt den Fehler. */
  onConfirm: (reason: string) => Promise<void>;
}

/**
 * Archivierung samt Begründung. Der Dialog zählt vor dem Ausblenden die
 * bestehenden Bezüge und hält Begründung und Fehler selbst, statt sie mit
 * anderen Aktionen zu teilen.
 */
export function ActArchiveDialog({
  open,
  onOpenChange,
  actTitle,
  usage,
  isPending,
  onConfirm,
}: ActArchiveDialogProps) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const usageCounts = usage.data;
  const reasonValid = reason.trim().length >= 3 && reason.trim().length <= 500;

  const changeOpen = (next: boolean) => {
    onOpenChange(next);
    if (!next) {
      setReason("");
      setError(null);
    }
  };

  const runConfirm = async () => {
    setError(null);
    try {
      await onConfirm(reason.trim());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : FALLBACK_ERROR);
      return;
    }
    changeOpen(false);
  };

  return (
    <AlertDialog open={open} onOpenChange={changeOpen}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Rechtsvorschrift archivieren?</AlertDialogTitle>
          <AlertDialogDescription>
            {actTitle} wird aus dem öffentlichen Katalog und der
            Verknüpfungssuche ausgeblendet. Die Akte bleibt mit allen
            Fassungen, Normen, Verknüpfungen, Fragen, Anmerkungen und
            Protokollen vollständig erhalten und kann jederzeit
            wiederhergestellt werden.
          </AlertDialogDescription>
        </AlertDialogHeader>

        {usage.isLoading ? (
          <p className="text-sm text-muted-foreground">
            Bestehende Verknüpfungen werden gezählt …
          </p>
        ) : usage.isError ? (
          <p className="text-sm text-muted-foreground">
            Die Zahl der bestehenden Verknüpfungen konnte nicht geladen werden.
            Die Archivierung ändert keine Verknüpfungen oder Inhalte.
          </p>
        ) : usageCounts ? (
          <div className="space-y-1 rounded-md border p-3 text-sm">
            <p className="font-medium">Bestehende Inhalte bleiben erhalten</p>
            <p className="text-muted-foreground">
              {countLabel(usageCounts.links, "Wissensbezug", "Wissensbezüge")},{" "}
              {countLabel(
                usageCounts.proceedings,
                "Vorgangszuordnung",
                "Vorgangszuordnungen",
              )}
              , {countLabel(usageCounts.questions, "Frage", "Fragen")} und{" "}
              {countLabel(usageCounts.comments, "Anmerkung", "Anmerkungen")}.
            </p>
          </div>
        ) : null}

        <div className="space-y-2">
          <label htmlFor="archive-reason" className="text-sm font-medium">
            Begründung
          </label>
          <Textarea
            id="archive-reason"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="z. B. Gesetz außer Kraft getreten"
            maxLength={500}
            rows={3}
          />
          <p className="text-xs text-muted-foreground">
            3–500 Zeichen. Die Begründung wird nur in der Verwaltung angezeigt.
          </p>
        </div>

        {error ? (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        ) : null}
        <AlertDialogFooter>
          <AlertDialogCancel>Abbrechen</AlertDialogCancel>
          <AlertDialogAction
            onClick={(event) => {
              event.preventDefault();
              void runConfirm();
            }}
            disabled={isPending || !reasonValid}
          >
            {isPending ? "Archivieren …" : "Archivieren"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
