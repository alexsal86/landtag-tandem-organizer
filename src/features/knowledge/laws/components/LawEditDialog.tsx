import { useState, type FormEvent } from "react";
import { Archive, RotateCcw } from "lucide-react";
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
import { useLawMutations } from "../hooks";
import {
  LAW_JURISDICTIONS,
  lawDraftPayload,
  lawJurisdictionLabel,
  lawLinkedDraftPayload,
  normalizeLegalActId,
  validateLawDraft,
  type LawDraft,
  type LawDraftErrors,
} from "../logic";
import type { Law } from "../types";
import { LegalActPicker } from "./LegalActPicker";
import workspaceStyles from "../../components/KnowledgeWorkspace.module.css";
import styles from "./LawCatalog.module.css";

export type LawEditDialogMode = "create" | "edit" | "archive" | "restore";

interface LawEditDialogProps {
  mode: LawEditDialogMode;
  law?: Law;
  onClose: () => void;
  onSaved: (law: Law) => void;
  onReturnFocus?: () => void;
}

const FIELD_IDS: Record<keyof LawDraft, string> = {
  title: "law-title",
  shortTitle: "law-short-title",
  jurisdiction: "law-jurisdiction",
  officialUrl: "law-official-url",
  description: "law-description",
  legalActId: "law-legal-act-search",
};

const FIELD_ORDER: Array<keyof LawDraft> = [
  "title",
  "shortTitle",
  "jurisdiction",
  "officialUrl",
  "description",
  "legalActId",
];

const COPY: Record<
  LawEditDialogMode,
  { title: string; description: string; submit: string }
> = {
  create: {
    title: "Gesetz hinzufügen",
    description: "Lege eine Rechtsgrundlage für euer Büro an.",
    submit: "Gesetz speichern",
  },
  edit: {
    title: "Gesetz bearbeiten",
    description:
      "Passe die Katalogdaten an. Bestehende Wissensverknüpfungen bleiben unverändert.",
    submit: "Änderungen speichern",
  },
  archive: {
    title: "Gesetz archivieren",
    description:
      "Das Gesetz wird aus dem aktiven Katalog ausgeblendet. Alle bisherigen Wissensverknüpfungen bleiben erhalten; der Eintrag kann später wiederhergestellt werden.",
    submit: "Archivieren",
  },
  restore: {
    title: "Gesetz wiederherstellen",
    description:
      "Der Eintrag wird wieder aktiv. Alle bestehenden Wissensverknüpfungen bleiben erhalten.",
    submit: "Wiederherstellen",
  },
};

function emptyDraft(): LawDraft {
  return {
    title: "",
    shortTitle: "",
    jurisdiction: "land",
    officialUrl: "",
    description: "",
    legalActId: null,
  };
}

function draftFromLaw(law: Law | undefined): LawDraft {
  if (!law) return emptyDraft();
  return {
    title: law.title,
    shortTitle: law.short_title,
    jurisdiction: law.jurisdiction,
    officialUrl: law.official_url ?? "",
    description: law.description,
    legalActId: law.legal_act_id ?? null,
  };
}

export function LawEditDialog({
  mode,
  law,
  onClose,
  onSaved,
  onReturnFocus,
}: LawEditDialogProps) {
  const [draft, setDraft] = useState<LawDraft>(() => draftFromLaw(law));
  const [errors, setErrors] = useState<LawDraftErrors>({});
  const [error, setError] = useState("");
  const mutation = useLawMutations();
  const copy = COPY[mode];
  const isForm = mode === "create" || mode === "edit";

  const updateField = (field: keyof LawDraft, value: string) => {
    setDraft((previous) => ({ ...previous, [field]: value }));
    setErrors((previous) => {
      if (!(field in previous)) return previous;
      const next = { ...previous };
      delete next[field];
      return next;
    });
    if (error) setError("");
  };

  const updateLegalAct = (legalActId: string | null) => {
    setDraft((previous) => ({
      ...previous,
      legalActId: normalizeLegalActId(legalActId),
    }));
    setErrors((previous) => {
      if (!("legalActId" in previous)) return previous;
      const next = { ...previous };
      delete next.legalActId;
      return next;
    });
    if (error) setError("");
  };

  const submitForm = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");

    const nextErrors = validateLawDraft(draft);
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      const firstError = FIELD_ORDER.find((field) => nextErrors[field]);
      if (firstError) document.getElementById(FIELD_IDS[firstError])?.focus();
      return;
    }

    const payload = lawDraftPayload(draft);
    const legalActId = normalizeLegalActId(draft.legalActId);
    try {
      if (mode === "create") {
        const created = await mutation.mutateAsync(
          legalActId
            ? {
                name: "laws_create_linked",
                args: lawLinkedDraftPayload(draft),
              }
            : { name: "laws_create", args: payload },
        );
        onSaved(created);
        return;
      }
      if (!law) return;
      const linkChanged = legalActId !== (law.legal_act_id ?? null);
      const updated = await mutation.mutateAsync(
        linkChanged
          ? {
              name: "laws_update_linked",
              args: {
                ...lawLinkedDraftPayload(draft),
                p_law: law.id,
                p_expected_revision: law.revision,
              },
            }
          : {
              name: "laws_update",
              args: {
                ...payload,
                p_law: law.id,
                p_expected_revision: law.revision,
              },
            },
      );
      onSaved(updated);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Das Gesetz konnte nicht gespeichert werden.",
      );
    }
  };

  const confirmLifecycle = async () => {
    if (!law) return;
    setError("");
    try {
      const result =
        mode === "archive"
          ? await mutation.mutateAsync({
              name: "laws_archive",
              args: {
                p_law: law.id,
                p_expected_revision: law.revision,
              },
            })
          : await mutation.mutateAsync({
              name: "laws_restore",
              args: {
                p_law: law.id,
                p_expected_revision: law.revision,
              },
            });
      onSaved(result);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : mode === "archive"
            ? "Das Gesetz konnte nicht archiviert werden."
            : "Das Gesetz konnte nicht wiederhergestellt werden.",
      );
    }
  };

  const pendingLabel =
    mode === "create" || mode === "edit"
      ? "Wird gespeichert …"
      : mode === "archive"
        ? "Wird archiviert …"
        : "Wird wiederhergestellt …";

  const jurisdictions =
    law?.jurisdiction === "kommune"
      ? [
          ...LAW_JURISDICTIONS,
          { value: "kommune", label: "Kommunal (bestehender Eintrag)" },
        ]
      : LAW_JURISDICTIONS;

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !mutation.isPending) onClose();
      }}
    >
      <DialogContent
        className={`${workspaceStyles.theme} ${workspaceStyles.dialog}`}
        overlayClassName="bg-black/40"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          onReturnFocus?.();
        }}
      >
        <DialogHeader className={workspaceStyles.dialogHeader}>
          <DialogTitle className={workspaceStyles.dialogTitle}>
            {copy.title}
          </DialogTitle>
          <DialogDescription className={workspaceStyles.dialogDescription}>
            {copy.description}
          </DialogDescription>
        </DialogHeader>

        {isForm ? (
          <form noValidate onSubmit={submitForm}>
            <div className={workspaceStyles.formField}>
              <Label htmlFor={FIELD_IDS.title}>Vollständiger Gesetzestitel</Label>
              <Input
                className={workspaceStyles.formInput}
                id={FIELD_IDS.title}
                autoFocus
                required
                aria-required="true"
                aria-invalid={Boolean(errors.title)}
                aria-describedby={errors.title ? "law-title-error" : undefined}
                maxLength={300}
                value={draft.title}
                onChange={(event) => updateField("title", event.target.value)}
                placeholder="z. B. Landesbeamtengesetz"
              />
              {errors.title && (
                <p id="law-title-error" className={styles.fieldError}>
                  {errors.title}
                </p>
              )}
            </div>

            <div className={workspaceStyles.formField}>
              <Label htmlFor={FIELD_IDS.shortTitle}>Abkürzung</Label>
              <Input
                className={workspaceStyles.formInput}
                id={FIELD_IDS.shortTitle}
                required
                aria-required="true"
                aria-invalid={Boolean(errors.shortTitle)}
                aria-describedby={
                  errors.shortTitle ? "law-short-title-error" : undefined
                }
                maxLength={120}
                value={draft.shortTitle}
                onChange={(event) =>
                  updateField("shortTitle", event.target.value)
                }
                placeholder="z. B. LBG"
              />
              {errors.shortTitle && (
                <p id="law-short-title-error" className={styles.fieldError}>
                  {errors.shortTitle}
                </p>
              )}
            </div>

            <div className={workspaceStyles.formField}>
              <Label htmlFor={FIELD_IDS.jurisdiction}>Geltungsbereich</Label>
              <select
                className={workspaceStyles.formInput}
                id={FIELD_IDS.jurisdiction}
                required
                aria-required="true"
                aria-invalid={Boolean(errors.jurisdiction)}
                aria-describedby={
                  errors.jurisdiction ? "law-jurisdiction-error" : undefined
                }
                value={draft.jurisdiction}
                onChange={(event) =>
                  updateField("jurisdiction", event.target.value)
                }
              >
                {jurisdictions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              {errors.jurisdiction && (
                <p id="law-jurisdiction-error" className={styles.fieldError}>
                  {errors.jurisdiction}
                </p>
              )}
            </div>

            <div className={workspaceStyles.formField}>
              <Label htmlFor={FIELD_IDS.officialUrl}>
                Link zum amtlichen Gesetzestext (optional)
              </Label>
              <Input
                className={workspaceStyles.formInput}
                id={FIELD_IDS.officialUrl}
                type="text"
                inputMode="url"
                spellCheck={false}
                aria-invalid={Boolean(errors.officialUrl)}
                aria-describedby={
                  errors.officialUrl ? "law-official-url-error" : undefined
                }
                maxLength={2048}
                value={draft.officialUrl}
                onChange={(event) =>
                  updateField("officialUrl", event.target.value)
                }
                placeholder="https://…"
              />
              {errors.officialUrl && (
                <p id="law-official-url-error" className={styles.fieldError}>
                  {errors.officialUrl}
                </p>
              )}
            </div>

            <div className={workspaceStyles.formField}>
              <LegalActPicker
                selectedId={draft.legalActId}
                lawId={law?.id}
                lawTitle={draft.title}
                lawShortTitle={draft.shortTitle}
                onSelect={updateLegalAct}
                disabled={mutation.isPending}
                invalid={Boolean(errors.legalActId)}
              />
              {errors.legalActId && (
                <p
                  id="law-legal-act-error"
                  className={styles.fieldError}
                >
                  {errors.legalActId}
                </p>
              )}
            </div>

            <div className={workspaceStyles.formField}>
              <Label htmlFor={FIELD_IDS.description}>
                Beschreibung (optional)
              </Label>
              <Textarea
                className={workspaceStyles.formInput}
                id={FIELD_IDS.description}
                aria-invalid={Boolean(errors.description)}
                aria-describedby={
                  errors.description ? "law-description-error" : undefined
                }
                maxLength={2000}
                value={draft.description}
                onChange={(event) =>
                  updateField("description", event.target.value)
                }
              />
              {errors.description && (
                <p id="law-description-error" className={styles.fieldError}>
                  {errors.description}
                </p>
              )}
            </div>

            {error && (
              <p role="alert" className={styles.formError}>
                {error}
              </p>
            )}

            <div className={workspaceStyles.formActions}>
              <Button
                className={`${workspaceStyles.button} ${workspaceStyles.ghostButton}`}
                type="button"
                variant="outline"
                disabled={mutation.isPending}
                onClick={onClose}
              >
                Abbrechen
              </Button>
              <Button
                className={`${workspaceStyles.button} ${workspaceStyles.primaryButton}`}
                disabled={mutation.isPending}
              >
                {mutation.isPending ? pendingLabel : copy.submit}
              </Button>
            </div>
          </form>
        ) : (
          <>
            {law && (
              <div className={styles.confirmSummary}>
                <p className={styles.confirmTitle}>{law.title}</p>
                <p className={styles.confirmMeta}>
                  {law.short_title} · {lawJurisdictionLabel(law.jurisdiction)}
                </p>
              </div>
            )}
            {error && (
              <p role="alert" className={styles.formError}>
                {error}
              </p>
            )}
            <div className={workspaceStyles.formActions}>
              <Button
                className={`${workspaceStyles.button} ${workspaceStyles.ghostButton}`}
                type="button"
                variant="outline"
                disabled={mutation.isPending}
                onClick={onClose}
              >
                Abbrechen
              </Button>
              <Button
                className={`${workspaceStyles.button} ${
                  mode === "restore"
                    ? workspaceStyles.primaryButton
                    : ""
                }`}
                type="button"
                disabled={mutation.isPending}
                onClick={() => void confirmLifecycle()}
              >
                {mode === "archive" ? (
                  <Archive aria-hidden="true" className="h-4 w-4" />
                ) : (
                  <RotateCcw aria-hidden="true" className="h-4 w-4" />
                )}
                {mutation.isPending ? pendingLabel : copy.submit}
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
