import { AlertCircle, ArrowRight, FileText, History, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useAdminOverview } from "../hooks";
import {
  describeImportSummary,
  formatAdminDate,
  formatAdminDateTime,
  versionKindLabel,
} from "../logic";
import { CompletenessBadge, ImportStatusBadge, PublishedBadge, VerificationBadge } from "./StatusBadges";

type Props = {
  onOpenAct: (actId: string) => void;
  onOpenVersion: (actId: string, versionId: string) => void;
  onOpenHistory: () => void;
  onStartImport: () => void;
};

const METRICS = [
  { key: "acts", label: "Zentrale Rechtsvorschriften" },
  { key: "published_versions", label: "Veröffentlichte Fassungen" },
  { key: "unpublished_versions", label: "Unveröffentlichte Fassungen" },
  { key: "historical_versions", label: "Historische Fassungen" },
  { key: "future_versions", label: "Zukünftige Fassungen" },
  { key: "incomplete_versions", label: "Unvollständige Fassungen" },
  { key: "failed_imports", label: "Fehlgeschlagene Importe" },
] as const;

export function OverviewTab({ onOpenAct, onOpenVersion, onOpenHistory, onStartImport }: Props) {
  const overview = useAdminOverview();

  if (overview.isLoading) {
    return (
      <div className="space-y-4" aria-busy="true">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 7 }).map((_, index) => (
            <Skeleton key={index} className="h-24 w-full" />
          ))}
        </div>
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (overview.isError || !overview.data) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <AlertCircle className="h-4 w-4" aria-hidden="true" />
            Kennzahlen nicht verfügbar
          </CardTitle>
          <CardDescription>
            {overview.error instanceof Error
              ? overview.error.message
              : "Die Übersicht konnte nicht geladen werden."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="outline" onClick={() => overview.refetch()}>
            <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />
            Erneut versuchen
          </Button>
        </CardContent>
      </Card>
    );
  }

  const data = overview.data;

  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {METRICS.map((metric) => (
          <Card key={metric.key}>
            <CardHeader className="pb-2">
              <CardDescription>{metric.label}</CardDescription>
              <CardTitle className="text-3xl tabular-nums">{data[metric.key]}</CardTitle>
            </CardHeader>
          </Card>
        ))}
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Nächste Schritte</CardDescription>
            <CardTitle className="text-base">Fassungen prüfen und veröffentlichen</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Button size="sm" onClick={onStartImport}>
              Import starten
            </Button>
            <Button size="sm" variant="outline" onClick={onOpenHistory}>
              Historie
            </Button>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader className="flex-row items-start justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <History className="h-4 w-4" aria-hidden="true" />
                Letzte Importe
              </CardTitle>
              <CardDescription>Unveränderliches Protokoll, neueste zuerst.</CardDescription>
            </div>
            <Button size="sm" variant="ghost" onClick={onOpenHistory}>
              Alle
              <ArrowRight className="ml-1 h-4 w-4" aria-hidden="true" />
            </Button>
          </CardHeader>
          <CardContent>
            {data.recent_imports.length === 0 ? (
              <p className="text-sm text-muted-foreground">Noch keine Importe protokolliert.</p>
            ) : (
              <ul className="space-y-3">
                {data.recent_imports.map((run) => (
                  <li key={run.id} className="rounded-md border p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">
                          {run.act_canonical_key ?? "Ohne Rechtsvorschrift"}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {formatAdminDateTime(run.created_at)} · {run.source_key}
                        </p>
                      </div>
                      <ImportStatusBadge status={run.status} />
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {describeImportSummary(run.summary)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <FileText className="h-4 w-4" aria-hidden="true" />
              Noch nicht veröffentlicht
            </CardTitle>
            <CardDescription>
              Importierte Fassungen bleiben bis zur separaten fachlichen Prüfung unveröffentlicht.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {data.unpublished.length === 0 ? (
              <p className="text-sm text-muted-foreground">Keine offenen Fassungen.</p>
            ) : (
              <ul className="space-y-3">
                {data.unpublished.map((version) => (
                  <li key={version.id} className="rounded-md border p-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">
                          {version.act_short_title || version.act_title}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {version.version_label} · {formatAdminDate(version.valid_from)}
                          {version.valid_to ? ` bis ${formatAdminDate(version.valid_to)}` : ""}
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {versionKindLabel(version.version_kind)} · {version.source_key}
                        </p>
                      </div>
                      <PublishedBadge published={false} />
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <VerificationBadge status={version.verification_status} />
                      <CompletenessBadge status={version.completeness} />
                      <Badge variant="outline">{version.status}</Badge>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <Button size="sm" variant="outline" onClick={() => onOpenAct(version.act_id)}>
                        Rechtsvorschrift
                      </Button>
                      <Button
                        size="sm"
                        onClick={() => onOpenVersion(version.act_id, version.id)}
                      >
                        Fassung prüfen
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
