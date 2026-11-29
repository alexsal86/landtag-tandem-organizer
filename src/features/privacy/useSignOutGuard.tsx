import { useCallback, useState } from "react";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { countPendingNoteWrites } from "@/features/quick-notes/localCleanup";
import { countPendingDaySlips, listLocalDataKeys, planSignOutWarning, type SignOutWarning } from "./localData";

/**
 * Prüft vor dem Abmelden, ob lokale Bestände unwiederbringlich verschwinden –
 * vor allem der Matrix-Wiederherstellungsschlüssel, ohne den verschlüsselte
 * Nachrichten nach dem Löschen nicht mehr lesbar sind. `confirm` führt die
 * Abmeldung aus; ohne Warnbedarf läuft sie direkt. Der Hinweis ist bewusst
 * bestätigungspflichtig und nicht wegklickbar.
 */
export function useSignOutGuard(userId: string | undefined, confirm: () => Promise<void>) {
  const [warning, setWarning] = useState<SignOutWarning | null>(null);
  const requestSignOut = useCallback(async () => {
    if (!userId) {
      await confirm();
      return;
    }
    const pendingWrites = await countPendingNoteWrites(userId).catch(() => 0);
    const daySlips = countPendingDaySlips(userId);
    const plan = planSignOutWarning({
      keys: listLocalDataKeys(),
      userId,
      pendingWrites,
      pendingDaySlipDays: daySlips.days,
      pendingDaySlipSettings: daySlips.settingsDirty,
    });
    if (!plan.required) {
      await confirm();
      return;
    }
    setWarning(plan);
  }, [userId, confirm]);
  const dialog = (
    <AlertDialog open={warning !== null} onOpenChange={open => { if (!open) setWarning(null); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{warning?.title ?? "Abmelden?"}</AlertDialogTitle>
          <AlertDialogDescription>{warning?.description ?? ""}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Abbrechen</AlertDialogCancel>
          <AlertDialogAction
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            onClick={() => { setWarning(null); void confirm(); }}
          >
            {warning?.confirmLabel ?? "Trotzdem abmelden"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
  return { requestSignOut, dialog };
}
