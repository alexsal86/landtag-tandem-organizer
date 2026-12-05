import { Link } from "react-router-dom";
import { MessageCircleQuestion } from "lucide-react";
import type { LawFullTextHit } from "../fullTextSearch";
import {
  legalVersionPeriodLabel,
  legalVersionStatusLabel,
} from "../reader";
import {
  lawFullTextActLabel,
  lawFullTextHitPath,
  lawFullTextHitTitle,
  LAW_FULLTEXT_MIN_QUERY,
  splitLawFullTextSnippet,
} from "../fullTextSearch";
import styles from "./LawFullTextSearch.module.css";

/** Schmale Sicht auf den Suchzustand; der Hook bleibt in der Wissensansicht. */
export interface LawFullTextSearchView {
  query: string;
  debouncing: boolean;
  enabled: boolean;
  /** RPC hat ohne exakte Treffer fehlertolerant gesucht. */
  fuzzy?: boolean;
  isPending: boolean;
  isFetching: boolean;
  isError: boolean;
  items: LawFullTextHit[];
  totalCount: number;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  fetchNextPage: () => unknown;
  refetch: () => unknown;
}

export interface LawFullTextSearchProps {
  search: LawFullTextSearchView;
  canAsk?: boolean;
  onAskQuestion?: (query: string) => void;
}

/**
 * Treffer der bestandsweiten Wortlautsuche. Die Suchzeile selbst lebt in der
 * Wissensansicht über den Reitern; diese Komponente zeigt nur noch Ergebnis,
 * Ladezustand und die Frage-Aktion unter dem Gesetze-Reiter.
 */
export function LawFullTextSearch({
  search,
  canAsk = false,
  onAskQuestion,
}: LawFullTextSearchProps) {
  const active = search.query.length >= LAW_FULLTEXT_MIN_QUERY;
  const pending =
    (search.debouncing &&
      search.query.length >= LAW_FULLTEXT_MIN_QUERY) ||
    (search.enabled &&
      (search.isPending || search.isFetching) &&
      search.items.length === 0);
  const errorNotice = search.isError ? (
    <div className={styles.error} role="alert">
      <p>Die Volltextsuche konnte nicht ausgeführt werden.</p>
      <button
        type="button"
        className={styles.retry}
        onClick={() => void search.refetch()}
      >
        Erneut versuchen
      </button>
    </div>
  ) : null;

  // Solange debounced noch den alten Begriff hält, keine alten Treffer unter
  // dem neuen Suchbegriff anzeigen.
  if (!active && !pending) return null;

  const showAskAction =
    active &&
    !pending &&
    canAsk &&
    Boolean(onAskQuestion) &&
    Boolean(search.query.trim());

  return (
    <section
      className={styles.resultsPanel}
      aria-label="Treffer im Gesetzeswortlaut"
    >
      {pending ? (
        <p className={styles.state} role="status">
          Wortlaut wird durchsucht …
        </p>
      ) : search.items.length > 0 ? (
        <>
          {errorNotice}
          {search.fuzzy && (
            <p className={styles.state} role="status">
              Keine exakten Treffer. Es werden ähnliche Schreibweisen angezeigt.
            </p>
          )}
          <p className={styles.count} role="status">
            {search.totalCount} Treffer
            {search.totalCount > search.items.length
              ? ` · ${search.items.length} von ${search.totalCount} geladen`
              : ""}
          </p>
          <ul className={styles.results}>
            {search.items.map((hit) => (
              <li key={`${hit.versionId}-${hit.provisionId}`}>
                <Link
                  className={styles.result}
                  to={lawFullTextHitPath(hit, search.query)}
                  aria-label={`${lawFullTextHitTitle(hit)} in ${hit.actTitle} öffnen`}
                >
                  <span className={styles.resultAct}>
                    {lawFullTextActLabel(hit)}
                  </span>
                  <span className={styles.resultTitle}>
                    {lawFullTextHitTitle(hit)}
                  </span>
                  <span className={styles.resultMeta}>
                    {hit.versionLabel}
                    {hit.versionStatus
                      ? ` · ${legalVersionStatusLabel(hit.versionStatus)}`
                      : ""}
                    {hit.validFrom
                      ? ` · ${legalVersionPeriodLabel({
                          valid_from: hit.validFrom,
                          valid_to: hit.validTo,
                        })}`
                      : ""}
                  </span>
                  <span className={styles.snippet}>
                    {splitLawFullTextSnippet(hit.snippet).map((part, index) =>
                      part.highlighted ? (
                        <mark key={index} className={styles.highlight}>
                          {part.text}
                        </mark>
                      ) : (
                        <span key={index}>{part.text}</span>
                      ),
                    )}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {search.hasNextPage && (
            <button
              type="button"
              className={styles.more}
              onClick={() => void search.fetchNextPage()}
              disabled={search.isFetchingNextPage}
              aria-busy={search.isFetchingNextPage}
            >
              {search.isFetchingNextPage
                ? "Weitere Treffer werden geladen …"
                : `Weitere Treffer laden (${Math.max(search.totalCount - search.items.length, 0)})`}
            </button>
          )}
        </>
      ) : search.isError ? (
        errorNotice
      ) : (
        <p className={styles.state} role="status">
          Keine Treffer im geltenden Wortlaut. Andere Schreibweise oder einen
          kürzeren Begriff versuchen.
        </p>
      )}

      {showAskAction && onAskQuestion && (
        <button
          type="button"
          className={styles.ask}
          onClick={() => onAskQuestion(search.query)}
        >
          <MessageCircleQuestion aria-hidden="true" className={styles.askIcon} />
          „{search.query}“ als Frage stellen
        </button>
      )}
    </section>
  );
}
