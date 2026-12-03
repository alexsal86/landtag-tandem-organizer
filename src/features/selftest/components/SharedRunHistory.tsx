import { useEffect, useState } from "react";
import { compareRuns, loadHistory, type HistoryRun } from "../history";
import { definitionChange, definitionChangeMessage } from "../definition";
import { SELFTEST_SCENARIOS } from "../registry";
import { detailsTruncationNote, stepDiagnostic } from "../stepDiagnostics";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export function SharedRunHistory({ tenantId, refreshKey }: { tenantId: string; refreshKey: string }) {
  const [history, setHistory] = useState<HistoryRun[]>([]);
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    setHistory([]); setError(false);
    loadHistory(tenantId).then(rows => { if (active) setHistory(rows); }).catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [tenantId, refreshKey]);
  return <Card><CardHeader><CardTitle>Gemeinsamer Verlauf im Büro</CardTitle></CardHeader><CardContent className="space-y-2 text-sm">
    {error ? <p>Gemeinsamer Verlauf konnte nicht geladen werden. Lokale Berichte bleiben verfügbar.</p> : history.length === 0 ? <p>Noch keine gemeinsamen Läufe gespeichert.</p> : history.slice(0, 60).map(run => {
      const previous = history.find(r => r.scenario_id === run.scenario_id && r.created_at < run.created_at);
      const diff = previous ? compareRuns(previous.steps, run.steps) : null;
      // Der Umfang steckt im Lauf selbst; damit gilt ein grüner Lauf eines
      // Kollegen nicht weiter, wenn Schritte oder Server-Prüfpunkte dazukamen.
      const scenario = SELFTEST_SCENARIOS.find(entry => entry.id === run.scenario_id);
      // Läufe ohne gespeicherten Umfang lassen sich nicht verlässlich vergleichen
      // (Läufe können zusätzliche Schritte ausführen) und bleiben unmarkiert.
      const change = scenario && run.definition_components?.length
        ? definitionChange({ definitionComponents: run.definition_components, steps: run.steps }, scenario)
        : null;
      const outdated = change?.changed === true;
      return <details key={run.id}><summary className={outdated ? "cursor-pointer text-muted-foreground" : "cursor-pointer"}>
        {run.scenario_title} · {run.status} · {new Date(run.created_at).toLocaleString("de-DE")}{diff ? ` · ${diff.fixed.length} behoben / ${diff.broken.length} neue Fehler` : ""}{outdated ? " · Neu zu testen" : ""}
      </summary>
        {outdated && change && scenario && <p data-testid="shared-run-outdated" className="my-1 rounded border border-border bg-muted/60 p-2 text-xs text-muted-foreground">
          <strong className="text-foreground">Testumfang geändert</strong> seit diesem Lauf: {definitionChangeMessage(change, scenario)}. Bitte in diesem Büro erneut ausführen.
        </p>}
        <ul>{run.steps.map(step => {
          const diagnostic = stepDiagnostic(step);
          return <li key={step.id} className="py-1">{step.label}: {step.status}
            {diagnostic
              ? <>{diagnostic.code ? ` · Code ${diagnostic.code}` : ""}{diagnostic.summary ? ` · ${diagnostic.summary}` : ""}</>
              : step.message ? ` ${step.message}` : ""}
            {detailsTruncationNote(step) && <span className="block text-xs text-muted-foreground">{detailsTruncationNote(step)}</span>}
            {step.details !== undefined && <pre className="whitespace-pre-wrap break-all text-xs">{JSON.stringify(step.details, null, 2)}</pre>}
          </li>;
        })}</ul>
        {run.cleanup?.status === "failed" && <p className="text-destructive">Aufräumen fehlgeschlagen{run.cleanup.message ? `: ${run.cleanup.message}` : "."}</p>}
      </details>;
    })}
  </CardContent></Card>;
}
