import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Pencil, Plus, Scale, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  useKnowledgeLawLinks,
  useKnowledgeLawMutations,
} from "../laws/hooks";
import {
  knowledgeLawLinkLabel,
  lawDetailPath,
  MAX_QUESTION_LAW_LINKS,
} from "../laws/logic";
import type { KnowledgeLawLinkWithLaw } from "../laws/types";
import type { KnowledgeCard } from "../types";
import { KnowledgeLawLinkDialog } from "./KnowledgeLawLinkDialog";
import { formatKnowledgeAsOfDate } from "./presentation";
import styles from "./KnowledgeWorkspace.module.css";

type LawLinkDialogState =
  | { mode: "create" }
  | { mode: "edit"; link: KnowledgeLawLinkWithLaw };

export function KnowledgeLawLinksPanel({
  question,
  canWrite,
}: {
  question: KnowledgeCard;
  canWrite: boolean;
}) {
  const links = useKnowledgeLawLinks(question.id);
  const write = useKnowledgeLawMutations();
  const [dialog, setDialog] = useState<LawLinkDialogState | null>(null);
  const [error, setError] = useState("");
  const addButton = useRef<HTMLButtonElement>(null);
  const actionButton = useRef<HTMLButtonElement | null>(null);
  const items = links.data ?? [];
  // Zuordnungen gehören zu jeder aktiven Frage – auch zu einer offenen Frage
  // ohne Antwort. Archivierte und zusammengeführte Fragen bleiben gesperrt.
  const editable = Boolean(
    canWrite && !question.archived_at && !question.merged_into,
  );
  // Anlegen und Bearbeiten bleiben aktiven Fragen vorbehalten; das Entfernen
  // bleibt auch an archivierten Fragen möglich, damit veraltete Bezüge nicht
  // dauerhaft bestehen. Zusammengeführte Fragen und übernommene Zuordnungen
  // bleiben gesperrt.
  const canRemove = Boolean(canWrite && !question.merged_into);

  const openDialog = (
    next: LawLinkDialogState,
    trigger: HTMLButtonElement | null,
  ) => {
    actionButton.current = trigger;
    setDialog(next);
  };

  const returnFocus = () => {
    const trigger = actionButton.current;
    actionButton.current = null;
    trigger?.focus();
  };

  const remove = async (link: KnowledgeLawLinkWithLaw) => {
    setError("");
    try {
      await write.mutateAsync({
        name: "knowledge_law_link_remove",
        args: {
          p_link: link.id,
          p_expected_revision: question.revision,
        },
      });
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Der Gesetzesbezug konnte nicht entfernt werden.",
      );
    }
  };

  return (
    <section
      aria-label="Gesetzesbezüge"
      className={`${styles.slideCard} space-y-3`}
    >
      <div className={styles.answerHeading}>
        <h3 className="font-medium">Gesetzesbezüge</h3>
        {editable && items.length < MAX_QUESTION_LAW_LINKS && (
          <Button
            ref={addButton}
            className={`${styles.button} ${styles.compactAction}`}
            variant="outline"
            size="sm"
            aria-haspopup="dialog"
            disabled={write.isPending}
            onClick={() =>
              openDialog({ mode: "create" }, addButton.current)
            }
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Gesetzesbezug hinzufügen
          </Button>
        )}
      </div>

      {links.isPending ? (
        <p className="text-sm text-muted-foreground">
          Gesetzesbezüge werden geladen …
        </p>
      ) : links.isError ? (
        <div role="alert" className="text-sm">
          <p>Gesetzesbezüge konnten nicht geladen werden.</p>
          <Button
            className="mt-2"
            variant="outline"
            size="sm"
            onClick={() => void links.refetch()}
          >
            Erneut versuchen
          </Button>
        </div>
      ) : items.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Noch keine Gesetzesbezüge.
        </p>
      ) : (
        <ul className={styles.lawLinks} aria-label="Bestehende Gesetzesbezüge">
          {items.map((link) => {
            const legalAct = link.legal_act;
            const target = legalAct;
            const provisionLabel = knowledgeLawLinkLabel({
              provisionReference: link.provision_reference,
              legalProvisionId: link.legal_provision_id,
              legalProvisionVersionId: link.legal_provision_version_id,
              provisionLabel:
                link.legal_provision_version?.label ??
                link.legal_provision?.canonical_key,
            });
            const versionLabel =
              link.legal_provision_version?.legal_act_versions?.version_label;
            return (
              <li key={link.id} className={styles.lawLink}>
                <Scale
                  className={styles.lawLinkIcon}
                  aria-hidden="true"
                />
                <div className={styles.lawLinkMain}>
                  <div className={styles.lawLinkTitle}>
                    {target ? (
                      <Link
                        className={styles.lawLinkLaw}
                        to={lawDetailPath(target.id)}
                      >
                        {target.title}
                      </Link>
                    ) : (
                      <span>Gesetz nicht verfügbar</span>
                    )}
                    {target?.short_title && (
                      <span className={`${styles.badge} ${styles.lawLinkBadge}`}>
                        {target.short_title}
                      </span>
                    )}
                    {legalAct && (
                      <span className={`${styles.badge} ${styles.lawLinkBadge}`}>
                        Zentral
                      </span>
                    )}
                    {link.superseded_at && (
                      <span className={`${styles.badge} ${styles.lawLinkBadge}`}>
                        In Zielfrage übernommen
                      </span>
                    )}
                  </div>
                  <p className={styles.lawLinkMeta}>
                    {provisionLabel}
                    {versionLabel
                      ? ` · ${versionLabel}`
                      : link.legal_provision_id
                        ? " · dauerhafte Normidentität"
                        : ""}
                    {link.legal_provision_version_id
                      ? " · konkrete Normfassung"
                      : ""}
                    {link.legal_as_of
                      ? ` · Rechtsstand ${formatKnowledgeAsOfDate(link.legal_as_of)}`
                      : ""}
                  </p>
                  {target && (
                    <Link
                      className={styles.lawLinkFile}
                      to={lawDetailPath(target.id)}
                    >
                      Zentrales Gesetz öffnen
                    </Link>
                  )}
                </div>
                {canRemove && !link.superseded_at && target && (
                  <div className={styles.lawLinkActions}>
                    {editable ? (
                      <Button
                        className={`${styles.button} ${styles.compactAction}`}
                        variant="ghost"
                        size="sm"
                        disabled={write.isPending}
                        aria-label={`Gesetzesbezug ${
                          target.title
                        } bearbeiten`}
                        aria-haspopup="dialog"
                        title="Gesetzesbezug bearbeiten"
                        onClick={(event) =>
                          openDialog(
                            { mode: "edit", link },
                            event.currentTarget,
                          )
                        }
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                    ) : null}
                    <Button
                      className={`${styles.button} ${styles.compactAction}`}
                      variant="ghost"
                      size="sm"
                      disabled={write.isPending}
                      aria-label={`Gesetzesbezug ${
                        target.title
                      } entfernen`}
                      title="Gesetzesbezug entfernen"
                      onClick={() => void remove(link)}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {editable && items.length >= MAX_QUESTION_LAW_LINKS && (
        <p className="text-xs text-muted-foreground">
          Maximal {MAX_QUESTION_LAW_LINKS} Gesetzesbezüge je Wissenseintrag.
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      {dialog && (
        <KnowledgeLawLinkDialog
          key={`${dialog.mode}:${
            dialog.mode === "edit" ? dialog.link.id : "new"
          }`}
          question={question}
          link={dialog.mode === "edit" ? dialog.link : undefined}
          onClose={() => setDialog(null)}
          onSaved={() => setDialog(null)}
          onReturnFocus={returnFocus}
        />
      )}
    </section>
  );
}
