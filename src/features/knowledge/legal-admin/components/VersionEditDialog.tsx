import { useEffect, useState, type FormEvent } from "react";
import { AlertCircle } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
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
import { Textarea } from "@/components/ui/textarea";
import { useEditAdminVersion } from "../hooks";
import { versionStatusLabel } from "../logic";
import type { AdminProvisionEditItem, AdminVersionDocument } from "../types";

type Props = {
  document: AdminVersionDocument;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

const COMPLETENESS_LABELS: Record<string, string> = {
  complete: "Vollständig",
  partial: "Unvollständig",
  unknown: "Unbekannt",
};

/**
 * Bearbeitet eine unveröffentlichte Fassung samt Normtexten. Veröffentlichte
 * Fassungen werden bewusst nicht angeboten; für sie wird eine Korrekturfassung
 * geklont.
 */
export function VersionEditDialog({ document, open, onOpenChange }: Props) {
  const edit = useEditAdminVersion();
  const version = document.version;

  const [versionLabel, setVersionLabel] = useState(version.version_label);
  const [status, setStatus] = useState(version.status);
  const [completeness, setCompleteness] = useState(version.completeness);
  const [validFrom, setValidFrom] = useState(version.valid_from);
  const [validTo, setValidTo] = useState(version.valid_to ?? "");
  const [promulgatedOn, setPromulgatedOn] = useState(version.promulgated_on ?? "");
  const [officialReference, setOfficialReference] = useState(version.official_reference ?? "");
  const [sourceUrl, setSourceUrl] = useState(version.source_url ?? "");
  const [notes, setNotes] = useState(version.notes ?? "");
  const [provisions, setProvisions] = useState<AdminProvisionEditItem[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setVersionLabel(version.version_label);
    setStatus(version.status);
    setCompleteness(version.completeness);
    setValidFrom(version.valid_from);
    setValidTo(version.valid_to ?? "");
    setPromulgatedOn(version.promulgated_on ?? "");
    setOfficialReference(version.official_reference ?? "");
    setSourceUrl(version.source_url ?? "");
    setNotes(version.notes ?? "");
    setProvisions(
      document.provisions.map((provision) => ({
        id: provision.id,
        label: provision.label,
        heading: provision.heading ?? "",
        textContent: provision.text_content,
      })),
    );
    setError(null);
    edit.reset();
    // edit ist stabil; die Felder werden nur beim Öffnen bzw. Fassungswechsel zurückgesetzt.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, version.id, version.revision]);

  const updateProvision = (id: string, patch: Partial<AdminProvisionEditItem>) => {
    setProvisions((current) =>
      current.map((provision) => (provision.id === id ? { ...provision, ...patch } : provision)),
    );
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    try {
      await edit.mutateAsync({
        versionId: version.id,
        revision: version.revision,
        versionLabel,
        status,
        completeness,
        validFrom,
        validTo,
        promulgatedOn,
        officialReference,
        sourceUrl,
        notes,
        provisions,
      });
      onOpenChange(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Die Fassung konnte nicht gespeichert werden.");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Fassung bearbeiten</DialogTitle>
          <DialogDescription>
            Metadaten und Normtexte dieser unveröffentlichten Fassung berichtigen. Die Änderung
            setzt eine frühere fachliche Prüfung zurück; die Fassung muss anschließend erneut
            geprüft und veröffentlicht werden.
          </DialogDescription>
        </DialogHeader>

        <form className="space-y-5" onSubmit={submit}>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Label htmlFor="version-label">Fassungsbezeichnung</Label>
              <Input
                id="version-label"
                value={versionLabel}
                onChange={(event) => setVersionLabel(event.target.value)}
                maxLength={200}
                required
              />
            </div>
            <div>
              <Label htmlFor="version-status">Status</Label>
              <Select value={status} onValueChange={setStatus}>
                <SelectTrigger id="version-status">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {["draft", "future", "in_force", "repealed", "unknown"].map((value) => (
                    <SelectItem key={value} value={value}>
                      {versionStatusLabel(value)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="version-completeness">Vollständigkeit</Label>
              <Select value={completeness} onValueChange={setCompleteness}>
                <SelectTrigger id="version-completeness">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(COMPLETENESS_LABELS).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="version-valid-from">Gültig ab</Label>
              <Input
                id="version-valid-from"
                type="date"
                value={validFrom}
                onChange={(event) => setValidFrom(event.target.value)}
                required
              />
            </div>
            <div>
              <Label htmlFor="version-valid-to">Gültig bis (optional)</Label>
              <Input
                id="version-valid-to"
                type="date"
                value={validTo}
                onChange={(event) => setValidTo(event.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="version-promulgated">Verkündungsdatum</Label>
              <Input
                id="version-promulgated"
                type="date"
                value={promulgatedOn}
                onChange={(event) => setPromulgatedOn(event.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="version-reference">Amtliche Fundstelle</Label>
              <Input
                id="version-reference"
                value={officialReference}
                onChange={(event) => setOfficialReference(event.target.value)}
                maxLength={300}
              />
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="version-source-url">Quellen-URL</Label>
              <Input
                id="version-source-url"
                type="url"
                value={sourceUrl}
                onChange={(event) => setSourceUrl(event.target.value)}
                maxLength={2048}
                placeholder="https://…"
              />
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="version-notes">Fassungsnotizen</Label>
              <Textarea
                id="version-notes"
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                maxLength={4000}
                rows={3}
              />
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <p className="text-sm font-medium">Normtexte ({provisions.length})</p>
              <p className="text-xs text-muted-foreground">
                Bezeichnung, Überschrift und Wortlaut berichtigen. Gliederung, Reihenfolge und
                Normidentität bleiben erhalten.
              </p>
            </div>
            {provisions.length === 0 ? (
              <p className="text-sm text-muted-foreground">Diese Fassung enthält keine Normen.</p>
            ) : (
              <div className="space-y-2">
                {provisions.map((provision, index) => (
                  <details key={provision.id} className="rounded-md border p-3" open={index === 0}>
                    <summary className="cursor-pointer text-sm font-medium">
                      {provision.label || `Norm ${index + 1}`}
                      {provision.heading ? (
                        <span className="ml-2 font-normal text-muted-foreground">
                          {provision.heading}
                        </span>
                      ) : null}
                    </summary>
                    <div className="mt-3 grid gap-3 sm:grid-cols-[minmax(0,10rem)_minmax(0,1fr)]">
                      <div>
                        <Label htmlFor={`provision-label-${provision.id}`}>Bezeichnung</Label>
                        <Input
                          id={`provision-label-${provision.id}`}
                          value={provision.label}
                          onChange={(event) =>
                            updateProvision(provision.id, { label: event.target.value })
                          }
                          maxLength={200}
                          required
                        />
                      </div>
                      <div>
                        <Label htmlFor={`provision-heading-${provision.id}`}>Überschrift</Label>
                        <Input
                          id={`provision-heading-${provision.id}`}
                          value={provision.heading}
                          onChange={(event) =>
                            updateProvision(provision.id, { heading: event.target.value })
                          }
                          maxLength={500}
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <Label htmlFor={`provision-text-${provision.id}`}>Wortlaut</Label>
                        <Textarea
                          id={`provision-text-${provision.id}`}
                          value={provision.textContent}
                          onChange={(event) =>
                            updateProvision(provision.id, { textContent: event.target.value })
                          }
                          rows={8}
                          className="font-mono text-sm"
                        />
                      </div>
                    </div>
                  </details>
                ))}
              </div>
            )}
          </div>

          {error ? (
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" aria-hidden="true" />
              <AlertTitle>Speichern fehlgeschlagen</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Abbrechen
            </Button>
            <Button type="submit" disabled={edit.isPending || !versionLabel.trim() || !validFrom}>
              {edit.isPending ? "Speichern …" : "Fassung speichern"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
