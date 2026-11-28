import { AlertTriangle, Cloud, CloudOff, CloudUpload, XCircle } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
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
  const { repository } = useQuickNotesData();
  const description = describeNoteWrite(write);
  const conflict = write.status === "conflict";
  return (
    <div className={cn("rounded-md border p-3 space-y-2",
      conflict ? "border-destructive/50 bg-destructive/5" : "border-amber-500/40 bg-amber-500/5")}>
      <p className="font-medium">
        {conflict ? "Konflikt" : "Nicht übertragen"}: {description.title}
      </p>
      <p className={cn("text-muted-foreground", conflict && "text-destructive")}>{description.detail}</p>
      <div className="flex flex-wrap gap-2">
        {description.action === "rescue" ? (
          <Button size="sm" variant="outline"
            onClick={() => void repository.rescue(write).catch(error => notify.error(getErrorMessage(error)))}>
            Meinen Text als neue Notiz sichern
          </Button>
        ) : (
          <Button size="sm" variant="outline"
            onClick={() => void repository.retry(write).catch(error => notify.error(getErrorMessage(error)))}>
            Erneut versuchen
          </Button>
        )}
        {description.discardable && (
          <Button size="sm" variant="ghost"
            onClick={() => void repository.discard(write).catch(error => notify.error(getErrorMessage(error)))}>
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
