import { useEffect, useRef, useState } from "react";
import { Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DocumentCard } from "@/features/parlis/DocumentCard";
import "@/features/parlis/parlis.css";
import { useLawProceedingPage } from "../proceedingsHooks";
import {
  LAW_PROCEEDING_RELATIONS,
  lawProceedingCardProceeding,
  lawProceedingLegislatureLabel,
  lawProceedingRelationLabel,
  hasLawProceedingFilters,
  normalizeLawProceedingRelationFilter,
} from "../proceedings";
import type {
  LawProceedingFilters,
  LawProceedingListItem,
} from "../proceedings";
import { LawListLimitHint } from "./LawListLimitHint";
import { LawProceedingAssignDialog } from "./LawProceedingAssignDialog";
import { LawProceedingEditDialog } from "./LawProceedingEditDialog";
import { LawProceedingRemoveDialog } from "./LawProceedingRemoveDialog";
import workspaceStyles from "../../components/KnowledgeWorkspace.module.css";
import styles from "./LawDetail.module.css";

const ALL_LEGISLATURES = "all";
const ALL_RELATIONS = "all";

export function LawProceedingsPanel({
  law,
  canWrite,
  filters,
  onFiltersChange,
}: {
  law: {
    id: string;
    title: string;
    short_title: string;
    archived_at: string | null;
  };
  canWrite: boolean;
  filters: LawProceedingFilters;
  onFiltersChange: (next: LawProceedingFilters) => void;
}) {
  const page = useLawProceedingPage(law.id, {
    legislature: filters.legislature,
    relationType: filters.relationType,
    pageSize: 20,
  });
  const [assigning, setAssigning] = useState(false);
  const [editing, setEditing] = useState<LawProceedingListItem | null>(null);
  const [removing, setRemoving] = useState<LawProceedingListItem | null>(null);
  const [notice, setNotice] = useState("");
  const [restoreActionFocus, setRestoreActionFocus] = useState(false);
  const assignTrigger = useRef<HTMLButtonElement>(null);
  const editButton = useRef<HTMLButtonElement>(null);
  const removeButton = useRef<HTMLButtonElement>(null);
  const noticeRef = useRef<HTMLParagraphElement>(null);
  const filtered = hasLawProceedingFilters(filters);

  useEffect(() => {
    if (!restoreActionFocus || editing || removing || assigning) return;
    noticeRef.current?.focus();
    setRestoreActionFocus(false);
  }, [restoreActionFocus, editing, removing, assigning]);

  const reloadAfterConflict = () => {
    setEditing(null);
    setRemoving(null);
    setNotice(
      "Die Vorgangszuordnung wurde inzwischen geändert. Die Liste wurde neu geladen; bitte die Aktion erneut öffnen.",
    );
    setRestoreActionFocus(true);
    void page.refetch();
  };

  const legislatureOptions = page.legislatureCounts.map(
    (entry) => entry.legislature,
  );
  if (
    filters.legislature !== null &&
    !legislatureOptions.includes(filters.legislature)
  ) {
    legislatureOptions.push(filters.legislature);
  }
  legislatureOptions.sort((left, right) => right - left);

  return (
    <div
      className={styles.proceedings}
      role="tabpanel"
      id="law-panel-vorgaenge"
      aria-labelledby="law-tab-vorgaenge"
    >
      <div className={styles.toolbar}>
        <h2 className={styles.sectionHeading}>Parlamentarische Vorgänge</h2>
        <div className={styles.filters} aria-label="Vorgänge filtern">
          <label className={styles.filterLabel}>
            <span>Wahlperiode</span>
            <select
              className={`${workspaceStyles.select} ${styles.select}`}
              aria-label="Nach Wahlperiode filtern"
              value={
                filters.legislature === null
                  ? ALL_LEGISLATURES
                  : String(filters.legislature)
              }
              onChange={(event) =>
                onFiltersChange({
                  ...filters,
                  legislature:
                    event.target.value === ALL_LEGISLATURES
                      ? null
                      : Number(event.target.value),
                })
              }
            >
              <option value={ALL_LEGISLATURES}>Alle Wahlperioden</option>
              {legislatureOptions.map((legislature) => (
                <option key={legislature} value={legislature}>
                  {lawProceedingLegislatureLabel(legislature)}
                </option>
              ))}
            </select>
          </label>
          <label className={styles.filterLabel}>
            <span>Fachliche Beziehung</span>
            <select
              className={`${workspaceStyles.select} ${styles.select}`}
              aria-label="Nach Beziehungstyp filtern"
              value={filters.relationType ?? ALL_RELATIONS}
              onChange={(event) =>
                onFiltersChange({
                  ...filters,
                  relationType: normalizeLawProceedingRelationFilter(
                    event.target.value === ALL_RELATIONS
                      ? null
                      : event.target.value,
                  ),
                })
              }
            >
              <option value={ALL_RELATIONS}>Alle Beziehungstypen</option>
              {LAW_PROCEEDING_RELATIONS.map((relation) => (
                <option key={relation.value} value={relation.value}>
                  {relation.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        {canWrite && !law.archived_at && (
          <Button
            className={`${workspaceStyles.button} ${styles.editButton}`}
            onClick={(event) => {
              assignTrigger.current = event.currentTarget;
              setNotice("");
              setAssigning(true);
            }}
          >
            <Plus aria-hidden="true" className="h-4 w-4" />
            Parlamentarischen Vorgang zuordnen
          </Button>
        )}
      </div>

      {notice && (
        <p
          ref={noticeRef}
          className={styles.actionNotice}
          role="status"
          tabIndex={-1}
        >
          {notice}
        </p>
      )}

      <p className={styles.resultCount} role="status">
        {page.isPending
          ? "Vorgänge werden geladen …"
          : page.isError
            ? "Parlamentarische Vorgänge konnten nicht geladen werden."
            : filtered
              ? `${page.totalCount} von ${page.visibleCount} zugeordneten ${page.visibleCount === 1 ? "Vorgang" : "Vorgängen"}`
              : `${page.totalCount} ${page.totalCount === 1 ? "zugeordneter Vorgang" : "zugeordnete Vorgänge"}`}
      </p>

      {page.isError ? (
        <div className={styles.error} role="alert">
          <p>Die parlamentarischen Vorgänge konnten nicht geladen werden.</p>
          <Button
            className={workspaceStyles.button}
            variant="outline"
            onClick={() => void page.refetch()}
          >
            Erneut versuchen
          </Button>
        </div>
      ) : page.isPending ? (
        <p className={styles.loading} role="status">
          <Loader2
            aria-hidden="true"
            className="mr-2 inline h-4 w-4 animate-spin"
          />
          Parlamentarische Vorgänge werden geladen …
        </p>
      ) : page.items.length > 0 ? (
        <ul className={styles.proceedingList}>
          {page.items.map((item) => {
            const actionLabel = `${item.proceeding.drucksache || item.vorgangs_id} (${lawProceedingLegislatureLabel(
              item.legislature,
            )})`;
            return (
              <li
                className={styles.proceedingItem}
                id={`vorgang-${item.id}`}
                key={item.id}
              >
                <div className={styles.proceedingMeta}>
                  <span className={workspaceStyles.badge}>
                    {lawProceedingRelationLabel(item.relation_type)}
                  </span>
                  <span className={styles.proceedingPeriod}>
                    {lawProceedingLegislatureLabel(item.legislature)}
                  </span>
                  {item.provision_reference && (
                    <span className={styles.provisionBadge}>
                      {item.provision_reference}
                    </span>
                  )}
                </div>
                <div className="parlis-page">
                  <DocumentCard row={lawProceedingCardProceeding(item)} />
                </div>
                {item.note && (
                  <p className={styles.proceedingNote}>
                    <strong>Interne Anmerkung:</strong> {item.note}
                  </p>
                )}
                {canWrite && (
                  <div className={styles.proceedingActions}>
                    <Button
                      className={`${workspaceStyles.button} ${workspaceStyles.ghostButton}`}
                      variant="outline"
                      aria-label={`Vorgangszuordnung ${actionLabel} bearbeiten`}
                      onClick={(event) => {
                        editButton.current = event.currentTarget;
                        setNotice("");
                        setEditing(item);
                      }}
                    >
                      <Pencil aria-hidden="true" className="h-4 w-4" />
                      Bearbeiten
                    </Button>
                    <Button
                      className={`${workspaceStyles.button} ${workspaceStyles.ghostButton}`}
                      variant="outline"
                      aria-label={`Vorgangszuordnung ${actionLabel} entfernen`}
                      onClick={(event) => {
                        removeButton.current = event.currentTarget;
                        setNotice("");
                        setRemoving(item);
                      }}
                    >
                      <Trash2 aria-hidden="true" className="h-4 w-4" />
                      Entfernen
                    </Button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <div className={styles.emptyState}>
          <h2>
            {filtered
              ? "Keine Vorgänge für diese Filter"
              : "Noch keine parlamentarischen Vorgänge"}
          </h2>
          <p>
            {filtered
              ? "Passe Wahlperiode oder Beziehungstyp an, um weitere Vorgänge zu sehen."
              : "Ordne einen importierten PARLIS-Vorgang zu, um seinen Bezug zum Gesetz zu dokumentieren."}
          </p>
          {filtered && (
            <Button
              className={`${workspaceStyles.button} ${styles.resetButton}`}
              variant="outline"
              onClick={() =>
                onFiltersChange({ legislature: null, relationType: null })
              }
            >
              Filter zurücksetzen
            </Button>
          )}
          {!filtered && canWrite && !law.archived_at && (
            <Button
              className={`${workspaceStyles.button} ${styles.resetButton}`}
              variant="outline"
              onClick={(event) => {
                assignTrigger.current = event.currentTarget;
                setNotice("");
                setAssigning(true);
              }}
            >
              <Plus aria-hidden="true" className="h-4 w-4" />
              Parlamentarischen Vorgang zuordnen
            </Button>
          )}
        </div>
      )}

      <LawListLimitHint limitKey="proceedings.page" cap={page.pageSizeMax} />

      {page.hasNextPage && (
        <div className={styles.pagination}>
          <Button
            className={workspaceStyles.button}
            variant="outline"
            disabled={page.isFetching}
            onClick={() => void page.fetchNextPage()}
          >
            Mehr laden (
            {Math.max(0, page.totalCount - page.items.length)} weitere)
          </Button>
        </div>
      )}

      {editing && (
        <LawProceedingEditDialog
          law={law}
          link={editing}
          onClose={() => setEditing(null)}
          onUpdated={() => {
            setEditing(null);
            setNotice("Die Vorgangszuordnung wurde aktualisiert.");
            setRestoreActionFocus(true);
          }}
          onConflict={reloadAfterConflict}
          onReturnFocus={() => editButton.current?.focus()}
        />
      )}

      {removing && (
        <LawProceedingRemoveDialog
          law={law}
          link={removing}
          onClose={() => setRemoving(null)}
          onRemoved={() => {
            setRemoving(null);
            setNotice("Die Vorgangszuordnung wurde entfernt.");
            setRestoreActionFocus(true);
          }}
          onConflict={reloadAfterConflict}
          onReturnFocus={() => removeButton.current?.focus()}
        />
      )}

      {assigning && (
        <LawProceedingAssignDialog
          law={law}
          defaultLegislature={filters.legislature}
          onClose={() => setAssigning(false)}
          onAssigned={() => {
            setAssigning(false);
            setNotice(
              "Der parlamentarische Vorgang wurde dem Gesetz zugeordnet.",
            );
            setRestoreActionFocus(true);
          }}
          onReturnFocus={() => assignTrigger.current?.focus()}
        />
      )}
    </div>
  );
}
