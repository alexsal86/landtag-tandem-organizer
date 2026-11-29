import { useCallback, useState } from "react";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { countPendingNoteWrites } from "@/features/quick-notes/localCleanup";
import { listLocalDataKeys, type SignOutWarning } from "./localData";
import { prepareSignOut } from "./signOutSequence";

type GuardState = {
  warning: SignOutWarning;
  /** Was die begrenzte Übertragung vorher erreicht hat. */
  syncNote: string;
};

/**
 * Abmeldung in der richtigen Reihenfolge: zuerst werden wartende Notiz- und
 * Tageszetteländerungen begrenzt übertragen, erst danach wird der **verbleibende**
 * Verlust gezählt. Gewarnt wird vor dem Matrix-Schlüssel ohne bestätigte Kopie,
 * vor noch wartenden Änderungen und vor Entwürfen. `confirm` führt die Abmeldung
 * aus; ohne Warnbedarf läuft sie direkt.
 */
export function useSignOutGuard(userId: string | undefined, confirm: () => Promise<void>) {
  const [state, setState] = useState<GuardState | null>(null);
  const [running, setRunning] = useState(false);

  const requestSignOut = useCallback(async () => {
    if (!userId) {
      await confirm();
      return;
    }
    const preparation = await prepareSignOut({
      userId,
      countPendingWrites: () => countPendingNoteWrites(userId).catch(() => 0),
      keys: listLocalDataKeys,
    });
    if (!preparation.warning.required) {
      await confirm();
      return;
    }
    setState({ warning: preparation.warning, syncNote: preparation.sync.note });
  }, [userId, confirm]);

  const finish = useCallback(async () => {
    if (running) return;
    setRunning(true);
    try {
      await confirm();
    } finally {
      setRunning(false);
    }
  }, [confirm, running]);

  const dialog = (
    <AlertDialog open={state !== null} onOpenChange={open => { if (!open && !running) setState(null); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{state?.warning.title ?? "Abmelden?"}</AlertDialogTitle>
          <AlertDialogDescription>
            {state?.syncNote ? <span className="block text-muted-foreground">{state.syncNote}</span> : null}
            {state?.warning.description ?? ""}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={running}>Abbrechen</AlertDialogCancel>
          <AlertDialogAction
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            disabled={running}
            onClick={() => { setState(null); void finish(); }}
          >
            {state?.warning.confirmLabel ?? "Trotzdem abmelden"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
  return { requestSignOut, dialog };
}
