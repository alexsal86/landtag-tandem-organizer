import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ExternalLink, FileText, Landmark, Loader2, NotebookPen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLawChronology } from "../chronologyHooks";
import {
  groupLawChronology,
  hasLawChronologyFilters,
  lawChronologyEventLabel,
  lawChronologyKindLabel,
  lawChronologyKnowledgeStateLabel,
  lawChronologyQuestionPath,
  lawChronologyRelationLabel,
  normalizeLawChronologyProvision,
} from "../chronology";
import type {
  LawChronologyFilters,
  LawChronologyItem,
  LawChronologyKind,
} from "../chronology";
import type { Law } from "../types";
import { LawListLimitHint } from "./LawListLimitHint";
import workspaceStyles from "../../components/KnowledgeWorkspace.module.css";
import styles from "./LawChronologyPanel.module.css";

const dateFormat = new Intl.DateTimeFormat("de-DE", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "Europe/Berlin",
});

function formatDate(value: string | null): string | null {
  if (!value) return null;
  const normalized = value.length === 10 ? `${value}T00:00:00Z` : value;
  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? null : dateFormat.format(parsed);
}

function kindClass(kind: LawChronologyKind): string {
  if (kind === "proceeding") return styles.publicItem;
  if (kind === "knowledge") return styles.knowledgeItem;
  return styles.eventItem;
}

function ChronologyDates({ item }: { item: LawChronologyItem }) {
  const rows: Array<[string, string | null]> = [];
  if (item.kind === "proceeding") {
    rows.push(["Dokumentdatum", formatDate(item.event_date)]);
    rows.push(["Zuordnung erfasst", formatDate(item.recorded_at)]);
  } else if (item.kind === "knowledge") {
    rows.push([
      item.open === true ? "Frage gestellt am" : "Dokumentiert am",
      formatDate(item.event_date),
    ]);
    rows.push(["Wissensstand", formatDate(item.knowledge_as_of)]);
    rows.push(["Rechtsstand", formatDate(item.legal_as_of)]);
    rows.push(["Erfasst", formatDate(item.recorded_at)]);
  } else {
    rows.push(["Ereignis", formatDate(item.event_at ?? item.event_date)]);
    rows.push(["Wissensstand", formatDate(item.knowledge_as_of)]);
    rows.push(["Rechtsstand", formatDate(item.legal_as_of)]);
    rows.push(["Erfasst", formatDate(item.recorded_at)]);
  }
  const visible = rows.filter(([, value]) => Boolean(value)) as Array<
    [string, string]
  >;
  if (visible.length === 0) return null;
  return (
    <dl className={styles.dates}>
      {visible.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function ChronologyItem({ item }: { item: LawChronologyItem }) {
  const questionPath = lawChronologyQuestionPath(item.question_id);
  return (
    <li className={`${styles.item} ${kindClass(item.kind)}`}>
      <div className={styles.itemTop}>
        <span className={`${styles.kindBadge} ${kindClass(item.kind)}`}>
          {item.kind === "proceeding" && (
            <Landmark aria-hidden="true" size={12} />
          )}
          {item.kind === "knowledge" && (
            <NotebookPen aria-hidden="true" size={12} />
          )}
          {lawChronologyKindLabel(item.kind)}
        </span>
        {item.kind === "proceeding" && item.vorgangstyp && (
          <span className={styles.meta}>{item.vorgangstyp}</span>
        )}
        {item.drucksache && (
          <span className={styles.meta}>{item.drucksache}</span>
        )}
        {item.legislature !== null && (
          <span className={styles.meta}>
            {item.legislature}. Wahlperiode
          </span>
        )}
        {item.kind === "knowledge" && item.open === true && (
          <span className={styles.meta}>
            {lawChronologyKnowledgeStateLabel(true)}
          </span>
        )}
        {item.relation_type && (
          <span className={styles.meta}>
            {lawChronologyRelationLabel(item.relation_type)}
          </span>
        )}
        {item.provision_reference && (
          <span className={styles.provision}>{item.provision_reference}</span>
        )}
      </div>

      {item.kind === "event" ? (
        <>
          <h4 className={styles.title}>
            {lawChronologyEventLabel(item.event_type)}
          </h4>
          <p className={styles.subtitle}>{item.title}</p>
        </>
      ) : (
        <h4 className={styles.title}>{item.title}</h4>
      )}

      {item.answer_short && (
        <p className={styles.excerpt}>{item.answer_short}</p>
      )}
      {item.note && (
        <p className={styles.note}>
          <strong>Interne Anmerkung:</strong> {item.note}
        </p>
      )}

      <ChronologyDates item={item} />

      <footer className={styles.footer}>
        {item.source_url && (
          <a
            className={styles.sourceLink}
            href={item.source_url}
            target="_blank"
            rel="noreferrer"
          >
            <FileText aria-hidden="true" size={14} />
            Originaldokument öffnen
            <ExternalLink aria-hidden="true" size={12} />
            <span className="sr-only"> (öffnet in neuem Tab)</span>
          </a>
        )}
        {questionPath && (
          <Link className={styles.sourceLink} to={questionPath}>
            <NotebookPen aria-hidden="true" size={14} />
            Wissenseintrag öffnen
          </Link>
        )}
        {!item.source_url && !questionPath && (
          <span className={styles.meta}>Keine direkte Quelle verfügbar</span>
        )}
      </footer>
    </li>
  );
}

export function LawChronologyPanel({
  law,
  filters,
  onFiltersChange,
}: {
  law: Pick<Law, "id">;
  filters: LawChronologyFilters;
  onFiltersChange: (next: LawChronologyFilters) => void;
}) {
  const page = useLawChronology(law.id, filters, 20);
  const [provisionDraft, setProvisionDraft] = useState(filters.provision);
  const filtersRef = useRef(filters);
  const onChangeRef = useRef(onFiltersChange);
  filtersRef.current = filters;
  onChangeRef.current = onFiltersChange;

  useEffect(() => {
    setProvisionDraft(filters.provision);
  }, [filters.provision]);

  useEffect(() => {
    if (provisionDraft === filtersRef.current.provision) return;
    const timer = window.setTimeout(() => {
      onChangeRef.current({
        ...filtersRef.current,
        provision: normalizeLawChronologyProvision(provisionDraft),
      });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [provisionDraft]);

  const filtered = hasLawChronologyFilters(filters);
  const items = page.data?.pages.flatMap((entry) => entry.items) ?? [];
  const totalCount = page.data?.pages[0]?.total_count ?? 0;
  const groups = groupLawChronology(items);
  const itemCount = items.length;

  return (
    <div
      className={styles.chronology}
      role="tabpanel"
      id="law-panel-chronik"
      aria-labelledby="law-tab-chronik"
    >
      <div className={styles.toolbar}>
        <h2 className={styles.heading}>Chronik</h2>
        <p className={styles.legend}>
          Öffentliche PARLIS-Vorgänge und internes Wissen sind farblich
          getrennt. Maßgeblich für die Einordnung ist das Ereignis- bzw.
          Dokumentationsdatum, nicht das Erfassungsdatum. Unbeantwortete
          Wissensfragen zählen mit dem Tag ihrer Frage, erscheinen in
          Zeitraumfiltern und werden in den Kennzahlen als offen geführt.
        </p>
      </div>

      <div className={styles.filters} aria-label="Chronik filtern">
        <label className={styles.filter}>
          <span>Informationsart</span>
          <select
            className={`${workspaceStyles.select} ${styles.select}`}
            aria-label="Nach Informationsart filtern"
            value={filters.kind}
            onChange={(event) =>
              onFiltersChange({
                ...filters,
                kind: event.target
                  .value as LawChronologyFilters["kind"],
              })
            }
          >
            <option value="all">Alle Informationsarten</option>
            <option value="proceeding">Öffentliche Vorgänge</option>
            <option value="knowledge">Internes Wissen</option>
            <option value="event">Wissensereignisse</option>
          </select>
        </label>
        <label className={styles.filter}>
          <span>Zeitraum von</span>
          <Input
            type="date"
            aria-label="Zeitraum von"
            value={filters.from}
            max={filters.to || undefined}
            onChange={(event) =>
              onFiltersChange({ ...filters, from: event.target.value })
            }
          />
        </label>
        <label className={styles.filter}>
          <span>Zeitraum bis</span>
          <Input
            type="date"
            aria-label="Zeitraum bis"
            value={filters.to}
            min={filters.from || undefined}
            onChange={(event) =>
              onFiltersChange({ ...filters, to: event.target.value })
            }
          />
        </label>
        <label className={styles.filter}>
          <span>Paragraphenbezug</span>
          <Input
            type="search"
            aria-label="Nach Paragraphenbezug filtern"
            value={provisionDraft}
            placeholder="z. B. § 7"
            maxLength={200}
            onChange={(event) => setProvisionDraft(event.target.value)}
          />
        </label>
      </div>

      <p className={styles.resultCount} role="status">
        {page.isPending
          ? "Chronik wird geladen …"
          : page.isError
            ? "Die Chronik konnte nicht geladen werden."
            : `${totalCount} ${totalCount === 1 ? "Eintrag" : "Einträge"}${filtered ? " für diese Filter" : ""}`}
      </p>

      {page.isError ? (
        <div className={styles.error} role="alert">
          <p>Die Chronik konnte nicht geladen werden.</p>
          <Button
            className={workspaceStyles.button}
            variant="outline"
            onClick={() => void page.refetch()}
          >
            Erneut versuchen
          </Button>
        </div>
      ) : page.isPending ? (
        <p className={styles.state} role="status">
          <Loader2
            aria-hidden="true"
            className="mr-2 inline h-4 w-4 animate-spin"
          />
          Chronik wird geladen …
        </p>
      ) : groups.length === 0 ? (
        <div className={styles.empty}>
          <h3>
            {filtered ? "Keine Einträge für diese Filter" : "Noch keine Chronik"}
          </h3>
          <p>
            {filtered
              ? "Passe Informationsart, Zeitraum oder Paragraphenbezug an."
              : "Sobald Vorgänge oder Wissenseinträge zugeordnet sind, erscheinen sie hier chronologisch."}
          </p>
          {filtered && (
            <Button
              className={workspaceStyles.button}
              variant="outline"
              onClick={() =>
                onFiltersChange({
                  kind: "all",
                  from: "",
                  to: "",
                  provision: "",
                })
              }
            >
              Filter zurücksetzen
            </Button>
          )}
        </div>
      ) : (
        <div className={styles.years}>
          {groups.map((group) => (
            <section
              className={styles.yearGroup}
              key={group.key}
              aria-labelledby={`chronik-jahr-${group.key}`}
            >
              <header className={styles.yearHeader}>
                <h3 id={`chronik-jahr-${group.key}`}>{group.year}</h3>
                <span>
                  {group.legislatures.length > 0
                    ? group.legislatures
                        .map((legislature) => `${legislature}. Wahlperiode`)
                        .join(" · ")
                    : group.items.some((item) => item.kind !== "proceeding")
                      ? "Interne Einträge ohne Wahlperiode"
                      : ""}
                </span>
              </header>
              <ol className={styles.list}>
                {group.items.map((item) => (
                  <ChronologyItem item={item} key={`${item.kind}-${item.id}`} />
                ))}
              </ol>
            </section>
          ))}
        </div>
      )}

      <LawListLimitHint limitKey="chronology.page" cap={page.pageSizeMax} />

      {page.hasNextPage && (
        <div className={styles.pagination}>
          <Button
            className={workspaceStyles.button}
            variant="outline"
            disabled={page.isFetching}
            onClick={() => void page.fetchNextPage()}
          >
            Mehr laden ({Math.max(0, totalCount - itemCount)} weitere)
          </Button>
        </div>
      )}
    </div>
  );
}
