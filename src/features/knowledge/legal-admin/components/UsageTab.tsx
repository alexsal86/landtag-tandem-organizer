import { useState } from "react";
import { AlertCircle, BarChart3, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useAdminUsage } from "../hooks";
import { formatAdminDateTime, jurisdictionLabel } from "../logic";
import type { AdminUsageAct } from "../types";

const WINDOWS = [7, 30, 90, 365] as const;

type Sort = "usage" | "open" | "title";

const SORT_LABELS: Record<Sort, string> = {
  usage: "Nutzung (absteigend)",
  open: "Offene Fragen (absteigend)",
  title: "Akte (alphabetisch)",
};

function sortActs(acts: readonly AdminUsageAct[], sort: Sort): AdminUsageAct[] {
  return [...acts].sort((a, b) => {
    if (sort === "open") {
      return (
        b.open_questions - a.open_questions ||
        b.questions - a.questions ||
        a.title.localeCompare(b.title, "de")
      );
    }
    if (sort === "title") return a.title.localeCompare(b.title, "de");
    return (
      b.questions - a.questions ||
      b.open_questions - a.open_questions ||
      a.title.localeCompare(b.title, "de")
    );
  });
}

type Props = {
  onOpenAct: (actId: string) => void;
};

/**
 * Aggregierte Nutzung des öffentlichen Rechtsbestands. Die Ansicht zeigt
 * bewusst keine Fragetexte, Notizinhalte oder einzelne Büros – nur Zählwerte
 * je Akte, damit sich Pflege und Offenheit priorisieren lassen.
 */
export function UsageTab({ onOpenAct }: Props) {
  const [days, setDays] = useState<number>(30);
  const [sort, setSort] = useState<Sort>("usage");
  const usage = useAdminUsage(days);

  if (usage.isLoading) {
    return (
      <div className="space-y-4" aria-busy="true">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          {Array.from({ length: 5 }).map((_, index) => (
            <Skeleton key={index} className="h-24 w-full" />
          ))}
        </div>
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  if (usage.isError || !usage.data) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <AlertCircle className="h-4 w-4" aria-hidden="true" />
            Nutzung nicht verfügbar
          </CardTitle>
          <CardDescription>
            {usage.error instanceof Error
              ? usage.error.message
              : "Die aggregierte Nutzung konnte nicht geladen werden."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="outline" onClick={() => usage.refetch()}>
            <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />
            Erneut versuchen
          </Button>
        </CardContent>
      </Card>
    );
  }

  const data = usage.data;
  const acts = sortActs(data.acts, sort);
  const metrics = [
    { label: "Fragen im Zeitraum", value: data.totals.questions },
    { label: "Offene Fragen", value: data.totals.open_questions },
    { label: "Beantwortete Fragen", value: data.totals.answered_questions },
    { label: "Beteiligte Büros", value: data.totals.offices },
    { label: "Interne Norm-Notizen", value: data.totals.notes },
    { label: "Suchanfragen", value: data.totals.searches },
    { label: "Erfolglose Suchen", value: data.totals.failed_searches },
    { label: "Normaufrufe", value: data.totals.norm_views },
  ];

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <BarChart3 className="h-4 w-4" aria-hidden="true" />
              Aggregierte Corpus-Nutzung
            </CardTitle>
            <CardDescription>
              Nur Zählwerte, keine Fragetexte, Notizinhalte, Konten oder Zuordnung zu
              einzelnen Büros. Suchbegriffe erscheinen erst, wenn sie in mindestens
              zwei Büros vorkamen; Normaufrufe erst ab drei Aufrufen. Zeitraum ab{" "}
              {formatAdminDateTime(data.since)}.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              Zeitraum
              <select
                className="h-9 rounded-md border border-input bg-background px-2 text-sm"
                value={days}
                onChange={(event) => setDays(Number(event.target.value))}
              >
                {WINDOWS.map((value) => (
                  <option key={value} value={value}>
                    {value} Tage
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              Sortierung
              <select
                className="h-9 rounded-md border border-input bg-background px-2 text-sm"
                value={sort}
                onChange={(event) => setSort(event.target.value as Sort)}
              >
                {(Object.keys(SORT_LABELS) as Sort[]).map((value) => (
                  <option key={value} value={value}>
                    {SORT_LABELS[value]}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </CardHeader>
      </Card>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {metrics.map((metric) => (
          <Card key={metric.label}>
            <CardHeader className="pb-2">
              <CardDescription>{metric.label}</CardDescription>
              <CardTitle className="text-3xl tabular-nums">
                {metric.value}
              </CardTitle>
            </CardHeader>
          </Card>
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Häufige Suchanfragen</CardTitle>
            <CardDescription>
              Normalisierte Suchbegriffe mit Treffern, nur ab zwei beteiligten Büros.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {data.top_queries.length === 0 ? (
              <p className="py-4 text-sm text-muted-foreground">
                Keine Suchbegriffe, die die Mindestgruppengröße erreichen.
              </p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground">
                    <th className="py-2 pr-3 font-medium">Suchbegriff</th>
                    <th className="px-3 py-2 text-right font-medium">Aufrufe</th>
                    <th className="py-2 pl-3 text-right font-medium">Büros</th>
                  </tr>
                </thead>
                <tbody>
                  {data.top_queries.map((row) => (
                    <tr key={row.query} className="border-b last:border-0">
                      <td className="py-2 pr-3">{row.query}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{row.uses}</td>
                      <td className="py-2 pl-3 text-right tabular-nums">{row.offices}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Erfolglose Suchen</CardTitle>
            <CardDescription>
              Anfragen ohne Treffer im Zeitraum; ein Hinweis auf Lücken im Bestand oder in den
              Suchbegriffen.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {data.failed_queries.length === 0 ? (
              <p className="py-4 text-sm text-muted-foreground">
                Keine erfolglosen Suchbegriffe mit ausreichender Gruppengröße.
              </p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground">
                    <th className="py-2 pr-3 font-medium">Suchbegriff</th>
                    <th className="px-3 py-2 text-right font-medium">Aufrufe</th>
                    <th className="py-2 pl-3 text-right font-medium">Büros</th>
                  </tr>
                </thead>
                <tbody>
                  {data.failed_queries.map((row) => (
                    <tr key={row.query} className="border-b last:border-0">
                      <td className="py-2 pr-3">{row.query}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{row.uses}</td>
                      <td className="py-2 pl-3 text-right tabular-nums">{row.offices}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Häufig gelesene Normen</CardTitle>
          <CardDescription>
            Anonyme Tageszähler je Norm; keine Konten, Sitzungen oder Büros. Erst ab drei Aufrufen
            im Zeitraum ausgewiesen.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {data.top_provisions.length === 0 ? (
            <p className="py-4 text-sm text-muted-foreground">
              Keine Norm mit ausreichenden Aufrufen im Zeitraum.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[620px] text-sm">
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground">
                    <th className="py-2 pr-3 font-medium">Norm</th>
                    <th className="px-3 py-2 font-medium">Akte</th>
                    <th className="px-3 py-2 text-right font-medium">Aufrufe</th>
                    <th className="py-2 pl-3 font-medium">Zuletzt</th>
                  </tr>
                </thead>
                <tbody>
                  {data.top_provisions.map((row) => (
                    <tr key={row.provision_id} className="border-b last:border-0">
                      <td className="py-2 pr-3">
                        <p className="font-medium">{row.label}</p>
                        {row.heading ? (
                          <p className="text-xs text-muted-foreground">{row.heading}</p>
                        ) : null}
                      </td>
                      <td className="px-3 py-2">
                        <button
                          type="button"
                          className="text-left underline-offset-2 hover:underline"
                          onClick={() => onOpenAct(row.act_id)}
                        >
                          {row.act_short_title || row.act_title}
                        </button>
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{row.views}</td>
                      <td className="py-2 pl-3 text-xs text-muted-foreground">
                        {row.last_viewed ? formatAdminDateTime(row.last_viewed) : "unbekannt"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Nutzung nach Akte</CardTitle>
          <CardDescription>
            {acts.length === 0
              ? "Im gewählten Zeitraum wurde keine Akte mit Wissensfragen verknüpft."
              : `${acts.length} Akte${acts.length === 1 ? "" : "n"} mit Wissensbezügen im Zeitraum.`}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {acts.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-sm">
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground">
                    <th className="py-2 pr-3 font-medium">Akte</th>
                    <th className="px-3 py-2 text-right font-medium">Fragen</th>
                    <th className="px-3 py-2 text-right font-medium">Offen</th>
                    <th className="px-3 py-2 text-right font-medium">
                      Beantwortet
                    </th>
                    <th className="px-3 py-2 text-right font-medium">Büros</th>
                    <th className="px-3 py-2 font-medium">Zuletzt</th>
                    <th className="py-2 pl-3" />
                  </tr>
                </thead>
                <tbody>
                  {acts.map((act) => (
                    <tr key={act.id} className="border-b last:border-0">
                      <td className="min-w-0 py-3 pr-3">
                        <p className="font-medium">{act.title}</p>
                        <p className="text-xs text-muted-foreground">
                          {act.short_title}
                          {act.official_abbreviation
                            ? ` · ${act.official_abbreviation}`
                            : ""}
                          {` · ${jurisdictionLabel(act.jurisdiction)}`}
                          {act.archived_at ? " · archiviert" : ""}
                        </p>
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums">
                        {act.questions}
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums">
                        {act.open_questions}
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums">
                        {act.answered_questions}
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums">
                        {act.offices}
                      </td>
                      <td className="px-3 py-3 text-xs text-muted-foreground">
                        {formatAdminDateTime(act.last_used_at)}
                      </td>
                      <td className="py-3 pl-3 text-right">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => onOpenAct(act.id)}
                        >
                          Öffnen
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="py-6 text-center text-sm text-muted-foreground">
              Keine Nutzung im gewählten Zeitraum.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
