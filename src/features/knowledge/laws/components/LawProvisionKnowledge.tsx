import { Link } from "react-router-dom";
import { BookOpen, FileText, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLawProvisionKnowledge } from "../hooks";
import {
  groupLawProvisionKnowledge,
  lawProvisionKnowledgeRelationDescription,
  lawProvisionKnowledgeRelationLabel,
} from "../provisionPicker";
import type {
  LawProvisionKnowledgeItem,
  LawProvisionKnowledgeRelation,
} from "../types";
import { knowledgeQuestionPath } from "../../logic";
import { formatKnowledgeCalendarDate } from "../../components/presentation";
import workspaceStyles from "../../components/KnowledgeWorkspace.module.css";
import styles from "./LawDetail.module.css";

const RELATION_ORDER: LawProvisionKnowledgeRelation[] = [
  "selected_version",
  "other_version",
  "no_version",
];

function linkLabel(item: LawProvisionKnowledgeItem): string {
  const link = item.links[0];
  if (!link) return "";
  if (link.version_label) return link.version_label;
  if (link.provision_label) return link.provision_label;
  return link.provision_reference ?? "";
}

function KnowledgeItem({
  item,
  relation,
}: {
  item: LawProvisionKnowledgeItem;
  relation: LawProvisionKnowledgeRelation;
}) {
  const label = linkLabel(item);
  return (
    <li className={styles.provisionKnowledgeItem}>
      <div className={styles.provisionKnowledgeTitleRow}>
        <Link
          className={styles.provisionKnowledgeTitle}
          to={knowledgeQuestionPath(item.id)}
        >
          {item.title}
        </Link>
        {!item.answered_at && (
          <span className={`${workspaceStyles.badge} ${styles.provisionKnowledgeBadge}`}>
            Offene Frage
          </span>
        )}
        {(item.effective_review_status ?? item.review_status) ===
          "needs_review" && (
          <span className={`${workspaceStyles.badge} ${styles.provisionKnowledgeBadge}`}>
            Prüfung erforderlich
          </span>
        )}
      </div>
      {(item.answer_short || item.answer_excerpt) && (
        <p className={styles.provisionKnowledgeExcerpt}>
          {item.answer_short || item.answer_excerpt}
        </p>
      )}
      <p className={styles.provisionKnowledgeMeta}>
        {relation === "selected_version"
          ? "Bezug auf die ausgewählte Fassung"
          : relation === "other_version"
            ? "Bezug auf eine andere Fassung"
            : "Bezug ohne konkrete Fassung"}
        {label ? ` · ${label}` : ""}
        {item.links[0]?.legal_as_of
          ? ` · Rechtsstand ${formatKnowledgeCalendarDate(item.links[0].legal_as_of)}`
          : ""}
      </p>
    </li>
  );
}

/**
 * Zeigt ausschließlich Wissen, das die Wissens-RLS für die aktuelle Person
 * sichtbar macht. Die Gruppierung kommt aus der bestätigten Normidentität und
 * der ausdrücklich gespeicherten Fassungs-ID, nicht aus einer Textähnlichkeit.
 */
export function LawProvisionKnowledge({
  lawId,
  provisionId,
  versionId,
  sectionId = "law-provision-knowledge",
}: {
  lawId: string;
  provisionId: string | null | undefined;
  versionId: string | null | undefined;
  sectionId?: string;
}) {
  const knowledge = useLawProvisionKnowledge(lawId, provisionId, versionId);
  const groups = groupLawProvisionKnowledge(knowledge.data?.items ?? []);
  const counts: Record<LawProvisionKnowledgeRelation, number> = {
    selected_version: knowledge.data?.selected_count ?? 0,
    other_version: knowledge.data?.other_count ?? 0,
    no_version: knowledge.data?.no_version_count ?? 0,
  };
  const total = counts.selected_version + counts.other_version + counts.no_version;

  if (!provisionId) return null;

  return (
    <section
      id={sectionId}
      tabIndex={-1}
      className={styles.provisionKnowledge}
      aria-label="Fachwissen zur ausgewählten Norm"
    >
      <div className={styles.provisionKnowledgeHeader}>
        <div>
          <p className={styles.eyebrow}>Verknüpftes Fachwissen</p>
          <h3>Wissen zu dieser Norm</h3>
          <p>
            Sichtbare Beiträge werden nach ihrem ausdrücklichen Fassungsbezug
            getrennt. Freitextbezüge ohne bestätigte Normidentität werden hier
            nicht automatisch zugeordnet.
          </p>
        </div>
        <BookOpen aria-hidden="true" className={styles.provisionKnowledgeIcon} />
      </div>

      {knowledge.isPending ? (
        <p className={styles.loading} role="status">
          <Loader2 aria-hidden="true" className="mr-2 inline h-4 w-4 animate-spin" />
          Fachwissen wird geladen …
        </p>
      ) : knowledge.isError ? (
        <div className={styles.readerError} role="alert">
          <FileText aria-hidden="true" className="h-5 w-5" />
          <div>
            <h3>Fachwissen konnte nicht geladen werden</h3>
            <p>
              Die Norm und die Fassung bleiben sichtbar; die Wissensbezüge
              konnten für diese Ansicht nicht abgerufen werden.
            </p>
            <Button
              className={workspaceStyles.button}
              variant="outline"
              type="button"
              onClick={() => void knowledge.refetch()}
            >
              Erneut versuchen
            </Button>
          </div>
        </div>
      ) : (
        <>
          <div
            className={styles.provisionKnowledgeCounts}
            role="list"
            aria-label="Wissensbeiträge nach Fassungsbezug"
          >
            {RELATION_ORDER.map((relation) => (
              <div
                key={relation}
                role="listitem"
                className={styles.provisionKnowledgeCount}
              >
                <strong>{counts[relation]}</strong>
                <span>{lawProvisionKnowledgeRelationLabel(relation)}</span>
              </div>
            ))}
          </div>

          {total === 0 ? (
            <p className={styles.provisionKnowledgeEmpty}>
              Noch kein sichtbares Fachwissen mit bestätigter Normidentität zu
              dieser Norm.
            </p>
          ) : (
            groups.map((group) => (
              <div
                key={group.relation}
                className={styles.provisionKnowledgeGroup}
              >
                <div className={styles.provisionKnowledgeGroupHeading}>
                  <h4>
                    {lawProvisionKnowledgeRelationLabel(group.relation)} (
                    {group.items.length})
                  </h4>
                  <p>
                    {lawProvisionKnowledgeRelationDescription(group.relation)}
                  </p>
                </div>
                <ul className={styles.provisionKnowledgeList}>
                  {group.items.map((item) => (
                    <KnowledgeItem
                      key={item.id}
                      item={item}
                      relation={group.relation}
                    />
                  ))}
                </ul>
              </div>
            ))
          )}
        </>
      )}
    </section>
  );
}
