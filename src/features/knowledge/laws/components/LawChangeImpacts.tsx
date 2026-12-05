import { useNavigate } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLawChangeImpacts } from "../hooks";
import {
  lawChangeImpactNeedsReview,
  lawChangeImpactSummary,
  lawChangeKnowledgeHint,
} from "../changeImpacts";
import { knowledgeQuestionPath } from "../../logic";
import { formatKnowledgeCalendarDate } from "../../components/presentation";
import { lawTextPath } from "../reader";
import type { LawChangeImpactPage } from "../types";
import workspaceStyles from "../../components/KnowledgeWorkspace.module.css";
import styles from "./LawDetail.module.css";

function KnowledgeImpacts({
  page,
  onOpenQuestion,
}: {
  page: LawChangeImpactPage;
  onOpenQuestion: (questionId: string) => void;
}) {
  if (page.knowledge_impacts.length === 0) return null;
  return (
    <section className={styles.impactSection} aria-label="Betroffene Wissenseinträge">
      <h3 className={styles.impactHeading}>
        Möglicherweise betroffene Wissenseinträge
      </h3>
      <p className={styles.impactHint}>
        Prüfe, ob die Antwort noch zum geänderten Wortlaut passt. Der Hinweis
        ändert keinen Inhalt.
      </p>
      <ul className={styles.impactList}>
        {page.knowledge_impacts.map((impact) => (
          <li className={styles.impactItem} key={impact.link_id}>
            <button
              type="button"
              className={styles.impactTitle}
              onClick={() => onOpenQuestion(impact.question_id)}
            >
              {impact.question_title || "Wissenseintrag ohne Titel"}
            </button>
            <span className={styles.impactMeta}>
              {impact.provision_label} · {impact.change} ·{" "}
              {lawChangeKnowledgeHint(impact)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function NoteImpacts({
  page,
  onOpenNorm,
}: {
  page: LawChangeImpactPage;
  onOpenNorm: (canonicalKey: string | null) => void;
}) {
  if (page.faction_note_impacts.length === 0) return null;
  return (
    <section
      className={styles.impactSection}
      aria-label="Betroffene Fraktions-Fachvermerke"
    >
      <h3 className={styles.impactHeading}>
        Möglicherweise betroffene Fraktions-Fachvermerke
      </h3>
      <p className={styles.impactHint}>
        Die Fraktion prüft den Fachvermerk selbst; sichtbar sind nur Vermerke
        der eigenen Fraktion.
      </p>
      <ul className={styles.impactList}>
        {page.faction_note_impacts.map((impact) => (
          <li className={styles.impactItem} key={impact.note_id}>
            <button
              type="button"
              className={styles.impactTitle}
              onClick={() => onOpenNorm(impact.canonical_key)}
            >
              {impact.provision_label} · {impact.change}
            </button>
            <span className={styles.impactMeta}>
              {impact.faction_name ?? "Fraktion"} · Revision {impact.revision}
              {impact.author_name ? ` · ${impact.author_name}` : ""}
              {impact.updated_at
                ? ` · ${formatKnowledgeCalendarDate(impact.updated_at)}`
                : ""}
            </span>
            {impact.body_excerpt && (
              <span className={styles.impactExcerpt}>
                {impact.body_excerpt}
                {impact.body_length > impact.body_excerpt.length ? " …" : ""}
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * Auswertung der Normänderungen im Reiter „Fachwissen“.
 *
 * Verglichen wird die ausgewählte (sonst die jüngste veröffentlichte) Fassung
 * mit der vorherigen. Betroffene Wissenseinträge und Fraktions-Fachvermerke
 * werden ausschließlich über bestätigte Norm- und Fassungs-IDs zugeordnet und
 * als Prüfhinweis angezeigt; es wird nichts automatisch geändert.
 */
export function LawChangeImpacts({
  lawId,
  versionId,
}: {
  lawId: string;
  versionId?: string | null;
}) {
  const navigate = useNavigate();
  const impacts = useLawChangeImpacts(lawId, versionId);
  const page = impacts.data ?? null;

  if (impacts.isError) {
    return (
      <div className={styles.error} role="alert">
        <p>Die Auswirkungen der Fassung konnten nicht geladen werden.</p>
        <Button
          className={workspaceStyles.button}
          variant="outline"
          onClick={() => void impacts.refetch()}
        >
          Erneut versuchen
        </Button>
      </div>
    );
  }

  if (impacts.isPending || !page) {
    return (
      <p className={styles.loading} role="status">
        <Loader2
          aria-hidden="true"
          className="mr-2 inline h-4 w-4 animate-spin"
        />
        Auswirkungen werden geprüft …
      </p>
    );
  }

  return (
    <section className={styles.impacts} aria-label="Normänderungen und Auswirkungen">
      <div className={styles.impactHeader}>
        <h2 className={styles.sectionHeading}>Normänderungen und Auswirkungen</h2>
        <p className={styles.impactSummary} role="status">
          {lawChangeImpactSummary(page)}
        </p>
      </div>
      <p className={styles.impactVersion}>
        {page.comparison_available
          ? `Verglichen: ${page.previous_version_label || "vorherige Fassung"} → ${page.selected_version_label || "gewählte Fassung"}`
          : `Fassung ${page.selected_version_label || "ohne Bezeichnung"}${
              page.selected_valid_from
                ? ` · gültig ab ${formatKnowledgeCalendarDate(page.selected_valid_from)}`
                : ""
            }`}
      </p>
      {!page.comparison_available ? (
        <p className={styles.impactHint}>
          Für diese Fassung gibt es keine vorherige veröffentlichte Fassung.
          Ohne Vergleich lassen sich keine betroffenen Einträge bestimmen.
        </p>
      ) : !lawChangeImpactNeedsReview(page) ? (
        <p className={styles.impactHint}>
          Kein Wissensbezug und kein Fraktions-Fachvermerk hängt an den
          geänderten Normen.
        </p>
      ) : (
        <>
          <KnowledgeImpacts
            page={page}
            onOpenQuestion={(questionId) => navigate(knowledgeQuestionPath(questionId))}
          />
          <NoteImpacts
            page={page}
            onOpenNorm={(canonicalKey) =>
              navigate(
                lawTextPath(lawId, {
                  versionId: page.selected_version_id,
                  normKey: canonicalKey,
                }),
              )
            }
          />
        </>
      )}
    </section>
  );
}
