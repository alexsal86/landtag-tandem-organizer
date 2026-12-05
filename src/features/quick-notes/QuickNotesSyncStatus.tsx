import { AlertTriangle, Cloud, CloudOff, CloudUpload, XCircle } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ConflictResolutionBanner } from "@/components/ui/conflict-resolution-banner";
import { stripHtml } from "@/hooks/quickNotes/utils";
import { useQuickNotesData } from "./useQuickNotesData";
import {
  chainForWrite,
  describeNoteWrite,
  describeWriteStatus,
  failedChainRoots,
  summarizeNoteSync,
  type NoteSyncSummary,
} from "./syncStatus";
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

function WriteFacts({ description }: { description: ReturnType<typeof describeNoteWrite> }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5" aria-label="Vorgangsdetails">
      <Badge variant="outline">{description.kindLabel}</Badge>
      <Badge variant="secondary">{description.ageLabel}</Badge>
      <Badge variant="destructive">{description.errorClass.label}</Badge>
    </div>
  );
}

/** Vorgänger und blockierte Nachfolger einer Kette, ohne eine zweite Reparaturkarte zu erzeugen. */
function WriteDependencies({ write, writes }: { write: NoteWrite; writes: NoteWrite[] }) {
  const predecessor = write.dependsOn ? writes.find(item => item.id === write.dependsOn) : undefined;
  const successors = chainForWrite(writes, write).slice(1);
  if (!write.dependsOn && successors.length === 0) return null;

  return (
    <div className="space-y-1 rounded-md border border-dashed p-2">
      {write.dependsOn && (
        <p>
          {predecessor
            ? `Wartet auf: ${describeNoteWrite(predecessor).kindLabel} (${describeNoteWrite(predecessor).ageLabel})`
            : "Der vorherige Vorgang ist nicht mehr vorhanden; dieser Vorgang wartet nicht mehr darauf."}
        </p>
      )}
      {successors.length > 0 && (
        <>
          <p>{successors.length === 1 ? "Blockiert 1 späteren Vorgang:" : `Blockiert ${successors.length} spätere Vorgänge:`}</p>
          <ol className="list-decimal space-y-0.5 pl-4">
            {successors.map(step => (
              <li key={step.id}>{describeNoteWrite(step).kindLabel} · {describeWriteStatus(step)}</li>
            ))}
          </ol>
        </>
      )}
    </div>
  );
}

function FailedWrite({ write, writes }: { write: NoteWrite; writes: NoteWrite[] }) {
  const { repository, sync } = useQuickNotesData();
  const description = describeNoteWrite(write);
  const chainLength = chainForWrite(writes, write).length;

  if (description.action === "rescue") {
    const localText = [stripHtml(write.title ?? ""), stripHtml(write.content)].filter(Boolean).join("\n\n");
    return (
      <div className="space-y-2">
        <WriteFacts description={description} />
        <WriteDependencies write={write} writes={writes} />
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
      </div>
    );
  }

  return (
    <div className="rounded-md border border-amber-500/40 bg-amber-500/5 p-3 space-y-2">
      <p className="font-medium">Nicht übertragen: {description.title}</p>
      <WriteFacts description={description} />
      <p className="text-muted-foreground">{description.detail}</p>
      <p className="text-muted-foreground">{description.errorClass.hint}</p>
      <WriteDependencies write={write} writes={writes} />
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline"
          onClick={() => void repository.retry(write).catch(error => notify.actionError("Notiz übertragen", {
            error,
            impact: "Die Änderung bleibt lokal und ist noch nicht auf dem Server.",
            nextStep: "Prüfen Sie die Verbindung und versuchen Sie es erneut.",
          }))}>
          {chainLength > 1 ? "Kette erneut versuchen" : "Erneut versuchen"}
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
      <p className="text-[11px] text-muted-foreground">
        Die Aktionen betreffen nur diesen Vorgang und seine Kette; andere Notizen und die übrige Outbox bleiben unverändert.
      </p>
    </div>
  );
}

export function QuickNotesSyncStatus({ hideLabel = false }: { hideLabel?: boolean }) {
  const { sync, error } = useQuickNotesData();
  const summary = useSyncSummary();
  const problems = [...summary.conflicts, ...summary.errors];
  const chainRoots = failedChainRoots(sync.writes);
  const blockedIds = new Set(chainRoots.flatMap(root => chainForWrite(sync.writes, root).slice(1).map(write => write.id)));
  const otherPending = summary.pending.filter(write => !blockedIds.has(write.id));
  if (hideLabel && !sync.error && !error && problems.length === 0) return null;
  return (
    <div className="space-y-2 text-xs text-muted-foreground">
      {!hideLabel && (
        <p role={problems.length ? "alert" : "status"}
          className={cn((summary.state === "conflict" || summary.state === "error") && "text-destructive")}>
          {summary.label}
        </p>
      )}
      {otherPending.length > 0 && problems.length > 0 && (
        <p>{otherPending.length === 1 ? "1 weitere Änderung wartet" : `${otherPending.length} weitere Änderungen warten`} auf Übertragung.</p>
      )}
      {(sync.error || error) && <p role="alert" className="text-destructive">{sync.error || getErrorMessage(error)}</p>}
      {chainRoots.map(write => <FailedWrite key={write.id} write={write} writes={sync.writes} />)}
    </div>
  );
}
