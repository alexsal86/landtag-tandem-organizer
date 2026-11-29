import { useState } from "react";
import { AlertTriangle, Loader2, Search, ShieldAlert, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { debugConsole } from "@/utils/debugConsole";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  canConfirmLegacyRevocation,
  failedLegacyRevocationOutcomes,
  legacyRevocationDryRunText,
  legacyRevocationNeedsAttention,
  legacyRevocationRequest,
  legacyRevocationResultText,
  parseLegacyRevocationReport,
  type LegacyRevocationReport,
} from "@/features/privacy/legacyMatrixRevocation";

/**
 * Superadmin-Aktion für den Matrix-Altbestand: erst zählen (Trockenlauf), dann
 * nach ausdrücklicher Bestätigung widerrufen und das Ergebnis melden. Der
 * echte Widerruf wird nur angeboten, wenn der Trockenlauf mindestens ein
 * belastetes Token gefunden hat.
 */
export function LegacyMatrixRevocationCard(): React.JSX.Element {
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<LegacyRevocationReport | null>(null);
  const [result, setResult] = useState<LegacyRevocationReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const run = async (dryRun: boolean): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const { data, error: invokeError } = await supabase.functions.invoke("manage-tenant-user", {
        body: legacyRevocationRequest(dryRun),
      });
      if (invokeError) throw invokeError;
      const payload = data as { success?: boolean; error?: string; report?: unknown } | null;
      if (!payload?.success) {
        throw new Error(payload?.error || "Der Widerruf konnte nicht ausgeführt werden.");
      }
      // Der Server antwortet auch bei einem Auflistungsfehler mit `success`,
      // aber ohne Bericht; seinen Fehlertext zeigen statt eines Sammeltexts.
      const serverError = (payload.report as { error?: unknown } | null)?.error;
      if (typeof serverError === "string" && serverError) throw new Error(serverError);
      const report = parseLegacyRevocationReport(payload.report);
      if (!report) throw new Error("Der Server lieferte keinen verwertbaren Bericht.");
      if (dryRun) {
        setPreview(report);
        setResult(null);
      } else {
        setPreview(null);
        setResult(report);
      }
    } catch (caught) {
      debugConsole.error("Matrix-Altbestand:", caught);
      setError(caught instanceof Error ? caught.message : "Der Widerruf konnte nicht ausgeführt werden.");
    } finally {
      setBusy(false);
    }
  };

  const failures = result ? failedLegacyRevocationOutcomes(result) : [];
  const attention = result ? legacyRevocationNeedsAttention(result) : false;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ShieldAlert className="h-5 w-5" aria-hidden="true" />
          Matrix-Altbestand
        </CardTitle>
        <CardDescription>
          Tokens aus der Zeit der büroweit lesbaren Profilspalte gelten als belastet und werden von der
          Anwendung nicht mehr benutzt. Der Trockenlauf zählt sie nur; der echte Widerruf meldet jeden
          Token am Homeserver ab und entfernt erst danach die Zeile.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <Button type="button" variant="outline" onClick={() => void run(true)} disabled={busy}>
          {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : <Search className="mr-2 h-4 w-4" aria-hidden="true" />}
          Trockenlauf starten
        </Button>

        {error ? <p className="text-sm text-destructive">{error}</p> : null}

        {preview ? (
          <div className="space-y-3 rounded-md border p-4">
            <p className="text-sm font-medium">{legacyRevocationDryRunText(preview)}</p>
            <p className="text-xs text-muted-foreground">
              Es wurde nichts abgemeldet oder gelöscht. Der echte Widerruf ist endgültig: ein bereits
              kopierter Token ist danach am Homeserver ungültig.
            </p>
            <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
              <AlertDialogTrigger asChild>
                <Button
                  type="button"
                  className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                  disabled={busy || !canConfirmLegacyRevocation(preview)}
                >
                  <Trash2 className="mr-2 h-4 w-4" aria-hidden="true" />
                  Jetzt widerrufen ({preview.candidates})
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle className="flex items-center gap-2">
                    <AlertTriangle className="h-5 w-5 text-destructive" aria-hidden="true" />
                    {preview.candidates} belastete{preview.candidates === 1 ? "s Token" : " Tokens"} widerrufen?
                  </AlertDialogTitle>
                  <AlertDialogDescription>
                    Jeder dieser Zugänge wird am Homeserver abgemeldet und die Zeile erst danach entfernt.
                    Das lässt sich nicht rückgängig machen; betroffene Personen müssen sich neu anmelden.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel disabled={busy}>Abbrechen</AlertDialogCancel>
                  <AlertDialogAction
                    className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                    onClick={() => {
                      setConfirmOpen(false);
                      void run(false);
                    }}
                    disabled={busy}
                  >
                    Widerruf starten
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        ) : null}

        {result ? (
          <div className="space-y-2 rounded-md border p-4">
            <p className={`text-sm font-medium ${attention ? "text-destructive" : ""}`}>
              {attention ? "Widerruf mit Resten" : "Widerruf abgeschlossen"}
            </p>
            <p className="text-sm">
              {result.candidates} belastete{result.candidates === 1 ? "s Token" : " Tokens"} geprüft:{" "}
              {legacyRevocationResultText(result)}.
            </p>
            {attention ? (
              <p className="text-xs text-muted-foreground">
                Liegen gebliebene Zeilen lassen sich erneut widerrufen; der nächste Lauf versucht es noch einmal.
              </p>
            ) : null}
            {failures.length > 0 ? (
              <ul className="list-disc space-y-1 pl-4 text-xs text-destructive">
                {failures.slice(0, 5).map(outcome => (
                  <li key={`${outcome.tenantId}-${outcome.error ?? "fehler"}`}>
                    Arbeitsbereich {outcome.tenantId}: {outcome.error ?? "unbekannter Fehler"}
                  </li>
                ))}
                {failures.length > 5 ? <li>… und {failures.length - 5} weitere</li> : null}
              </ul>
            ) : null}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
