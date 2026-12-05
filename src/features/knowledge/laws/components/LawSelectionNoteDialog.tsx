import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { notify } from "@/lib/notify";
import {
  useLawPrivateNoteMutations,
  useLawProvisionNoteMutations,
} from "../hooks";

/**
 * Notiz aus einer Textauswahl. Private Notizen bleiben beim eigenen Konto,
 * gemeinsame Notizen gehen an das Büro, dürfen nur mit Schreibrecht angelegt
 * werden und tragen denselben exakten Absatz-Anker wie die Auswahl.
 */
export function LawSelectionNoteDialog({
  lawId,
  provisionId,
  versionId,
  paragraphLabel,
  paragraphAnchor,
  quote,
  provisionReference,
  canWriteShared,
  onClose,
  onCreated,
}: {
  lawId: string;
  provisionId: string;
  versionId: string;
  paragraphLabel: string | null;
  /** Exakter Absatz-Anker der Auswahl; private Notizen speichern ihn mit. */
  paragraphAnchor: string | null;
  quote: string;
  provisionReference: string;
  canWriteShared: boolean;
  onClose: () => void;
  onCreated?: (message: string) => void;
}) {
  const fieldId = useId();
  const [scope, setScope] = useState<"private" | "office">("private");
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const privateNotes = useLawPrivateNoteMutations();
  const officeNotes = useLawProvisionNoteMutations();

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const body = draft.trim();
    if (!body) {
      setError("Bitte einen Notiztext eingeben.");
      return;
    }
    setError("");
    setSaving(true);
    try {
      if (scope === "office" && canWriteShared) {
        await officeNotes.save.mutateAsync({
          lawId,
          provisionId,
          data: {
            noteId: null,
            versionId,
            questionId: null,
            paragraphLabel,
            paragraphAnchor,
            body,
            expectedRevision: null,
          },
        });
        notify.success("Notiz für das Büro gespeichert");
        onCreated?.("Gemeinsame Notiz zur Norm gespeichert.");
      } else {
        await privateNotes.save.mutateAsync({
          lawId,
          provisionId,
          body,
          versionId,
          paragraphLabel,
          paragraphAnchor,
        });
        notify.success("Private Notiz gespeichert");
        onCreated?.("Private Notiz zur Norm gespeichert.");
      }
      onClose();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Die Notiz konnte nicht gespeichert werden.",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Notiz zur Textstelle</DialogTitle>
          <DialogDescription>
            {provisionReference}
            {paragraphLabel ? ` · Absatz ${paragraphLabel}` : ""} · Fassungsgebunden
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <p className="rounded-md border bg-muted/40 p-3 text-sm">„{quote}“</p>
          {canWriteShared ? (
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">Sichtbarkeit</legend>
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="radio"
                  name={`${fieldId}-scope`}
                  checked={scope === "private"}
                  onChange={() => setScope("private")}
                />
                <span>
                  <strong>Nur für mich</strong>
                  <span className="block text-xs text-muted-foreground">
                    Andere Büromitglieder sehen diese Notiz nicht.
                  </span>
                </span>
              </label>
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="radio"
                  name={`${fieldId}-scope`}
                  checked={scope === "office"}
                  onChange={() => setScope("office")}
                />
                <span>
                  <strong>Für das Büro</strong>
                  <span className="block text-xs text-muted-foreground">
                    Erscheint bei den internen Notizen zur Norm; Erwähnungen per
                    @Name benachrichtigen die genannten Personen.
                  </span>
                </span>
              </label>
            </fieldset>
          ) : (
            <p className="text-xs text-muted-foreground">
              Diese Notiz ist nur für Sie sichtbar.
            </p>
          )}
          <div className="space-y-2">
            <Label htmlFor={`${fieldId}-body`}>Notiz</Label>
            <Textarea
              id={`${fieldId}-body`}
              value={draft}
              maxLength={4000}
              rows={5}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="Gedanke, Rückfrage oder Fundstelle zur markierten Passage …"
            />
          </div>
          {error ? (
            <p className="text-sm text-destructive" role="alert">{error}</p>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
              Abbrechen
            </Button>
            <Button type="submit" disabled={saving || !draft.trim()}>
              {saving ? "Wird gespeichert …" : "Notiz speichern"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
