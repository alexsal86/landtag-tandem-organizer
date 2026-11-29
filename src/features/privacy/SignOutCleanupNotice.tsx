import { ShieldAlert, Loader2, CheckCircle2, Trash2, Info } from "lucide-react";
import { useState } from "react";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { describeForcedSignOutLoss } from "./forcedSignOutPolicy";
import { cleanupNoticeKind, describeCleanupRemainder, SIGN_OUT_CLEANUP_STEP_LABELS } from "./signOutCleanupReport";

/**
 * Meldet nach der Abmeldung, dass lokale Daten auf dem Gerät zurückgeblieben
 * sind, und bietet eine erneute Bereinigung an. Die Meldung erscheint auch nach
 * dem Ende der Sitzung, weil `AuthProvider` oberhalb der Anmeldung lebt.
 *
 * Drei Fälle (`cleanupNoticeKind`):
 * - `leftover`: Bestände blieben liegen – mit „Erneut bereinigen“,
 * - `session-ended`: Die Sitzung endete ohne Abmeldung und ungesendete
 *   Änderungen wurden nach der Richtlinie verworfen – nur zur Kenntnis, denn
 *   ohne Sitzung gibt es nichts zu wiederholen,
 * - `completed`: Alles gelöscht, kurze Bestätigung.
 */
export function SignOutCleanupNotice(): React.JSX.Element | null {
  const { signOutCleanup, retrySignOutCleanup, dismissSignOutCleanup } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!signOutCleanup) return null;

  const retry = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await retrySignOutCleanup();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Die Bereinigung konnte nicht erneut ausgeführt werden.");
    } finally {
      setBusy(false);
    }
  };

  const kind = cleanupNoticeKind(signOutCleanup);
  const loss = signOutCleanup.loss;
  const shownKeys = signOutCleanup.remaining.slice(0, 6);

  return (
    <AlertDialog open>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="flex items-center gap-2">
            {kind === "completed" && <><CheckCircle2 className="h-5 w-5 text-palette-green" aria-hidden="true" /> Bereinigung abgeschlossen</>}
            {kind === "session-ended" && <><Info className="h-5 w-5 text-muted-foreground" aria-hidden="true" /> {loss?.title ?? "Sitzung beendet"}</>}
            {kind === "leftover" && <><ShieldAlert className="h-5 w-5 text-destructive" aria-hidden="true" /> Lokale Daten blieben zurück</>}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {kind === "completed"
              ? "Alle lokalen Bestände dieses Kontos sind jetzt von diesem Gerät entfernt."
              : null}
            {kind === "session-ended" ? (loss?.description ?? "Die Sitzung wurde beendet und die lokalen Bestände entfernt.") : null}
            {kind === "leftover"
              ? "Die Abmeldung ist abgeschlossen, aber nicht alle lokalen Bestände dieses Kontos konnten gelöscht werden. "
                + "Auf diesem Gerät liegen weiterhin Daten aus der Sitzung. Bereinige erneut; wenn es weiter fehlschlägt, "
                + "lösche die Browserdaten für diese Seite."
              : null}
          </AlertDialogDescription>
        </AlertDialogHeader>

        {kind === "leftover" ? (
          <div className="space-y-2 text-sm">
            <p className="text-muted-foreground">{describeCleanupRemainder(signOutCleanup)}</p>
            {shownKeys.length > 0 ? (
              <ul className="list-disc space-y-1 pl-4 font-mono text-xs text-muted-foreground">
                {shownKeys.map(key => <li key={key}>{key}</li>)}
                {signOutCleanup.remaining.length > shownKeys.length ? (
                  <li>… und {signOutCleanup.remaining.length - shownKeys.length} weitere</li>
                ) : null}
              </ul>
            ) : null}
            {signOutCleanup.failures.length > 0 ? (
              <ul className="list-disc space-y-1 pl-4 text-xs text-destructive">
                {signOutCleanup.failures.map((failure, index) => (
                  <li key={`${failure.step}-${index}`}>
                    <span className="font-medium">{SIGN_OUT_CLEANUP_STEP_LABELS[failure.step]}:</span> {failure.message}
                  </li>
                ))}
              </ul>
            ) : null}
            <p className="text-xs text-muted-foreground">Versuch {signOutCleanup.attempts}.</p>
          </div>
        ) : null}

        {kind === "session-ended" && loss ? (
          <p className="text-sm text-muted-foreground">{describeForcedSignOutLoss(loss)}</p>
        ) : null}

        {error ? <p className="text-sm text-destructive">{error}</p> : null}

        <AlertDialogFooter>
          <Button type="button" variant="outline" onClick={dismissSignOutCleanup} disabled={busy}>
            Schließen
          </Button>
          {kind === "leftover" ? (
            <Button type="button" onClick={() => void retry()} disabled={busy}>
              {busy ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Trash2 aria-hidden="true" />}
              Erneut bereinigen
            </Button>
          ) : null}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
