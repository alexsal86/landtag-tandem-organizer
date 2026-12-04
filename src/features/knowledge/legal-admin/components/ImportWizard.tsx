import { useCallback, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  CheckCircle2,
  FileCheck2,
  ShieldAlert,
  Upload,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import type {
  LegalImportApplyResult,
  LegalImportPreparation,
} from "../../legal-import/adapters/types";
import type { LegalImportResult } from "../../legal-import/pipeline";
import {
  analyzeImportPreview,
  importPreviewPhaseLabel,
  importPreviewSeverityLabel,
} from "../../legal-import/preview";
import { applyAdminImport, prepareAdminImport, scanAdminConflicts } from "../api";
import {
  ADMIN_IMPORT_MAX_BYTES,
  confirmationHints,
  describeImportSummary,
  formatBytes,
  identityKindLabel,
  missingFieldLabel,
  validateImportFile,
} from "../logic";
import { SyntheticBadge } from "./StatusBadges";
import { VersionPreview } from "./VersionPreview";

const STEPS = [
  { number: 1, label: "Datei" },
  { number: 2, label: "Validierung" },
  { number: 3, label: "Vorschau" },
  { number: 4, label: "Übernahme" },
  { number: 5, label: "Prüfung" },
] as const;

type Props = {
  onOpenVersion: (actId: string, versionId: string) => void;
};

const hintVariant = (severity: string): "default" | "destructive" => (severity === "error" ? "destructive" : "default");

export function ImportWizard({ onOpenVersion }: Props) {
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState(1);
  const [file, setFile] = useState<File | null>(null);
  const [preparation, setPreparation] = useState<LegalImportPreparation | null>(null);
  const [identityLabel, setIdentityLabel] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [acknowledged, setAcknowledged] = useState<string[]>([]);
  const [changeKind, setChangeKind] = useState<"legal_change" | "technical_correction">("legal_change");
  const [correctionReason, setCorrectionReason] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [applyResult, setApplyResult] = useState<LegalImportApplyResult | null>(null);

  const confirmationItems = useMemo(
    () => (preparation ? confirmationHints(preparation) : []),
    [preparation],
  );
  const allAcknowledged = confirmationItems.every((hint) => acknowledged.includes(hint.code));
  const analysis = useMemo(
    () =>
      preparation
        ? analyzeImportPreview({
            document: preparation.document,
            outline: preparation.outline,
            annotations: preparation.annotations,
            identity: preparation.identity,
            status: preparation.status,
          })
        : null,
    [preparation],
  );
  const previewFindings = useMemo(() => {
    if (!analysis) return [];
    return [
      ...analysis.structure.findings.map((finding) => ({ ...finding, area: "Normstruktur" })),
      ...analysis.version.findings.map((finding) => ({ ...finding, area: "Fassungsdaten" })),
      ...analysis.deviations.map((finding) => ({ ...finding, area: "Abweichung" })),
    ];
  }, [analysis]);
  const preview = preparation?.preview as LegalImportResult | null | undefined;
  const appliedResult = applyResult?.result as LegalImportResult | undefined;
  const appliedActId = appliedResult?.act?.id ?? null;
  const appliedVersionId = appliedResult?.version?.id ?? null;

  const reset = useCallback(() => {
    setStep(1);
    setFile(null);
    setPreparation(null);
    setIdentityLabel(null);
    setBusy(false);
    setError(null);
    setAcknowledged([]);
    setChangeKind("legal_change");
    setCorrectionReason("");
    setConfirmOpen(false);
    setApplyResult(null);
    if (inputRef.current) inputRef.current.value = "";
  }, []);

  const handleFile = async (selected: File) => {
    setError(null);
    setPreparation(null);
    setApplyResult(null);
    setAcknowledged([]);
    const check = validateImportFile(selected);
    if (!check.ok) {
      setFile(selected);
      setError(check.error);
      return;
    }
    setFile(selected);
    setBusy(true);
    try {
      const bytes = new Uint8Array(await selected.arrayBuffer());
      const result = await prepareAdminImport({
        kind: "file",
        fileName: selected.name,
        bytes,
        mediaType:
          check.extension === "json"
            ? "application/json"
            : "application/xml",
        sourceKey: "manual/upload",
      });
      setPreparation(result.preparation);
      setIdentityLabel(result.preparation.identity?.kind ?? null);
      setStep(2);
    } catch (prepareError) {
      setError(
        prepareError instanceof Error
          ? prepareError.message
          : "Die Datei konnte nicht geprüft werden.",
      );
    } finally {
      setBusy(false);
    }
  };

  const toggleAcknowledgement = (code: string, checked: boolean) => {
    setAcknowledged((current) =>
      checked ? [...new Set([...current, code])] : current.filter((entry) => entry !== code),
    );
  };

  const handleApply = async () => {
    if (!preparation || !allAcknowledged) return;
    setBusy(true);
    setError(null);
    try {
      const result = await applyAdminImport(preparation, {
        acknowledgedHints: acknowledged,
        changeKind,
        correctionReason: changeKind === "technical_correction" ? correctionReason : null,
      });
      setApplyResult(result);
      setConfirmOpen(false);
      setStep(4);
      await queryClient.invalidateQueries({ queryKey: ["legal-admin"] });
      await queryClient.invalidateQueries({ queryKey: ["legal-act-versions"] });
      // Neue Fassungen können sofort einen Prüffall auslösen; ein Fehler des
      // Scans darf die erfolgreiche Übernahme nicht als fehlgeschlagen zeigen.
      void scanAdminConflicts()
        .then(() => queryClient.invalidateQueries({ queryKey: ["legal-admin"] }))
        .catch(() => undefined);
    } catch (applyError) {
      setError(
        applyError instanceof Error ? applyError.message : "Die Übernahme ist fehlgeschlagen.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <ol className="grid grid-cols-2 gap-2 sm:grid-cols-5" aria-label="Importfortschritt">
        {STEPS.map((entry) => {
          const active = entry.number === step;
          const done = entry.number < step;
          return (
            <li
              key={entry.number}
              aria-current={active ? "step" : undefined}
              className={`rounded-md border p-2 text-sm ${
                active
                  ? "border-primary bg-primary/10 font-medium"
                  : done
                    ? "border-primary/40 text-muted-foreground"
                    : "text-muted-foreground"
              }`}
            >
              <span className="mr-1 tabular-nums">{entry.number}.</span>
              {entry.label}
              {done ? <CheckCircle2 className="ml-1 inline h-3 w-3" aria-hidden="true" /> : null}
            </li>
          );
        })}
      </ol>

      {error ? (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" aria-hidden="true" />
          <AlertTitle>Import nicht möglich</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      {step === 1 ? (
        <Card>
          <CardHeader>
            <CardTitle>Daten bereitstellen</CardTitle>
            <CardDescription>
              JSON im Format legal-act-import/v1 oder XML. Die Datei wird ausschließlich lokal
              eingelesen und an die vorhandene Importpipeline übergeben; es werden keine externen
              Quellen abgerufen.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-2">
              <Label htmlFor="legal-import-file">Importdatei</Label>
              <Input
                ref={inputRef}
                id="legal-import-file"
                type="file"
                accept=".json,.xml,application/json,application/xml,text/xml"
                disabled={busy}
                onChange={(event) => {
                  const selected = event.target.files?.[0];
                  if (selected) void handleFile(selected);
                }}
              />
              <p className="text-xs text-muted-foreground">
                Zulässig: .json und .xml, höchstens {formatBytes(ADMIN_IMPORT_MAX_BYTES)}. XML wird
                ohne DTD und ohne externe Entitäten verarbeitet.
              </p>
            </div>

            {file ? (
              <div className="rounded-md border p-3 text-sm">
                <p className="flex items-center gap-2 font-medium">
                  <FileCheck2 className="h-4 w-4" aria-hidden="true" />
                  {file.name}
                </p>
                <p className="text-xs text-muted-foreground">
                  {formatBytes(file.size)} · {file.type || "Typ nicht angegeben"}
                </p>
              </div>
            ) : null}

            {busy ? (
              <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
                <Upload className="h-4 w-4 animate-pulse" aria-hidden="true" />
                Datei wird validiert und als Dry Run vorbereitet …
              </p>
            ) : null}

            <div className="rounded-md border p-3 text-sm">
              <p className="font-medium">Herkunft und Nutzungsgrundlage</p>
              <p className="mt-1 text-muted-foreground">
                Manuell bereitgestellte Datei (manual/upload). Der Import bestätigt keine
                Nutzungsrechte an einer Quelle. Synthetische Testdaten bleiben dauerhaft
                gekennzeichnet.
              </p>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {step === 2 && preparation ? (
        <Card>
          <CardHeader>
            <CardTitle>Validierung</CardTitle>
            <CardDescription>
              Ergebnis des vorhandenen Importvalidators. Fehler mit Feldbezug blockieren die
              Übernahme.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={preparation.status === "ready" ? "default" : "destructive"}>
                {preparation.status === "ready"
                  ? "Übernahmebereit"
                  : preparation.status === "needs_input"
                    ? "Angaben fehlen"
                    : "Blockiert"}
              </Badge>
              <Badge variant="outline">Format: {preparation.format}</Badge>
              <Badge variant="outline">
                {preparation.source.label} · {preparation.source.publisher}
              </Badge>
              <SyntheticBadge
                sourceKey={preparation.source.sourceKey}
                usageBasis={preparation.source.usageBasis}
              />
              {identityLabel ? (
                <Badge variant="secondary">{identityKindLabel(identityLabel)}</Badge>
              ) : null}
            </div>

            {preparation.blockedReason ? (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" aria-hidden="true" />
                <AlertTitle>Import blockiert</AlertTitle>
                <AlertDescription>{preparation.blockedReason}</AlertDescription>
              </Alert>
            ) : null}

            {preparation.missingFields.length > 0 ? (
              <div>
                <p className="text-sm font-medium">Fehlende Pflichtangaben</p>
                <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">
                  {preparation.missingFields.map((field) => (
                    <li key={field}>{missingFieldLabel(field)}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            {preparation.hints.length > 0 ? (
              <div>
                <p className="text-sm font-medium">Hinweise</p>
                <ul className="mt-1 space-y-2">
                  {preparation.hints.map((hint, index) => (
                    <li key={`${hint.code}-${index}`} className="rounded-md border p-2 text-sm">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={hintVariant(hint.severity)}>{hint.severity}</Badge>
                        <span className="font-mono text-xs">{hint.code}</span>
                        {hint.path ? (
                          <span className="font-mono text-xs text-muted-foreground">{hint.path}</span>
                        ) : null}
                      </div>
                      <p className="mt-1">{hint.message}</p>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Keine Hinweise.</p>
            )}

            <div className="rounded-md border p-3 text-sm">
              <p className="font-medium">Herkunft</p>
              <p className="text-muted-foreground">
                {preparation.source.label} · Nutzungsgrundlage: {preparation.source.usageBasis} ·
                Status: {preparation.source.status}
              </p>
              {preparation.provenance ? (
                <p className="mt-1 text-xs text-muted-foreground">
                  SHA-256: {preparation.provenance.sha256} · Abruf: {preparation.provenance.retrievedAt}
                </p>
              ) : null}
            </div>

            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={reset}>
                Andere Datei
              </Button>
              <Button disabled={preparation.status !== "ready"} onClick={() => setStep(3)}>
                Weiter zur Vorschau
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {step === 3 && preparation ? (
        <Card>
          <CardHeader>
            <CardTitle>Importvorschau (Dry Run)</CardTitle>
            <CardDescription>
              Es wurden keine Rechtsdaten verändert. Die Vorschau stammt aus der vorhandenen
              Dry-Run-Funktion der Import-RPC.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge>{identityKindLabel(preparation.identity?.kind)}</Badge>
              <Badge variant="outline">{preparation.source.label}</Badge>
              <SyntheticBadge
                sourceKey={preparation.source.sourceKey}
                usageBasis={preparation.source.usageBasis}
              />
            </div>

            <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-muted-foreground">Rechtsvorschrift</dt>
                <dd className="break-all">
                  {preparation.document?.act.canonical_key ?? preview?.act?.canonical_key ?? "nicht erkannt"}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Titel</dt>
                <dd>{preparation.document?.act.title ?? preparation.metadata.title ?? "nicht erkannt"}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Fassung</dt>
                <dd>
                  {preparation.document?.version.version_label ?? preview?.version?.version_label ?? "nicht erkannt"}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Aktion</dt>
                <dd>
                  {preview?.status ?? "Vorschau"} · Fassung {preview?.version?.action ?? "unbekannt"}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Zählwerte</dt>
                <dd>{describeImportSummary(preview?.counts ?? null)}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Normen im Entwurf</dt>
                <dd>{preparation.outline.length}</dd>
              </div>
            </dl>

            {analysis ? (
              <div className="space-y-3 rounded-md border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-medium">Prüfbericht zur Erkennung</p>
                  <Badge variant={analysis.blocking ? "destructive" : "secondary"}>
                    {analysis.blocking ? "Übernahme blockiert" : "Fachlich prüfbar"}
                  </Badge>
                </div>
                <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
                  <div>
                    <dt className="text-muted-foreground">Erkannte Normen</dt>
                    <dd className="tabular-nums">{analysis.structure.provisions}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Paragraphen / Artikel</dt>
                    <dd className="tabular-nums">
                      {analysis.structure.paragraphs} / {analysis.structure.articles}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Gliederungsebenen</dt>
                    <dd className="tabular-nums">{analysis.structure.maxDepth}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Rechtsstand</dt>
                    <dd>{importPreviewPhaseLabel(analysis.version.phase)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Gültig ab / bis</dt>
                    <dd>
                      {analysis.version.validFrom ?? "nicht erkannt"}
                      {analysis.version.validTo ? ` bis ${analysis.version.validTo}` : ""}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Verkündet / Fassung</dt>
                    <dd>
                      {analysis.version.promulgatedOn ?? "nicht erkannt"}
                      {analysis.version.versionLabel ? ` · ${analysis.version.versionLabel}` : ""}
                    </dd>
                  </div>
                </dl>
                <p className="text-xs text-muted-foreground">
                  {analysis.structure.excludedAnnotations} Begleittext
                  {analysis.structure.excludedAnnotations === 1 ? "" : "e"} (Inhaltsverzeichnis,
                  Begründung, Redaktion) wurden vom Gesetzeswortlaut getrennt und nicht als Norm
                  übernommen.
                </p>
                {previewFindings.length > 0 ? (
                  <ul className="space-y-2">
                    {previewFindings.map((finding, index) => (
                      <li
                        key={`${finding.code}-${index}`}
                        className="rounded-md border p-2 text-sm"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant={hintVariant(finding.severity)}>
                            {importPreviewSeverityLabel(finding.severity)}
                          </Badge>
                          <span className="text-xs text-muted-foreground">{finding.area}</span>
                          <span className="font-mono text-xs">{finding.code}</span>
                        </div>
                        <p className="mt-1">{finding.message}</p>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    Keine Auffälligkeiten in Normstruktur und Fassungsdaten erkannt.
                  </p>
                )}
              </div>
            ) : null}

            {preview?.changes && preview.changes.length > 0 ? (
              <div>
                <p className="text-sm font-medium">Änderungen</p>
                <ul className="mt-1 max-h-64 space-y-1 overflow-auto rounded-md border p-2 text-sm">
                  {preview.changes.map((change, index) => (
                    <li key={`${change.kind}-${index}`}>
                      <Badge variant="outline" className="mr-2">{change.kind}</Badge>
                      {change.path ? <span className="mr-2 font-mono text-xs">{change.path}</span> : null}
                      {change.message}
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                Die Vorschau enthält keine einzelnen Normänderungen. Neue, geänderte und
                unveränderte Normen können daher nicht getrennt ausgewiesen werden.
              </p>
            )}

            {preview?.conflicts && preview.conflicts.length > 0 ? (
              <Alert variant="destructive">
                <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                <AlertTitle>Konflikte und Dubletten</AlertTitle>
                <AlertDescription>
                  <ul className="list-disc space-y-1 pl-5">
                    {preview.conflicts.map((conflict, index) => (
                      <li key={`${conflict.code}-${index}`}>
                        {conflict.path ? `${conflict.path}: ` : ""}
                        {conflict.message}
                      </li>
                    ))}
                  </ul>
                </AlertDescription>
              </Alert>
            ) : null}

            {preparation.outline.length > 0 ? (
              <div>
                <p className="text-sm font-medium">Gliederung</p>
                <ul className="mt-1 max-h-64 space-y-1 overflow-auto rounded-md border p-2 text-sm">
                  {preparation.outline.map((entry, index) => (
                    <li key={`${entry.label}-${index}`} style={{ paddingLeft: `${(entry.depth - 1) * 12}px` }}>
                      <span className="font-medium">{entry.label}</span>
                      {entry.heading ? ` ${entry.heading}` : ""}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {confirmationItems.length > 0 ? (
              <div className="space-y-2 rounded-md border p-3">
                <p className="text-sm font-medium">Erforderliche Bestätigungen</p>
                <ul className="space-y-2">
                  {confirmationItems.map((hint) => (
                    <li key={hint.code} className="flex items-start gap-2 text-sm">
                      <Checkbox
                        id={`ack-${hint.code}`}
                        checked={acknowledged.includes(hint.code)}
                        onCheckedChange={(checked) =>
                          toggleAcknowledgement(hint.code, checked === true)
                        }
                      />
                      <Label htmlFor={`ack-${hint.code}`} className="font-normal leading-5">
                        {hint.message}
                      </Label>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            <Separator />

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="change-kind">Art der Übernahme</Label>
                <Select
                  value={changeKind}
                  onValueChange={(value) =>
                    setChangeKind(value as "legal_change" | "technical_correction")
                  }
                >
                  <SelectTrigger id="change-kind">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="legal_change">Neue Rechtsfassung</SelectItem>
                    <SelectItem value="technical_correction">
                      Technische Korrektur einer unveröffentlichten Fassung
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {changeKind === "technical_correction" ? (
                <div>
                  <Label htmlFor="correction-reason">Begründung der Korrektur</Label>
                  <Textarea
                    id="correction-reason"
                    value={correctionReason}
                    onChange={(event) => setCorrectionReason(event.target.value)}
                    maxLength={500}
                    rows={2}
                  />
                </div>
              ) : null}
            </div>

            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => setStep(2)}>
                Zurück
              </Button>
              <Button
                onClick={() => setConfirmOpen(true)}
                disabled={
                  !allAcknowledged ||
                  busy ||
                  Boolean(analysis?.blocking) ||
                  changeKind === "technical_correction" && correctionReason.trim().length === 0
                }
              >
                Import verbindlich übernehmen
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {step === 4 && applyResult ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
              Import übernommen
            </CardTitle>
            <CardDescription>
              Die Fassung wurde unveröffentlicht gespeichert. Eine Veröffentlichung ist damit nicht
              verbunden.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-muted-foreground">Status</dt>
                <dd>{applyResult.status}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Übernommen</dt>
                <dd>{applyResult.applied ? "ja" : "nein"}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Wiederholung</dt>
                <dd>
                  {applyResult.idempotent
                    ? "Identischer Import wurde erkannt; keine Duplikate angelegt."
                    : "Erstmalig übernommen."}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Importlauf</dt>
                <dd className="break-all font-mono text-xs">{applyResult.runId ?? "nicht protokolliert"}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Zählwerte</dt>
                <dd>{describeImportSummary(appliedResult?.counts ?? null)}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Klassifikation</dt>
                <dd>
                  {applyResult.classificationSaved
                    ? "gespeichert"
                    : applyResult.classificationError ?? "nicht gespeichert"}
                </dd>
              </div>
            </dl>

            {applyResult.classificationError ? (
              <Alert>
                <AlertCircle className="h-4 w-4" aria-hidden="true" />
                <AlertTitle>Klassifikation nicht gespeichert</AlertTitle>
                <AlertDescription>{applyResult.classificationError}</AlertDescription>
              </Alert>
            ) : null}

            <div className="flex flex-wrap gap-2">
              <Button
                disabled={!appliedVersionId}
                onClick={() => {
                  if (appliedActId && appliedVersionId) {
                    onOpenVersion(appliedActId, appliedVersionId);
                  }
                }}
              >
                Weiter zur fachlichen Prüfung
              </Button>
              <Button variant="outline" onClick={() => setStep(5)} disabled={!appliedVersionId}>
                Prüfschritt hier öffnen
              </Button>
              <Button variant="ghost" onClick={reset}>
                Neuen Import starten
              </Button>
            </div>
            {!appliedVersionId ? (
              <p className="text-sm text-muted-foreground">
                Die RPC hat keine Fassungs-ID geliefert. Der Importlauf ist dennoch protokolliert.
              </p>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {step === 5 && appliedVersionId ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-lg font-semibold">Fachliche Prüfung und Veröffentlichung</h3>
              <p className="text-sm text-muted-foreground">
                Herkunft, Fundstelle, Gültigkeitszeitraum, Vollständigkeit und Prüfstatus prüfen.
              </p>
            </div>
            <Button variant="outline" onClick={reset}>
              Neuen Import starten
            </Button>
          </div>
          <VersionPreview versionId={appliedVersionId} compact />
        </div>
      ) : null}

      {step === 5 && !appliedVersionId ? (
        <Card>
          <CardHeader>
            <CardTitle>Fachliche Prüfung</CardTitle>
            <CardDescription>
              Für diesen Importlauf wurde keine Fassung geliefert. Bitte die Importhistorie prüfen.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button variant="outline" onClick={reset}>
              Neuen Import starten
            </Button>
          </CardContent>
        </Card>
      ) : null}

      <DialogConfirm
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        busy={busy}
        onConfirm={handleApply}
        title={preparation?.document?.act.title ?? "Import übernehmen"}
        versionLabel={preparation?.document?.version.version_label ?? ""}
        idempotentHint={preparation?.preparedHash ?? ""}
      />
    </div>
  );
}

function DialogConfirm({
  open,
  onOpenChange,
  busy,
  onConfirm,
  title,
  versionLabel,
  idempotentHint,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  busy: boolean;
  onConfirm: () => void;
  title: string;
  versionLabel: string;
  idempotentHint: string;
}) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Übernahme ausdrücklich bestätigen</AlertDialogTitle>
          <AlertDialogDescription>
            {title}
            {versionLabel ? ` · ${versionLabel}` : ""}. Die Fassung wird transaktional und
            unveröffentlicht gespeichert. Erfolgreiche Importe gelten nicht als fachliche
            Verifizierung. Eine identische Wiederholung wird über die Prüfsumme erkannt.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <p className="break-all font-mono text-xs text-muted-foreground">
          Prüfsumme: {idempotentHint || "nicht verfügbar"}
        </p>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Abbrechen</AlertDialogCancel>
          <AlertDialogAction
            disabled={busy}
            onClick={(event) => {
              event.preventDefault();
              onConfirm();
            }}
          >
            {busy ? "Übernehmen …" : "Verbindlich übernehmen"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
