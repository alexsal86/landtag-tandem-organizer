import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ChevronDown, Loader2, Pin, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLawPin, useLaws } from "../hooks";
import { lawDetailPath, lawJurisdictionLabel } from "../logic";
import { LawCatalogKnowledge } from "./LawCatalogKnowledge";
import { LawFullTextSearch } from "./LawFullTextSearch";
import workspaceStyles from "../../components/KnowledgeWorkspace.module.css";
import styles from "./LawCatalog.module.css";

const PINNED_PARAM = "gesetzansicht";

function entryLabel(count: number) {
  return count === 1 ? "Wissenseintrag" : "Wissenseinträge";
}

function openLabel(count: number) {
  return count === 1 ? "offene Frage" : "offene Fragen";
}

/**
 * Der Gesetzeskatalog zeigt ausschließlich den zentral vom Super-Admin
 * bereitgestellten Rechtsbestand. Büros legen keine eigenen Gesetzestexte an;
 * sie pinnen Einträge und verknüpfen ihr Wissen damit.
 */
export function LawCatalog() {
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState<string[]>([]);
  const toggleExpanded = (lawId: string) => {
    setExpanded((previous) =>
      previous.includes(lawId)
        ? previous.filter((id) => id !== lawId)
        : [...previous, lawId],
    );
  };
  const pinnedOnly = params.get(PINNED_PARAM) === "pinned";
  const list = useLaws({ search, pinned: pinnedOnly, pageSize: 20 });
  const pin = useLawPin();

  const setPinnedOnly = (next: boolean) => {
    setParams((previous) => {
      const value = new URLSearchParams(previous);
      if (next) value.set(PINNED_PARAM, "pinned");
      else value.delete(PINNED_PARAM);
      return value;
    });
  };

  return (
    <section className={styles.catalog} aria-labelledby="law-catalog-heading">
      <div className={styles.header}>
        <div>
          <h2 id="law-catalog-heading" className={styles.heading}>
            Gesetzeskatalog
          </h2>
          <p className={styles.description}>
            Der zentral bereitgestellte Rechtsbestand. Wissensfragen dazu
            bleiben im Büro und werden dort beantwortet.
          </p>
        </div>
      </div>

      <div className={workspaceStyles.search}>
        <Search className={workspaceStyles.searchIcon} />
        <Input
          className={workspaceStyles.searchInput}
          aria-label="Gesetze durchsuchen"
          placeholder="Gesetz oder Abkürzung suchen …"
          maxLength={100}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        {(list.isFetching || list.debouncing) && (
          <Loader2
            aria-label="Suche läuft"
            className={`${workspaceStyles.searchPending} animate-spin`}
          />
        )}
      </div>

      <LawFullTextSearch />

      <div className={styles.toolbar}>
        <label className={workspaceStyles.filterLabel}>
          <span className="sr-only">Katalogbereich</span>
          <select
            className={workspaceStyles.select}
            value={pinnedOnly ? "pinned" : "all"}
            onChange={(event) =>
              setPinnedOnly(event.target.value === "pinned")
            }
          >
            <option value="all">Alle Gesetze</option>
            <option value="pinned">Angepinnt</option>
          </select>
        </label>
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
          {search ? "Gesetze werden gesucht …" : "Gesetze werden geladen …"}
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
          <h2>
            {search
              ? "Keine passenden Gesetze gefunden"
              : pinnedOnly
                ? "Noch nichts angepinnt"
                : "Noch keine Gesetze verfügbar"}
          </h2>
          <p className="mt-2 text-sm text-muted-foreground">
            {search
              ? "Versuche einen anderen Titel oder eine andere Abkürzung."
              : pinnedOnly
                ? "Pinne ein Gesetz über das Stecknadel-Symbol an, damit es oben erscheint."
                : "Sobald der Super-Admin eine zentrale Vorschrift veröffentlicht, erscheint sie hier automatisch. Eigene Gesetzestexte werden nicht mehr angelegt."}
          </p>
        </div>
      )}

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
