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
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { countLabel, type ActUsageView } from "./usageCounts";

const FALLBACK_ERROR =
  "Die Rechtsvorschrift konnte nicht endgültig gelöscht werden.";

export interface ActPurgeDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  actTitle: string;
  versionCount: number;
  usage: ActUsageView;
  isPending: boolean;
  /** Führt den Purge aus; ein abgelehntes Promise zeigt den Fehler. */
  onConfirm: (acknowledgeUsage: boolean) => Promise<void>;
}

/**
 * Endgültiges Löschen samt Zählerwarnung. Die Bestätigung ist nur nötig,
 * wenn Büro-Daten an der Akte hängen; ohne ladbare Zähler bleibt der Purge
 * gesperrt, statt blind zu löschen.
 */
export function ActPurgeDialog({
  open,
  onOpenChange,
  actTitle,
  versionCount,
  usage,
  isPending,
  onConfirm,
}: ActPurgeDialogProps) {
  const [acknowledged, setAcknowledged] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const usageCounts = usage.data;
  const deletedNoteCount = usageCounts
    ? usageCounts.provision_notes + usageCounts.faction_notes
    : 0;
  const officeDataCount = usageCounts
    ? usageCounts.text_highlights +
      usageCounts.private_notes +
      usageCounts.task_links +
      usageCounts.watchlist
    : 0;
  const requiresAcknowledgement = Boolean(
    usageCounts &&
      (usageCounts.links > 0 ||
        usageCounts.proceedings > 0 ||
        usageCounts.questions > 0 ||
        usageCounts.comments > 0 ||
        usageCounts.provision_notes > 0 ||
        usageCounts.faction_notes > 0 ||
        officeDataCount > 0),
  );
  const blocked =
    usage.isLoading ||
    usage.isError ||
    (requiresAcknowledgement && !acknowledged);

  const changeOpen = (next: boolean) => {
    onOpenChange(next);
    if (!next) {
      setAcknowledged(false);
      setError(null);
    }
  };

  const runConfirm = async () => {
    setError(null);
    try {
      await onConfirm(acknowledged);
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
          <AlertDialogTitle>
            Rechtsvorschrift endgültig löschen?
          </AlertDialogTitle>
          <AlertDialogDescription>
            {actTitle} wird mit{" "}
            {countLabel(versionCount, "Fassung", "Fassungen")} und allen
            zugehörigen Normen endgültig aus dem zentralen Rechtsbestand
            entfernt. Private Norm-Notizen, Fraktionsvermerke,
            Textmarkierungen, private Notizen, Aufgabenbezüge und Beobachtungen
            der Büros zu diesen Normen werden dabei ebenfalls endgültig
            gelöscht. Dieser Purge ist nur für archivierte oder nie
            veröffentlichte Akten zulässig und kann nicht rückgängig gemacht
            werden.
          </AlertDialogDescription>
        </AlertDialogHeader>

        {usage.isLoading ? (
          <p className="text-sm text-muted-foreground">
            Bestehende Bezüge und Büro-Daten werden geprüft …
          </p>
        ) : usage.isError ? (
          <div className="space-y-2" role="alert">
            <p className="text-sm text-destructive">
              Die bestehenden Bezüge und Büro-Daten konnten nicht geprüft
              werden. Bitte prüfen Sie die Verbindung und versuchen Sie es
              erneut.
            </p>
            <Button
              size="sm"
              variant="outline"
              onClick={() => void usage.refetch()}
            >
              Erneut prüfen
            </Button>
          </div>
        ) : usageCounts ? (
          <div
            className={`space-y-1 rounded-md border p-3 text-sm ${
              requiresAcknowledgement
                ? "border-amber-500/40 bg-amber-500/10"
                : "text-muted-foreground"
            }`}
          >
            <p className="font-medium">Bestehende Inhalte</p>
            {usageCounts.questions > 0 || usageCounts.comments > 0 ? (
              <p>
                Es gibt bereits{" "}
                {countLabel(usageCounts.questions, "Frage", "Fragen")} und{" "}
                {countLabel(usageCounts.comments, "Anmerkung", "Anmerkungen")}{" "}
                zu dieser Rechtsvorschrift.
              </p>
            ) : null}
            {usageCounts.links > 0 || usageCounts.proceedings > 0 ? (
              <p>
                {countLabel(usageCounts.links, "Wissensbezug", "Wissensbezüge")}{" "}
                und{" "}
                {countLabel(
                  usageCounts.proceedings,
                  "Vorgangszuordnung",
                  "Vorgangszuordnungen",
                )}{" "}
                {usageCounts.proceedings === 1 ? "wird" : "werden"} gelöst; die
                Wissensfragen, Antworten und Anmerkungen der Büros bleiben
                erhalten.
              </p>
            ) : null}
            {usageCounts.provision_notes > 0 || usageCounts.faction_notes > 0 ? (
              <p>
                {usageCounts.provision_notes > 0
                  ? countLabel(
                      usageCounts.provision_notes,
                      "private Norm-Notiz",
                      "private Norm-Notizen",
                    )
                  : null}
                {usageCounts.provision_notes > 0 && usageCounts.faction_notes > 0
                  ? " und "
                  : null}
                {usageCounts.faction_notes > 0
                  ? countLabel(
                      usageCounts.faction_notes,
                      "Fraktionsvermerk",
                      "Fraktionsvermerke",
                    )
                  : null}{" "}
                {deletedNoteCount === 1 ? "wird" : "werden"} mit der Akte
                endgültig gelöscht.
              </p>
            ) : null}
            {officeDataCount > 0 ? (
              <p>
                {countLabel(
                  usageCounts.text_highlights,
                  "Textmarkierung",
                  "Textmarkierungen",
                )}
                ,{" "}
                {countLabel(
                  usageCounts.private_notes,
                  "private Notiz",
                  "private Notizen",
                )}
                ,{" "}
                {countLabel(
                  usageCounts.task_links,
                  "Aufgabenbezug",
                  "Aufgabenbezüge",
                )}{" "}
                und{" "}
                {countLabel(
                  usageCounts.watchlist,
                  "Beobachtung",
                  "Beobachtungen",
                )}{" "}
                der Büros werden mit der Akte endgültig gelöscht.
              </p>
            ) : null}
            {!requiresAcknowledgement ? (
              <p>
                Keine Fragen, Anmerkungen, Notizen, Fraktionsvermerke,
                Textmarkierungen, Aufgabenbezüge oder Beobachtungen zu dieser
                Rechtsvorschrift gefunden.
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                Fragen und Anmerkungen bleiben in ihren Büros erhalten.
                Strukturierte Normbezüge und Vorgangszuordnungen werden gelöst;
                private Norm-Notizen und Fraktionsvermerke werden mit der Akte
                endgültig gelöscht. Gesetzestexte gibt es ausschließlich im
                zentralen Rechtsbestand.
              </p>
            )}
          </div>
        ) : null}

        <p className="text-xs text-muted-foreground">
          Die Audit-Historie der Verknüpfungen wird vor dem Entfernen
          vollständig archiviert und bleibt für die Büromitgliedschaft lesbar.
        </p>

        {requiresAcknowledgement ? (
          <div className="flex items-start gap-2">
            <Checkbox
              id="purge-acknowledge-usage"
              checked={acknowledged}
              onCheckedChange={(checked) => setAcknowledged(checked === true)}
            />
            <label
              htmlFor="purge-acknowledge-usage"
              className="text-sm leading-tight"
            >
              Ich habe die Warnung gelesen und will die Rechtsvorschrift trotz
              bestehender Verknüpfungen, Fragen, Anmerkungen, Notizen,
              Fraktionsvermerke, Textmarkierungen, privaten Notizen,
              Aufgabenbezüge und Beobachtungen endgültig löschen.
            </label>
          </div>
        ) : null}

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
            disabled={isPending || blocked}
          >
            {isPending ? "Endgültig löschen …" : "Endgültig löschen"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
