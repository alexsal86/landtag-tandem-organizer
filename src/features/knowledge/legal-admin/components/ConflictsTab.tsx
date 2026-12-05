import { useState } from "react";
import { AlertCircle, CheckCircle2, RefreshCw, ScanSearch, XCircle } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import {
  useAdminConflicts,
  useAdminCursorTrail,
  useScanAdminConflicts,
  useUpdateAdminConflict,
} from "../hooks";
import {
  conflictEventLabel,
  conflictKindLabel,
  conflictStatusLabel,
  formatAdminDate,
  formatAdminDateTime,
} from "../logic";
import type { AdminConflict, AdminConflictStatus } from "../types";
import { PaginationControls } from "./PaginationControls";

const LIMIT = 10;

const STATUS_FILTERS: Array<{ value: AdminConflictStatus | null; label: string }> = [
  { value: null, label: "Alle" },
  { value: "open", label: "Offen" },
  { value: "in_review", label: "In Prüfung" },
  { value: "resolved", label: "Geklärt" },
  { value: "dismissed", label: "Verworfen" },
];

const severityVariant = (severity: string): "destructive" | "secondary" | "outline" =>
  severity === "error" ? "destructive" : severity === "warning" ? "secondary" : "outline";

const statusVariant = (status: string): "default" | "secondary" | "outline" =>
  status === "resolved" ? "default" : status === "in_review" ? "secondary" : "outline";

type Props = {
  onOpenAct: (actId: string) => void;
  onOpenVersion: (actId: string, versionId: string) => void;
};

type Decision = { conflict: AdminConflict; status: AdminConflictStatus } | null;

export function ConflictsTab({ onOpenAct, onOpenVersion }: Props) {
  const [status, setStatus] = useState<AdminConflictStatus | null>("open");
  const trail = useAdminCursorTrail();
  const [decision, setDecision] = useState<Decision>(null);
  const [note, setNote] = useState("");
  const [scanMessage, setScanMessage] = useState<string | null>(null);
  const conflicts = useAdminConflicts(status, trail.cursor, LIMIT);
  const scan = useScanAdminConflicts();
  const update = useUpdateAdminConflict();

  const runScan = async () => {
    setScanMessage(null);
    try {
      const result = await scan.mutateAsync();
      setScanMessage(
        `${result.created} neue Prüffälle aus dem Bestand abgeleitet; ${result.open} offen, ${result.in_review} in Prüfung.`,
      );
      trail.reset();
    } catch (error) {
      setScanMessage(
        error instanceof Error ? error.message : "Der Prüflauf konnte nicht ausgeführt werden.",
      );
    }
  };

  const decide = async () => {
    if (!decision) return;
    if (decision.status === "resolved" || decision.status === "dismissed") {
      if (note.trim().length === 0) return;
    }
    try {
      await update.mutateAsync({
        conflictId: decision.conflict.id,
        status: decision.status,
        note: note.trim() || null,
        assignee: decision.status === "in_review" ? decision.conflict.assigned_to : null,
        expectedRevision: decision.conflict.revision,
      });
      setDecision(null);
      setNote("");
    } catch {
      // Der Fehler steht in update.error und bleibt sichtbar.
    }
  };

  const total = conflicts.total;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <ScanSearch className="h-4 w-4" aria-hidden="true" />
              Importkonflikte prüfen
            </CardTitle>
            <CardDescription>
              Doppelte, widersprüchliche und unvollständige Fassungen werden aus dem Bestand
              abgeleitet. Jede Entscheidung braucht eine Begründung und bleibt im Verlauf erhalten;
              ein erneuter Scan öffnet geklärte Fälle nicht wieder.
            </CardDescription>
          </div>
          <Button onClick={runScan} disabled={scan.isPending}>
            <RefreshCw
              className={`mr-2 h-4 w-4 ${scan.isPending ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            {scan.isPending ? "Prüfe Bestand …" : "Bestand neu prüfen"}
          </Button>
        </CardHeader>
        <CardContent className="space-y-3">
          {scanMessage ? (
            <Alert>
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              <AlertTitle>Prüflauf</AlertTitle>
              <AlertDescription>{scanMessage}</AlertDescription>
            </Alert>
          ) : null}
          {scan.isError ? (
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" aria-hidden="true" />
              <AlertTitle>Prüflauf fehlgeschlagen</AlertTitle>
              <AlertDescription>
                {scan.error instanceof Error ? scan.error.message : "Unbekannter Fehler."}
              </AlertDescription>
            </Alert>
          ) : null}

          <label className="flex max-w-xs flex-col gap-1 text-xs text-muted-foreground">
            Status
            <select
              className="h-9 rounded-md border border-input bg-background px-2 text-sm"
              value={status ?? "all"}
              onChange={(event) => {
                const value = event.target.value;
                trail.reset();
                setStatus(value === "all" ? null : (value as AdminConflictStatus));
              }}
            >
              {STATUS_FILTERS.map((entry) => (
                <option key={entry.label} value={entry.value ?? "all"}>
                  {entry.label}
                </option>
              ))}
            </select>
          </label>
        </CardContent>
      </Card>

      {update.isError ? (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" aria-hidden="true" />
          <AlertTitle>Entscheidung nicht gespeichert</AlertTitle>
          <AlertDescription>
            {update.error instanceof Error ? update.error.message : "Unbekannter Fehler."}
          </AlertDescription>
        </Alert>
      ) : null}

      {conflicts.isLoading ? (
        <div className="space-y-3" aria-busy="true">
          {Array.from({ length: 3 }).map((_, index) => (
            <Skeleton key={index} className="h-40 w-full" />
          ))}
        </div>
      ) : conflicts.isError ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Prüffälle nicht verfügbar</CardTitle>
            <CardDescription>
              {conflicts.error instanceof Error
                ? conflicts.error.message
                : "Die Prüffälle konnten nicht geladen werden."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button variant="outline" onClick={() => conflicts.refetch()}>
              Erneut versuchen
            </Button>
          </CardContent>
        </Card>
      ) : total === 0 ? (
        <Card>
          <CardContent className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            Keine Prüffälle in dieser Auswahl.
          </CardContent>
        </Card>
      ) : (
        <>
          <ul className="space-y-3">
            {conflicts.items.map((conflict) => (
              <li key={conflict.id}>
                <Card>
                  <CardHeader className="pb-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <CardTitle className="truncate text-base">
                          {conflict.act_short_title || conflict.act_title}
                        </CardTitle>
                        <CardDescription>
                          {conflict.version_label} · ab {formatAdminDate(conflict.valid_from)}
                          {conflict.valid_to ? ` bis ${formatAdminDate(conflict.valid_to)}` : ""}
                          {conflict.candidate_version_label
                            ? ` · Vergleich: ${conflict.candidate_version_label}`
                            : ""}
                        </CardDescription>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={severityVariant(conflict.severity)}>
                          {conflictKindLabel(conflict.kind)}
                        </Badge>
                        <Badge variant={statusVariant(conflict.status)}>
                          {conflictStatusLabel(conflict.status)}
                        </Badge>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <p className="text-sm">{conflict.summary}</p>
                    <p className="text-xs text-muted-foreground">
                      {conflict.canonical_key} · erkannt {formatAdminDateTime(conflict.updated_at)}
                      {conflict.assignee_name ? ` · zuständig: ${conflict.assignee_name}` : ""}
                    </p>
                    {conflict.resolution_note ? (
                      <p className="rounded-md border bg-muted/40 p-2 text-sm">
                        <span className="font-medium">Begründung: </span>
                        {conflict.resolution_note}
                      </p>
                    ) : null}

                    <details className="rounded-md border p-2 text-sm">
                      <summary className="cursor-pointer text-muted-foreground">
                        Verlauf ({conflict.events.length})
                      </summary>
                      <ol className="mt-2 space-y-2">
                        {conflict.events.map((event) => (
                          <li key={event.id}>
                            <p className="text-xs text-muted-foreground">
                              {formatAdminDateTime(event.created_at)} ·{" "}
                              {conflictEventLabel(event.event)}
                              {event.from_status && event.to_status
                                ? `: ${conflictStatusLabel(event.from_status)} → ${conflictStatusLabel(event.to_status)}`
                                : ""}
                            </p>
                            {event.note ? <p className="text-sm">{event.note}</p> : null}
                          </li>
                        ))}
                      </ol>
                    </details>

                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => onOpenAct(conflict.act_id)}
                      >
                        Rechtsvorschrift
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => onOpenVersion(conflict.act_id, conflict.version_id)}
                      >
                        Fassung prüfen
                      </Button>

                      {conflict.status === "open" || conflict.status === "in_review" ? (
                        <>
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={update.isPending}
                            onClick={() => {
                              setNote("");
                              setDecision({ conflict, status: "in_review" });
                            }}
                          >
                            {conflict.status === "open" ? "In Prüfung nehmen" : "Aktualisieren"}
                          </Button>
                          <Button
                            size="sm"
                            disabled={update.isPending}
                            onClick={() => {
                              setNote("");
                              setDecision({ conflict, status: "resolved" });
                            }}
                          >
                            Klären
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={update.isPending}
                            onClick={() => {
                              setNote("");
                              setDecision({ conflict, status: "dismissed" });
                            }}
                          >
                            <XCircle className="mr-1 h-4 w-4" aria-hidden="true" />
                            Verwerfen
                          </Button>
                        </>
                      ) : (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={update.isPending}
                          onClick={() => {
                            setNote("");
                            setDecision({ conflict, status: "open" });
                          }}
                        >
                          Wieder öffnen
                        </Button>
                      )}
                    </div>
                  </CardContent>
                </Card>
              </li>
            ))}
          </ul>

          <PaginationControls
            loaded={conflicts.items.length}
            total={total}
            limitCap={conflicts.limitCap}
            hasPrevious={trail.canGoPrevious}
            hasNext={Boolean(conflicts.nextCursor)}
            onPrevious={trail.goPrevious}
            onNext={() => {
              if (conflicts.nextCursor) trail.goNext(conflicts.nextCursor);
            }}
            busy={conflicts.isFetching}
            label="Prüffälle"
          />
        </>
      )}

      <Dialog
        open={decision !== null}
        onOpenChange={(open) => {
          if (!open) {
            setDecision(null);
            setNote("");
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {decision?.status === "resolved"
                ? "Prüffall klären"
                : decision?.status === "dismissed"
                  ? "Prüffall verwerfen"
                  : decision?.status === "open"
                    ? "Prüffall wieder öffnen"
                    : "Prüffall übernehmen"}
            </DialogTitle>
            <DialogDescription>
              {decision?.conflict.act_title} · {decision?.conflict.version_label}.{" "}
              {decision?.status === "resolved" || decision?.status === "dismissed"
                ? "Die Begründung ist verpflichtend und bleibt im Verlauf sichtbar."
                : "Die Entscheidung wird mit Zeitpunkt und Person protokolliert."}
            </DialogDescription>
          </DialogHeader>
          {decision?.status === "resolved" ||
          decision?.status === "dismissed" ||
          decision?.status === "open" ? (
            <div className="grid gap-2">
              <Label htmlFor="conflict-note">
                Begründung{decision?.status === "open" ? " (optional)" : ""}
              </Label>
              <Textarea
                id="conflict-note"
                value={note}
                onChange={(event) => setNote(event.target.value)}
                rows={4}
                maxLength={2000}
                placeholder={
                  decision?.status === "dismissed"
                    ? "Warum ist der Fall fachlich unbedenklich?"
                    : "Welche Prüfung wurde durchgeführt und mit welchem Ergebnis?"
                }
              />
            </div>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDecision(null)} disabled={update.isPending}>
              Abbrechen
            </Button>
            <Button
              onClick={decide}
              disabled={
                update.isPending ||
                ((decision?.status === "resolved" || decision?.status === "dismissed") &&
                  note.trim().length === 0)
              }
            >
              {update.isPending ? "Speichern …" : "Entscheidung speichern"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
