import { useState } from "react";
import { AlertCircle, ArrowLeft, ExternalLink, FilePlus2, Pencil, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useAdminAct } from "../hooks";
import { ActEditDialog } from "./ActEditDialog";
import {
  actTypeLabel,
  formatAdminDate,
  formatAdminDateTime,
  jurisdictionLabel,
  safeHttpUrl,
  sourceLabel,
  versionKindLabel,
  versionStatusLabel,
} from "../logic";
import {
  CompletenessBadge,
  PublishedBadge,
  SyntheticBadge,
  VerificationBadge,
} from "./StatusBadges";

type Props = {
  actId: string;
  onBack: () => void;
  onPreview: (actId: string, versionId: string) => void;
  onImport: () => void;
};

export function ActDetail({ actId, onBack, onPreview, onImport }: Props) {
  const act = useAdminAct(actId);
  const [editOpen, setEditOpen] = useState(false);

  if (act.isLoading) {
    return (
      <div className="space-y-4" aria-busy="true">
        <Skeleton className="h-10 w-40" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  if (act.isError || !act.data) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <AlertCircle className="h-4 w-4" aria-hidden="true" />
            Rechtsvorschrift nicht verfügbar
          </CardTitle>
          <CardDescription>
            {act.error instanceof Error ? act.error.message : "Die Rechtsvorschrift wurde nicht gefunden."}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex gap-2">
          <Button variant="outline" onClick={onBack}>
            <ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true" />
            Zurück
          </Button>
          <Button variant="outline" onClick={() => act.refetch()}>
            <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />
            Erneut versuchen
          </Button>
        </CardContent>
      </Card>
    );
  }

  const data = act.data;
  const sourceUrl = safeHttpUrl(data.source_url);
  const latestSourceKey = data.versions[0]?.source_key ?? null;
  const published = data.versions.some((version) => version.is_published);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button variant="ghost" onClick={onBack}>
          <ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true" />
          Alle Rechtsvorschriften
        </Button>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setEditOpen(true)}>
            <Pencil className="mr-2 h-4 w-4" aria-hidden="true" />
            Stammdaten bearbeiten
          </Button>
          <Button onClick={onImport}>
            <FilePlus2 className="mr-2 h-4 w-4" aria-hidden="true" />
            Neue Fassung importieren
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-xl">{data.title}</CardTitle>
          <CardDescription className="break-all">
            {data.short_title}
            {data.official_abbreviation ? ` · ${data.official_abbreviation}` : ""} · {data.canonical_key}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <dt className="text-muted-foreground">Geltungsbereich</dt>
              <dd>{jurisdictionLabel(data.jurisdiction)}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Rechtsaktart</dt>
              <dd>{actTypeLabel(data.act_type)}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Sprache</dt>
              <dd>{data.language ?? "nicht hinterlegt"}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Fassungen</dt>
              <dd className="tabular-nums">{data.versions.length}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-muted-foreground">Amtliche Fundstelle</dt>
              <dd>{data.official_reference || "nicht hinterlegt"}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-muted-foreground">Quelle</dt>
              <dd>
                {sourceUrl ? (
                  <a
                    className="inline-flex items-center gap-1 underline underline-offset-2"
                    href={sourceUrl}
                    target="_blank"
                    rel="noreferrer noopener"
                  >
                    {sourceLabel(latestSourceKey)}
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                ) : (
                  "keine Quellen-URL hinterlegt"
                )}
              </dd>
            </div>
          </dl>
          {data.description ? (
            <p className="text-sm text-muted-foreground">{data.description}</p>
          ) : null}
          {(data.external_identifiers ?? []).length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {(data.external_identifiers ?? []).map((identifier) => (
                <Badge key={`${identifier.scheme}:${identifier.value}`} variant="outline">
                  {identifier.scheme}: {identifier.value}
                </Badge>
              ))}
            </div>
          ) : null}
        </CardContent>
      </Card>

      {published ? (
        <p className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          Veröffentlichte Fassungen sind unveränderlich. Korrekturen am Wortlaut werden in einer
          neuen Korrekturfassung vorgenommen, die erneut geprüft und veröffentlicht werden muss;
          die veröffentlichte Ausgangsfassung bleibt erhalten. Stammdaten der Akte können direkt
          berichtigt werden.
        </p>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Fassungen</CardTitle>
          <CardDescription>
            Gültigkeitszeitraum, Fundstelle und Veröffentlichungsstatus. Die Vorschau ist auch für
            unveröffentlichte Fassungen verfügbar.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {data.versions.length === 0 ? (
            <p className="text-sm text-muted-foreground">Noch keine Fassung vorhanden.</p>
          ) : (
            <ul className="space-y-3">
              {data.versions.map((version) => (
                <li key={version.id} className="rounded-md border p-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-medium">
                        {version.version_label}
                        <span className="ml-2 text-sm font-normal text-muted-foreground">
                          {versionKindLabel(version.version_kind)}
                        </span>
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {formatAdminDate(version.valid_from)}
                        {version.valid_to ? ` bis ${formatAdminDate(version.valid_to)}` : " bis heute"}
                        {" · "}
                        {versionStatusLabel(version.status)}
                        {" · "}
                        {version.provision_count} Normen
                      </p>
                      <p className="mt-1 text-sm">
                        Fundstelle: {version.official_reference || "nicht hinterlegt"}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Quelle: {sourceLabel(version.source_key)} · Import{" "}
                        {formatAdminDateTime(version.imported_at)}
                        {version.imported_by_name ? ` durch ${version.imported_by_name}` : ""}
                      </p>
                      {version.published_at ? (
                        <p className="text-xs text-muted-foreground">
                          Veröffentlicht {formatAdminDateTime(version.published_at)}
                          {version.published_by_name ? ` durch ${version.published_by_name}` : ""}
                        </p>
                      ) : null}
                      {version.verified_at ? (
                        <p className="text-xs text-muted-foreground">
                          Verifiziert {formatAdminDateTime(version.verified_at)}
                          {version.verified_by_name ? ` durch ${version.verified_by_name}` : ""}
                        </p>
                      ) : null}
                    </div>
                    <Button size="sm" variant="outline" onClick={() => onPreview(data.id, version.id)}>
                      Fassung ansehen
                    </Button>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <PublishedBadge published={version.is_published} />
                    <VerificationBadge status={version.verification_status} />
                    <CompletenessBadge status={version.completeness} />
                    <SyntheticBadge sourceKey={version.source_key} />
                  </div>
                  {version.change_kind === "technical_correction" ? (
                    <p className="mt-2 text-xs text-muted-foreground">
                      Technische Korrektur: {version.correction_reason || "ohne Begründung"}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <ActEditDialog act={data} open={editOpen} onOpenChange={setEditOpen} />
    </div>
  );
}
