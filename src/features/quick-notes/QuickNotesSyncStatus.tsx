import { AlertTriangle, Cloud, CloudOff, CloudUpload, XCircle } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { ConflictResolutionBanner } from "@/components/ui/conflict-resolution-banner";
import { stripHtml } from "@/hooks/quickNotes/utils";
import { useQuickNotesData } from "./useQuickNotesData";
import { summarizeNoteSync, describeNoteWrite, type NoteSyncSummary } from "./syncStatus";
import type { NoteWrite } from "./storage";
import { getErrorMessage } from "@/utils/errorHandler";
import { notify } from "@/lib/notify";

function useSyncSummary(): NoteSyncSummary {
  const { sync } = useQuickNotesData();
  return summarizeNoteSync(sync.writes, sync.online, sync.syncing);
}

/** Kleine Anzeige in Kopfzeilen: offline, wartend, Problem oder alles übertragen. */
export function QuickNotesSyncIndicator() {
  const summary = useSyncSummary();
  const Icon = summary.state === "offline" ? CloudOff
    : summary.state === "error" ? AlertTriangle
    : summary.state === "conflict" ? XCircle
    : summary.state === "pending" || summary.state === "syncing" ? CloudUpload
    : Cloud;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span role="status" aria-label={summary.label} tabIndex={0}
          className={cn("inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            summary.state === "offline" && "text-warning",
            (summary.state === "error" || summary.state === "conflict") && "text-destructive")}>
          <Icon className="h-4 w-4" aria-hidden="true" />
        </span>
      </TooltipTrigger>
      <TooltipContent>{summary.label}</TooltipContent>
    </Tooltip>
  );
}

function FailedWrite({ write }: { write: NoteWrite }) {
  const { repository, sync } = useQuickNotesData();
  const description = describeNoteWrite(write);

  if (description.action === "rescue") {
    const localText = [stripHtml(write.title ?? ""), stripHtml(write.content)].filter(Boolean).join("\n\n");
    return (
      <ConflictResolutionBanner
        title={`Konflikt: ${description.title}`}
        description="Der Text wurde an anderer Stelle geändert. Deine Fassung bleibt lokal erhalten, bis du sie sicherst oder den Serverstand lädst."
        onSaveCopy={() => repository.rescue(write)}
        onLoadServer={() => {
          if (!sync.online) throw new Error("Der Serverstand kann offline nicht geladen werden");
          return repository.discard(write);
        }}
        onCompare={async () => {
          const server = await repository.serverSnapshot(write.noteId);
          const serverText = server
            ? [stripHtml(server.title ?? ""), stripHtml(server.content)].filter(Boolean).join("\n\n")
            : "Der Serverstand ist nicht mehr vorhanden.";
          return {
            local: localText,
            server: serverText,
            localLabel: "Meine Fassung",
            serverLabel: "Serverstand",
            note: "Der Vergleich zeigt nur die Texte. Es wird nichts automatisch übernommen.",
          };
        }}
      />
    );
  }

  return (
    <div className="rounded-md border border-amber-500/40 bg-amber-500/5 p-3 space-y-2">
      <p className="font-medium">Nicht übertragen: {description.title}</p>
      <p className="text-muted-foreground">{description.detail}</p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline"
          onClick={() => void repository.retry(write).catch(error => notify.actionError("Notiz übertragen", {
            error,
            impact: "Die Änderung bleibt lokal und ist noch nicht auf dem Server.",
            nextStep: "Prüfen Sie die Verbindung und versuchen Sie es erneut.",
          }))}>
          Erneut versuchen
        </Button>
        {description.discardable && (
          <Button size="sm" variant="ghost"
            onClick={() => void repository.discard(write).catch(error => notify.actionError("Änderung verwerfen", {
              error,
              impact: "Die Änderung bleibt bestehen und wird weiterhin angezeigt.",
              nextStep: "Versuchen Sie es erneut oder laden Sie die Notizen neu.",
            }))}>
            Änderung verwerfen
          </Button>
        )}
      </div>
    </div>
  );
}

export function QuickNotesSyncStatus({ hideLabel = false }: { hideLabel?: boolean }) {
  const { sync, error } = useQuickNotesData();
  const summary = useSyncSummary();
  const problems = [...summary.conflicts, ...summary.errors];
  if (hideLabel && !sync.error && !error && problems.length === 0) return null;
  return (
    <div className="space-y-2 text-xs text-muted-foreground">
      {!hideLabel && (
        <p role={problems.length ? "alert" : "status"}
          className={cn((summary.state === "conflict" || summary.state === "error") && "text-destructive")}>
          {summary.label}
        </p>
      )}
      {summary.pending.length > 0 && problems.length > 0 && (
        <p>{summary.pending.length === 1 ? "1 weitere Änderung wartet" : `${summary.pending.length} weitere Änderungen warten`} auf Übertragung.</p>
      )}
      {(sync.error || error) && <p role="alert" className="text-destructive">{sync.error || getErrorMessage(error)}</p>}
      {problems.map(write => <FailedWrite key={write.id} write={write} />)}
    </div>
  );
}
