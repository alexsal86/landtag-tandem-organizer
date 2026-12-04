import { AlertCircle, ArrowRight, CheckCircle2, RefreshCw, ShieldAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useAdminQuality } from "../hooks";
import {
  formatAdminDate,
  formatAdminDateTime,
  qualityUpdateReasonLabel,
  versionKindLabel,
} from "../logic";
import type { AdminQualityVersionRow } from "../types";
import { CompletenessBadge, PublishedBadge, VerificationBadge } from "./StatusBadges";

type Props = {
  onOpenAct: (actId: string) => void;
  onOpenVersion: (actId: string, versionId: string) => void;
  onOpenConflicts: () => void;
};

const WINDOW_DAYS = 365;

function VersionRow({
  row,
  onOpenAct,
  onOpenVersion,
  meta,
}: {
  row: AdminQualityVersionRow;
  onOpenAct: (actId: string) => void;
  onOpenVersion: (actId: string, versionId: string) => void;
  meta?: string;
}) {
  return (
    <li className="rounded-md border p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{row.act_short_title || row.act_title}</p>
          <p className="text-xs text-muted-foreground">
            {row.version_label} · {formatAdminDate(row.valid_from)}
            {row.valid_to ? ` bis ${formatAdminDate(row.valid_to)}` : ""} · {row.source_key}
          </p>
          {meta ? <p className="mt-1 text-xs text-muted-foreground">{meta}</p> : null}
        </div>
        <PublishedBadge published={row.is_published} />
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {row.version_kind ? <Badge variant="outline">{versionKindLabel(row.version_kind)}</Badge> : null}
        {row.completeness ? <CompletenessBadge status={row.completeness} /> : null}
        {row.verification_status ? <VerificationBadge status={row.verification_status} /> : null}
        {row.imported_at ? (
          <span className="text-xs text-muted-foreground">
            Import {formatAdminDateTime(row.imported_at)}
          </span>
        ) : null}
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={() => onOpenAct(row.act_id)}>
          Rechtsvorschrift
        </Button>
        <Button size="sm" onClick={() => onOpenVersion(row.act_id, row.version_id)}>
          Fassung prüfen
        </Button>
      </div>
    </li>
  );
}

/**
 * Zentrale Qualitätsansicht des Rechtsbestands. Alle Listen kommen aus einer
 * serverseitigen Auswertung; die Oberfläche zählt nichts selbst nach.
 */
export function QualityTab({ onOpenAct, onOpenVersion, onOpenConflicts }: Props) {
  const quality = useAdminQuality(WINDOW_DAYS);

  if (quality.isLoading) {
    return (
      <div className="space-y-4" aria-busy="true">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
          {Array.from({ length: 6 }).map((_, index) => (
            <Skeleton key={index} className="h-24 w-full" />
          ))}
        </div>
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  if (quality.isError || !quality.data) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <AlertCircle className="h-4 w-4" aria-hidden="true" />
            Qualitätslage nicht verfügbar
          </CardTitle>
          <CardDescription>
            {quality.error instanceof Error
              ? quality.error.message
              : "Die Qualitätskennzahlen konnten nicht geladen werden."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="outline" onClick={() => quality.refetch()}>
            <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />
            Erneut versuchen
          </Button>
        </CardContent>
      </Card>
    );
  }

  const data = quality.data;
  const metrics = [
    { label: "Fehlende Quellen", value: data.counts.missing_sources, hint: "Fassungen ohne Quell-URL" },
    {
      label: "Unvollständige Fassungen",
      value: data.counts.incomplete_versions,
      hint: "Unvollständig oder ohne Normen",
    },
    {
      label: "Ungeprüfte Importe",
      value: data.counts.unverified_imports,
      hint: "Noch keine fachliche Verifizierung",
    },
    {
      label: "Aktualisierungsbedarf",
      value: data.counts.update_needed,
      hint: "Keine geltende Fassung, neuer Import oder über zwölf Monate alt",
    },
    { label: "Offene Prüffälle", value: data.counts.open_conflicts, hint: "Konflikte in Bearbeitung" },
    {
      label: "Fehlgeschlagene Importe",
      value: data.counts.failed_imports,
      hint: `Letzte ${data.window_days} Tage`,
    },
  ];

  const nothing = (count: number) =>
    count === 0 ? (
      <p className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
        Nichts offen.
      </p>
    ) : null;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldAlert className="h-4 w-4" aria-hidden="true" />
            Qualitätsdashboard
          </CardTitle>
          <CardDescription>
            Zentraler Blick auf fehlende Quellen, unvollständige Fassungen, ungeprüfte Importe und
            Aktualisierungsbedarf. Stand {formatAdminDateTime(data.generated_at)}; die
            Aktualisierungslage bewertet den veröffentlichten Bestand unabhängig vom Zeitraum.
          </CardDescription>
        </CardHeader>
      </Card>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
        {metrics.map((metric) => (
          <Card key={metric.label}>
            <CardHeader className="pb-2">
              <CardDescription>{metric.label}</CardDescription>
              <CardTitle className="text-3xl tabular-nums">{metric.value}</CardTitle>
              <p className="text-xs text-muted-foreground">{metric.hint}</p>
            </CardHeader>
          </Card>
        ))}
      </div>

      {data.counts.open_conflicts > 0 ? (
        <Alert onClick={onOpenConflicts} />
      ) : null}

      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Fehlende Quellen</CardTitle>
            <CardDescription>Fassungen ohne hinterlegte Quell-URL, neueste zuerst.</CardDescription>
          </CardHeader>
          <CardContent>
            {nothing(data.missing_sources.length)}
            <ul className="space-y-3">
              {data.missing_sources.map((row) => (
                <VersionRow
                  key={row.version_id}
                  row={row}
                  onOpenAct={onOpenAct}
                  onOpenVersion={onOpenVersion}
                  meta="Herkunft in der fachlichen Prüfung belegen."
                />
              ))}
            </ul>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Unvollständige Fassungen</CardTitle>
            <CardDescription>
              Als unvollständig gekennzeichnet oder ohne übernommene Norm.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {nothing(data.incomplete_versions.length)}
            <ul className="space-y-3">
              {data.incomplete_versions.map((row) => (
                <VersionRow
                  key={row.version_id}
                  row={row}
                  onOpenAct={onOpenAct}
                  onOpenVersion={onOpenVersion}
                  meta={
                    typeof row.provision_count === "number"
                      ? `${row.provision_count} Norm${row.provision_count === 1 ? "" : "en"} übernommen`
                      : undefined
                  }
                />
              ))}
            </ul>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Ungeprüfte Importe</CardTitle>
            <CardDescription>
              Importierte Fassungen ohne fachliche Verifizierung. Ein Import allein veröffentlicht
              nichts.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {nothing(data.unverified_imports.length)}
            <ul className="space-y-3">
              {data.unverified_imports.map((row) => (
                <VersionRow
                  key={row.version_id}
                  row={row}
                  onOpenAct={onOpenAct}
                  onOpenVersion={onOpenVersion}
                />
              ))}
            </ul>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Aktualisierungsbedarf</CardTitle>
            <CardDescription>
              Keine geltende veröffentlichte Fassung, eine neuere unveröffentlichte Fassung oder
              seit über zwölf Monaten unverändert.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {nothing(data.update_needed.length)}
            <ul className="space-y-3">
              {data.update_needed.map((row) => (
                <li key={row.act_id} className="rounded-md border p-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">
                        {row.act_short_title || row.act_title}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {row.valid_from
                          ? `Letzte veröffentlichte Fassung ab ${formatAdminDate(row.valid_from)}`
                          : "Keine veröffentlichte Fassung"}
                      </p>
                    </div>
                    <Badge variant="outline">{qualityUpdateReasonLabel(row.reason)}</Badge>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Button size="sm" variant="outline" onClick={() => onOpenAct(row.act_id)}>
                      Rechtsvorschrift
                    </Button>
                    {row.version_id ? (
                      <Button
                        size="sm"
                        onClick={() => onOpenVersion(row.act_id, row.version_id as string)}
                      >
                        Fassung prüfen
                      </Button>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>

      <p className="flex items-center gap-2 text-xs text-muted-foreground">
        <ArrowRight className="h-3 w-3" aria-hidden="true" />
        Prüffälle und ihre Entscheidungen stehen im Reiter „Konflikte“; ein erneuter Scan öffnet
        bereits geklärte Fälle nicht wieder.
      </p>
    </div>
  );
}

function Alert({ onClick }: { onClick: () => void }) {
  return (
    <Card className="border-amber-300/60 bg-amber-50/60">
      <CardContent className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
        <span>
          Offene Prüffälle zu doppelten, widersprüchlichen oder unvollständigen Fassungen sind im
          Konflikte-Reiter zu entscheiden.
        </span>
        <Button size="sm" variant="outline" onClick={onClick}>
          Zu den Konflikten
          <ArrowRight className="ml-1 h-4 w-4" aria-hidden="true" />
        </Button>
      </CardContent>
    </Card>
  );
}
