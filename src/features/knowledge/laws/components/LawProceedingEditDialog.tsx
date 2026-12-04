import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useLawProceedingMutations } from "../proceedingsHooks";
import {
  LAW_PROCEEDING_RELATIONS,
  describeLawProceedingRelation,
  hasLawProceedingDraftErrors,
  lawProceedingAssignmentError,
  lawProceedingDraftFrom,
  lawProceedingLegislatureLabel,
  lawProceedingUpdatePayload,
  validateLawProceedingDraft,
} from "../proceedings";
import type { LawProceedingActionLink } from "../proceedings";
import workspaceStyles from "../../components/KnowledgeWorkspace.module.css";
import styles from "./LawDetail.module.css";

export function LawProceedingEditDialog({
  law,
  link,
  onClose,
  onUpdated,
  onConflict,
  onReturnFocus,
}: {
  law: {
    short_title: string;
  };
  link: LawProceedingActionLink;
  onClose: () => void;
  onUpdated: () => void;
  onConflict: () => void;
  onReturnFocus?: () => void;
}) {
  const [draft, setDraft] = useState(() => lawProceedingDraftFrom(link));
  const [error, setError] = useState("");
  const assignment = useLawProceedingMutations();
  const validation = validateLawProceedingDraft(draft);
  const canSubmit = !assignment.isPending && draft.relationType.length > 0;

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    const fieldError = hasLawProceedingDraftErrors(validation)
      ? Object.values(validation)[0]
      : undefined;
    if (fieldError) {
      setError(fieldError);
      return;
    }
    const payload = lawProceedingUpdatePayload(draft);
    if (!payload) {
      setError("Bitte die fachliche Einordnung prüfen.");
      return;
    }
    try {
      await assignment.mutateAsync({
        name: "law_proceeding_link_update",
        args: {
          p_link: link.id,
          p_expected_revision: link.revision,
          ...payload,
        },
      });
      onUpdated();
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "";
      if (/inzwischen geändert/i.test(message)) {
        onConflict();
        return;
      }
      setError(
        lawProceedingAssignmentError(
          message,
          "Die Vorgangszuordnung konnte nicht aktualisiert werden.",
        ),
      );
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !assignment.isPending) onClose();
      }}
    >
      <DialogContent
        className={`${workspaceStyles.theme} ${workspaceStyles.dialog} ${styles.assignDialog} ${styles.proceedingDialog}`}
        overlayClassName="bg-black/40"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          onReturnFocus?.();
        }}
      >
        <DialogHeader className={workspaceStyles.dialogHeader}>
          <DialogTitle className={workspaceStyles.dialogTitle}>
            Vorgangszuordnung bearbeiten
          </DialogTitle>
          <DialogDescription className={workspaceStyles.dialogDescription}>
            Passe die fachliche Einordnung, den Normbezug oder die interne
            Anmerkung dieser Zuordnung zu {law.short_title} an. Gesetz und
            Vorgang bleiben unverändert.
          </DialogDescription>
        </DialogHeader>

        <form noValidate onSubmit={submit}>
          <div className={styles.assignContext}>
            <span>{link.proceeding.titel || link.vorgangs_id}</span>
            <span>
              {lawProceedingLegislatureLabel(link.legislature)}
              {link.proceeding.drucksache
                ? ` · ${link.proceeding.drucksache}`
                : ""}
              {` · ${link.vorgangs_id}`}
            </span>
          </div>

          <div className={styles.assignContextFields}>
            <div className={workspaceStyles.formField}>
              <Label htmlFor="law-proceeding-edit-relation">
                Fachliche Beziehung
              </Label>
              <select
                id="law-proceeding-edit-relation"
                className={`${workspaceStyles.select} ${styles.select}`}
                value={draft.relationType}
                autoFocus
                aria-invalid={Boolean(validation.relationType)}
                onChange={(event) => {
                  setDraft((current) => ({
                    ...current,
                    relationType: event.target.value,
                  }));
                  setError("");
                }}
              >
                <option value="">Bitte auswählen</option>
                {LAW_PROCEEDING_RELATIONS.map((relation) => (
                  <option key={relation.value} value={relation.value}>
                    {relation.label}
                  </option>
                ))}
              </select>
              <p className={styles.assignHint}>
                {draft.relationType
                  ? describeLawProceedingRelation(draft.relationType)
                  : "Die Einordnung beschreibt den fachlichen Bezug, nicht den amtlichen Verfahrensstatus."}
              </p>
            </div>
            <div className={workspaceStyles.formField}>
              <Label htmlFor="law-proceeding-edit-provision">
                Paragraphenreferenz (optional)
              </Label>
              <Input
                className={workspaceStyles.formInput}
                id="law-proceeding-edit-provision"
                value={draft.provisionReference}
                onChange={(event) => {
                  setDraft((current) => ({
                    ...current,
                    provisionReference: event.target.value,
                  }));
                  setError("");
                }}
                placeholder="z. B. § 23 Abs. 2"
                maxLength={200}
                aria-invalid={Boolean(validation.provisionReference)}
              />
            </div>
          </div>

          <div className={workspaceStyles.formField}>
            <Label htmlFor="law-proceeding-edit-note">
              Interne Anmerkung (optional)
            </Label>
            <Textarea
              className={workspaceStyles.formInput}
              id="law-proceeding-edit-note"
              value={draft.note}
              onChange={(event) => {
                setDraft((current) => ({
                  ...current,
                  note: event.target.value,
                }));
                setError("");
              }}
              placeholder="Nur für das Büro sichtbar"
              maxLength={2000}
              rows={3}
              aria-invalid={Boolean(validation.note)}
            />
          </div>

          <p className={styles.assignHint}>
            Gesetz, Vorgang und Wahlperiode sind die Identität der Zuordnung und
            können hier nicht geändert werden. PARLIS-Originaldaten bleiben
            unverändert.
          </p>

          {error && (
            <p role="alert" className={styles.assignError}>
              {error}
            </p>
          )}

          <div className={styles.assignFooter}>
            <span className={styles.assignSelection}>
              Revision {link.revision}
            </span>
            <div
              className={`${workspaceStyles.formActions} ${styles.assignActions}`}
            >
              <Button
                className={`${workspaceStyles.button} ${workspaceStyles.ghostButton}`}
                type="button"
                variant="outline"
                disabled={assignment.isPending}
                onClick={onClose}
              >
                Abbrechen
              </Button>
              <Button
                className={`${workspaceStyles.button} ${workspaceStyles.primaryButton}`}
                disabled={!canSubmit}
              >
                {assignment.isPending
                  ? "Wird gespeichert …"
                  : "Änderungen speichern"}
              </Button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
