import { useState } from "react";
import { AlertCircle, History } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { sourceRegistry } from "../../legal-import/adapters/sources/registry";
import { useAdminCursorTrail, useAdminImportDetail, useAdminImports } from "../hooks";
import {
  describeImportSummary,
  formatAdminDateTime,
  importStatusLabel,
  sourceLabel,
} from "../logic";
import type { AdminImportFilters } from "../types";
import { ImportStatusBadge } from "./StatusBadges";
import { PaginationControls } from "./PaginationControls";

const LIMIT = 25;
const EMPTY_FILTERS: AdminImportFilters = { from: "", to: "", source: "", act: "", status: "" };

export function ImportHistoryTab() {
  const [form, setForm] = useState<AdminImportFilters>(EMPTY_FILTERS);
  const [filters, setFilters] = useState<AdminImportFilters>(EMPTY_FILTERS);
  const trail = useAdminCursorTrail();
  const [selectedRun, setSelectedRun] = useState<string | null>(null);
  const imports = useAdminImports(filters, trail.cursor, LIMIT);

  const applyFilters = (event: React.FormEvent) => {
    event.preventDefault();
    trail.reset();
    setFilters({ ...form });
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Importe filtern</CardTitle>
          <CardDescription>
            Die Historie ist unveränderlich. Filter wirken serverseitig; die harte
            Seitengrenze meldet der Server als {"limit_cap"}.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5" onSubmit={applyFilters}>
            <div>
              <Label htmlFor="history-from">Von</Label>
              <Input
                id="history-from"
                type="date"
                value={form.from}
                onChange={(event) => setForm({ ...form, from: event.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="history-to">Bis</Label>
              <Input
                id="history-to"
                type="date"
                value={form.to}
                onChange={(event) => setForm({ ...form, to: event.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="history-source">Datenquelle</Label>
              <Select
                value={form.source || "all"}
                onValueChange={(value) => setForm({ ...form, source: value === "all" ? "" : value })}
              >
                <SelectTrigger id="history-source">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Alle Quellen</SelectItem>
                  {sourceRegistry.map((source) => (
                    <SelectItem key={source.sourceKey} value={source.sourceKey}>
                      {source.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="history-act">Rechtsvorschrift</Label>
              <Input
                id="history-act"
                value={form.act}
                onChange={(event) => setForm({ ...form, act: event.target.value })}
                placeholder="kanonischer Schlüssel"
                maxLength={200}
              />
            </div>
            <div>
              <Label htmlFor="history-status">Status</Label>
              <Select
                value={form.status || "all"}
                onValueChange={(value) => setForm({ ...form, status: value === "all" ? "" : value })}
              >
                <SelectTrigger id="history-status">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Alle Status</SelectItem>
                  {["applied", "unchanged", "conflict", "failed"].map((status) => (
                    <SelectItem key={status} value={status}>
                      {importStatusLabel(status)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-end gap-2 sm:col-span-2 xl:col-span-5">
              <Button type="submit">Filter anwenden</Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setForm(EMPTY_FILTERS);
                  setFilters(EMPTY_FILTERS);
                  trail.reset();
                }}
              >
                Zurücksetzen
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {imports.isLoading ? (
        <div className="space-y-3" aria-busy="true">
          {Array.from({ length: 4 }).map((_, index) => (
            <Skeleton key={index} className="h-28 w-full" />
          ))}
        </div>
      ) : imports.isError ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <AlertCircle className="h-4 w-4" aria-hidden="true" />
              Historie nicht verfügbar
            </CardTitle>
            <CardDescription>
              {imports.error instanceof Error
                ? imports.error.message
                : "Die Importläufe konnten nicht geladen werden."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button variant="outline" onClick={() => imports.refetch()}>
              Erneut versuchen
            </Button>
          </CardContent>
        </Card>
      ) : imports.items.length === 0 ? (
        <Card>
          <CardContent className="py-8 text-center text-sm text-muted-foreground">
            Keine Importläufe für diese Filter.
          </CardContent>
        </Card>
      ) : (
        <>
          <ul className="space-y-3">
            {imports.items.map((run) => (
              <li key={run.id}>
                <Card>
                  <CardHeader className="pb-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <CardTitle className="text-base">
                          {run.act_canonical_key ?? "Ohne Rechtsvorschrift"}
                          {run.version_label ? ` · ${run.version_label}` : ""}
                        </CardTitle>
                        <CardDescription>
                          {formatAdminDateTime(run.created_at)} · {sourceLabel(run.source_key)}
                          {run.created_by_name ? ` · ${run.created_by_name}` : ""}
                        </CardDescription>
                      </div>
                      <ImportStatusBadge status={run.status} />
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2 lg:grid-cols-4">
                      <div>
                        <dt className="text-muted-foreground">Übernommene Normen</dt>
                        <dd>{describeImportSummary(run.summary)}</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Warnungen</dt>
                        <dd className="tabular-nums">{run.warning_count}</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Konflikte / Fehler</dt>
                        <dd className="tabular-nums">
                          {run.summary?.conflicts ?? 0} / {run.error_count}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Modus</dt>
                        <dd>{run.mode}</dd>
                      </div>
                    </dl>
                    {run.error_message ? (
                      <p className="text-sm text-destructive">{run.error_message}</p>
                    ) : null}
                    <div className="flex flex-wrap items-center gap-2">
                      <Button size="sm" variant="outline" onClick={() => setSelectedRun(run.id)}>
                        Details
                      </Button>
                      <Badge variant="outline">{run.change_kind}</Badge>
                    </div>
                  </CardContent>
                </Card>
              </li>
            ))}
          </ul>
          <PaginationControls
            loaded={imports.items.length}
            total={imports.total}
            limitCap={imports.limitCap}
            hasPrevious={trail.canGoPrevious}
            hasNext={Boolean(imports.nextCursor)}
            onPrevious={trail.goPrevious}
            onNext={() => {
              if (imports.nextCursor) trail.goNext(imports.nextCursor);
            }}
            busy={imports.isFetching}
            label="Importläufe"
          />
        </>
      )}

      <ImportRunDetail runId={selectedRun} onClose={() => setSelectedRun(null)} />
    </div>
  );
}

function ImportRunDetail({ runId, onClose }: { runId: string | null; onClose: () => void }) {
  const detail = useAdminImportDetail(runId);
  return (
    <Dialog open={Boolean(runId)} onOpenChange={(open) => (!open ? onClose() : undefined)}>
      <DialogContent className="max-h-[85vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <History className="h-4 w-4" aria-hidden="true" />
            Importlauf
          </DialogTitle>
          <DialogDescription>
            Unveränderliches Protokoll. Prüf- und Veröffentlichungsschritte sind nicht Teil des
            Imports.
          </DialogDescription>
        </DialogHeader>

        {detail.isLoading ? (
          <Skeleton className="h-40 w-full" />
        ) : detail.isError || !detail.data ? (
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" aria-hidden="true" />
            <AlertTitle>Importlauf nicht verfügbar</AlertTitle>
            <AlertDescription>
              {detail.error instanceof Error ? detail.error.message : "Der Lauf wurde nicht gefunden."}
            </AlertDescription>
          </Alert>
        ) : (
          <div className="space-y-4">
            <dl className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-muted-foreground">Datum</dt>
                <dd>{formatAdminDateTime(detail.data.created_at)}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Status</dt>
                <dd><ImportStatusBadge status={detail.data.status} /></dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Verantwortlich</dt>
                <dd>{detail.data.created_by_name ?? detail.data.created_by ?? "nicht hinterlegt"}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Datenquelle</dt>
                <dd className="break-all">{sourceLabel(detail.data.source_key)}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Rechtsvorschrift</dt>
                <dd className="break-all">{detail.data.act_canonical_key ?? "nicht hinterlegt"}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Fassung</dt>
                <dd>{detail.data.version_label ?? "nicht hinterlegt"}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Normen</dt>
                <dd>{describeImportSummary(detail.data.summary)}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Warnungen / Fehler</dt>
                <dd className="tabular-nums">{detail.data.warning_count} / {detail.data.error_count}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-muted-foreground">Prüfsumme</dt>
                <dd className="break-all font-mono text-xs">{detail.data.payload_hash}</dd>
              </div>
            </dl>

            {detail.data.error_message ? (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" aria-hidden="true" />
                <AlertTitle>Fehlermeldung</AlertTitle>
                <AlertDescription>{detail.data.error_message}</AlertDescription>
              </Alert>
            ) : null}

            <div>
              <p className="text-sm font-medium">Findungen</p>
              {detail.data.findings.length === 0 ? (
                <p className="text-sm text-muted-foreground">Keine Findungen protokolliert.</p>
              ) : (
                <ul className="mt-1 space-y-2">
                  {detail.data.findings.map((finding) => (
                    <li key={finding.id} className="rounded-md border p-2 text-sm">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={finding.severity === "error" ? "destructive" : "outline"}>
                          {finding.severity}
                        </Badge>
                        <span className="font-mono text-xs">{finding.code}</span>
                        {finding.path ? (
                          <span className="font-mono text-xs text-muted-foreground">{finding.path}</span>
                        ) : null}
                      </div>
                      <p className="mt-1">{finding.message}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
