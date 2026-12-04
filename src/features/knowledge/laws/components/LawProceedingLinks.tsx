import { Link } from "react-router-dom";
import { Landmark, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  lawProceedingActionLink,
  lawProceedingRelationLabel,
  lawProceedingTargetLawPath,
} from "../proceedings";
import type {
  LawProceedingActionLink,
  LawProceedingTargetLink,
} from "../proceedings";
import styles from "./LawProceedingLinks.module.css";

export function LawProceedingLinks({
  proceedingTitle,
  proceedingDrucksache,
  links,
  isPending,
  isError,
  canWrite,
  onAssign,
  onEdit,
  onRemove,
  onRetry,
}: {
  proceedingTitle: string;
  proceedingDrucksache: string;
  links: readonly LawProceedingTargetLink[];
  isPending: boolean;
  isError: boolean;
  canWrite: boolean;
  onAssign: () => void;
  onEdit: (
    link: LawProceedingActionLink,
    trigger: HTMLButtonElement,
  ) => void;
  onRemove: (
    link: LawProceedingActionLink,
    trigger: HTMLButtonElement,
  ) => void;
  onRetry: () => void;
}) {
  return (
    <section
      className={styles.links}
      aria-label={`Gesetzesbezüge zu ${proceedingTitle}`}
    >
      <div className={styles.header}>
        <h4 className={styles.heading}>Gesetzesbezüge</h4>
        {canWrite && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className={styles.assign}
            aria-label={`Gesetz zuordnen: ${proceedingTitle}`}
            onClick={onAssign}
          >
            <Plus aria-hidden="true" className="h-3.5 w-3.5" />
            Gesetz zuordnen
          </Button>
        )}
      </div>

      {isError ? (
        <p className={styles.state} role="alert">
          Gesetzesbezüge konnten nicht geladen werden.{" "}
          <button type="button" className={styles.retry} onClick={onRetry}>
            Erneut laden
          </button>
        </p>
      ) : isPending && links.length === 0 ? (
        <p className={styles.state} role="status">
          Gesetzesbezüge werden geladen …
        </p>
      ) : links.length === 0 ? (
        <p className={styles.state}>Noch kein Gesetzesbezug.</p>
      ) : (
        <ul className={styles.list}>
          {links.map((link) => {
            const label = link.legal_act.short_title || link.legal_act.title;
            const relation = lawProceedingRelationLabel(link.relation_type);
            const actionLink = lawProceedingActionLink(link, {
              titel: proceedingTitle,
              drucksache: proceedingDrucksache,
            });
            const actionContext = proceedingDrucksache || link.vorgangs_id;
            return (
              <li className={styles.row} key={link.id}>
                <Link
                  className={styles.item}
                  to={lawProceedingTargetLawPath(link)}
                  title={`${label} in der Gesetzesakte öffnen`}
                >
                  <Landmark
                    aria-hidden="true"
                    className={styles.icon}
                    size={13}
                  />
                  <span className={styles.law}>{label}</span>
                  <span className={styles.relation}>{relation}</span>
                  {link.legal_act.archived_at && (
                    <span className={styles.archived}>archiviert</span>
                  )}
                </Link>
                {canWrite && (
                  <div className={styles.actions}>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className={styles.action}
                      aria-label={`Gesetzesbezug ${label} (${relation}, ${actionContext}) bearbeiten`}
                      onClick={(event) => onEdit(actionLink, event.currentTarget)}
                    >
                      <Pencil aria-hidden="true" className="h-3.5 w-3.5" />
                      Bearbeiten
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className={styles.action}
                      aria-label={`Gesetzesbezug ${label} (${relation}, ${actionContext}) entfernen`}
                      onClick={(event) => onRemove(actionLink, event.currentTarget)}
                    >
                      <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
                      Entfernen
                    </Button>
                  </div>
                )}
                {(link.provision_reference || link.note) && (
                  <p className={styles.meta}>
                    {link.provision_reference && (
                      <span className={styles.provision}>
                        {link.provision_reference}
                      </span>
                    )}
                    {link.provision_reference && link.note && " · "}
                    {link.note && (
                      <span className={styles.note} title={link.note}>
                        {link.note}
                      </span>
                    )}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
