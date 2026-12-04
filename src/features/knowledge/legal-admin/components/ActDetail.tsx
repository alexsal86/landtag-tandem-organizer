import { useState } from "react";
import {
  Archive,
  AlertCircle,
  ArrowLeft,
  ExternalLink,
  FilePlus2,
  Pencil,
  RefreshCw,
  RotateCcw,
  Trash2,
} from "lucide-react";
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
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import {
  useAdminAct,
  useAdminActUsage,
  useArchiveAdminAct,
  usePurgeAdminAct,
  useRestoreAdminAct,
} from "../hooks";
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
  const usage = useAdminActUsage(actId);
  const archiveAct = useArchiveAdminAct();
  const restoreAct = useRestoreAdminAct();
  const purgeAct = usePurgeAdminAct();
  const [editOpen, setEditOpen] = useState(false);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [restoreOpen, setRestoreOpen] = useState(false);
  const [purgeOpen, setPurgeOpen] = useState(false);
  const [archiveReason, setArchiveReason] = useState("");
  const [acknowledgeUsage, setAcknowledgeUsage] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [purgeError, setPurgeError] = useState<string | null>(null);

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
  const archived = Boolean(data.archived_at);
  const usageCounts = usage.data;
  const deletedNoteCount = usageCounts
    ? usageCounts.provision_notes + usageCounts.faction_notes
    : 0;
  const reasonValid = archiveReason.trim().length >= 3 && archiveReason.trim().length <= 500;
  const canPurge = archived || (!published && !data.ever_published);
  const requiresAcknowledgement = Boolean(
    usageCounts &&
      (usageCounts.links > 0 ||
        usageCounts.proceedings > 0 ||
        usageCounts.questions > 0 ||
        usageCounts.comments > 0 ||
        usageCounts.provision_notes > 0 ||
        usageCounts.faction_notes > 0),
  );
  const purgeBlocked = usage.isLoading || usage.isError || (requiresAcknowledgement && !acknowledgeUsage);

  const openArchive = () => {
    archiveAct.reset();
    restoreAct.reset();
    setArchiveReason("");
    setActionError(null);
    setArchiveOpen(true);
  };

  const runArchive = async () => {
    setActionError(null);
    try {
      await archiveAct.mutateAsync({
        actId: data.id,
        revision: data.revision,
        reason: archiveReason.trim(),
      });
      setArchiveOpen(false);
      setArchiveReason("");
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Die Rechtsvorschrift konnte nicht archiviert werden.");
    }
  };

  const openRestore = () => {
    archiveAct.reset();
    restoreAct.reset();
    setActionError(null);
    setRestoreOpen(true);
  };

  const openPurge = () => {
    purgeAct.reset();
    setAcknowledgeUsage(false);
    setPurgeError(null);
    setPurgeOpen(true);
  };

  const runPurge = async () => {
    setPurgeError(null);
    try {
      await purgeAct.mutateAsync({
        actId: data.id,
        revision: data.revision,
        acknowledgeUsage,
      });
      setPurgeOpen(false);
      onBack();
    } catch (error) {
      setPurgeError(error instanceof Error ? error.message : "Die Rechtsvorschrift konnte nicht endgültig gelöscht werden.");
    }
  };

  const runRestore = async () => {
    setActionError(null);
    try {
      await restoreAct.mutateAsync({ actId: data.id, revision: data.revision });
      setRestoreOpen(false);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Die Rechtsvorschrift konnte nicht wiederhergestellt werden.");
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button variant="ghost" onClick={onBack}>
          <ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true" />
          Alle Rechtsvorschriften
        </Button>
        <div className="flex flex-wrap gap-2">
          {archived ? (
            <Button variant="outline" onClick={openRestore}>
              <RotateCcw className="mr-2 h-4 w-4" aria-hidden="true" />
              Wiederherstellen
            </Button>
          ) : (
            <>
              <Button variant="outline" onClick={() => setEditOpen(true)}>
                <Pencil className="mr-2 h-4 w-4" aria-hidden="true" />
                Stammdaten bearbeiten
              </Button>
              <Button variant="outline" onClick={openArchive}>
                <Archive className="mr-2 h-4 w-4" aria-hidden="true" />
                Rechtsvorschrift archivieren
              </Button>
              <Button onClick={onImport}>
                <FilePlus2 className="mr-2 h-4 w-4" aria-hidden="true" />
                Neue Fassung importieren
              </Button>
            </>
          )}
        </div>
      </div>

      {archived ? (
        <div className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          <p className="flex flex-wrap items-center gap-2 font-medium">
            <Archive className="h-4 w-4" aria-hidden="true" />
            Archiviert am {formatAdminDateTime(data.archived_at)}
            <Badge variant="secondary">Archiviert</Badge>
          </p>
          <p className="mt-1 text-muted-foreground">
            Grund: {data.archive_reason || "nicht hinterlegt"}. Die Akte ist aus dem öffentlichen
            Katalog und der Verknüpfungssuche ausgeblendet. Fassungen, Normen, Verknüpfungen,
            Fragen, Anmerkungen und Protokolle
            bleiben unverändert erhalten; die Wiederherstellung stellt die Sichtbarkeit wieder her.
          </p>
        </div>
      ) : null}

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

      {published && !archived ? (
        <p className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          Veröffentlichte Fassungen sind unveränderlich. Korrekturen am Wortlaut werden in einer
          neuen Korrekturfassung vorgenommen, die erneut geprüft und veröffentlicht werden muss;
          die veröffentlichte Ausgangsfassung bleibt erhalten. Stammdaten der Akte können direkt
          berichtigt werden. Veröffentlichte Fassungen können depubliziert werden. Die gesamte
          Akte lässt sich archivieren; dabei bleiben alle Fassungen, Verknüpfungen, Fragen und
          Protokolle erhalten. Erst nach der Archivierung steht der separate Purge für das
          endgültige Löschen zur Verfügung.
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

      {canPurge ? (
        <Card className="border-destructive/40">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Trash2 className="h-4 w-4 text-destructive" aria-hidden="true" />
              Endgültig löschen
            </CardTitle>
            <CardDescription>
              Separater Purge für {archived ? "archivierte" : "nie veröffentlichte"} Akten. Er
              entfernt die Akte samt Fassungen und Normen unwiderruflich; die normale
              Archivierung löst ihn nicht aus.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button variant="destructive" onClick={openPurge}>
              <Trash2 className="mr-2 h-4 w-4" aria-hidden="true" />
              Endgültig löschen
            </Button>
          </CardContent>
        </Card>
      ) : null}

      <ActEditDialog act={data} open={editOpen} onOpenChange={setEditOpen} />

      <AlertDialog
        open={archiveOpen}
        onOpenChange={(open) => {
          setArchiveOpen(open);
          if (!open) {
            setArchiveReason("");
            setActionError(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Rechtsvorschrift archivieren?</AlertDialogTitle>
            <AlertDialogDescription>
              {data.title} wird aus dem öffentlichen Katalog und der Verknüpfungssuche ausgeblendet.
              Die Akte bleibt mit allen
              Fassungen, Normen, Verknüpfungen, Fragen, Anmerkungen und Protokollen vollständig
              erhalten und kann jederzeit wiederhergestellt werden.
            </AlertDialogDescription>
          </AlertDialogHeader>

          {usage.isLoading ? (
            <p className="text-sm text-muted-foreground">Bestehende Verknüpfungen werden gezählt …</p>
          ) : usage.isError ? (
            <p className="text-sm text-muted-foreground">
              Die Zahl der bestehenden Verknüpfungen konnte nicht geladen werden. Die Archivierung
              ändert keine Verknüpfungen oder Inhalte.
            </p>
          ) : usageCounts ? (
            <div className="space-y-1 rounded-md border p-3 text-sm">
              <p className="font-medium">Bestehende Inhalte bleiben erhalten</p>
              <p className="text-muted-foreground">
                {usageCounts.links}{" "}
                {usageCounts.links === 1 ? "Wissensbezug" : "Wissensbezüge"},{" "}
                {usageCounts.proceedings}{" "}
                {usageCounts.proceedings === 1 ? "Vorgangszuordnung" : "Vorgangszuordnungen"},{" "}
                {usageCounts.questions} {usageCounts.questions === 1 ? "Frage" : "Fragen"} und{" "}
                {usageCounts.comments} {usageCounts.comments === 1 ? "Anmerkung" : "Anmerkungen"}.
              </p>
            </div>
          ) : null}

          <div className="space-y-2">
            <label htmlFor="archive-reason" className="text-sm font-medium">
              Begründung
            </label>
            <Textarea
              id="archive-reason"
              value={archiveReason}
              onChange={(event) => setArchiveReason(event.target.value)}
              placeholder="z. B. Gesetz außer Kraft getreten"
              maxLength={500}
              rows={3}
            />
            <p className="text-xs text-muted-foreground">
              3–500 Zeichen. Die Begründung wird nur in der Verwaltung angezeigt.
            </p>
          </div>

          {actionError ? (
            <p className="text-sm text-destructive" role="alert">
              {actionError}
            </p>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel>Abbrechen</AlertDialogCancel>
            <AlertDialogAction
              onClick={(event) => {
                event.preventDefault();
                void runArchive();
              }}
              disabled={archiveAct.isPending || !reasonValid}
            >
              {archiveAct.isPending ? "Archivieren …" : "Archivieren"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={restoreOpen}
        onOpenChange={(open) => {
          setRestoreOpen(open);
          if (!open) setActionError(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Rechtsvorschrift wiederherstellen?</AlertDialogTitle>
            <AlertDialogDescription>
              {data.title} wird erneut in Katalog und Suche angezeigt. Fassungen, Normen,
              Verknüpfungen, Fragen und Protokolle werden dabei nicht verändert.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {actionError ? (
            <p className="text-sm text-destructive" role="alert">
              {actionError}
            </p>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel>Abbrechen</AlertDialogCancel>
            <AlertDialogAction
              onClick={(event) => {
                event.preventDefault();
                void runRestore();
              }}
              disabled={restoreAct.isPending}
            >
              {restoreAct.isPending ? "Wiederherstellen …" : "Wiederherstellen"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={purgeOpen}
        onOpenChange={(open) => {
          setPurgeOpen(open);
          if (!open) {
            setAcknowledgeUsage(false);
            setPurgeError(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Rechtsvorschrift endgültig löschen?</AlertDialogTitle>
            <AlertDialogDescription>
              {data.title} wird mit {data.versions.length}{" "}
              {data.versions.length === 1 ? "Fassung" : "Fassungen"} und allen zugehörigen Normen
              endgültig aus dem zentralen Rechtsbestand entfernt. Private Norm-Notizen und
              Fraktionsvermerke zu diesen Normen werden dabei ebenfalls endgültig gelöscht.
              Dieser Purge ist nur für archivierte oder nie veröffentlichte Akten zulässig und
              kann nicht rückgängig gemacht werden.
            </AlertDialogDescription>
          </AlertDialogHeader>

          {usage.isLoading ? (
            <p className="text-sm text-muted-foreground">Bestehende Fragen und Anmerkungen werden geprüft …</p>
          ) : usage.isError ? (
            <div className="space-y-2" role="alert">
              <p className="text-sm text-destructive">
                Die bestehenden Fragen und Anmerkungen konnten nicht geprüft werden. Bitte prüfen
                Sie die Verbindung und versuchen Sie es erneut.
              </p>
              <Button size="sm" variant="outline" onClick={() => void usage.refetch()}>
                Erneut prüfen
              </Button>
            </div>
          ) : usageCounts ? (
            <div
              className={`space-y-1 rounded-md border p-3 text-sm ${
                requiresAcknowledgement
                  ? "border-amber-500/40 bg-amber-500/10"
                  : "text-muted-foreground"
              }`}
            >
              <p className="font-medium">Bestehende Inhalte</p>
              {usageCounts.questions > 0 || usageCounts.comments > 0 ? (
                <p>
                  Es gibt bereits {usageCounts.questions}{" "}
                  {usageCounts.questions === 1 ? "Frage" : "Fragen"} und {usageCounts.comments}{" "}
                  {usageCounts.comments === 1 ? "Anmerkung" : "Anmerkungen"} zu dieser
                  Rechtsvorschrift.
                </p>
              ) : null}
              {usageCounts.links > 0 || usageCounts.proceedings > 0 ? (
                <p>
                  {usageCounts.links}{" "}
                  {usageCounts.links === 1 ? "Wissensbezug" : "Wissensbezüge"} und{" "}
                  {usageCounts.proceedings}{" "}
                  {usageCounts.proceedings === 1 ? "Vorgangszuordnung wird" : "Vorgangszuordnungen werden"}{" "}
                  gelöst; die Wissensfragen, Antworten und Anmerkungen der Büros bleiben
                  erhalten.
                </p>
              ) : null}
              {usageCounts.provision_notes > 0 || usageCounts.faction_notes > 0 ? (
                <p>
                  {usageCounts.provision_notes > 0 ? (
                    <>
                      {usageCounts.provision_notes}{" "}
                      {usageCounts.provision_notes === 1
                        ? "private Norm-Notiz"
                        : "private Norm-Notizen"}
                    </>
                  ) : null}
                  {usageCounts.provision_notes > 0 && usageCounts.faction_notes > 0
                    ? " und "
                    : null}
                  {usageCounts.faction_notes > 0 ? (
                    <>
                      {usageCounts.faction_notes}{" "}
                      {usageCounts.faction_notes === 1
                        ? "Fraktionsvermerk"
                        : "Fraktionsvermerke"}
                    </>
                  ) : null}{" "}
                  {deletedNoteCount === 1 ? "wird" : "werden"} mit der Akte
                  endgültig gelöscht.
                </p>
              ) : null}
              {!requiresAcknowledgement ? (
                <p>
                  Keine Fragen, Anmerkungen, Notizen, Fraktionsvermerke oder Verknüpfungen zu
                  dieser Rechtsvorschrift gefunden.
                </p>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Fragen und Anmerkungen bleiben in ihren Büros erhalten. Strukturierte
                  Normbezüge und Vorgangszuordnungen werden gelöst; private Norm-Notizen und
                  Fraktionsvermerke werden mit der Akte endgültig gelöscht. Gesetzestexte gibt es
                  ausschließlich im zentralen Rechtsbestand.
                </p>
              )}
            </div>
          ) : null}

          <p className="text-xs text-muted-foreground">
            Die Audit-Historie der Verknüpfungen wird vor dem Entfernen vollständig archiviert
            und bleibt für die Büromitgliedschaft lesbar.
          </p>

          {requiresAcknowledgement ? (
            <div className="flex items-start gap-2">
              <Checkbox
                id="purge-acknowledge-usage"
                checked={acknowledgeUsage}
                onCheckedChange={(checked) => setAcknowledgeUsage(checked === true)}
              />
              <label htmlFor="purge-acknowledge-usage" className="text-sm leading-tight">
                Ich habe die Warnung gelesen und will die Rechtsvorschrift trotz bestehender
                Verknüpfungen, Fragen, Anmerkungen, Notizen oder Fraktionsvermerke endgültig
                löschen.
              </label>
            </div>
          ) : null}
          {purgeError ? (
            <p className="text-sm text-destructive" role="alert">
              {purgeError}
            </p>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel>Abbrechen</AlertDialogCancel>
            <AlertDialogAction
              onClick={(event) => {
                event.preventDefault();
                void runPurge();
              }}
              disabled={purgeAct.isPending || purgeBlocked}
            >
              {purgeAct.isPending ? "Endgültig löschen …" : "Endgültig löschen"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
