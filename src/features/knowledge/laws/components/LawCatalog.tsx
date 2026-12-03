import { useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  Archive,
  Loader2,
  Pencil,
  Pin,
  Plus,
  RotateCcw,
  Search,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useActionPermission } from "@/hooks/useActionPermission";
import { useLawPin, useLaws } from "../hooks";
import {
  lawDetailPath,
  lawJurisdictionLabel,
  normalizeLawArchiveFilter,
  normalizeLawCatalogScope,
} from "../logic";
import type {
  LawArchiveFilter,
  LawCatalogScope,
  LawListItem,
} from "../types";
import { LawEditDialog, type LawEditDialogMode } from "./LawEditDialog";
import workspaceStyles from "../../components/KnowledgeWorkspace.module.css";
import styles from "./LawCatalog.module.css";

const ARCHIVE_PARAM = "gesetzbestand";
const SCOPE_PARAM = "gesetzansicht";

type CatalogDialog =
  | { mode: "create" }
  | { mode: Exclude<LawEditDialogMode, "create">; law: LawListItem };

function entryLabel(count: number) {
  return count === 1 ? "Wissenseintrag" : "Wissenseinträge";
}

function openLabel(count: number) {
  return count === 1 ? "offene Frage" : "offene Fragen";
}

export function LawCatalog() {
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState("");
  const [dialog, setDialog] = useState<CatalogDialog | null>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const actionButton = useRef<HTMLButtonElement | null>(null);
  const archived = normalizeLawArchiveFilter(params.get(ARCHIVE_PARAM));
  const scope = normalizeLawCatalogScope(params.get(SCOPE_PARAM));
  const list = useLaws({
    search,
    archived: scope === "central" ? "active" : archived,
    scope,
    pageSize: 20,
  });
  const pin = useLawPin();
  const { allowed: canManage } = useActionPermission("knowledge.manage");

  const setArchived = (next: LawArchiveFilter) => {
    setParams((previous) => {
      const value = new URLSearchParams(previous);
      if (next === "active") value.delete(ARCHIVE_PARAM);
      else value.set(ARCHIVE_PARAM, next);
      return value;
    });
  };

  const setScope = (next: LawCatalogScope) => {
    setParams((previous) => {
      const value = new URLSearchParams(previous);
      if (next === "all") value.delete(SCOPE_PARAM);
      else value.set(SCOPE_PARAM, next);
      return value;
    });
  };

  const openDialog = (
    next: CatalogDialog,
    trigger: HTMLButtonElement | null,
  ) => {
    actionButton.current = trigger;
    setDialog(next);
  };

  const returnFocus = () => {
    const trigger = actionButton.current;
    actionButton.current = null;
    trigger?.focus();
  };

  const saved = () => {
    const mode = dialog?.mode;
    setDialog(null);
    if (mode === "create") {
      setSearch("");
      // A newly created law is active and local; leave filtered views so it is
      // immediately visible. "all" already includes it.
      if (archived === "archived") setArchived("active");
      if (scope !== "all") setScope("all");
    }
  };

  return (
    <section className={styles.catalog} aria-labelledby="law-catalog-heading">
      <div className={styles.header}>
        <div>
          <h2 id="law-catalog-heading" className={styles.heading}>
            Gesetzeskatalog
          </h2>
          <p className={styles.description}>
            Rechtsgrundlagen, auf die sich euer Wissen bezieht.
          </p>
        </div>
        {canManage && (
          <Button
            ref={addButton}
            className={`${workspaceStyles.button} ${workspaceStyles.primaryButton}`}
            aria-haspopup="dialog"
            onClick={() =>
              openDialog({ mode: "create" }, addButton.current)
            }
          >
            <Plus className="h-4 w-4" />
            Gesetz hinzufügen
          </Button>
        )}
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

      <div className={styles.toolbar}>
        <label className={workspaceStyles.filterLabel}>
          <span className="sr-only">Katalogbereich</span>
          <select
            className={workspaceStyles.select}
            value={scope}
            onChange={(event) =>
              setScope(event.target.value as LawCatalogScope)
            }
          >
            <option value="all">Alle Gesetze</option>
            <option value="pinned">Angepinnt</option>
            <option value="central">Zentrale Gesetze</option>
            <option value="tenant">Eigene Gesetze</option>
          </select>
        </label>
        {scope !== "central" && (
          <label className={workspaceStyles.filterLabel}>
            <span className="sr-only">Bestand</span>
            <select
              className={workspaceStyles.select}
              value={archived}
              onChange={(event) =>
                setArchived(event.target.value as LawArchiveFilter)
              }
            >
              <option value="active">Aktive Gesetze</option>
              <option value="archived">Archivierte Gesetze</option>
              <option value="all">Alle Gesetze</option>
            </select>
          </label>
        )}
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
            const isCentral = law.catalog_kind === "central";
            return (
            <li key={law.id} id={`law-${law.id}`} className={styles.item}>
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
                  {isCentral ? (
                    <span
                      className={`${workspaceStyles.badge} ${styles.centralBadge}`}
                      title="Aus dem zentralen Rechtsbestand; hier schreibgeschützt"
                    >
                      Zentral
                    </span>
                  ) : law.legal_act_id ? (
                    <span
                      className={`${workspaceStyles.badge} ${styles.centralBadge}`}
                      title="Mit einer öffentlichen Rechtsvorschrift verknüpft"
                    >
                      Zentraler Text
                    </span>
                  ) : null}
                  {law.pinned && (
                    <span
                      className={`${workspaceStyles.badge} ${styles.pinnedBadge}`}
                    >
                      Angepinnt
                    </span>
                  )}
                  {law.archived_at && (
                    <span
                      className={`${workspaceStyles.badge} ${styles.archivedBadge}`}
                    >
                      Archiviert
                    </span>
                  )}
                </div>
                <p className={styles.meta}>
                  Geltungsbereich: {lawJurisdictionLabel(law.jurisdiction)}
                </p>
              </Link>
              {isCentral ? (
                <p className={styles.centralHint}>
                  Zentraler Bestand · schreibgeschützt
                </p>
              ) : (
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
                    className={law.open_count > 0 ? styles.openCount : undefined}
                  >
                    <strong>{law.open_count}</strong>{" "}
                    {openLabel(law.open_count)}
                  </span>
                </div>
              )}
              <div
                className={styles.rowActions}
                role="group"
                aria-label={`Aktionen für ${law.title}`}
              >
                <Button
                  className={`${workspaceStyles.button} ${styles.actionButton}`}
                  variant="ghost"
                  aria-label={`${law.title} ${law.pinned ? "nicht mehr anpinnen" : "anpinnen"}`}
                  aria-pressed={Boolean(law.pinned)}
                  title={law.pinned ? "Anpinnen aufheben" : "Anpinnen"}
                  disabled={pin.isPending}
                  onClick={() =>
                    pin.mutate({
                      lawId: isCentral ? null : law.id,
                      legalActId: isCentral ? law.id : null,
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
                {canManage && !isCentral && (
                  <>
                  {law.archived_at ? (
                    <Button
                      className={`${workspaceStyles.button} ${styles.actionButton}`}
                      variant="ghost"
                      aria-label={`${law.title} wiederherstellen`}
                      aria-haspopup="dialog"
                      title="Wiederherstellen"
                      onClick={(event) =>
                        openDialog(
                          { mode: "restore", law },
                          event.currentTarget,
                        )
                      }
                    >
                      <RotateCcw aria-hidden="true" className="h-4 w-4" />
                    </Button>
                  ) : (
                    <>
                      <Button
                        className={`${workspaceStyles.button} ${styles.actionButton}`}
                        variant="ghost"
                        aria-label={`${law.title} bearbeiten`}
                        aria-haspopup="dialog"
                        title="Bearbeiten"
                        onClick={(event) =>
                          openDialog(
                            { mode: "edit", law },
                            event.currentTarget,
                          )
                        }
                      >
                        <Pencil aria-hidden="true" className="h-4 w-4" />
                      </Button>
                      <Button
                        className={`${workspaceStyles.button} ${styles.actionButton}`}
                        variant="ghost"
                        aria-label={`${law.title} archivieren`}
                        aria-haspopup="dialog"
                        title="Archivieren"
                        onClick={(event) =>
                          openDialog(
                            { mode: "archive", law },
                            event.currentTarget,
                          )
                        }
                      >
                        <Archive aria-hidden="true" className="h-4 w-4" />
                      </Button>
                    </>
                  )}
                  </>
                )}
              </div>
            </li>
            );
          })}
        </ul>
      ) : (
        <div className={workspaceStyles.emptyState}>
          <h2>
            {search
              ? "Keine passenden Gesetze gefunden"
              : scope === "pinned"
                ? "Noch nichts angepinnt"
                : scope === "central"
                  ? "Keine zentralen Gesetze verfügbar"
                  : scope === "tenant"
                    ? "Noch keine eigenen Gesetze"
                    : archived === "archived"
                      ? "Keine archivierten Gesetze"
                      : archived === "all"
                        ? "Noch keine Gesetze im Katalog"
                        : "Noch keine aktiven Gesetze"}
          </h2>
          <p className="mt-2 text-sm text-muted-foreground">
            {search
              ? "Versuche einen anderen Titel oder eine andere Abkürzung."
              : scope === "pinned"
                ? "Pinne ein Gesetz über das Stecknadel-Symbol an, damit es oben erscheint."
                : scope === "central"
                  ? "Sobald der Super-Admin eine zentrale Vorschrift im Rechtsdatenbestand veröffentlicht (Übersicht → Noch nicht veröffentlicht → Fassung prüfen), erscheint sie hier automatisch."
                  : scope === "tenant"
                    ? "Lege eine eigene Rechtsgrundlage an oder verknüpfe eine zentrale Vorschrift."
                    : archived === "archived"
                      ? "Archivierte Gesetze erscheinen hier, sobald sie archiviert wurden."
                      : "Lege die erste Rechtsgrundlage an, um Wissen später darauf zu beziehen."}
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

      {dialog && (
        <LawEditDialog
          key={`${dialog.mode}:${
            dialog.mode === "create" ? "new" : dialog.law.id
          }`}
          mode={dialog.mode}
          law={dialog.mode === "create" ? undefined : dialog.law}
          onClose={() => setDialog(null)}
          onSaved={saved}
          onReturnFocus={returnFocus}
        />
      )}
    </section>
  );
}
