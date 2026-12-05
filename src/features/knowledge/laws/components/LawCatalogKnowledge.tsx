import { useNavigate } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLawKnowledge } from "../hooks";
import { KnowledgeQuestionRow } from "../../components/KnowledgeQuestionRow";
import { LawListLimitHint } from "./LawListLimitHint";
import { knowledgeQuestionPath } from "../../logic";
import workspaceStyles from "../../components/KnowledgeWorkspace.module.css";
import styles from "./LawCatalog.module.css";

/**
 * Aufklappbare Fragen und Antworten eines Katalogeintrags. Die RPC liefert die
 * sichtbaren Wissenseinträge bereits nach der neuesten Frage bzw. Antwort
 * absteigend; hier wird diese Reihenfolge nur dargestellt.
 */
export function LawCatalogKnowledge({
  lawId,
  title,
}: {
  lawId: string;
  title: string;
}) {
  const navigate = useNavigate();
  const knowledge = useLawKnowledge(lawId, { pageSize: 10 });

  return (
    <div
      className={styles.panel}
      id={`law-knowledge-${lawId}`}
      role="region"
      aria-label={`Fragen und Antworten zu ${title}`}
    >
      {knowledge.isError ? (
        <div className={styles.panelState} role="alert">
          <p>Fragen und Antworten konnten nicht geladen werden.</p>
          <Button
            className={workspaceStyles.button}
            variant="outline"
            onClick={() => void knowledge.refetch()}
          >
            Erneut versuchen
          </Button>
        </div>
      ) : knowledge.isPending ? (
        <p className={styles.panelState} role="status">
          <Loader2
            aria-hidden="true"
            className="mr-2 inline h-4 w-4 animate-spin"
          />
          Fragen und Antworten werden geladen …
        </p>
      ) : knowledge.items.length > 0 ? (
        <>
          <p className={styles.panelHint}>
            Neueste Frage bzw. Antwort zuerst.
          </p>
          <LawListLimitHint
            limitKey="knowledge.page"
            cap={knowledge.pageSizeMax}
          />
          <div className={styles.knowledgeList}>
            {knowledge.items.map((item) => (
              <div className={styles.knowledgeItem} key={item.id}>
                <KnowledgeQuestionRow
                  question={item}
                  showAvatar
                  onOpen={() => navigate(knowledgeQuestionPath(item.id))}
                />
              </div>
            ))}
          </div>
          {knowledge.hasNextPage && (
            <div className={styles.panelMore}>
              <Button
                className={workspaceStyles.button}
                variant="outline"
                disabled={knowledge.isFetching}
                onClick={() => void knowledge.fetchNextPage()}
              >
                Mehr laden (
                {Math.max(0, knowledge.totalCount - knowledge.items.length)}{" "}
                weitere)
              </Button>
            </div>
          )}
        </>
      ) : (
        <p className={styles.panelState}>
          Noch keine Fragen und Antworten zu diesem Gesetz.
        </p>
      )}
    </div>
  );
}
