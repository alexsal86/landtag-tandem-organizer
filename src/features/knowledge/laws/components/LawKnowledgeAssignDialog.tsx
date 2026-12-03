import { useEffect, useMemo, useState, type FormEvent } from "react";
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
import { useKnowledgeQuestions } from "../../hooks/useKnowledgeQuestions";
import { useKnowledgeLawBulkAssign, useLawKnowledgeExistingLinks } from "../hooks";
import { LegalProvisionPicker } from "./LegalProvisionPicker";
import {
  lawKnowledgeAssignPayload,
  MAX_LAW_ASSIGNMENTS,
  normalizeLawQuestionIds,
  validateKnowledgeLawLinkDraft,
} from "../logic";
import type { KnowledgeLawAssignResult, Law } from "../types";
import type { KnowledgeSummary } from "../../types";
import workspaceStyles from "../../components/KnowledgeWorkspace.module.css";
import styles from "./LawDetail.module.css";

export function LawKnowledgeAssignDialog({
  law,
  initialProvisionId = "",
  initialProvisionVersionId = "",
  initialLegalAsOf = "",
  initialProvisionLabel = "",
  initialVersionLabel = "",
  legalActId = "",
  onClose,
  onAssigned,
  onReturnFocus,
}: {
  law: Pick<
    Law,
    "id" | "title" | "short_title" | "legal_act_id" | "archived_at"
  >;
  initialProvisionId?: string;
  initialProvisionVersionId?: string;
  initialLegalAsOf?: string;
  initialProvisionLabel?: string;
  initialVersionLabel?: string;
  legalActId?: string;
  onClose: () => void;
  onAssigned: (result: KnowledgeLawAssignResult) => void;
  onReturnFocus?: () => void;
}) {
  const [search, setSearch] = useState("");
  const [provisionReference, setProvisionReference] = useState("");
  const [legalAsOf, setLegalAsOf] = useState(initialLegalAsOf);
  const [legalProvisionId, setLegalProvisionId] = useState(initialProvisionId);
  const [legalProvisionVersionId, setLegalProvisionVersionId] = useState(
    initialProvisionVersionId,
  );
  const [selected, setSelected] = useState<string[]>([]);
  const [error, setError] = useState("");
  const questions = useKnowledgeQuestions(search, "answers", null);
  const candidates: KnowledgeSummary[] = questions.data ?? [];
  const existing = useLawKnowledgeExistingLinks(
    legalActId || law.legal_act_id || law.id,
    candidates.map((question) => question.id),
    provisionReference,
    legalAsOf,
    legalProvisionId,
    legalProvisionVersionId,
  );
  const assignment = useKnowledgeLawBulkAssign();
  const duplicateIds = existing.data ?? new Set<string>();
  const selectedSet = useMemo(() => new Set(selected), [selected]);

  useEffect(() => {
    const duplicates = existing.data;
    if (!duplicates || duplicates.size === 0) return;
    setSelected((previous) => {
      const next = previous.filter((id) => !duplicates.has(id));
      return next.length === previous.length ? previous : next;
    });
  }, [existing.data]);

  const toggle = (id: string) => {
    if (duplicateIds.has(id) || assignment.isPending) return;
    if (!selectedSet.has(id) && selected.length >= MAX_LAW_ASSIGNMENTS) {
      setError(`Maximal ${MAX_LAW_ASSIGNMENTS} Wissenseinträge auf einmal zuordnen.`);
      return;
    }
    setError("");
    setSelected((previous) =>
      previous.includes(id)
        ? previous.filter((questionId) => questionId !== id)
        : [...previous, id],
    );
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    const ids = normalizeLawQuestionIds(selected);
    if (ids.length === 0) {
      setError("Bitte mindestens einen Wissenseintrag auswählen.");
      return;
    }
    const validation = validateKnowledgeLawLinkDraft({
      lawId: law.id,
      provisionReference,
      legalAsOf,
      legalProvisionId,
      legalProvisionVersionId,
    });
    const linkError =
      validation.provisionReference ??
      validation.legalAsOf ??
      validation.legalProvisionId ??
      validation.legalProvisionVersionId;
    if (linkError) {
      setError(linkError);
      return;
    }

    try {
      const result = await assignment.mutateAsync(
        lawKnowledgeAssignPayload(
          legalActId || law.legal_act_id || law.id,
          ids,
          provisionReference,
          legalAsOf,
          legalProvisionId,
          legalProvisionVersionId,
        ),
      );
      if (result.assigned.length === 0) {
        setError(
          "Keine der ausgewählten Zuordnungen konnte angelegt werden. Sie bestehen bereits oder die Einträge sind nicht mehr verfügbar.",
        );
        return;
      }
      onAssigned(result);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Die Wissenseinträge konnten nicht zugeordnet werden.",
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
        className={`${workspaceStyles.theme} ${workspaceStyles.dialog} ${styles.assignDialog}`}
        overlayClassName="bg-black/40"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          onReturnFocus?.();
        }}
      >
        <DialogHeader className={workspaceStyles.dialogHeader}>
          <DialogTitle className={workspaceStyles.dialogTitle}>
            Bestehendes Wissen zuordnen
          </DialogTitle>
          <DialogDescription className={workspaceStyles.dialogDescription}>
            Wähle sichtbare Wissenseinträge aus und verknüpfe sie mit{" "}
            {law.title}.
          </DialogDescription>
        </DialogHeader>

        <form noValidate onSubmit={submit}>
          <div className={styles.assignContext}>
            <span>{law.title}</span>
            <span>{law.short_title}</span>
          </div>

          <div className={workspaceStyles.formField}>
            <Label htmlFor="law-assign-search">Wissen durchsuchen</Label>
            <div className={styles.assignSearch}>
              <Search
                aria-hidden="true"
                className={styles.assignSearchIcon}
              />
              <Input
                className={workspaceStyles.formInput}
                style={{ paddingLeft: 36, paddingRight: 36 }}
                id="law-assign-search"
                autoFocus
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Titel oder Antwort durchsuchen …"
                maxLength={300}
              />
              {(questions.isFetching || questions.debouncing) && (
                <Loader2
                  aria-label="Wissenssuche läuft"
                  className={styles.assignSearchPending}
                />
              )}
            </div>
          </div>

          {(initialProvisionLabel || initialVersionLabel) && (
            <p className={styles.assignHint} aria-label="Vorausgewählter Normbezug">
              Vorausgewählt: {initialProvisionLabel}
              {initialVersionLabel ? ` · ${initialVersionLabel}` : ""}
            </p>
          )}

          <LegalProvisionPicker
            legalActId={legalActId || law.legal_act_id}
            provisionId={legalProvisionId}
            versionId={legalProvisionVersionId}
            reference={provisionReference}
            idPrefix="law-assign-structured"
            disabled={assignment.isPending}
            onChange={(selection) => {
              setLegalProvisionId(selection.legalProvisionId);
              setLegalProvisionVersionId(selection.legalProvisionVersionId);
              setError("");
            }}
          />

          <div className={styles.assignContextFields}>
            <div className={workspaceStyles.formField}>
              <Label htmlFor="law-assign-provision">
                Paragraph oder Norm (optional)
              </Label>
              <Input
                id="law-assign-provision"
                className={workspaceStyles.formInput}
                maxLength={200}
                value={provisionReference}
                onChange={(event) =>
                  setProvisionReference(event.target.value)
                }
                placeholder="z. B. § 23 Abs. 2"
              />
            </div>
            <div className={workspaceStyles.formField}>
              <Label htmlFor="law-assign-as-of">
                Rechtsstand (optional)
              </Label>
              <Input
                id="law-assign-as-of"
                className={workspaceStyles.formInput}
                type="date"
                value={legalAsOf}
                onChange={(event) => setLegalAsOf(event.target.value)}
              />
            </div>
          </div>
          <p className={styles.assignHint}>
            Der Rechtsstand wird nicht automatisch auf das heutige Datum
            gesetzt.
          </p>

          <div
            className={styles.assignResults}
            aria-label="Auswählbare Wissenseinträge"
          >
            {questions.isError ? (
              <div role="alert" className={styles.assignMessage}>
                <p>Wissen konnte nicht geladen werden.</p>
                <Button
                  className={workspaceStyles.button}
                  variant="outline"
                  size="sm"
                  type="button"
                  onClick={() => void questions.refetch()}
                >
                  Erneut versuchen
                </Button>
              </div>
            ) : questions.isPending || questions.debouncing ? (
              <p className={styles.assignMessage} role="status">
                Wissenseinträge werden geladen …
              </p>
            ) : candidates.length === 0 ? (
              <p className={styles.assignMessage}>
                {search
                  ? "Keine passenden Wissenseinträge gefunden."
                  : "Noch kein beantwortetes Wissen im Büro vorhanden."}
              </p>
            ) : (
              <div className={styles.assignList}>
                {candidates.map((question) => {
                  const duplicate = duplicateIds.has(question.id);
                  const checked = selectedSet.has(question.id);
                  return (
                    <label
                      className={`${styles.assignCandidate} ${checked ? styles.assignCandidateSelected : ""} ${duplicate ? styles.assignCandidateDuplicate : ""}`}
                      key={question.id}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={duplicate || assignment.isPending}
                        onChange={() => toggle(question.id)}
                      />
                      <span className={styles.assignCandidateBody}>
                        <span className={styles.assignCandidateTitle}>
                          {question.title}
                        </span>
                        <span className={styles.assignCandidateExcerpt}>
                          {question.answer_short ||
                            question.answer_excerpt ||
                            question.description}
                        </span>
                        {duplicate && (
                          <span className={styles.assignCandidateState}>
                            Bereits mit dieser Norm und diesem Rechtsstand
                            zugeordnet
                          </span>
                        )}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>

          {questions.hasNextPage && (
            <div className={styles.assignMore}>
              <Button
                className={workspaceStyles.button}
                variant="outline"
                size="sm"
                type="button"
                disabled={questions.isFetching}
                onClick={() => void questions.fetchNextPage()}
              >
                Mehr laden
              </Button>
            </div>
          )}

          {existing.isError && (
            <p className={styles.assignHint} role="alert">
              Vorhandene Zuordnungen konnten nicht geprüft werden. Der Server
              verhindert doppelte Einträge trotzdem.
            </p>
          )}
          {error && (
            <p role="alert" className={styles.assignError}>
              {error}
            </p>
          )}

          <div className={styles.assignFooter}>
            <span className={styles.assignSelection} role="status">
              {selected.length}{" "}
              {selected.length === 1 ? "Eintrag" : "Einträge"} ausgewählt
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
                disabled={assignment.isPending || selected.length === 0}
              >
                {assignment.isPending ? "Wird zugeordnet …" : "Zuordnen"}
              </Button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
