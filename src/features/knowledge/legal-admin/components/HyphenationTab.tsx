import { useCallback, useEffect, useState } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  correctAdminHyphenation,
  getAdminHyphenationHistory,
  getAdminHyphenationProvision,
  scanAdminHyphenation,
} from "../api";
import { useAdminCursorTrail } from "../hooks";
import {
  HYPHENATION_ISSUES,
  HYPHENATION_ISSUE_LABELS,
  hyphenationCorrectionProblem,
  hyphenationIssueLabel,
} from "../logic";
import type {
  AdminCursor,
  AdminHyphenationFinding,
  AdminHyphenationHistoryRow,
  AdminHyphenationIssue,
  AdminHyphenationProvision,
  AdminHyphenationResult,
} from "../types";
import { PaginationControls } from "./PaginationControls";

type Props = {
  onOpenVersion: (actId: string, versionId: string) => void;
};

const PAGE_SIZE = 25;

/**
 * Worttrennung im Bestand: Der Scan ist eine Prüfliste, keine automatische
 * Korrektur. Erst der ausdrücklich bestätigte Dialog ändert den Wortlaut genau
 * einer Normfassung; veröffentlichte Fassungen werden als neue Korrekturfassung
 * kopiert und behalten ihre Normidentität.
 */
export function HyphenationTab({ onOpenVersion }: Props) {
  const [findings, setFindings] = useState<AdminHyphenationFinding[]>([]);
  const [history, setHistory] = useState<AdminHyphenationHistoryRow[]>([]);
  const [reason, setReason] = useState<AdminHyphenationIssue | "all">("all");
  const [includeUnpublished, setIncludeUnpublished] = useState(true);
  const scanTrail = useAdminCursorTrail();
  const historyTrail = useAdminCursorTrail();
  const resetScanTrail = scanTrail.reset;
  const resetHistoryTrail = historyTrail.reset;
  const [scanNext, setScanNext] = useState<AdminCursor | null>(null);
  const [scanCap, setScanCap] = useState<number | null>(null);
  const [historyNext, setHistoryNext] = useState<AdminCursor | null>(null);
  const [historyCap, setHistoryCap] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const [openFinding, setOpenFinding] = useState<AdminHyphenationFinding | null>(null);
  const [provision, setProvision] = useState<AdminHyphenationProvision | null>(null);
  const [provisionLoading, setProvisionLoading] = useState(false);
  const [text, setText] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<AdminHyphenationResult | null>(null);

  const loadHistory = useCallback(async (cursor: AdminCursor | null) => {
    setHistoryLoading(true);
    try {
      const page = await getAdminHyphenationHistory(PAGE_SIZE, cursor);
      setHistory(page.items);
      setHistoryNext(page.next_cursor);
      setHistoryCap(page.limit_cap);
    } catch (historyError) {
      setError(historyError instanceof Error ? historyError.message : String(historyError));
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  const loadFindings = useCallback(
    async (cursor: AdminCursor | null) => {
      setLoading(true);
      setError(null);
      try {
        const page = await scanAdminHyphenation({
          reason: reason === "all" ? null : reason,
          limit: PAGE_SIZE,
          cursor,
          includeUnpublished,
        });
        setFindings(page.items);
        setScanNext(page.next_cursor);
        setScanCap(page.limit_cap);
      } catch (scanError) {
        setError(scanError instanceof Error ? scanError.message : String(scanError));
      } finally {
        setLoading(false);
      }
    },
    [reason, includeUnpublished],
  );

  useEffect(() => {
    resetScanTrail();
    void loadFindings(null);
  }, [loadFindings, resetScanTrail]);

  useEffect(() => {
    resetHistoryTrail();
    void loadHistory(null);
  }, [loadHistory, resetHistoryTrail]);

  const openCorrection = async (finding: AdminHyphenationFinding) => {
    setOpenFinding(finding);
    setProvision(null);
    setResult(null);
    setNote("");
    setText("");
    setProvisionLoading(true);
    setError(null);
    try {
      const loaded = await getAdminHyphenationProvision(finding.provision_version_id);
      setProvision(loaded);
      setText(loaded?.text_content ?? "");
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : String(loadError));
    } finally {
      setProvisionLoading(false);
    }
  };

  const closeCorrection = () => {
    if (saving) return;
    setOpenFinding(null);
    setProvision(null);
    setResult(null);
  };

  const save = async () => {
    if (!provision) return;
    const problem = hyphenationCorrectionProblem({
      originalText: provision.text_content,
      text,
      reason: note,
    });
    if (problem) {
      setError(problem);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const applied = await correctAdminHyphenation({
        provisionVersionId: provision.provision_version_id,
        revision: provision.revision,
        text,
        reason: note.trim(),
      });
      setResult(applied);
      setMessage(
        applied.published_source
          ? "Die veröffentlichte Fassung bleibt unverändert; die Korrektur wurde als neue, unveröffentlichte Fassung angelegt und muss erneut geprüft und veröffentlicht werden."
          : "Der Wortlaut der unveröffentlichten Fassung wurde berichtigt; die fachliche Prüfung ist zurückgesetzt.",
      );
      await Promise.all([
        loadFindings(scanTrail.cursor),
        loadHistory(historyTrail.cursor),
      ]);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : String(saveError));
    } finally {
      setSaving(false);
    }
  };

  const correctionProblem = provision
    ? hyphenationCorrectionProblem({
        originalText: provision.text_content,
        text,
        reason: note,
      })
    : null;

  return (
    <div className="space-y-4">
      <Alert>
        <AlertTitle>Prüfliste statt automatischer Korrektur</AlertTitle>
        <AlertDescription>
          Der Scan zeigt mögliche Trennfehler aus bereits importierten Fassungen. Jede
          Berichtigung braucht eine Begründung, ändert ausschließlich den Wortlaut einer
          Normfassung und lässt Normidentität, Fassungsbezug und Verknüpfungen unberührt.
          Veröffentlichte Fassungen werden nur als neue Korrekturfassung kopiert.
        </AlertDescription>
      </Alert>

      {error ? (
        <Alert variant="destructive">
          <AlertTitle>Fehler</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      {message ? (
        <Alert>
          <AlertTitle>Korrektur dokumentiert</AlertTitle>
          <AlertDescription>{message}</AlertDescription>
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Trennfehler im Bestand suchen</CardTitle>
          <CardDescription>
            Bindestrich mit Leerzeichen, fehlender Bindestrich zwischen klein und groß,
            getrenntes Wort vor einem typischen Wortende und offener Bindestrich am
            Normende. Es werden keine Texte verändert.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-52 space-y-1">
              <Label htmlFor="hyphenation-reason">Prüffallart</Label>
              <Select
                value={reason}
                onValueChange={(value) => setReason(value as AdminHyphenationIssue | "all")}
              >
                <SelectTrigger id="hyphenation-reason">
                  <SelectValue placeholder="Alle Prüffälle" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Alle Prüffälle</SelectItem>
                  {HYPHENATION_ISSUES.map((issue) => (
                    <SelectItem key={issue} value={issue}>
                      {HYPHENATION_ISSUE_LABELS[issue]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={includeUnpublished}
                onCheckedChange={(checked) => setIncludeUnpublished(checked === true)}
              />
              Unveröffentlichte Fassungen einbeziehen
            </label>
            <Button
              onClick={() => {
                scanTrail.reset();
                void loadFindings(null);
              }}
              disabled={loading}
            >
              {loading ? "Suche läuft …" : "Suchen"}
            </Button>
          </div>

          {findings.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {loading
                ? "Der Bestand wird durchsucht …"
                : "Keine Prüffälle auf dieser Seite. Eine leere Liste ist kein Beweis für einen fehlerfreien Bestand."}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead>
                  <tr className="border-b text-left">
                    <th className="py-2 pr-3">Rechtsvorschrift</th>
                    <th className="py-2 pr-3">Norm</th>
                    <th className="py-2 pr-3">Prüffall</th>
                    <th className="py-2 pr-3">Fundstelle im Wortlaut</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2">Aktion</th>
                  </tr>
                </thead>
                <tbody>
                  {findings.map((finding) => (
                    <tr key={finding.provision_version_id} className="border-b align-top">
                      <td className="py-2 pr-3">
                        <div className="font-medium">{finding.act_title}</div>
                        <div className="text-xs text-muted-foreground">
                          {finding.act_short_title ?? "ohne Abkürzung"} · {finding.version_label}
                        </div>
                      </td>
                      <td className="py-2 pr-3">
                        <div>{finding.label}</div>
                        <div className="text-xs text-muted-foreground">{finding.canonical_key}</div>
                      </td>
                      <td className="py-2 pr-3">{hyphenationIssueLabel(finding.issue)}</td>
                      <td className="py-2 pr-3">
                        <div className="font-mono text-xs">{finding.matched}</div>
                        <div className="max-w-64 text-xs text-muted-foreground">…{finding.snippet}…</div>
                      </td>
                      <td className="py-2 pr-3">
                        <Badge variant={finding.is_published ? "secondary" : "outline"}>
                          {finding.is_published ? "veröffentlicht" : "unveröffentlicht"}
                        </Badge>
                      </td>
                      <td className="py-2">
                        <Button size="sm" variant="outline" onClick={() => void openCorrection(finding)}>
                          Prüfen
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <PaginationControls
            loaded={findings.length}
            limitCap={scanCap}
            hasPrevious={scanTrail.canGoPrevious}
            hasNext={Boolean(scanNext)}
            onPrevious={() => {
              const previous = scanTrail.previousCursor;
              scanTrail.goPrevious();
              void loadFindings(previous);
            }}
            onNext={() => {
              if (scanNext) {
                scanTrail.goNext(scanNext);
                void loadFindings(scanNext);
              }
            }}
            busy={loading}
            label="Prüffälle"
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Korrekturverlauf</CardTitle>
          <CardDescription>
            Append-only-Protokoll der Worttrennungskorrekturen; die Einträge bleiben auch
            nach einer späteren Korrekturfassung lesbar.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {historyLoading ? (
            <p className="text-sm text-muted-foreground">Der Verlauf wird geladen …</p>
          ) : history.length === 0 ? (
            <p className="text-sm text-muted-foreground">Noch keine Korrekturen protokolliert.</p>
          ) : (
            <ul className="space-y-2">
              {history.map((row) => (
                <li key={row.report_id} className="rounded border p-3 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{row.act_title}</span>
                    <Badge variant="outline">{row.provision_label}</Badge>
                    {row.correction_version_id ? (
                      <Badge variant="secondary">Korrekturfassung</Badge>
                    ) : null}
                    <span className="text-xs text-muted-foreground">
                      {new Date(row.created_at).toLocaleString("de-DE")}
                    </span>
                  </div>
                  <p className="mt-1 text-muted-foreground">{row.note}</p>
                </li>
              ))}
            </ul>
          )}
          <PaginationControls
            loaded={history.length}
            limitCap={historyCap}
            hasPrevious={historyTrail.canGoPrevious}
            hasNext={Boolean(historyNext)}
            onPrevious={() => {
              const previous = historyTrail.previousCursor;
              historyTrail.goPrevious();
              void loadHistory(previous);
            }}
            onNext={() => {
              if (historyNext) {
                historyTrail.goNext(historyNext);
                void loadHistory(historyNext);
              }
            }}
            busy={historyLoading}
            label="Korrekturen"
          />
        </CardContent>
      </Card>

      <Dialog open={Boolean(openFinding)} onOpenChange={(open) => (!open ? closeCorrection() : undefined)}>
        <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Wortlaut kontrolliert berichtigen</DialogTitle>
            <DialogDescription>
              {openFinding
                ? `${openFinding.act_title} · ${openFinding.label} (${openFinding.canonical_key})`
                : ""}
            </DialogDescription>
          </DialogHeader>

          {provisionLoading ? (
            <p className="text-sm text-muted-foreground">Die Normfassung wird geladen …</p>
          ) : provision ? (
            <div className="space-y-4">
              <div className="rounded border p-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={provision.is_published ? "secondary" : "outline"}>
                    {provision.is_published ? "veröffentlicht" : "unveröffentlicht"}
                  </Badge>
                  <span>{provision.version_label}</span>
                  <span className="text-xs text-muted-foreground">
                    Revision {provision.revision}
                  </span>
                </div>
                <p className="mt-2 text-muted-foreground">
                  {provision.is_published
                    ? "Die veröffentlichte Fassung bleibt unverändert. Die Berichtigung wird als neue, unveröffentlichte Korrekturfassung mit derselben Normidentität angelegt."
                    : "Die unveröffentlichte Fassung wird in place berichtigt; die fachliche Prüfung wird zurückgesetzt."}
                </p>
              </div>

              <div className="space-y-1">
                <Label htmlFor="hyphenation-text">Wortlaut</Label>
                <Textarea
                  id="hyphenation-text"
                  className="min-h-64 font-mono text-sm"
                  value={text}
                  onChange={(event) => setText(event.target.value)}
                  disabled={saving}
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="hyphenation-note">Begründung (3–1000 Zeichen)</Label>
                <Input
                  id="hyphenation-note"
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  placeholder="z. B. Zeilenumbruch trennte „Verfassungsän-“ und „derung“."
                  disabled={saving}
                />
              </div>

              {correctionProblem ? (
                <p className="text-sm text-muted-foreground">{correctionProblem}</p>
              ) : null}

              {result ? (
                <Alert>
                  <AlertTitle>
                    {result.published_source ? "Korrekturfassung angelegt" : "Wortlaut berichtigt"}
                  </AlertTitle>
                  <AlertDescription>
                    {result.unchanged
                      ? "Der Wortlaut war unverändert; es wurde nichts geschrieben."
                      : result.published_source
                        ? "Die Ausgangsfassung bleibt veröffentlicht und unverändert."
                        : "Die Normfassung wurde geändert; die Prüfung ist zurückgesetzt."}
                  </AlertDescription>
                </Alert>
              ) : null}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              Die Normfassung ist nicht lesbar oder existiert nicht mehr.
            </p>
          )}

          <DialogFooter className="gap-2">
            {result?.correction_version_id ? (
              <Button
                variant="secondary"
                onClick={() => {
                  const correctionVersion = result?.correction_version_id;
                  if (openFinding && correctionVersion) {
                    onOpenVersion(openFinding.act_id, correctionVersion);
                    closeCorrection();
                  }
                }}
              >
                Korrekturfassung öffnen
              </Button>
            ) : null}
            <Button variant="outline" onClick={closeCorrection} disabled={saving}>
              Schließen
            </Button>
            <Button
              onClick={() => void save()}
              disabled={saving || provisionLoading || Boolean(correctionProblem) || !provision}
            >
              {saving ? "Speichert …" : "Berichtigung ausführen"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
