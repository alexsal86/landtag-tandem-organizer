import { useState } from "react";
import {
  Archive,
  AlertCircle,
  ArrowLeft,
  ExternalLink,
  EyeOff,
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
import { Skeleton } from "@/components/ui/skeleton";
import {
  useAdminAct,
  useAdminActUsage,
  useArchiveAdminAct,
  usePurgeAdminAct,
  useRestoreAdminAct,
  useRestoreSoftDeletedAdminAct,
  useSoftDeleteAdminAct,
} from "../hooks";
import { ActArchiveDialog } from "./ActArchiveDialog";
import { ActEditDialog } from "./ActEditDialog";
import { ActPurgeDialog } from "./ActPurgeDialog";
import { ActSoftDeleteDialog } from "./ActSoftDeleteDialog";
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
  const softDeleteAct = useSoftDeleteAdminAct();
  const restoreSoftDeleteAct = useRestoreSoftDeletedAdminAct();
  const [editOpen, setEditOpen] = useState(false);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [restoreOpen, setRestoreOpen] = useState(false);
  const [purgeOpen, setPurgeOpen] = useState(false);
  const [softDeleteOpen, setSoftDeleteOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [visibilityError, setVisibilityError] = useState<string | null>(null);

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
  const softDeleted = Boolean(data.deleted_at);
  const canPurge = archived || (!published && !data.ever_published);

  const openSoftDelete = () => {
    softDeleteAct.reset();
    setSoftDeleteOpen(true);
  };

  const openArchive = () => {
    archiveAct.reset();
    restoreAct.reset();
    setActionError(null);
    setArchiveOpen(true);
  };

  const openRestore = () => {
    archiveAct.reset();
    restoreAct.reset();
    setActionError(null);
    setRestoreOpen(true);
  };

  const openPurge = () => {
    purgeAct.reset();
    setPurgeOpen(true);
  };

  // Begründung, Bestätigung und Fehler leben in den Dialogen; hier bleibt
  // nur der Aufruf der jeweiligen Aktion.
  const archive = async (reason: string) => {
    await archiveAct.mutateAsync({
      actId: data.id,
      revision: data.revision,
      reason,
    });
  };

  const purge = async (acknowledgeUsage: boolean) => {
    await purgeAct.mutateAsync({
      actId: data.id,
      revision: data.revision,
      acknowledgeUsage,
    });
    onBack();
  };

  const softDelete = async (reason: string) => {
    await softDeleteAct.mutateAsync({
      actId: data.id,
      revision: data.revision,
      reason,
    });
  };

  const runSoftDeleteRestore = async () => {
    setVisibilityError(null);
    try {
      await restoreSoftDeleteAct.mutateAsync({
        actId: data.id,
        revision: data.revision,
      });
    } catch (error) {
      setVisibilityError(
        error instanceof Error
          ? error.message
          : "Die Rechtsvorschrift konnte nicht wieder eingeblendet werden.",
      );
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
          {softDeleted ? null : archived ? (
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
              <Button variant="outline" onClick={openSoftDelete}>
                <EyeOff className="mr-2 h-4 w-4" aria-hidden="true" />
                Nur ausblenden
              </Button>
              <Button onClick={onImport}>
                <FilePlus2 className="mr-2 h-4 w-4" aria-hidden="true" />
                Neue Fassung importieren
              </Button>
            </>
          )}
        </div>
      </div>

      {archived && !softDeleted ? (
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

      {softDeleted ? (
        <div className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm">
          <p className="flex flex-wrap items-center gap-2 font-medium">
            <EyeOff className="h-4 w-4" aria-hidden="true" />
            Soft Delete am {formatAdminDateTime(data.deleted_at)}
            <Badge variant="secondary">Ausgeblendet</Badge>
          </p>
          <p className="mt-1 text-muted-foreground">
            Grund: {data.delete_reason || "nicht hinterlegt"}. Die Akte ist ohne dauerhafte
            Archivierung aus Katalog und Suche ausgeblendet; Fassungen, Normen, Textmarkierungen,
            private Notizen, Aufgabenbezüge und Beobachtungen der Büros bleiben vollständig
            erhalten. Erst der Purge entfernt die Akte endgültig.
          </p>
          {visibilityError ? (
            <p className="mt-1 text-sm text-destructive" role="alert">
              {visibilityError}
            </p>
          ) : null}
          <Button
            className="mt-2"
            size="sm"
            variant="outline"
            onClick={() => void runSoftDeleteRestore()}
            disabled={restoreSoftDeleteAct.isPending}
          >
            <RotateCcw className="mr-2 h-4 w-4" aria-hidden="true" />
            {restoreSoftDeleteAct.isPending ? "Wird eingeblendet …" : "Wieder einblenden"}
          </Button>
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

      {archived || softDeleted ? null : (
        <ActSoftDeleteDialog
          open={softDeleteOpen}
          onOpenChange={setSoftDeleteOpen}
          actTitle={data.title}
          isPending={softDeleteAct.isPending}
          onConfirm={softDelete}
        />
      )}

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
              Archivierung löst ihn nicht aus. Textmarkierungen, private Notizen, Aufgabenbezüge
              und Beobachtungen der Büros werden mitgezählt und nur nach Bestätigung gelöscht.
              Alternativ blendet ein Soft Delete die Akte nur aus und lässt alle Büro-Daten
              bestehen.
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

      <ActArchiveDialog
        open={archiveOpen}
        onOpenChange={setArchiveOpen}
        actTitle={data.title}
        usage={usage}
        isPending={archiveAct.isPending}
        onConfirm={archive}
      />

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

      <ActPurgeDialog
        open={purgeOpen}
        onOpenChange={setPurgeOpen}
        actTitle={data.title}
        versionCount={data.versions.length}
        usage={usage}
        isPending={purgeAct.isPending}
        onConfirm={purge}
      />
    </div>
  );
}
