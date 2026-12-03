import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLegalAct } from "../hooks";
import { CentralLawDetail } from "./CentralLawDetail";
import workspaceStyles from "../../components/KnowledgeWorkspace.module.css";
import styles from "./LawDetail.module.css";

/**
 * Jede Gesetzesakte ist eine Akte des zentralen Rechtsbestands. Es gibt keine
 * lokale Kopie und keinen eigenen Gesetzestext mehr; Wissen, Vorgänge und
 * Chronik hängen direkt am veröffentlichten Rechtsakt.
 */
export function LawDetail({ lawId }: { lawId: string }) {
  const act = useLegalAct(lawId);

  if (act.isPending) {
    return (
      <section className={styles.detail} aria-label="Gesetzesdetail">
        <p className={styles.loading} role="status">
          Gesetz wird geladen …
        </p>
      </section>
    );
  }

  if (act.isError) {
    return (
      <section className={styles.detail} aria-label="Gesetzesdetail">
        <Link className={styles.back} to="/wissen?ansicht=gesetze">
          <ArrowLeft aria-hidden="true" className="h-4 w-4" />
          Zurück zum Gesetzeskatalog
        </Link>
        <div className={styles.error} role="alert">
          <p>Das Gesetz konnte nicht geladen werden.</p>
          <Button
            className={workspaceStyles.button}
            variant="outline"
            onClick={() => void act.refetch()}
          >
            Erneut versuchen
          </Button>
        </div>
      </section>
    );
  }

  if (!act.data) {
    return (
      <section className={styles.detail} aria-label="Gesetzesdetail">
        <Link className={styles.back} to="/wissen?ansicht=gesetze">
          <ArrowLeft aria-hidden="true" className="h-4 w-4" />
          Zurück zum Gesetzeskatalog
        </Link>
        <div className={styles.emptyState}>
          <h2>Gesetz nicht verfügbar</h2>
          <p>
            Der Eintrag existiert nicht, ist nicht veröffentlicht oder du hast
            keinen Zugriff darauf.
          </p>
          <Link className={styles.textLink} to="/wissen?ansicht=gesetze">
            Zum Gesetzeskatalog
          </Link>
        </div>
      </section>
    );
  }

  return <CentralLawDetail lawId={lawId} act={act.data} />;
}
