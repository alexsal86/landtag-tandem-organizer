import { useState, type FormEvent } from "react";
import { Loader2, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useKnowledgeLawMutations, useLaws } from "../laws/hooks";
import {
  knowledgeLawLinkPayload,
  validateKnowledgeLawLinkDraft,
  type KnowledgeLawLinkDraft,
  type KnowledgeLawLinkDraftErrors,
} from "../laws/logic";
import type { KnowledgeLawLinkWithLaw, LawListItem } from "../laws/types";
import { LegalProvisionPicker } from "../laws/components/LegalProvisionPicker";
import type { KnowledgeCard } from "../types";
import workspaceStyles from "./KnowledgeWorkspace.module.css";

type LawOption = Pick<LawListItem, "id" | "title" | "short_title">;

const FIELD_ORDER: Array<keyof KnowledgeLawLinkDraft> = [
  "lawId",
  "legalProvisionId",
  "legalProvisionVersionId",
  "provisionReference",
  "legalAsOf",
];

const FIELD_IDS: Partial<Record<keyof KnowledgeLawLinkDraft, string>> = {
  lawId: "knowledge-law-link-law",
  legalProvisionId: "knowledge-law-link-structured-provision",
  legalProvisionVersionId: "knowledge-law-link-structured-version",
  provisionReference: "knowledge-law-link-provision",
  legalAsOf: "knowledge-law-link-as-of",
};

export function KnowledgeLawLinkDialog({
  question,
  link,
  onClose,
  onSaved,
  onReturnFocus,
}: {
  question: KnowledgeCard;
  link?: KnowledgeLawLinkWithLaw;
  onClose: () => void;
  onSaved: () => void;
  onReturnFocus?: () => void;
}) {
  const [search, setSearch] = useState("");
  const [draft, setDraft] = useState<KnowledgeLawLinkDraft>(() => ({
    lawId: link?.legal_act_id ?? "",
    provisionReference: link?.provision_reference ?? "",
    legalAsOf: link?.legal_as_of ?? "",
    legalProvisionId: link?.legal_provision_id ?? "",
    legalProvisionVersionId: link?.legal_provision_version_id ?? "",
  }));
  const [errors, setErrors] = useState<KnowledgeLawLinkDraftErrors>({});
  const [error, setError] = useState("");
  const mutation = useKnowledgeLawMutations();
  const laws = useLaws({ search, pageSize: 20 });

  const currentLaw = link?.legal_act ?? null;
  const options: LawOption[] = laws.items.map(
    ({ id, title, short_title }) => ({ id, title, short_title }),
  );
  if (currentLaw && !options.some((option) => option.id === currentLaw.id)) {
    options.unshift(currentLaw);
  }
  const selectedLaw = options.find((option) => option.id === draft.lawId);

  const updateField = (field: keyof KnowledgeLawLinkDraft, value: string) => {
    setDraft((previous) => ({
      ...previous,
      [field]: value,
      ...(field === "lawId"
        ? { legalProvisionId: "", legalProvisionVersionId: "" }
        : {}),
    }));
    setErrors((previous) => {
      if (!(field in previous)) return previous;
      const next = { ...previous };
      delete next[field];
      return next;
    });
    if (error) setError("");
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    const nextErrors = validateKnowledgeLawLinkDraft(draft);
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      const firstError = FIELD_ORDER.find((field) => nextErrors[field]);
      const fieldId = firstError ? FIELD_IDS[firstError] : undefined;
      if (fieldId) document.getElementById(fieldId)?.focus();
      return;
    }

    const payload = knowledgeLawLinkPayload(draft);
    try {
      if (link) {
        await mutation.mutateAsync({
          name: "knowledge_law_link_update",
          args: {
            ...payload,
            p_link: link.id,
            p_expected_revision: question.revision,
          },
        });
      } else {
        await mutation.mutateAsync({
          name: "knowledge_law_link_create",
          args: {
            ...payload,
            p_question: question.id,
            p_expected_revision: question.revision,
          },
        });
      }
      onSaved();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Der Gesetzesbezug konnte nicht gespeichert werden.",
      );
    }
  };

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
            {link ? "Gesetzesbezug bearbeiten" : "Gesetzesbezug hinzufügen"}
          </DialogTitle>
          <DialogDescription className={workspaceStyles.dialogDescription}>
            {link
              ? "Passe Gesetz, Norm oder Rechtsstand dieses Bezugs an."
              : "Verknüpfe diesen Wissenseintrag mit einem Gesetz und einer Norm."}
          </DialogDescription>
        </DialogHeader>

        <form noValidate onSubmit={submit}>
          <div className={workspaceStyles.formField}>
            <Label htmlFor="knowledge-law-link-search">Gesetz suchen</Label>
            <div className="relative">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground"
              />
              <Input
                className={workspaceStyles.formInput}
                style={{ paddingLeft: 36 }}
                id="knowledge-law-link-search"
                autoFocus
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                onKeyDown={(event) => {
                  // Enter in der Suche darf den Gesetzesbezug nicht speichern.
                  if (event.key === "Enter") {
                    event.preventDefault();
                    event.stopPropagation();
                  }
                }}
                placeholder="Titel oder Abkürzung suchen …"
              />
              {(laws.isFetching || laws.debouncing) && (
                <Loader2
                  aria-label="Gesetzessuche läuft"
                  className="absolute right-3 top-3 h-4 w-4 animate-spin text-muted-foreground"
                />
              )}
            </div>
          </div>

          <div className={workspaceStyles.formField}>
            <Label htmlFor={FIELD_IDS.lawId}>Gesetz auswählen</Label>
            {laws.isPending || laws.debouncing ? (
              <p className="text-sm text-muted-foreground">
                Gesetze werden gesucht …
              </p>
            ) : laws.isError ? (
              <p role="alert" className="text-sm text-destructive">
                Gesetze konnten nicht geladen werden.
              </p>
            ) : options.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {search
                  ? "Keine passenden aktiven Gesetze gefunden."
                  : "Noch keine aktiven Gesetze im Katalog."}
              </p>
            ) : (
              <select
                id={FIELD_IDS.lawId}
                className={workspaceStyles.formInput}
                required
                aria-required="true"
                aria-invalid={Boolean(errors.lawId)}
                aria-describedby={
                  errors.lawId ? "knowledge-law-link-law-error" : undefined
                }
                value={draft.lawId}
                onChange={(event) =>
                  updateField("lawId", event.target.value)
                }
              >
                <option value="">Bitte auswählen</option>
                {options.map((law) => (
                  <option key={law.id} value={law.id}>
                    {law.title} ({law.short_title})
                  </option>
                ))}
              </select>
            )}
            {errors.lawId && (
              <p
                id="knowledge-law-link-law-error"
                className="mt-1 text-sm text-destructive"
              >
                {errors.lawId}
              </p>
            )}
          </div>

          {draft.lawId && (
            <LegalProvisionPicker
              legalActId={selectedLaw?.id}
              provisionId={draft.legalProvisionId ?? ""}
              versionId={draft.legalProvisionVersionId ?? ""}
              reference={draft.provisionReference}
              idPrefix="knowledge-law-link-structured"
              disabled={mutation.isPending}
              onChange={(selection) => {
                setDraft((previous) => ({
                  ...previous,
                  legalProvisionId: selection.legalProvisionId,
                  legalProvisionVersionId: selection.legalProvisionVersionId,
                }));
                setErrors((previous) => {
                  if (
                    !("legalProvisionId" in previous) &&
                    !("legalProvisionVersionId" in previous)
                  ) {
                    return previous;
                  }
                  const next = { ...previous };
                  delete next.legalProvisionId;
                  delete next.legalProvisionVersionId;
                  return next;
                });
                if (error) setError("");
              }}
            />
          )}
          {errors.legalProvisionVersionId && (
            <p className="text-sm text-destructive">
              {errors.legalProvisionVersionId}
            </p>
          )}

          <div className={workspaceStyles.formField}>
            <Label htmlFor={FIELD_IDS.provisionReference}>
              Paragraph oder Norm (optional)
            </Label>
            <Input
              id={FIELD_IDS.provisionReference}
              className={workspaceStyles.formInput}
              maxLength={200}
              value={draft.provisionReference}
              onChange={(event) =>
                updateField("provisionReference", event.target.value)
              }
              placeholder="z. B. § 23 Abs. 2"
              aria-invalid={Boolean(errors.provisionReference)}
              aria-describedby={
                errors.provisionReference
                  ? "knowledge-law-link-provision-error"
                  : undefined
              }
            />
            {errors.provisionReference && (
              <p
                id="knowledge-law-link-provision-error"
                className="mt-1 text-sm text-destructive"
              >
                {errors.provisionReference}
              </p>
            )}
          </div>

          <div className={workspaceStyles.formField}>
            <Label htmlFor={FIELD_IDS.legalAsOf}>
              Rechtsstand (optional)
            </Label>
            <Input
              id={FIELD_IDS.legalAsOf}
              className={workspaceStyles.formInput}
              type="date"
              value={draft.legalAsOf}
              onChange={(event) =>
                updateField("legalAsOf", event.target.value)
              }
              aria-invalid={Boolean(errors.legalAsOf)}
              aria-describedby={
                errors.legalAsOf
                  ? "knowledge-law-link-as-of-error"
                  : undefined
              }
            />
            <p className="mt-1 text-xs text-muted-foreground">
              Der Rechtsstand wird nicht automatisch auf das heutige Datum
              gesetzt.
            </p>
            {errors.legalAsOf && (
              <p
                id="knowledge-law-link-as-of-error"
                className="mt-1 text-sm text-destructive"
              >
                {errors.legalAsOf}
              </p>
            )}
          </div>

          {error && (
            <p role="alert" className="mt-3 text-sm text-destructive">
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
              {mutation.isPending
                ? "Wird gespeichert …"
                : link
                  ? "Änderungen speichern"
                  : "Gesetzesbezug speichern"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
