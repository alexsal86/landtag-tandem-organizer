import { AlertCircle, ExternalLink, Info } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useAdminSources } from "../hooks";
import {
  buildSourceViews,
  formatAdminDate,
  safeHttpUrl,
  sourceStatusLabel,
  usageClassLabel,
} from "../logic";
import type { AdminSourceView } from "../types";

export function SourceCard({ source }: { source: AdminSourceView }) {
  const url = safeHttpUrl(source.terms_url);
  return (
    <Card className={source.synthetic ? "border-destructive/50" : undefined}>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <CardTitle className="text-base">{source.label}</CardTitle>
            <CardDescription>{source.publisher}</CardDescription>
          </div>
          <div className="flex flex-wrap gap-2">
            <Badge variant={source.status === "active" ? "default" : "outline"}>
              {sourceStatusLabel(source.status)}
            </Badge>
            {source.synthetic ? <Badge variant="destructive">Synthetisch</Badge> : null}
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <dl className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
          <div>
            <dt className="text-muted-foreground">Nutzungsgrundlage</dt>
            <dd className="break-all">{source.usage_basis}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Nutzungsklasse</dt>
            <dd>{usageClassLabel(source.usage_class)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Datenformate</dt>
            <dd>{source.formats.join(", ") || "nicht dokumentiert"}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Historie</dt>
            <dd>{source.history_scope}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Letzte Quellenprüfung</dt>
            <dd>{formatAdminDate(source.last_reviewed_at)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Adapter</dt>
            <dd className="break-all">
              {source.adapter_key
                ? `${source.adapter_key}${source.adapter_version ? ` (${source.adapter_version})` : ""}`
                : "kein Adapter hinterlegt"}
            </dd>
          </div>
        </dl>

        {url ? (
          <a
            className="inline-flex items-center gap-1 underline underline-offset-2"
            href={url}
            target="_blank"
            rel="noreferrer noopener"
          >
            Quellen-URL
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </a>
        ) : (
          <p className="text-muted-foreground">Keine Quellen-URL hinterlegt.</p>
        )}

        {source.limitations.length > 0 ? (
          <div>
            <p className="font-medium">Bekannte Einschränkungen</p>
            <ul className="mt-1 list-disc space-y-1 pl-5 text-muted-foreground">
              {source.limitations.map((limitation, index) => (
                <li key={`${source.source_key}-${index}`}>{limitation}</li>
              ))}
            </ul>
          </div>
        ) : null}

        <p className="text-xs text-muted-foreground">{source.attribution}</p>
      </CardContent>
    </Card>
  );
}

export function SourcesTab() {
  const sources = useAdminSources();
  const views = buildSourceViews(sources.data ?? []);

  return (
    <div className="space-y-4">
      <Alert>
        <Info className="h-4 w-4" aria-hidden="true" />
        <AlertTitle>Nutzungsrechte und Automatisierung</AlertTitle>
        <AlertDescription>
          Eine Freigabe oder ein Import in dieser Oberfläche ersetzt keine tatsächlich geklärte
          Nutzungsgrundlage. Automatisierte Abrufe sind nur bei aktivem Status und dokumentierter
          Freigabe vorgesehen; gesperrte oder ungeklärte Quellen werden nicht abgerufen.
          Synthetische Testdaten bleiben dauerhaft als solche gekennzeichnet.
        </AlertDescription>
      </Alert>

      {sources.isLoading ? (
        <div className="grid gap-3 lg:grid-cols-2" aria-busy="true">
          {Array.from({ length: 4 }).map((_, index) => (
            <Skeleton key={index} className="h-64 w-full" />
          ))}
        </div>
      ) : (
        <>
          {sources.isError ? (
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" aria-hidden="true" />
              <AlertTitle>Persistente Quellenangaben nicht verfügbar</AlertTitle>
              <AlertDescription>
                {sources.error instanceof Error ? sources.error.message : "Die Quellen konnten nicht geladen werden."}{" "}
                Angezeigt wird das typisierte Quellenregister.
                <Button variant="outline" size="sm" className="ml-2" onClick={() => sources.refetch()}>
                  Erneut versuchen
                </Button>
              </AlertDescription>
            </Alert>
          ) : null}
          <div className="grid gap-3 lg:grid-cols-2">
            {views.map((source) => (
              <SourceCard key={source.source_key} source={source} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
