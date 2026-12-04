import { useState } from "react";
import { Link } from "react-router-dom";
import { Loader2, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { useLawFullTextSearch } from "../hooks";
import {
  lawFullTextActLabel,
  lawFullTextHitPath,
  lawFullTextHitTitle,
  LAW_FULLTEXT_MAX_QUERY,
  LAW_FULLTEXT_MIN_QUERY,
  splitLawFullTextSnippet,
} from "../fullTextSearch";
import styles from "./LawFullTextSearch.module.css";

/**
 * Bestandsweite Suche im Wortlaut der heute geltenden veröffentlichten Fassung
 * je Gesetz. Die Treffer verlinken direkt auf Gesetz, Fassung und Norm.
 */
export function LawFullTextSearch() {
  const [query, setQuery] = useState("");
  const search = useLawFullTextSearch(query);
  const cleanQuery = search.query;
  const active = cleanQuery.length >= LAW_FULLTEXT_MIN_QUERY;
  const pending = search.debouncing || (search.enabled && search.isFetching);

  return (
    <section className={styles.search} aria-labelledby="law-fulltext-heading">
      <div className={styles.headingRow}>
        <h3 id="law-fulltext-heading" className={styles.heading}>
          Im Wortlaut suchen
        </h3>
        <p className={styles.hint}>
          Durchsucht die heute geltende veröffentlichte Fassung jedes Gesetzes.
        </p>
      </div>

      <label className={styles.field} htmlFor="law-fulltext-input">
        <span className="sr-only">Gesetzeswortlaut durchsuchen</span>
        <Search aria-hidden="true" className={styles.icon} />
        <Input
          id="law-fulltext-input"
          className={styles.input}
          placeholder="Begriff im Gesetzeswortlaut suchen …"
          maxLength={LAW_FULLTEXT_MAX_QUERY}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        {pending && (
          <Loader2
            aria-label="Volltextsuche läuft"
            className={styles.pending}
          />
        )}
      </label>

      {!active ? (
        <p className={styles.state}>
          Mindestens {LAW_FULLTEXT_MIN_QUERY} Zeichen eingeben. Gesucht wird in
          Bezeichnung, Überschrift und Wortlaut der geltenden Fassung.
        </p>
      ) : search.isError ? (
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
      ) : search.isPending || search.debouncing ? (
        <p className={styles.state} role="status">
          Wortlaut wird durchsucht …
        </p>
      ) : search.data && search.data.items.length > 0 ? (
        <>
          <p className={styles.count} role="status">
            {search.data.totalCount} Treffer
            {search.data.totalCount > search.data.items.length
              ? ` · die ersten ${search.data.items.length} werden angezeigt`
              : ""}
          </p>
          <ul className={styles.results} aria-label="Treffer im Gesetzeswortlaut">
            {search.data.items.map((hit) => (
              <li key={`${hit.versionId}-${hit.provisionId}`}>
                <Link
                  className={styles.result}
                  to={lawFullTextHitPath(hit)}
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
                    {hit.validFrom ? ` · gültig ab ${hit.validFrom}` : ""}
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
        </>
      ) : (
        <p className={styles.state} role="status">
          Keine Treffer im geltenden Wortlaut. Andere Schreibweise oder einen
          kürzeren Begriff versuchen.
        </p>
      )}
    </section>
  );
}
