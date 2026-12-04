import { ArrowRight, FileWarning } from "lucide-react";
import type {
  LawTextChangeKind,
  LawTextComparison as LawTextComparisonModel,
  LawTextComparisonEntry,
} from "../compare";
import { legalProvisionTypeLabel, legalVersionPeriodLabel } from "../reader";
import styles from "./LawDetail.module.css";

interface LawTextComparisonProps {
  comparison: LawTextComparisonModel;
  selectedProvisionId: string | null;
  onSelectProvision: (provisionId: string) => void;
}

const KIND_LABELS: Record<LawTextChangeKind, string> = {
  unchanged: "Unverändert",
  changed: "Inhaltlich geändert",
  inserted: "Neu eingefügt",
  removed: "Aufgehoben/entfernt",
  repealed: "Aufgehoben",
  renumbered: "Umnummeriert",
  formatting: "Nur Formatierung",
  uncertain: "Datenlage unklar",
};

function entryTitle(entry: LawTextComparisonEntry): string {
  const label = entry.nextLabel || entry.previousLabel;
  const heading = entry.nextHeading || entry.previousHeading;
  return heading ? `${label} – ${heading}` : label;
}

function entryBadges(entry: LawTextComparisonEntry): LawTextChangeKind[] {
  return [...new Set(entry.kinds.filter((kind) => kind !== "unchanged"))];
}

function CompareText({
  entry,
  side,
}: {
  entry: LawTextComparisonEntry;
  side: "previous" | "next";
}) {
  const parts = side === "previous" ? entry.previousParts : entry.nextParts;
  if (parts.length === 0) {
    return (
      <p className={styles.compareEmpty}>
        {entry.kind === "uncertain"
          ? "Das Fehlen ist wegen unvollständiger Daten nicht belegt."
          : "In dieser Fassung ist die Norm nicht enthalten."}
      </p>
    );
  }
  return (
    <div className={styles.compareText}>
      {parts.map((part, index) => {
        if (part.type === "equal") {
          return <span key={`${part.type}-${index}`}>{part.text}</span>;
        }
        return (
          <mark
            key={`${part.type}-${index}`}
            className={
              part.type === "added"
                ? styles.compareAdded
                : styles.compareRemoved
            }
          >
            {part.text}
          </mark>
        );
      })}
    </div>
  );
}

function SummaryMetric({ label, value }: { label: string; value: number }) {
  return (
    <div className={styles.compareMetric} role="listitem">
      <strong>{value}</strong>
      <span>{label}</span>
    </div>
  );
}

export function LawTextComparison({
  comparison,
  selectedProvisionId,
  onSelectProvision,
}: LawTextComparisonProps) {
  const selected =
    comparison.entries.find(
      (entry) => entry.provisionId === selectedProvisionId,
    ) ??
    comparison.changedEntries[0] ??
    comparison.entries[0] ??
    null;

  return (
    <section className={styles.comparePanel} aria-label="Änderungsvergleich">
      <header className={styles.compareHeader}>
        <div>
          <p className={styles.eyebrow}>Änderungsvergleich</p>
          <h2 className={styles.compareTitle}>
            {comparison.before.version.version_label}
            <ArrowRight aria-hidden="true" className="mx-2 inline h-4 w-4" />
            {comparison.after.version.version_label}
          </h2>
          <p className={styles.compareSubtitle}>
            {legalVersionPeriodLabel(comparison.before.version)} ·{" "}
            {legalVersionPeriodLabel(comparison.after.version)} · Zuordnung
            ausschließlich über bestätigte Normidentität
          </p>
        </div>
      </header>

      {!comparison.comparable && (
        <p className={styles.warningNotice} role="alert">
          <FileWarning aria-hidden="true" className="h-4 w-4" />
          {comparison.dataWarning}
        </p>
      )}

      {comparison.dataWarning && comparison.comparable && (
        <p className={styles.warningNotice} role="alert">
          <FileWarning aria-hidden="true" className="h-4 w-4" />
          {comparison.dataWarning}
        </p>
      )}

      {comparison.comparable && (
        <>
          <div
            className={styles.compareMetrics}
            role="list"
            aria-label="Zusammenfassung der Änderungen"
          >
            <SummaryMetric
              label="Geänderte Normen"
              value={comparison.summary.changedNorms}
            />
            <SummaryMetric
              label="Inhaltlich geändert"
              value={comparison.summary.changed}
            />
            <SummaryMetric
              label="Neu eingefügt"
              value={comparison.summary.inserted}
            />
            <SummaryMetric
              label="Aufgehoben/entfernt"
              value={comparison.summary.removed + comparison.summary.repealed}
            />
            <SummaryMetric
              label="Umnummeriert"
              value={comparison.summary.renumbered}
            />
            <SummaryMetric
              label="Nur Formatierung"
              value={comparison.summary.formatting}
            />
            <SummaryMetric
              label="Datenlage unklar"
              value={comparison.summary.uncertain}
            />
          </div>

          <div className={styles.compareLayout}>
            <aside className={styles.compareOverview}>
              <h3>Geänderte Normen</h3>
              {comparison.changedEntries.length === 0 ? (
                <p className={styles.compareEmpty}>
                  Zwischen diesen Fassungen wurden keine Änderungen an Normen
                  festgestellt.
                </p>
              ) : (
                <ul className={styles.compareList}>
                  {comparison.changedEntries.map((entry) => (
                    <li key={entry.provisionId}>
                      <button
                        type="button"
                        className={`${styles.compareListItem} ${
                          selected?.provisionId === entry.provisionId
                            ? styles.compareListItemActive
                            : ""
                        }`}
                        aria-pressed={selected?.provisionId === entry.provisionId}
                        onClick={() => onSelectProvision(entry.provisionId)}
                      >
                        <span className={styles.compareListLabel}>
                          {entry.previousLabel &&
                          entry.nextLabel &&
                          entry.previousLabel !== entry.nextLabel
                            ? `${entry.previousLabel} → ${entry.nextLabel}`
                            : entry.nextLabel || entry.previousLabel}
                        </span>
                        <span className={styles.compareListHeading}>
                          {entry.nextHeading ||
                            entry.previousHeading ||
                            "Ohne Überschrift"}
                        </span>
                        <span className={styles.compareBadges}>
                          {entryBadges(entry).map((kind) => (
                            <span
                              key={kind}
                              className={`${styles.compareBadge} ${
                                kind === "uncertain"
                                  ? styles.compareBadgeUncertain
                                  : ""
                              }`}
                            >
                              {KIND_LABELS[kind]}
                            </span>
                          ))}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </aside>

            <article className={styles.compareDetail}>
              {!selected ? (
                <p className={styles.compareEmpty}>
                  Keine Norm für die Gegenüberstellung ausgewählt.
                </p>
              ) : (
                <>
                  <header className={styles.compareDetailHeader}>
                    <div>
                      <p className={styles.normType}>
                        {legalProvisionTypeLabel(
                          selected.next?.provision_type ??
                            selected.previous?.provision_type ??
                            "",
                        )}
                      </p>
                      <h3>{entryTitle(selected)}</h3>
                    </div>
                    <span className={styles.compareBadges}>
                      {entryBadges(selected).map((kind) => (
                        <span
                          key={kind}
                          className={`${styles.compareBadge} ${
                            kind === "uncertain"
                              ? styles.compareBadgeUncertain
                              : ""
                          }`}
                        >
                          {KIND_LABELS[kind]}
                        </span>
                      ))}
                    </span>
                  </header>
                  {selected.warning && (
                    <p className={styles.warningNotice} role="alert">
                      <FileWarning aria-hidden="true" className="h-4 w-4" />
                      {selected.warning}
                    </p>
                  )}
                  <div className={styles.compareColumns}>
                    <section
                      className={styles.comparePane}
                      aria-label="Frühere Fassung"
                    >
                      <header className={styles.comparePaneHeader}>
                        <span>Frühere Fassung</span>
                        <strong>
                          {selected.previousLabel || "Nicht enthalten"}
                        </strong>
                      </header>
                      <CompareText entry={selected} side="previous" />
                    </section>
                    <section
                      className={styles.comparePane}
                      aria-label="Spätere Fassung"
                    >
                      <header className={styles.comparePaneHeader}>
                        <span>Spätere Fassung</span>
                        <strong>{selected.nextLabel || "Nicht enthalten"}</strong>
                      </header>
                      <CompareText entry={selected} side="next" />
                    </section>
                  </div>
                </>
              )}
            </article>
          </div>
        </>
      )}
    </section>
  );
}
