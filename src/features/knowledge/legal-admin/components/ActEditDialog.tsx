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
import { Textarea } from "@/components/ui/textarea";
import { useUpdateAdminAct } from "../hooks";
import type { AdminActDetail } from "../types";

type Props = {
  act: AdminActDetail;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

/**
 * Berichtigt Stammdaten einer zentralen Akte. Kanonischer Schlüssel und
 * Zuständigkeit bleiben unveränderlich; veröffentlichte Fassungen werden
 * dadurch nicht überschrieben.
 */
export function ActEditDialog({ act, open, onOpenChange }: Props) {
  const update = useUpdateAdminAct();
  const [title, setTitle] = useState(act.title);
  const [shortTitle, setShortTitle] = useState(act.short_title);
  const [abbreviation, setAbbreviation] = useState(act.official_abbreviation ?? "");
  const [gliederungsnummer, setGliederungsnummer] = useState(act.gliederungsnummer ?? "");
  const [officialReference, setOfficialReference] = useState(act.official_reference ?? "");
  const [sourceUrl, setSourceUrl] = useState(act.source_url ?? "");
  const [description, setDescription] = useState(act.description);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setTitle(act.title);
    setShortTitle(act.short_title);
    setAbbreviation(act.official_abbreviation ?? "");
    setGliederungsnummer(act.gliederungsnummer ?? "");
    setOfficialReference(act.official_reference ?? "");
    setSourceUrl(act.source_url ?? "");
    setDescription(act.description);
    setError(null);
    update.reset();
    // update ist stabil; die Felder werden nur beim Öffnen bzw. Aktenwechsel zurückgesetzt.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, act.id, act.revision]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    try {
      await update.mutateAsync({
        actId: act.id,
        revision: act.revision,
        title,
        shortTitle,
        officialAbbreviation: abbreviation,
        gliederungsnummer,
        officialReference,
        sourceUrl,
        description,
      });
      onOpenChange(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Die Stammdaten konnten nicht gespeichert werden.");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Stammdaten bearbeiten</DialogTitle>
          <DialogDescription>
            Titel, Kurzbezeichnung, Fundstelle und Quelle berichtigen. Der kanonische Schlüssel{" "}
            <span className="font-mono">{act.canonical_key}</span> und die Zuständigkeit bleiben
            unveränderlich.
          </DialogDescription>
        </DialogHeader>

        <form className="space-y-4" onSubmit={submit}>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Label htmlFor="act-title">Titel</Label>
              <Input
                id="act-title"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                maxLength={500}
                required
              />
            </div>
            <div>
              <Label htmlFor="act-short-title">Kurzbezeichnung</Label>
              <Input
                id="act-short-title"
                value={shortTitle}
                onChange={(event) => setShortTitle(event.target.value)}
                maxLength={160}
                required
              />
            </div>
            <div>
              <Label htmlFor="act-abbreviation">Amtliche Abkürzung</Label>
              <Input
                id="act-abbreviation"
                value={abbreviation}
                onChange={(event) => setAbbreviation(event.target.value)}
                maxLength={120}
              />
            </div>
            <div>
              <Label htmlFor="act-gliederungsnummer">Gliederungsnummer</Label>
              <Input
                id="act-gliederungsnummer"
                value={gliederungsnummer}
                onChange={(event) => setGliederungsnummer(event.target.value)}
                maxLength={80}
              />
            </div>
            <div>
              <Label htmlFor="act-official-reference">Amtliche Fundstelle</Label>
              <Input
                id="act-official-reference"
                value={officialReference}
                onChange={(event) => setOfficialReference(event.target.value)}
                maxLength={300}
              />
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="act-source-url">Quellen-URL</Label>
              <Input
                id="act-source-url"
                type="url"
                value={sourceUrl}
                onChange={(event) => setSourceUrl(event.target.value)}
                maxLength={2048}
                placeholder="https://…"
              />
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="act-description">Beschreibung</Label>
              <Textarea
                id="act-description"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                maxLength={4000}
                rows={4}
              />
            </div>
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
            <Button type="submit" disabled={update.isPending || !title.trim() || !shortTitle.trim()}>
              {update.isPending ? "Speichern …" : "Stammdaten speichern"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
