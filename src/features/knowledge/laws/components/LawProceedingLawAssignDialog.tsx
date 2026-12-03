import { useMemo, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Loader2, Search } from "lucide-react";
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
import { useLaws } from "../hooks";
import { useLawProceedingMutations } from "../proceedingsHooks";
import {
  LAW_PROCEEDING_RELATIONS,
  MAX_LAW_PROCEEDING_ASSIGNMENTS,
  describeLawProceedingRelation,
  lawProceedingAssignmentError,
  lawProceedingCreatePayload,
  lawProceedingRelationLabel,
  lawProceedingTargetLawPath,
  validateLawProceedingDraft,
} from "../proceedings";
import type {
  LawProceedingRelationType,
  LawProceedingTargetLink,
} from "../proceedings";
import type { LawListItem } from "../types";
import workspaceStyles from "../../components/KnowledgeWorkspace.module.css";
import styles from "./LawDetail.module.css";

export interface LawProceedingLawAssignResult {
  created: number;
  failed: { law: string; message: string }[];
}

export function LawProceedingLawAssignDialog({
  legislature,
  vorgangsId,
  proceedingTitle,
  existingLinks,
  onClose,
  onAssigned,
  onReturnFocus,
}: {
  legislature: number;
  vorgangsId: string;
  proceedingTitle: string;
  existingLinks: readonly LawProceedingTargetLink[];
  onClose: () => void;
  onAssigned: (result: LawProceedingLawAssignResult) => void;
  onReturnFocus?: () => void;
}) {
  const [search, setSearch] = useState("");
  const [relationType, setRelationType] =
    useState<LawProceedingRelationType | "">("");
  const [provisionReference, setProvisionReference] = useState("");
  const [note, setNote] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [error, setError] = useState("");
  const laws = useLaws({ search, pageSize: 20 });
  const assignment = useLawProceedingMutations();
  const selectedSet = useMemo(() => new Set(selected), [selected]);

  const existingByLaw = useMemo(() => {
    const map = new Map<string, LawProceedingTargetLink[]>();
    for (const link of existingLinks) {
      const current = map.get(link.legal_act_id);
      if (current) current.push(link);
      else map.set(link.legal_act_id, [link]);
    }
    return map;
  }, [existingLinks]);

  const toggle = (law: LawListItem) => {
    if (assignment.isPending) return;
    if (!selectedSet.has(law.id) && selected.length >= MAX_LAW_PROCEEDING_ASSIGNMENTS) {
      setError(
        `Maximal ${MAX_LAW_PROCEEDING_ASSIGNMENTS} Gesetze auf einmal zuordnen.`,
      );
      return;
    }
    setError("");
    setSelected((previous) =>
      previous.includes(law.id)
        ? previous.filter((id) => id !== law.id)
        : [...previous, law.id],
    );
  };

  const isAlreadyAssigned = (lawId: string) =>
    Boolean(
      relationType &&
        existingByLaw
          .get(lawId)
          ?.some((link) => link.relation_type === relationType),
    );

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    if (selected.length === 0) {
      setError("Bitte mindestens ein Gesetz auswählen.");
      return;
    }
    if (!relationType) {
      setError("Bitte die Art des Gesetzesbezugs auswählen.");
      return;
    }
    const validation = validateLawProceedingDraft({
      lawId: selected[0],
      legislature: String(legislature),
      vorgangsId,
      relationType,
      provisionReference,
      note,
    });
    const fieldError =
      validation.relationType ??
      validation.provisionReference ??
      validation.note ??
      validation.vorgangsId;
    if (fieldError) {
      setError(fieldError);
      return;
    }

    let created = 0;
    const failed: { law: string; message: string }[] = [];
    for (const lawId of selected) {
      const law = laws.items.find((entry) => entry.id === lawId);
      const payload = lawProceedingCreatePayload({
        lawId,
        legislature: String(legislature),
        vorgangsId,
        relationType,
        provisionReference,
        note,
      });
      if (!payload) {
        failed.push({
          law: law?.short_title || law?.title || "Gesetz",
          message: "Die Zuordnung konnte nicht vorbereitet werden.",
        });
        continue;
      }
      try {
        await assignment.mutateAsync({
          name: "law_proceeding_link_create",
          args: payload,
        });
        created += 1;
      } catch (cause) {
        failed.push({
          law: law?.short_title || law?.title || "Gesetz",
          message: lawProceedingAssignmentError(
            cause instanceof Error ? cause.message : "",
          ),
        });
      }
    }

    if (created === 0) {
      setError(
        failed.length > 0
          ? failed
              .map((failure) => `${failure.law}: ${failure.message}`)
              .join(" ")
          : "Die Gesetzesbezüge konnten nicht angelegt werden.",
      );
      return;
    }
    onAssigned({ created, failed });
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
          if (!onReturnFocus) return;
          event.preventDefault();
          onReturnFocus();
        }}
      >
        <DialogHeader className={workspaceStyles.dialogHeader}>
          <DialogTitle className={workspaceStyles.dialogTitle}>
            Gesetz zuordnen
          </DialogTitle>
          <DialogDescription className={workspaceStyles.dialogDescription}>
            Verknüpfe „{proceedingTitle || vorgangsId}“ mit einem oder mehreren
            Gesetzen aus deinem Katalog. Die Zuordnung ist eine fachliche
            Einordnung; die PARLIS-Daten bleiben unverändert.
          </DialogDescription>
        </DialogHeader>

        <form noValidate onSubmit={submit}>
          <div className={styles.assignContext}>
            <span>{proceedingTitle || vorgangsId}</span>
            <span>
              {legislature}. Wahlperiode · {vorgangsId}
            </span>
          </div>

          {existingLinks.length > 0 && (
            <section
              className={styles.existingLinks}
              aria-label="Bereits zugeordnete Gesetzesakten"
            >
              <h3>Bereits zugeordnet</h3>
              <ul>
                {existingLinks.map((link) => (
                  <li key={link.id}>
                    <Link
                      to={lawProceedingTargetLawPath(link)}
                      onClick={(event) => event.stopPropagation()}
                    >
                      {link.legal_act.short_title || link.legal_act.title}
                    </Link>
                    <span>
                      {lawProceedingRelationLabel(link.relation_type)}
                      {link.provision_reference
                        ? ` · ${link.provision_reference}`
                        : ""}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div className={workspaceStyles.formField}>
            <Label htmlFor="law-proceeding-law-search">Gesetz suchen</Label>
            <div className={styles.assignSearch}>
              <Search aria-hidden="true" className={styles.assignSearchIcon} />
              <Input
                className={workspaceStyles.formInput}
                style={{ paddingLeft: 36, paddingRight: 36 }}
                id="law-proceeding-law-search"
                autoFocus
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Titel oder Kurzbezeichnung durchsuchen …"
                maxLength={100}
              />
              {(laws.isFetching || laws.debouncing) && (
                <Loader2
                  aria-hidden="true"
                  className={styles.assignSearchPending}
                />
              )}
            </div>
          </div>

          <div className={styles.assignField}>
            <span className={styles.assignFieldLabel}>
              Gesetz auswählen ({selected.length}/
              {MAX_LAW_PROCEEDING_ASSIGNMENTS})
            </span>
            <div className={styles.assignResults}>
            {laws.isError ? (
              <p className={styles.assignMessage} role="alert">
                Der Gesetzeskatalog konnte nicht geladen werden.{" "}
                <button
                  type="button"
                  className={styles.assignRetry}
                  onClick={() => void laws.refetch()}
                >
                  Erneut laden
                </button>
              </p>
            ) : laws.isPending ? (
              <p className={styles.assignMessage} role="status">
                Gesetze werden geladen …
              </p>
            ) : laws.items.length === 0 ? (
              <p className={styles.assignMessage}>
                {search
                  ? "Kein Gesetz gefunden."
                  : "Der Gesetzeskatalog ist noch leer."}
              </p>
            ) : (
              <ul className={styles.assignList}>
                {laws.items.map((law) => {
                  const checked = selectedSet.has(law.id);
                  const duplicate = isAlreadyAssigned(law.id);
                  const existing = existingByLaw.get(law.id) ?? [];
                  return (
                    <li key={law.id}>
                      <label
                        className={`${styles.assignCandidate} ${checked ? styles.assignCandidateSelected : ""} ${duplicate ? styles.assignCandidateDuplicate : ""}`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={duplicate || assignment.isPending}
                          onChange={() => toggle(law)}
                        />
                        <span className={styles.assignCandidateBody}>
                          <strong>{law.title}</strong>
                          <span>
                            {law.short_title}
                            {existing.length > 0 &&
                              ` · bereits: ${existing
                                .map((link) =>
                                  lawProceedingRelationLabel(link.relation_type),
                                )
                                .join(", ")}`}
                            {duplicate &&
                              " · mit dieser Einordnung bereits zugeordnet"}
                          </span>
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            )}
            {laws.hasNextPage && (
              <div className={styles.assignMore}>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={laws.isFetchingNextPage}
                  onClick={() => void laws.fetchNextPage()}
                >
                  Weitere Gesetze laden
                </Button>
              </div>
            )}
            </div>
          </div>

          <div className={workspaceStyles.formField}>
            <Label htmlFor="law-proceeding-relation">
              Art des Gesetzesbezugs
            </Label>
            <select
              className={`${workspaceStyles.select} ${styles.select}`}
              id="law-proceeding-relation"
              value={relationType}
              onChange={(event) =>
                setRelationType(
                  event.target.value as LawProceedingRelationType | "",
                )
              }
            >
              <option value="">Bitte auswählen</option>
              {LAW_PROCEEDING_RELATIONS.map((relation) => (
                <option key={relation.value} value={relation.value}>
                  {relation.label}
                </option>
              ))}
            </select>
            <p className={styles.assignHint}>
              {relationType
                ? describeLawProceedingRelation(relationType)
                : "Die Einordnung beschreibt den fachlichen Bezug, nicht den amtlichen Verfahrensstatus."}
            </p>
          </div>

          <div className={styles.assignContextFields}>
            <div className={workspaceStyles.formField}>
              <Label htmlFor="law-proceeding-provision">
                Paragraphenreferenz (optional)
              </Label>
              <Input
                className={workspaceStyles.formInput}
                id="law-proceeding-provision"
                value={provisionReference}
                onChange={(event) => setProvisionReference(event.target.value)}
                placeholder="z. B. § 7 oder Art. 1"
                maxLength={200}
              />
            </div>
            <div className={workspaceStyles.formField}>
              <Label htmlFor="law-proceeding-note">
                Fachliche Anmerkung (optional)
              </Label>
              <Textarea
                className={workspaceStyles.formInput}
                id="law-proceeding-note"
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="Interner Hinweis zur Zuordnung"
                maxLength={2000}
                rows={3}
              />
            </div>
          </div>

          {error && (
            <p className={styles.assignError} role="alert">
              {error}
            </p>
          )}

          <div className={styles.assignActions}>
            <Button
              type="button"
              className={workspaceStyles.button}
              variant="outline"
              onClick={onClose}
              disabled={assignment.isPending}
            >
              Abbrechen
            </Button>
            <Button
              type="submit"
              className={`${workspaceStyles.button} ${workspaceStyles.primaryButton}`}
              disabled={
                assignment.isPending ||
                selected.length === 0 ||
                relationType === ""
              }
            >
              {assignment.isPending
                ? "Wird zugeordnet …"
                : selected.length === 0
                  ? "Zuordnen"
                  : `Zuordnen (${selected.length})`}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
