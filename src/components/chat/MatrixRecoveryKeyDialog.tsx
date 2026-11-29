import { useState } from "react";
import { Check, Copy, KeyRound, Loader2, RefreshCw } from "lucide-react";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RECOVERY_PASSPHRASE_MIN_LENGTH, recoveryPassphraseError } from "@/features/privacy/localData";
import type { RecoveryBackupCheck } from "@/features/privacy/matrixBackupVerification";
import type { MatrixRecoveryKeySetup } from "@/contexts/matrix/types";

export type MatrixRecoveryKeyDialogProps = {
  setup: MatrixRecoveryKeySetup;
  onCreate: (passphrase?: string) => Promise<void>;
  /** Prüft die Sicherung technisch (Secret Storage, Rücklesetest, Key Backup). */
  onVerify: () => Promise<RecoveryBackupCheck>;
  onConfirm: () => Promise<void>;
  onDismiss: () => void;
};

/**
 * Zeigt den Matrix-Wiederherstellungsschlüssel genau einmal – nachdem er
 * erzeugt wurde – und verlangt eine Bestätigung, dass eine zweite Kopie
 * existiert. Ohne Kopie wäre der Zugang zu verschlüsselten Nachrichten nach dem
 * Abmelden unwiederbringlich verloren, deshalb entsteht der Schlüssel nicht
 * mehr still im Hintergrund.
 *
 * „Ich habe eine Kopie“ ist keine bloße Angabe mehr: Der Dialog zeigt das
 * Ergebnis der technischen Prüfung (Secret Storage bereit, gespeicherte
 * Geheimnisse mit diesem Schlüssel lesbar, Schlüsselsicherung vertrauenswürdig)
 * und lässt erst dann bestätigen.
 *
 * „Später“ schließt nur den Hinweis: Der Schlüssel bleibt dann unbestätigt und
 * die Abmeldung warnt weiterhin davor.
 */
export function MatrixRecoveryKeyDialog({ setup, onCreate, onVerify, onConfirm, onDismiss }: MatrixRecoveryKeyDialogProps) {
  const [passphrase, setPassphrase] = useState("");
  const [askPassphrase, setAskPassphrase] = useState(false);
  const [busy, setBusy] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [check, setCheck] = useState<RecoveryBackupCheck | null>(setup.verification ?? null);

  const create = async (withPassphrase: boolean) => {
    setError(null);
    if (withPassphrase) {
      const message = recoveryPassphraseError(passphrase);
      if (message) {
        setError(message);
        return;
      }
    }
    setBusy(true);
    try {
      await onCreate(withPassphrase ? passphrase.trim() : undefined);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Der Schlüssel konnte nicht erzeugt werden.");
    } finally {
      setBusy(false);
    }
  };

  const recheck = async () => {
    setVerifying(true);
    setError(null);
    try {
      const result = await onVerify();
      setCheck(result);
      if (!result.ok) setError(result.problems[0] ?? "Die Sicherung ist noch nicht bestätigt.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Die Sicherung konnte nicht geprüft werden.");
    } finally {
      setVerifying(false);
    }
  };

  const confirm = async () => {
    setError(null);
    setBusy(true);
    try {
      await onConfirm();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Die Sicherung ist nicht bestätigt.");
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    if (!setup.recoveryKey) return;
    try {
      await navigator.clipboard.writeText(setup.recoveryKey);
      setCopied(true);
    } catch {
      setError("Kopieren war nicht möglich – bitte den Schlüssel von Hand abschreiben.");
    }
  };

  const verified = check?.ok === true;
  const blocked = check !== null && !check.ok;

  return (
    <AlertDialog open>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {setup.recoveryKey ? "Wiederherstellungsschlüssel sichern" : "Matrix-Wiederherstellungsschlüssel anlegen"}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {setup.recoveryKey
              ? "Dieser Schlüssel entsperrt verschlüsselte Nachrichten auf einem neuen Gerät. Er wird nur jetzt angezeigt: "
                + "Kopiere ihn oder lege ihn sicher ab. Ohne zweite Kopie bleiben verschlüsselte Nachrichten nach dem Abmelden verloren."
              : "Für verschlüsselte Nachrichten braucht dein Konto einen Wiederherstellungsschlüssel. Er wird genau einmal "
                + "angezeigt, damit du ihn sichern kannst. Du kannst ihn zufällig erzeugen oder aus einer Passphrase ableiten, "
                + "die du dir merkst."}
          </AlertDialogDescription>
        </AlertDialogHeader>

        {setup.recoveryKey ? (
          <div className="space-y-3">
            <code className="block max-h-40 overflow-auto break-all rounded-md bg-muted p-3 font-mono text-sm">
              {setup.recoveryKey}
            </code>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="outline" onClick={() => void copy()}>
                {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
                {copied ? "Kopiert" : "Kopieren"}
              </Button>
              <span className="text-xs text-muted-foreground">
                {setup.fromPassphrase
                  ? "Zusätzlich gilt die von dir gewählte Passphrase."
                  : "Die Passphrase-Option entfällt, sobald der Schlüssel erzeugt ist."}
              </span>
            </div>

            {verified ? (
              <p className="text-xs text-palette-green">
                Sicherung geprüft: Secret Storage ist bereit, die gespeicherten Geheimnisse lassen sich mit diesem
                Schlüssel lesen und die Schlüsselsicherung ist vertrauenswürdig.
              </p>
            ) : (
              <div className="space-y-2 rounded-md border border-destructive/40 bg-destructive/5 p-3">
                <p className="text-xs font-medium text-destructive">
                  {blocked ? "Die Sicherung ist noch nicht bestätigt:" : "Die Sicherung wird geprüft."}
                </p>
                {blocked ? (
                  <ul className="list-disc space-y-1 pl-4 text-xs text-destructive">
                    {check?.problems.map(problem => <li key={problem}>{problem}</li>)}
                  </ul>
                ) : null}
                <Button type="button" variant="outline" size="sm" onClick={() => void recheck()} disabled={verifying || busy}>
                  {verifying ? <Loader2 className="animate-spin" aria-hidden="true" /> : <RefreshCw aria-hidden="true" />}
                  Erneut prüfen
                </Button>
              </div>
            )}
          </div>
        ) : askPassphrase ? (
          <div className="space-y-2">
            <Label htmlFor="matrix-recovery-passphrase">Passphrase</Label>
            <Input
              id="matrix-recovery-passphrase"
              type="password"
              autoComplete="new-password"
              value={passphrase}
              onChange={event => { setPassphrase(event.target.value); setError(null); }}
              placeholder={`Mindestens ${RECOVERY_PASSPHRASE_MIN_LENGTH} Zeichen`}
            />
            <p className="text-xs text-muted-foreground">
              Die Passphrase bleibt nur bei dir. Aus ihr entsteht derselbe Schlüssel – ohne sie und ohne die Kopie des
              Schlüssels gibt es keinen Zugang mehr.
            </p>
          </div>
        ) : null}

        {error ? <p className="text-sm text-destructive">{error}</p> : null}

        <AlertDialogFooter>
          <Button type="button" variant="ghost" onClick={onDismiss} disabled={busy}>
            Später
          </Button>
          {setup.recoveryKey ? (
            <Button type="button" onClick={() => void confirm()} disabled={busy || verifying || blocked}>
              <Check aria-hidden="true" />
              Ich habe eine Kopie
            </Button>
          ) : askPassphrase ? (
            <>
              <Button type="button" variant="outline" onClick={() => { setAskPassphrase(false); setError(null); }} disabled={busy}>
                Zurück
              </Button>
              <Button type="button" onClick={() => void create(true)} disabled={busy}>
                Schlüssel aus Passphrase erzeugen
              </Button>
            </>
          ) : (
            <>
              <Button type="button" variant="outline" onClick={() => setAskPassphrase(true)} disabled={busy}>
                <KeyRound aria-hidden="true" />
                Passphrase verwenden
              </Button>
              <Button type="button" onClick={() => void create(false)} disabled={busy}>
                Zufälligen Schlüssel erzeugen
              </Button>
            </>
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
