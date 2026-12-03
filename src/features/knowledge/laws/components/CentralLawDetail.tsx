import { Link, useSearchParams } from "react-router-dom";
import { ArrowLeft, ExternalLink, Info } from "lucide-react";
import type { LegalActSummary } from "../types";
import { lawJurisdictionLabel } from "../logic";
import { LawTextReader } from "./LawTextReader";
import workspaceStyles from "../../components/KnowledgeWorkspace.module.css";
import styles from "./LawDetail.module.css";

/**
 * Zentrale Vorschriften werden ohne lokale laws-Kopie gelesen. Der Reader
 * arbeitet ausschließlich mit veröffentlichten Fassungen; Wissen, Vorgänge und
 * Chronik bleiben der lokalen Gesetzesakte vorbehalten.
 */
export function CentralLawDetail({
  lawId,
  act,
}: {
  lawId: string;
  act: LegalActSummary;
}) {
  const [params, setParams] = useSearchParams();
  const abbreviation = act.official_abbreviation || act.short_title;

  return (
    <section className={styles.detail} aria-label="Zentrales Gesetz">
      <Link
        className={styles.back}
        to="/wissen?ansicht=gesetze&gesetzansicht=central"
      >
        <ArrowLeft aria-hidden="true" className="h-4 w-4" />
        Zurück zu den zentralen Gesetzen
      </Link>

      <header className={`${styles.header} ${styles.centralHeader}`}>
        <div className={styles.titleBlock}>
          <div className={styles.titleLine}>
            <h1 id="law-detail-heading" className={styles.title}>
              {act.title}
            </h1>
            <span className={workspaceStyles.badge}>{abbreviation}</span>
            <span
              className={`${workspaceStyles.badge} ${styles.centralOnlyBadge}`}
            >
              Zentral
            </span>
          </div>
          <p className={styles.jurisdiction}>
            Geltungsbereich: {lawJurisdictionLabel(act.jurisdiction)}
          </p>
          {act.official_reference && (
            <p className={styles.jurisdiction}>
              Amtliche Fundstelle: {act.official_reference}
            </p>
          )}
          {act.source_url ? (
            <a
              className={styles.officialLink}
              href={act.source_url}
              target="_blank"
              rel="noreferrer noopener"
            >
              Zentralen Gesetzestext öffnen
              <ExternalLink aria-hidden="true" className="h-4 w-4" />
            </a>
          ) : (
            <p className={styles.noOfficialLink}>
              Kein amtlicher Gesetzestext hinterlegt.
            </p>
          )}
        </div>
        <aside
          className={styles.centralOnlyAside}
          aria-label="Hinweis zum zentralen Rechtsbestand"
        >
          <Info aria-hidden="true" className="h-4 w-4" />
          <p className={styles.centralOnlyNotice}>
            Diese Vorschrift stammt aus dem zentralen Rechtsbestand: automatisch
            für alle Büros sichtbar und schreibgeschützt. Wissensverknüpfungen
            laufen über eine lokale Gesetzesakte.
          </p>
        </aside>
      </header>

      <LawTextReader
        lawId={lawId}
        lawTitle={act.title}
        lawShortTitle={abbreviation}
        legalActId={lawId}
        legalAct={act}
        officialUrl={act.source_url}
        params={params}
        onParamsChange={setParams}
        knowledgeEnabled={false}
      />
    </section>
  );
}
