import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ChevronDown, Pin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLawPin, useLaws } from "../hooks";
import { lawDetailPath, lawJurisdictionLabel } from "../logic";
import { LawCatalogKnowledge } from "./LawCatalogKnowledge";
import { LawFullTextSearch } from "./LawFullTextSearch";
import { LawListLimitHint } from "./LawListLimitHint";
import type { LawFullTextSearchView } from "./LawFullTextSearch";
import workspaceStyles from "../../components/KnowledgeWorkspace.module.css";
import styles from "./LawCatalog.module.css";

const FILTER_PARAM = "gesetzansicht";

type CatalogFilter = "all" | "pinned" | "watched";

function catalogFilterOf(value: string | null): CatalogFilter {
  return value === "pinned" || value === "watched" ? value : "all";
}

const EMPTY_SEARCH_STATE = {
  title: "Kein Gesetz mit passendem Titel",
  hint: "Die Wortlautsuche oben kann trotzdem Normtreffer enthalten.",
};

const EMPTY_STATES: Record<CatalogFilter, { title: string; hint: string }> = {
  all: {
    title: "Noch keine Gesetze verfügbar",
    hint: "Sobald der Super-Admin eine zentrale Vorschrift veröffentlicht, erscheint sie hier automatisch. Eigene Gesetzestexte werden nicht mehr angelegt.",
  },
  pinned: {
    title: "Noch nichts angepinnt",
    hint: "Pinne ein Gesetz über das Stecknadel-Symbol an, damit es oben erscheint.",
  },
  watched: {
    title: "Noch keine Akte beobachtet",
    hint: "Beobachten Sie eine Akte in ihrer Detailansicht über „Beobachten“, damit sie hier markiert erscheint und bei neuen Fassungen meldet.",
  },
};

function entryLabel(count: number) {
  return count === 1 ? "Wissenseintrag" : "Wissenseinträge";
}

function openLabel(count: number) {
  return count === 1 ? "offene Frage" : "offene Fragen";
}

export interface LawCatalogProps {
  /** Entprellter Begriff der gemeinsamen Suchzeile; filtert auch die Titelliste. */
  searchQuery?: string;
  fullTextSearch?: LawFullTextSearchView;
  canAskQuestion?: boolean;
  onAskQuestion?: (query: string) => void;
}

/**
 * Der Gesetzeskatalog zeigt ausschließlich den zentral vom Super-Admin
 * bereitgestellten Rechtsbestand. Büros legen keine eigenen Gesetzestexte an;
 * sie pinnen Einträge und verknüpfen ihr Wissen damit. Die Suchzeile der
 * bestandsweiten Wortlautsuche lebt in der Wissensansicht über den Reitern.
 */
export function LawCatalog({
  searchQuery = "",
  fullTextSearch,
  canAskQuestion = false,
  onAskQuestion,
}: LawCatalogProps = {}) {
  const [params, setParams] = useSearchParams();
  const [expanded, setExpanded] = useState<string[]>([]);
  const toggleExpanded = (lawId: string) => {
    setExpanded((previous) =>
      previous.includes(lawId)
        ? previous.filter((id) => id !== lawId)
        : [...previous, lawId],
    );
  };
  const catalogFilter = catalogFilterOf(params.get(FILTER_PARAM));
  const titleSearchActive = Boolean(searchQuery.trim());
  const list = useLaws({
    search: searchQuery,
    pinned: catalogFilter === "pinned",
    watched: catalogFilter === "watched",
    pageSize: 20,
  });
  const pin = useLawPin();

  const setCatalogFilter = (next: CatalogFilter) => {
    setParams((previous) => {
      const value = new URLSearchParams(previous);
      if (next === "all") value.delete(FILTER_PARAM);
      else value.set(FILTER_PARAM, next);
      return value;
    });
  };
  const emptyState = titleSearchActive
    ? EMPTY_SEARCH_STATE
    : EMPTY_STATES[catalogFilter];

  return (
    <section className={styles.catalog} aria-labelledby="law-catalog-heading">
      <div className={styles.header}>
        <div>
          <h2 id="law-catalog-heading" className={styles.heading}>
            Gesetzeskatalog
          </h2>
          <p className={styles.description}>
            Der zentral bereitgestellte Rechtsbestand. Die Suchzeile oben
            durchsucht Gesetzestitel und Wortlaut; Wissensfragen dazu bleiben im
            Büro und werden dort beantwortet.
          </p>
        </div>
      </div>

      {fullTextSearch && (
        <LawFullTextSearch
          search={fullTextSearch}
          canAsk={canAskQuestion}
          onAskQuestion={onAskQuestion}
        />
      )}

      <div className={styles.toolbar}>
        <label className={workspaceStyles.filterLabel}>
          <span className="sr-only">Katalogbereich</span>
          <select
            className={workspaceStyles.select}
            value={catalogFilter}
            onChange={(event) =>
              setCatalogFilter(catalogFilterOf(event.target.value))
            }
          >
            <option value="all">Alle Gesetze</option>
            <option value="pinned">Angepinnt</option>
            <option value="watched">Beobachtet</option>
          </select>
        </label>
        <Link
          className="text-sm underline underline-offset-4 hover:text-foreground"
          to="/wissen/beobachtungen"
        >
          Beobachtungen
        </Link>
      </div>

      {pin.isError && (
        <p className={styles.pinError} role="alert">
          Die Anpinn-Markierung konnte nicht gespeichert werden.
        </p>
      )}

      {!list.isPending && !list.isError && !list.debouncing && (
        <p className={workspaceStyles.count} role="status">
          {list.totalCount} {list.totalCount === 1 ? "Gesetz" : "Gesetze"}
        </p>
      )}

      {list.isError ? (
        <div
          role="alert"
          className="rounded-lg border border-destructive/30 p-5"
        >
          <p>Gesetze konnten nicht geladen werden.</p>
          <Button
            className={`${workspaceStyles.button} mt-3`}
            variant="outline"
            onClick={() => void list.refetch()}
          >
            Erneut versuchen
          </Button>
        </div>
      ) : list.isPending || list.debouncing ? (
        <p className={styles.loading} role="status">
          Gesetze werden geladen …
        </p>
      ) : list.items.length > 0 ? (
        <ul className={styles.list} aria-label="Gesetze">
          {list.items.map((law) => {
            const isOpen = expanded.includes(law.id);
            return (
              <li key={law.id} id={`law-${law.id}`} className={styles.entry}>
                <div className={styles.item}>
                  <Link
                    className={styles.main}
                    to={lawDetailPath(law.id)}
                    aria-label={`${law.title} öffnen`}
                  >
                    <div className={styles.titleLine}>
                      <h3 className={styles.title}>{law.title}</h3>
                      <span
                        className={`${workspaceStyles.badge} ${styles.shortTitle}`}
                      >
                        {law.short_title}
                      </span>
                      <span
                        className={`${workspaceStyles.badge} ${styles.centralBadge}`}
                        title="Aus dem zentralen Rechtsbestand; hier schreibgeschützt"
                      >
                        Zentral
                      </span>
                      {law.pinned && (
                        <span
                          className={`${workspaceStyles.badge} ${styles.pinnedBadge}`}
                        >
                          Angepinnt
                        </span>
                      )}
                      {law.watched && (
                        <span
                          className={`${workspaceStyles.badge} ${styles.watchedBadge}`}
                          title="Sie beobachten diese Akte; neue und zurückgezogene Fassungen werden gemeldet"
                        >
                          Beobachtet
                        </span>
                      )}
                    </div>
                    <p className={styles.meta}>
                      Geltungsbereich: {lawJurisdictionLabel(law.jurisdiction)}
                      {law.official_abbreviation
                        ? ` · ${law.official_abbreviation}`
                        : ""}
                    </p>
                  </Link>
                  <div
                    className={styles.counts}
                    role="group"
                    aria-label={`Sichtbarer Wissensstand zu ${law.title}`}
                  >
                    <span>
                      <strong>{law.knowledge_count}</strong>{" "}
                      {entryLabel(law.knowledge_count)}
                    </span>
                    <span
                      className={
                        law.open_count > 0 ? styles.openCount : undefined
                      }
                    >
                      <strong>{law.open_count}</strong> {openLabel(law.open_count)}
                    </span>
                  </div>
                  <div
                    className={styles.rowActions}
                    role="group"
                    aria-label={`Aktionen für ${law.title}`}
                  >
                    <Button
                      className={`${workspaceStyles.button} ${styles.actionButton}`}
                      variant="ghost"
                      aria-label={
                        isOpen
                          ? `Fragen und Antworten zu ${law.title} ausblenden`
                          : `Fragen und Antworten zu ${law.title} anzeigen`
                      }
                      aria-expanded={isOpen}
                      aria-controls={`law-knowledge-${law.id}`}
                      title={
                        isOpen
                          ? "Fragen und Antworten ausblenden"
                          : "Fragen und Antworten anzeigen"
                      }
                      onClick={() => toggleExpanded(law.id)}
                    >
                      <ChevronDown
                        aria-hidden="true"
                        className={`h-4 w-4 ${isOpen ? styles.chevronOpen : ""}`}
                      />
                    </Button>
                    <Button
                      className={`${workspaceStyles.button} ${styles.actionButton}`}
                      variant="ghost"
                      aria-label={`${law.title} ${law.pinned ? "nicht mehr anpinnen" : "anpinnen"}`}
                      aria-pressed={law.pinned}
                      title={law.pinned ? "Anpinnen aufheben" : "Anpinnen"}
                      disabled={pin.isPending}
                      onClick={() =>
                        pin.mutate({
                          legalActId: law.id,
                          pinned: !law.pinned,
                        })
                      }
                    >
                      <Pin
                        aria-hidden="true"
                        className={`h-4 w-4 ${law.pinned ? styles.pinnedIcon : ""}`}
                        fill={law.pinned ? "currentColor" : "none"}
                      />
                    </Button>
                  </div>
                </div>
                {isOpen && (
                  <LawCatalogKnowledge lawId={law.id} title={law.title} />
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <div className={workspaceStyles.emptyState}>
          <h2>{emptyState.title}</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            {emptyState.hint}
          </p>
        </div>
      )}

      <LawListLimitHint limitKey="catalog.page" cap={list.pageSizeMax} />

      {list.hasNextPage && (
        <div className={workspaceStyles.pagination}>
          <Button
            className={workspaceStyles.button}
            variant="outline"
            disabled={list.isFetching}
            onClick={() => void list.fetchNextPage()}
          >
            Mehr laden (
            {Math.max(0, list.totalCount - list.items.length)} weitere)
          </Button>
        </div>
      )}
    </section>
  );
}
