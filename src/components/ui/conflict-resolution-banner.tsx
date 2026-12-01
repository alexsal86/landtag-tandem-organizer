import { useEffect, useState, type ReactNode } from "react";
import { AlertTriangle, ArrowLeftRight, CloudDownload, Copy } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { notify } from "@/lib/notify";
import { cn } from "@/lib/utils";

export interface ConflictComparison {
  /** Bezeichnung der lokalen Fassung. */
  localLabel?: string;
  /** Bezeichnung des Serverstands. */
  serverLabel?: string;
  /** Lokaler Text oder lesbare Zusammenfassung. */
  local: string;
  /** Text des aktuellen Serverstands. */
  server: string;
  /** Zusätzlicher Hinweis über den beiden Spalten. */
  note?: string;
}

export interface ConflictResolutionBannerProps {
  title?: string;
  description: ReactNode;
  /** Lädt den Serverstand und verwirft dabei die lokale Fassung. */
  onLoadServer: () => void | Promise<void>;
  /** Sichert die lokale Fassung als Kopie, bevor der Serverstand geladen wird. */
  onSaveCopy: () => void | Promise<void>;
  /**
   * Öffnet den Vergleich. Wird ein Vergleich zurückgegeben, zeigt der Banner
   * ihn in einem Dialog; alternativ kann die Funktion einen eigenen Dialog
   * öffnen und nichts zurückgeben.
   */
  onCompare?: () => void | Promise<ConflictComparison | void>;
  /** Vorab geladener Vergleich, falls der Aufrufer ihn bereits kennt. */
  comparison?: ConflictComparison | null;
  /** Blockiert alle Aktionen, z. B. während der Serverstand lädt. */
  busy?: boolean;
  className?: string;
}

type BusyAction = "copy" | "compare" | "load";

const EMPTY_COMPARISON_TEXT = "Keine Fassung vorhanden.";

/**
 * Inline-Auflösung für parallele Änderungen. Der Banner nennt die Wirkung,
 * sichert zuerst die lokale Fassung, bietet – wenn fachlich möglich – einen
 * Vergleich an und lädt erst danach den Serverstand.
 */
export function ConflictResolutionBanner({
  title = "Parallel geändert",
  description,
  onLoadServer,
  onSaveCopy,
  onCompare,
  comparison: knownComparison = null,
  busy = false,
  className,
}: ConflictResolutionBannerProps) {
  const [busyAction, setBusyAction] = useState<BusyAction | null>(null);
  const [feedback, setFeedback] = useState("");
  const [comparison, setComparison] = useState<ConflictComparison | null>(knownComparison);
  const [comparisonOpen, setComparisonOpen] = useState(false);

  useEffect(() => {
    if (knownComparison) setComparison(knownComparison);
  }, [knownComparison]);

  const run = async (action: BusyAction, task: () => void | Promise<void>, success?: string) => {
    if (busy || busyAction) return;
    setBusyAction(action);
    setFeedback("");
    try {
      await task();
      if (success) setFeedback(success);
    } catch (error) {
      notify.actionError(action === "load" ? "Serverstand laden" : "Lokale Fassung sichern", {
        error,
        impact: action === "load"
          ? "Der lokale Stand bleibt erhalten; der Serverstand wurde nicht geladen."
          : "Die lokale Fassung bleibt erhalten, wurde aber nicht als Kopie gesichert.",
        nextStep: "Versuchen Sie es erneut; bei anhaltendem Problem laden Sie die Ansicht neu.",
        recovery: "none",
      });
    } finally {
      setBusyAction(null);
    }
  };

  const compare = async () => {
    if (comparison) {
      setComparisonOpen(true);
      return;
    }
    if (!onCompare || busy || busyAction) return;

    setBusyAction("compare");
    setFeedback("");
    try {
      const next = await onCompare();
      if (next) {
        setComparison(next);
        setComparisonOpen(true);
      }
    } catch (error) {
      notify.actionError("Konfliktvergleich", {
        error,
        impact: "Die beiden Fassungen konnten nicht gegenübergestellt werden.",
        nextStep: "Versuchen Sie es erneut oder laden Sie den Serverstand.",
        recovery: "none",
      });
    } finally {
      setBusyAction(null);
    }
  };

  const disabled = busy || busyAction !== null;

  return (
    <section
      className={cn("rounded-md border border-destructive/50 bg-destructive/5 p-3 text-sm", className)}
      aria-label="Konflikt lösen"
    >
      <div className="flex items-start gap-2" role="alert" aria-live="assertive">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
        <div className="min-w-0 space-y-1">
          <p className="font-medium text-destructive">{title}</p>
          <div className="text-muted-foreground">{description}</div>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => void run("copy", onSaveCopy, "Kopie gesichert")}
          disabled={disabled}
        >
          <Copy className="mr-1 h-4 w-4" aria-hidden="true" />
          Meine Fassung als Kopie sichern
        </Button>
        {onCompare && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void compare()}
            disabled={disabled}
          >
            <ArrowLeftRight className="mr-1 h-4 w-4" aria-hidden="true" />
            Vergleich anzeigen
          </Button>
        )}
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => void run("load", onLoadServer, "Serverstand geladen")}
          disabled={disabled}
          title="Die lokale Fassung wird dabei verworfen."
        >
          <CloudDownload className="mr-1 h-4 w-4" aria-hidden="true" />
          Serverstand laden
        </Button>
      </div>

      {feedback && <p role="status" className="mt-2 text-xs text-muted-foreground">{feedback}</p>}

      <Dialog open={comparisonOpen} onOpenChange={setComparisonOpen}>
        <DialogContent className="max-w-4xl">
          <DialogHeader>
            <DialogTitle>Konfliktvergleich</DialogTitle>
            <DialogDescription>
              {comparison?.note ?? "Lokale Fassung und Serverstand im Vergleich. Es wird nichts automatisch übernommen."}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 md:grid-cols-2">
            <section aria-label={comparison?.localLabel ?? "Meine Fassung"}>
              <h3 className="mb-2 text-sm font-medium">{comparison?.localLabel ?? "Meine Fassung"}</h3>
              <pre className="max-h-[55vh] overflow-auto whitespace-pre-wrap break-words rounded-md border bg-muted/30 p-3 text-xs">
                {comparison?.local.trim() || EMPTY_COMPARISON_TEXT}
              </pre>
            </section>
            <section aria-label={comparison?.serverLabel ?? "Serverstand"}>
              <h3 className="mb-2 text-sm font-medium">{comparison?.serverLabel ?? "Serverstand"}</h3>
              <pre className="max-h-[55vh] overflow-auto whitespace-pre-wrap break-words rounded-md border bg-muted/30 p-3 text-xs">
                {comparison?.server.trim() || EMPTY_COMPARISON_TEXT}
              </pre>
            </section>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}
