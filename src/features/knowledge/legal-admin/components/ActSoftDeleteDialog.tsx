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

const FALLBACK_ERROR =
  "Die Rechtsvorschrift konnte nicht ausgeblendet werden.";

export interface ActSoftDeleteDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  actTitle: string;
  isPending: boolean;
  /** Blendet die Akte aus; ein abgelehntes Promise zeigt den Fehler. */
  onConfirm: (reason: string) => Promise<void>;
}

/**
 * Soft Delete: blendet die Akte ohne Archivierung aus. Der Dialog hält
 * Begründung und Fehler selbst, damit sie nach dem Schließen nicht in die
 * Nachbaraktionen weiterwirken.
 */
export function ActSoftDeleteDialog({
  open,
  onOpenChange,
  actTitle,
  isPending,
  onConfirm,
}: ActSoftDeleteDialogProps) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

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
          <AlertDialogTitle>Rechtsvorschrift nur ausblenden?</AlertDialogTitle>
          <AlertDialogDescription>
            {actTitle} wird aus Katalog und Suche ausgeblendet, ohne archiviert
            zu werden. Die Akte bleibt mit allen Fassungen, Normen,
            Textmarkierungen, privaten Notizen, Aufgabenbezügen und
            Beobachtungen der Büros erhalten. Über „Wieder einblenden“ lässt
            sich der Zustand jederzeit aufheben; der Purge bleibt der
            endgültige Schritt. Bereits archivierte Akten sind ausgenommen und
            lassen sich wiederherstellen oder endgültig löschen.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <Textarea
          id="soft-delete-reason"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="Begründung für das Ausblenden (3–500 Zeichen)"
          maxLength={500}
          aria-label="Begründung für das Ausblenden"
        />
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
            disabled={isPending || reason.trim().length < 3}
          >
            {isPending ? "Wird ausgeblendet …" : "Nur ausblenden"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
