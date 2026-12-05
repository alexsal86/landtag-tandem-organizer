import { useState } from "react";
import { AlertCircle, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useAdminActs, useAdminCursorTrail } from "../hooks";
import {
  formatAdminDate,
  jurisdictionLabel,
  sourceLabel,
} from "../logic";
import { PaginationControls } from "./PaginationControls";
import { CompletenessBadge, SyntheticBadge, VerificationBadge } from "./StatusBadges";

const LIMIT = 25;

type Props = {
  onOpenAct: (actId: string) => void;
};

export function ActsTab({ onOpenAct }: Props) {
  const [input, setInput] = useState("");
  const [query, setQuery] = useState("");
  const trail = useAdminCursorTrail();
  const acts = useAdminActs(query, trail.cursor, LIMIT);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    trail.reset();
    setQuery(input.trim());
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Rechtsvorschriften durchsuchen</CardTitle>
          <CardDescription>
            Titel, Kurzbezeichnung, Abkürzung oder kanonischer Schlüssel. Die Suche läuft
            serverseitig; die harte Seitengrenze meldet der Server als {"limit_cap"}.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form className="flex flex-col gap-2 sm:flex-row" onSubmit={submit} role="search">
            <div className="flex-1">
              <Label htmlFor="legal-act-search" className="sr-only">
                Rechtsvorschrift suchen
              </Label>
              <Input
                id="legal-act-search"
                value={input}
                onChange={(event) => setInput(event.target.value)}
                placeholder="z. B. Landesbauordnung oder LBO"
                maxLength={100}
                autoComplete="off"
              />
            </div>
            <Button type="submit">
              <Search className="mr-2 h-4 w-4" aria-hidden="true" />
              Suchen
            </Button>
            {query ? (
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setInput("");
                  setQuery("");
                  trail.reset();
                }}
              >
                Zurücksetzen
              </Button>
            ) : null}
          </form>
        </CardContent>
      </Card>

      {acts.isLoading ? (
        <div className="space-y-3" aria-busy="true">
          {Array.from({ length: 4 }).map((_, index) => (
            <Skeleton key={index} className="h-32 w-full" />
          ))}
        </div>
      ) : acts.isError ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <AlertCircle className="h-4 w-4" aria-hidden="true" />
              Liste nicht verfügbar
            </CardTitle>
            <CardDescription>
              {acts.error instanceof Error ? acts.error.message : "Die Rechtsvorschriften konnten nicht geladen werden."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button variant="outline" onClick={() => acts.refetch()}>
              Erneut versuchen
            </Button>
          </CardContent>
        </Card>
      ) : acts.items.length === 0 ? (
        <Card>
          <CardContent className="py-8 text-center text-sm text-muted-foreground">
            Keine Rechtsvorschrift gefunden.
          </CardContent>
        </Card>
      ) : (
        <>
          <ul className="space-y-3">
            {acts.items.map((act) => (
              <li key={act.id}>
                <Card>
                  <CardHeader className="pb-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <CardTitle className="text-base">
                          {act.title}
                          {act.official_abbreviation ? (
                            <span className="ml-2 text-sm font-normal text-muted-foreground">
                              ({act.official_abbreviation})
                            </span>
                          ) : null}
                        </CardTitle>
                        <CardDescription className="mt-1 break-all">
                          {act.short_title} · {act.canonical_key}
                        </CardDescription>
                      </div>
                      <Button size="sm" onClick={() => onOpenAct(act.id)}>
                        Öffnen
                      </Button>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2 lg:grid-cols-4">
                      <div>
                        <dt className="text-muted-foreground">Geltungsbereich</dt>
                        <dd>{jurisdictionLabel(act.jurisdiction)}</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Fassungen</dt>
                        <dd className="tabular-nums">{act.version_count}</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Letzter Rechtsstand</dt>
                        <dd>
                          {act.latest_valid_from ? formatAdminDate(act.latest_valid_from) : "keine Fassung"}
                          {act.latest_version_label ? ` · ${act.latest_version_label}` : ""}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Quellenherkunft</dt>
                        <dd className="break-all">{sourceLabel(act.latest_source_key)}</dd>
                      </div>
                    </dl>
                    <div className="flex flex-wrap items-center gap-2">
                      {act.archived_at ? (
                        <Badge variant="secondary">Archiviert</Badge>
                      ) : null}
                      <VerificationBadge status={act.latest_verification_status} />
                      <CompletenessBadge status={act.latest_completeness} />
                      <SyntheticBadge sourceKey={act.latest_source_key} />
                      {act.has_unpublished ? (
                        <span className="text-xs text-muted-foreground">
                          Unveröffentlichte Fassung vorhanden
                        </span>
                      ) : null}
                    </div>
                  </CardContent>
                </Card>
              </li>
            ))}
          </ul>
          <PaginationControls
            loaded={acts.items.length}
            total={acts.total}
            limitCap={acts.limitCap}
            hasPrevious={trail.canGoPrevious}
            hasNext={Boolean(acts.nextCursor)}
            onPrevious={trail.goPrevious}
            onNext={() => {
              if (acts.nextCursor) trail.goNext(acts.nextCursor);
            }}
            busy={acts.isFetching}
            label="Rechtsvorschriften"
          />
        </>
      )}
    </div>
  );
}
