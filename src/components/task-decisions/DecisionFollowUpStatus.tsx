import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { notify } from "@/lib/notify";
import { debugConsole } from "@/utils/debugConsole";
import { berlinClock, berlinDate } from "@/utils/berlinDate";
import {
  loadDecisionFollowUpJobs,
  retryDecisionFollowUp,
  type DecisionFollowUpJob,
  type DecisionFollowUpJobStatus,
  type DecisionFollowUpKind,
  type DecisionRequestContext,
} from "@/features/decisions/api";

const KIND_LABELS: Record<DecisionFollowUpKind, string> = {
  letter_approval: "Brieffreigabe",
  letter_revision: "Briefrückgabe",
  appointment_request: "Terminanlage",
};

const STATUS_LABELS: Record<Exclude<DecisionFollowUpJobStatus, "succeeded">, string> = {
  pending: "Wartet auf Wiederholung",
  processing: "Läuft",
  failed: "Fehlgeschlagen",
};

interface DecisionFollowUpStatusProps {
  decisionId: string;
  context?: DecisionRequestContext;
}

/**
 * Sichtbarer Fehlerstatus der persistenten Folgeaktions-Wiederholung.
 * Die Datenbank führt die Wiederholung selbst aus; hier werden nur Aufträge,
 * Fehlertext, Versuche und der manuelle Neustart angeboten.
 */
export function DecisionFollowUpStatus({ decisionId, context }: DecisionFollowUpStatusProps) {
  const [jobs, setJobs] = useState<DecisionFollowUpJob[]>([]);
  const [retryingId, setRetryingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setJobs(await loadDecisionFollowUpJobs(decisionId, context));
    } catch (error) {
      debugConsole.error("Error loading decision follow-up jobs:", error);
    }
  }, [context?.tenantId, decisionId]);

  useEffect(() => {
    void load();
  }, [load]);

  const openJobs = jobs.filter((job) => job.status !== "succeeded");
  if (openJobs.length === 0) return null;

  const hasFailed = openJobs.some((job) => job.status === "failed");

  const handleRetry = async (jobId: string) => {
    setRetryingId(jobId);
    try {
      const result = await retryDecisionFollowUp(jobId, context);
      if (result.status === "succeeded") {
        notify.success("Folgeaktion ausgeführt", {
          description: "Die Wiederholung war erfolgreich.",
        });
      } else {
        notify.error("Weiterhin fehlgeschlagen", {
          description: result.last_error ?? "Die Folgeaktion konnte noch nicht ausgeführt werden.",
        });
      }
      await load();
    } catch (error) {
      debugConsole.error("Error retrying decision follow-up:", error);
      notify.error("Wiederholung nicht möglich", {
        description: "Nur der Ersteller oder die Büroleitung kann die Folgeaktion wiederholen.",
      });
    } finally {
      setRetryingId(null);
    }
  };

  return (
    <Card
      className={cn(
        "border",
        hasFailed ? "border-destructive/50 bg-destructive/5" : "border-amber-500/40 bg-amber-50/40",
      )}
    >
      <CardContent className="space-y-3 p-3">
        <div className="flex items-center gap-2 text-sm font-medium">
          <AlertTriangle className={cn("h-4 w-4", hasFailed ? "text-destructive" : "text-amber-600")} />
          {hasFailed ? "Folgeaktion fehlgeschlagen" : "Folgeaktion wird wiederholt"}
        </div>

        {openJobs.map((job) => (
          <div key={job.id} className="space-y-1 rounded-md border bg-background/70 p-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{KIND_LABELS[job.kind] ?? job.kind}</span>
              <Badge variant={job.status === "failed" ? "destructive" : "secondary"}>
                {STATUS_LABELS[job.status as Exclude<DecisionFollowUpJobStatus, "succeeded">] ?? job.status}
              </Badge>
              <span className="text-muted-foreground">
                Versuche: {job.attempts}/{job.max_attempts}
              </span>
              {job.status !== "failed" && job.next_attempt_at && (
                <span className="text-muted-foreground">
                  Nächster Versuch: {berlinDate(job.next_attempt_at)}, {berlinClock(job.next_attempt_at)}
                </span>
              )}
            </div>

            {job.last_error && <p className="text-destructive">{job.last_error}</p>}

            {job.status === "failed" && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => void handleRetry(job.id)}
                disabled={retryingId === job.id}
              >
                <RefreshCw className={cn("mr-1 h-3 w-3", retryingId === job.id && "animate-spin")} />
                Jetzt wiederholen
              </Button>
            )}
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
