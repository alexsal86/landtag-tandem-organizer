import { useCallback, useState } from "react";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { countPendingNoteWrites } from "@/features/quick-notes/localCleanup";
import { listLocalDataKeys, type SignOutWarning } from "./localData";
import { lockLocalWrites, unlockLocalWrites } from "./localWriteLock";
import { assessSignOutRisk, prepareSignOut } from "./signOutSequence";
import { SIGN_OUT_RECHECK_NOTE, signOutRiskIncreased, signOutRiskOf } from "./signOutRecheck";

type GuardState = {
  warning: SignOutWarning;
  /** Was die begrenzte Übertragung vorher erreicht hat (oder der Recheck-Hinweis). */
  syncNote: string;
  /** Nach der Bestätigung erneut geprüft; der nächste Klick meldet ab. */
  rechecked: boolean;
  /** Die Schreiber sind für die erneute Prüfung bereits gesperrt. */
  locked: boolean;
};

/**
 * Abmeldung in der richtigen Reihenfolge: zuerst werden wartende Notiz- und
 * Tageszetteländerungen begrenzt übertragen, erst danach wird der **verbleibende**
 * Verlust gezählt. Gewarnt wird vor dem Matrix-Schlüssel ohne bestätigte Kopie,
 * vor noch wartenden Änderungen und vor Entwürfen. `confirm` führt die Abmeldung
 * aus; ohne Warnbedarf läuft sie direkt.
 *
 * Zwischen Anzeige und Bestätigung können weitere Änderungen entstehen – auch in
 * anderen Tabs desselben Browserprofils. Deshalb wird nach der Bestätigung
 * zuerst gesperrt, dann **erneut gezählt**: Hat der Bestand zugenommen, erscheint
 * ein aktualisierter Hinweis, statt mit einer veralteten Warnung zu löschen. Ein
 * Abbruch dieser zweiten Warnung hebt die Sperre wieder auf.
 */
export function useSignOutGuard(userId: string | undefined, confirm: () => Promise<void>) {
  const [state, setState] = useState<GuardState | null>(null);
  const [running, setRunning] = useState(false);

  const countPending = useCallback(
    (): Promise<number | null> => (userId ? countPendingNoteWrites(userId) : Promise.resolve(0)),
    [userId],
  );

  /**
   * Nach der Bestätigung: Schreiber sperren (synchron, damit nichts Neues
   * entsteht), Bestand erneut zählen. Bei Zunahme aktualisiert warnen, sonst
   * abmelden. `shown` ist die zuvor angezeigte Warnung; `null`, wenn keine
   * angezeigt wurde.
   */
  const lockAndRecheck = useCallback(async (shown: SignOutWarning | null, syncNote: string): Promise<void> => {
    if (!userId) {
      await confirm();
      return;
    }
    lockLocalWrites(userId, "Abmeldung bestätigt");
    // Ein unbestätigter Sync bleibt Warnfall und wird beim erneuten Zählen mitgeführt.
    const current = await assessSignOutRisk({
      userId,
      countPendingWrites: countPending,
      syncIncomplete: shown?.syncIncomplete ?? false,
      syncTargets: shown?.syncTargets ?? [],
    });
    if (signOutRiskIncreased(shown ? signOutRiskOf(shown) : null, current.warning)) {
      setState({
        warning: current.warning,
        syncNote: shown ? SIGN_OUT_RECHECK_NOTE : syncNote,
        rechecked: true,
        locked: true,
      });
      return;
    }
    await confirm();
  }, [confirm, countPending, userId]);

  const requestSignOut = useCallback(async () => {
    if (!userId) {
      await confirm();
      return;
    }
    const preparation = await prepareSignOut({
      userId,
      countPendingWrites: () => countPendingNoteWrites(userId),
      keys: listLocalDataKeys,
    });
    if (!preparation.warning.required) {
      // Nichts anzuzeigen – trotzdem sperren und erneut prüfen, ob inzwischen
      // Daten entstanden sind. Dann erscheint die Warnung erst jetzt.
      await lockAndRecheck(null, preparation.sync.note);
      return;
    }
    setState({ warning: preparation.warning, syncNote: preparation.sync.note, rechecked: false, locked: false });
  }, [confirm, lockAndRecheck, userId]);

  const finish = useCallback(async () => {
    if (running) return;
    const shown = state;
    setRunning(true);
    setState(null);
    try {
      if (shown?.rechecked) {
        // Bereits gesperrt und gegen den aktuellen Bestand geprüft.
        await confirm();
        return;
      }
      await lockAndRecheck(shown?.warning ?? null, shown?.syncNote ?? "");
    } finally {
      setRunning(false);
    }
  }, [confirm, lockAndRecheck, running, state]);

  const close = useCallback(() => {
    // Eine Sperre, die nur für die zweite Prüfung gesetzt wurde, wieder freigeben.
    if (state?.locked) unlockLocalWrites();
    setState(null);
  }, [state]);

  const dialog = (
    <AlertDialog open={state !== null} onOpenChange={open => { if (!open && !running) close(); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{state?.warning.title ?? "Abmelden?"}</AlertDialogTitle>
          <AlertDialogDescription>
            {state?.syncNote ? <span className="block text-muted-foreground">{state.syncNote}</span> : null}
            {state?.warning.description ?? ""}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={running} onClick={close}>Abbrechen</AlertDialogCancel>
          <AlertDialogAction
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            disabled={running}
            onClick={() => { void finish(); }}
          >
            {state?.warning.confirmLabel ?? "Trotzdem abmelden"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
  return { requestSignOut, dialog };
}
