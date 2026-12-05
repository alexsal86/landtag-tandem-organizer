import { useMemo, useState } from "react";
import { AlertCircle, Archive, CheckCircle2, ExternalLink, EyeOff, GitBranch, Pencil, ShieldCheck } from "lucide-react";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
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
import { Textarea } from "@/components/ui/textarea";
import {
  useAdminActUsage,
  useAdminVersion,
  useCreateAdminCorrection,
  usePublishAdminVersion,
  useUnpublishAdminVersion,
  useVerifyAdminVersion,
} from "../hooks";
import {
  buildProvisionTree,
  formatAdminDate,
  formatAdminDateTime,
  jurisdictionLabel,
  safeHttpUrl,
  sourceLabel,
  versionKindLabel,
  versionStatusLabel,
  type ProvisionNode,
} from "../logic";
import { lawVerificationOptions } from "../../lawLabels";
import {
  CompletenessBadge,
  PublishedBadge,
  SyntheticBadge,
  SyntheticTextBadge,
  VerificationBadge,
} from "./StatusBadges";
import { VersionEditDialog } from "./VersionEditDialog";

type Props = {
  versionId: string;
  onClose?: () => void;
  compact?: boolean;
  onOpenVersion?: (actId: string, versionId: string) => void;
};

const ProvisionBranch = ({ node, depth }: { node: ProvisionNode; depth: number }) => (
  <li>
    <article
      className="rounded-md border p-3"
      style={{ marginLeft: `${Math.min(depth, 6) * 12}px` }}
    >
      <header className="flex flex-wrap items-baseline gap-2">
        <h4 className="font-semibold">{node.provision.label}</h4>
        {node.provision.heading ? (
          <p className="text-sm font-medium">{node.provision.heading}</p>
        ) : null}
      </header>
      {node.provision.paragraphs && node.provision.paragraphs.length > 0 ? (
        <div className="mt-2 space-y-2">
          {node.provision.paragraphs.map((paragraph, index) => (
            <p key={`${node.provision.id}-${index}`} className="whitespace-pre-wrap break-words text-sm">
              {paragraph.label ? <span className="mr-2 font-medium">{paragraph.label}</span> : null}
              {paragraph.text}
            </p>
          ))}
        </div>
      ) : (
        <p className="mt-2 whitespace-pre-wrap break-words text-sm">
          {node.provision.text_content || "Kein Gesetzeswortlaut hinterlegt."}
        </p>
      )}
      {node.children.length > 0 ? (
        <ul className="mt-2 space-y-2">
          {node.children.map((child) => (
            <ProvisionBranch key={child.provision.id} node={child} depth={depth + 1} />
          ))}
        </ul>
      ) : null}
    </article>
  </li>
);

export function VersionPreview({ versionId, onClose, compact = false, onOpenVersion }: Props) {
  const document = useAdminVersion(versionId);
  const usage = useAdminActUsage(document.data?.act.id ?? null);
  const verify = useVerifyAdminVersion();
  const publish = usePublishAdminVersion();
  const unpublish = useUnpublishAdminVersion();
  const correction = useCreateAdminCorrection();
  const [verifyOpen, setVerifyOpen] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [unpublishOpen, setUnpublishOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [correctionOpen, setCorrectionOpen] = useState(false);
  const [correctionLabel, setCorrectionLabel] = useState("");
  const [correctionReason, setCorrectionReason] = useState("");
  const [correctionError, setCorrectionError] = useState<string | null>(null);
  const [status, setStatus] = useState<"verified" | "disputed" | "rejected">("verified");
  const [note, setNote] = useState("");
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const tree = useMemo(
    () => buildProvisionTree(document.data?.provisions ?? []),
    [document.data?.provisions],
  );

  if (document.isLoading) {
    return (
      <div className="space-y-3" aria-busy="true">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (document.isError || !document.data) {
    return (
      <Alert variant="destructive">
        <AlertCircle className="h-4 w-4" aria-hidden="true" />
        <AlertTitle>Fassung nicht verfügbar</AlertTitle>
        <AlertDescription>
          {document.error instanceof Error
            ? document.error.message
            : "Die Fassung wurde nicht gefunden oder ist für dieses Konto nicht freigegeben."}
        </AlertDescription>
      </Alert>
    );
  }

  const data = document.data;
  const version = data.version;
  const sourceUrl = safeHttpUrl(version.source_url);
  const published = data.is_published || version.is_published;
  const archived = Boolean(data.act.archived_at);

  const runVerify = async () => {
    setActionError(null);
    setActionMessage(null);
    try {
      await verify.mutateAsync({ versionId, status, note });
      setVerifyOpen(false);
      setNote("");
      setActionMessage("Prüfstatus gespeichert. Prüfer und Zeitpunkt sind an der Fassung dokumentiert.");
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Der Prüfstatus konnte nicht gespeichert werden.");
    }
  };

  const runPublish = async () => {
    setActionError(null);
    setActionMessage(null);
    try {
      await publish.mutateAsync(versionId);
      setPublishOpen(false);
      setActionMessage("Fassung veröffentlicht. Veröffentlicher und Zeitpunkt sind dokumentiert.");
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Die Fassung konnte nicht veröffentlicht werden.");
    }
  };

  const runUnpublish = async () => {
    setActionError(null);
    setActionMessage(null);
    try {
      await unpublish.mutateAsync({ versionId, revision: version.revision });
      setUnpublishOpen(false);
      setActionMessage(
        "Fassung depubliziert. Sie ist wieder bearbeitbar und kann erneut geprüft und veröffentlicht werden.",
      );
    } catch (error) {
      setUnpublishOpen(false);
      setActionError(error instanceof Error ? error.message : "Die Fassung konnte nicht depubliziert werden.");
    }
  };

  const openCorrection = () => {
    setCorrectionLabel(`${version.version_label} – Korrektur`);
    setCorrectionReason("");
    setCorrectionError(null);
    correction.reset();
    setCorrectionOpen(true);
  };

  const runCorrection = async () => {
    setCorrectionError(null);
    if (!correctionReason.trim()) {
      setCorrectionError("Bitte begründen Sie die Korrektur.");
      return;
    }
    try {
      const created = await correction.mutateAsync({
        sourceVersionId: versionId,
        versionLabel: correctionLabel,
        reason: correctionReason,
      });
      setCorrectionOpen(false);
      if (onOpenVersion) {
        onOpenVersion(data.act.id, created.id);
      } else {
        setActionMessage("Korrekturfassung angelegt. Sie ist unveröffentlicht und kann jetzt bearbeitet werden.");
      }
    } catch (error) {
      setCorrectionError(error instanceof Error ? error.message : "Die Korrekturfassung konnte nicht angelegt werden.");
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <CardTitle className={compact ? "text-lg" : "text-xl"}>
                {data.act.title}
              </CardTitle>
              <CardDescription className="mt-1 break-all">
                {data.act.short_title}
                {data.act.official_abbreviation ? ` · ${data.act.official_abbreviation}` : ""} ·{" "}
                {version.version_label}
              </CardDescription>
            </div>
            {onClose ? (
              <Button variant="outline" size="sm" onClick={onClose}>
                Schließen
              </Button>
            ) : null}
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <PublishedBadge published={published} />
            <VerificationBadge status={version.verification_status} />
            <CompletenessBadge status={version.completeness} />
            <Badge variant="outline">{versionStatusLabel(version.status)}</Badge>
            <Badge variant="outline">{versionKindLabel(version.version_kind)}</Badge>
            <SyntheticBadge sourceKey={version.source_key} />
            {archived ? <Badge variant="secondary">Archiviert</Badge> : null}
            {archived ? null : published ? (
              <>
                <Button size="sm" variant="outline" onClick={openCorrection}>
                  <GitBranch className="mr-2 h-4 w-4" aria-hidden="true" />
                  Korrekturfassung anlegen
                </Button>
                <Button size="sm" variant="outline" onClick={() => setUnpublishOpen(true)}>
                  <EyeOff className="mr-2 h-4 w-4" aria-hidden="true" />
                  Depublizieren
                </Button>
              </>
            ) : (
              <Button size="sm" variant="outline" onClick={() => setEditOpen(true)}>
                <Pencil className="mr-2 h-4 w-4" aria-hidden="true" />
                Fassung bearbeiten
              </Button>
            )}
          </div>

          {archived ? (
            <Alert>
              <Archive className="h-4 w-4" aria-hidden="true" />
              <AlertTitle>Rechtsvorschrift archiviert</AlertTitle>
              <AlertDescription>
                {data.act.archive_reason ? `Grund: ${data.act.archive_reason}. ` : ""}
                Fassungen und Normen bleiben erhalten, können aber erst nach dem Wiederherstellen
                der Akte bearbeitet, geprüft oder veröffentlicht werden.
              </AlertDescription>
            </Alert>
          ) : null}

          {version.source_key.startsWith("synthetic/") ? <SyntheticTextBadge /> : null}

          {!data.is_complete ? (
            <Alert>
              <AlertCircle className="h-4 w-4" aria-hidden="true" />
              <AlertTitle>Unvollständige Fassung</AlertTitle>
              <AlertDescription>
                {data.completeness_notice ||
                  "Diese Fassung ist nicht vollständig. Sie darf nicht als amtlicher Gesetzestext behandelt werden."}
              </AlertDescription>
            </Alert>
          ) : null}

          <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-muted-foreground">Geltungsbereich</dt>
              <dd>{jurisdictionLabel(data.act.jurisdiction)}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Gültigkeitszeitraum</dt>
              <dd>
                {formatAdminDate(version.valid_from)}
                {version.valid_to ? ` bis ${formatAdminDate(version.valid_to)}` : " bis heute"}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Amtliche Fundstelle</dt>
              <dd>{version.official_reference || "nicht hinterlegt"}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Verkündungsdatum</dt>
              <dd>{formatAdminDate(version.promulgated_on)}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Quelle</dt>
              <dd className="break-all">
                {sourceLabel(version.source_key)}
                {sourceUrl ? (
                  <a
                    className="ml-1 inline-flex items-center gap-1 underline underline-offset-2"
                    href={sourceUrl}
                    target="_blank"
                    rel="noreferrer noopener"
                  >
                    öffnen
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                ) : null}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Abruf</dt>
              <dd>{formatAdminDateTime(version.source_retrieved_at)}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Import</dt>
              <dd>
                {formatAdminDateTime(data.imported_at)}
                {data.imported_by_name ? ` durch ${data.imported_by_name}` : ""}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Fachliche Prüfung</dt>
              <dd>
                {version.verified_at
                  ? `${formatAdminDateTime(version.verified_at)}${data.verified_by_name ? ` durch ${data.verified_by_name}` : ""}`
                  : "noch nicht verifiziert"}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Veröffentlichung</dt>
              <dd>
                {version.published_at
                  ? `${formatAdminDateTime(version.published_at)}${data.published_by_name ? ` durch ${data.published_by_name}` : ""}`
                  : "nicht veröffentlicht"}
              </dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-muted-foreground">Inhaltsprüfsumme (SHA-256)</dt>
              <dd className="break-all font-mono text-xs">{version.content_hash}</dd>
            </div>
          </dl>

          {version.notes ? (
            <div>
              <p className="text-sm font-medium">Fassungsnotizen</p>
              <p className="mt-1 whitespace-pre-wrap break-words text-sm text-muted-foreground">
                {version.notes}
              </p>
            </div>
          ) : null}

          {actionError ? (
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" aria-hidden="true" />
              <AlertTitle>Aktion fehlgeschlagen</AlertTitle>
              <AlertDescription>{actionError}</AlertDescription>
            </Alert>
          ) : null}
          {actionMessage ? (
            <Alert>
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              <AlertTitle>Gespeichert</AlertTitle>
              <AlertDescription>{actionMessage}</AlertDescription>
            </Alert>
          ) : null}

          {archived ? null : published ? (
            <Alert>
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              <AlertTitle>Veröffentlichte Fassung</AlertTitle>
              <AlertDescription>
                Diese Fassung ist unveränderlich. Prüf- und Veröffentlichungsdaten sind dokumentiert.
                Für Wortlautkorrekturen legen Sie eine Korrekturfassung an; die Ausgangsfassung
                bleibt dabei erhalten.
              </AlertDescription>
            </Alert>
          ) : (
            <div className="flex flex-wrap items-end gap-2 rounded-md border p-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">Fachliche Prüfung und Veröffentlichung</p>
                <p className="text-xs text-muted-foreground">
                  Ein erfolgreicher Import ist keine fachliche Verifizierung. Prüfung und
                  Veröffentlichung sind getrennte, ausdrücklich zu bestätigende Schritte.
                </p>
              </div>
              <Button variant="outline" onClick={() => setVerifyOpen(true)}>
                Prüfstatus erfassen
              </Button>
              <Button onClick={() => setPublishOpen(true)} disabled={data.provision_count === 0}>
                Veröffentlichen
              </Button>
            </div>
          )}
          {!archived && !published && data.provision_count === 0 ? (
            <p className="text-xs text-muted-foreground">
              Eine Fassung ohne Normen kann nicht veröffentlicht werden.
            </p>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Gesetzeswortlaut ({data.provision_count} Normen)
          </CardTitle>
          <CardDescription>
            Inhalte werden als Text dargestellt, nicht als HTML. Gliederung und Absätze stammen aus
            der importierten Fassung.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {tree.length === 0 ? (
            <p className="text-sm text-muted-foreground">Keine Normen in dieser Fassung.</p>
          ) : (
            <ul className="space-y-2">
              {tree.map((node) => (
                <ProvisionBranch key={node.provision.id} node={node} depth={0} />
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Dialog open={verifyOpen} onOpenChange={setVerifyOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Fachlichen Prüfstatus erfassen</DialogTitle>
            <DialogDescription>
              Prüfer und Zeitpunkt werden serverseitig gespeichert. Die Fassung bleibt
              unveröffentlicht.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label htmlFor="verify-status">Prüfergebnis</Label>
              <Select
                value={status}
                onValueChange={(value) => setStatus(value as "verified" | "disputed" | "rejected")}
              >
                <SelectTrigger id="verify-status">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {lawVerificationOptions().map(({ value, label }) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="verify-note">Notiz (optional, höchstens 500 Zeichen)</Label>
              <Textarea
                id="verify-note"
                value={note}
                onChange={(event) => setNote(event.target.value)}
                maxLength={500}
                rows={3}
                placeholder="Grundlage der Prüfung, offene Punkte …"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setVerifyOpen(false)}>
              Abbrechen
            </Button>
            <Button onClick={runVerify} disabled={verify.isPending}>
              {verify.isPending ? "Speichern …" : "Prüfstatus speichern"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {!archived && !published ? (
        <VersionEditDialog document={data} open={editOpen} onOpenChange={setEditOpen} />
      ) : null}

      <Dialog open={correctionOpen} onOpenChange={setCorrectionOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Korrekturfassung anlegen</DialogTitle>
            <DialogDescription>
              Die veröffentlichte Fassung bleibt unverändert. Der neue Entwurf übernimmt ihren
              Wortlaut und kann anschließend berichtigt, geprüft und veröffentlicht werden.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label htmlFor="correction-label">Bezeichnung der Korrekturfassung</Label>
              <Input
                id="correction-label"
                value={correctionLabel}
                onChange={(event) => setCorrectionLabel(event.target.value)}
                maxLength={200}
              />
            </div>
            <div>
              <Label htmlFor="correction-reason">Grund der Korrektur</Label>
              <Textarea
                id="correction-reason"
                value={correctionReason}
                onChange={(event) => setCorrectionReason(event.target.value)}
                maxLength={1000}
                rows={4}
                placeholder="z. B. Tippfehler in § 4 Abs. 2, richtiggestellt nach amtlicher Berichtigung …"
              />
            </div>
            {correctionError ? (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" aria-hidden="true" />
                <AlertTitle>Korrekturfassung nicht angelegt</AlertTitle>
                <AlertDescription>{correctionError}</AlertDescription>
              </Alert>
            ) : null}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCorrectionOpen(false)}>
              Abbrechen
            </Button>
            <Button onClick={runCorrection} disabled={correction.isPending || !correctionLabel.trim()}>
              {correction.isPending ? "Anlegen …" : "Korrekturfassung anlegen"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={unpublishOpen} onOpenChange={setUnpublishOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Fassung depublizieren?</AlertDialogTitle>
            <AlertDialogDescription>
              {data.act.title} · {version.version_label} wird aus dem öffentlichen Katalog
              entfernt. Der Wortlaut bleibt unverändert; die Fassung ist anschließend wieder
              bearbeitbar und kann erneut geprüft und veröffentlicht werden.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {usage.data && (usage.data.questions > 0 || usage.data.comments > 0) ? (
            <div className="space-y-1 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
              <p className="font-medium">Bestehende Fragen und Anmerkungen</p>
              <p>
                Zu dieser Rechtsvorschrift gibt es bereits {usage.data.questions}{" "}
                {usage.data.questions === 1 ? "Frage" : "Fragen"} und {usage.data.comments}{" "}
                {usage.data.comments === 1 ? "Anmerkung" : "Anmerkungen"}. Sie bleiben erhalten;
                der zentrale Gesetzestext ist bis zur erneuten Veröffentlichung nicht mehr
                sichtbar.
              </p>
            </div>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel>Abbrechen</AlertDialogCancel>
            <AlertDialogAction
              onClick={(event) => {
                event.preventDefault();
                void runUnpublish();
              }}
              disabled={unpublish.isPending}
            >
              {unpublish.isPending ? "Depublizieren …" : "Depublizierung bestätigen"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={publishOpen} onOpenChange={setPublishOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Fassung verbindlich veröffentlichen?</AlertDialogTitle>
            <AlertDialogDescription>
              {data.act.title} · {version.version_label}. Nach der Veröffentlichung ist die Fassung
              unveränderlich. Prüfen Sie Fundstelle, Gültigkeitszeitraum, Vollständigkeit und
              Prüfstatus.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Abbrechen</AlertDialogCancel>
            <AlertDialogAction onClick={runPublish} disabled={publish.isPending}>
              {publish.isPending ? "Veröffentlichen …" : "Veröffentlichung bestätigen"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
