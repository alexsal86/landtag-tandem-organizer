import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLawKnowledge } from "../hooks";
import { readLawTextUrl } from "../reader";
import type { LawKnowledgeItem } from "../types";
import {
  LAW_KNOWLEDGE_STATUS_LABELS,
  knowledgeLawLinkLabel,
  type LawKnowledgeStatus,
  type LawProvisionMode,
} from "../logic";
import { KnowledgeQuestionRow } from "../../components/KnowledgeQuestionRow";
import { LawChangeImpacts } from "./LawChangeImpacts";
import { formatKnowledgeCalendarDate } from "../../components/presentation";
import { knowledgeQuestionPath } from "../../logic";
import workspaceStyles from "../../components/KnowledgeWorkspace.module.css";
import styles from "./LawDetail.module.css";

const ALL_PROVISIONS = "all";
const NO_PROVISION = "none";
const PROVISION_PREFIX = "provision:";

type ProvisionSelection = typeof ALL_PROVISIONS | typeof NO_PROVISION | string;

function provisionModeFor(selection: ProvisionSelection): LawProvisionMode {
  if (selection === ALL_PROVISIONS) return "all";
  if (selection === NO_PROVISION) return "none";
  return "exact";
}

function provisionFor(selection: ProvisionSelection): string {
  return selection.startsWith(PROVISION_PREFIX)
    ? selection.slice(PROVISION_PREFIX.length)
    : "";
}

function StatCard({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: number | string;
  hint: string;
  tone?: "verified" | "warning";
}) {
  return (
    <div className={styles.statCard} role="listitem">
      <span
        className={`${styles.statValue} ${tone === "verified" ? styles.statVerified : ""} ${tone === "warning" ? styles.statWarning : ""}`}
      >
        {value}
      </span>
      <span className={styles.statLabel}>{label}</span>
      <span className={styles.statHint}>{hint}</span>
    </div>
  );
}

function LinkMeta({ item }: { item: LawKnowledgeItem }) {
  const links = item.links ?? [];
  if (links.length === 0) return null;
  return (
    <div
      className={styles.linkMeta}
      aria-label={`Gesetzesbezüge zu ${item.title}`}
    >
      {links.map((link) => (
        <span className={styles.linkItem} key={link.id}>
          <span className={styles.linkProvision}>
            {knowledgeLawLinkLabel({
              provisionReference: link.provision_reference,
              legalProvisionId: link.legal_provision_id,
              legalProvisionVersionId: link.legal_provision_version_id,
              provisionLabel: link.provision_label,
            })}
            {link.legal_provision_version_id && link.version_label
              ? ` · ${link.version_label}`
              : ""}
          </span>
          <span className={styles.linkAsOf}>
            Rechtsstand:{" "}
            {link.legal_as_of
              ? formatKnowledgeCalendarDate(link.legal_as_of)
              : "nicht hinterlegt"}
          </span>
        </span>
      ))}
    </div>
  );
}

/**
 * Wissensübersicht eines zentralen Rechtsakts. Die Abfrage liefert nur die
 * Wissenseinträge des aktiven Büros; der Rechtsakt selbst ist schreibgeschützt.
 */
export function LawKnowledgeOverview({
  lawId,
  params,
}: {
  lawId: string;
  params?: URLSearchParams;
}) {
  const versionId = params ? readLawTextUrl(params).versionId : null;
  const navigate = useNavigate();
  const [provisionSelection, setProvisionSelection] =
    useState<ProvisionSelection>(ALL_PROVISIONS);
  const [status, setStatus] = useState<LawKnowledgeStatus>("");
  const provisionMode = provisionModeFor(provisionSelection);
  const provision = provisionFor(provisionSelection);
  const knowledge = useLawKnowledge(lawId, {
    pageSize: 20,
    provisionMode,
    provision,
    status,
  });

  const filtered = provisionSelection !== ALL_PROVISIONS || status !== "";
  const countValue = (value: number) =>
    knowledge.isPending || knowledge.isError ? "–" : value;

  return (
    <div role="tabpanel" id="law-panel-fachwissen">
      <div
        className={styles.stats}
        role="list"
        aria-label="Kennzahlen zum Gesetz"
      >
        <StatCard
          label="Sichtbare Wissenseinträge"
          value={countValue(knowledge.visibleCount)}
          hint="Alle für dich lesbaren Zuordnungen"
        />
        <StatCard
          label="Aktuell geprüfte Wissenseinträge"
          value={countValue(knowledge.verifiedCount)}
          hint="Fachliche Prüfung der Antwort"
          tone="verified"
        />
        <StatCard
          label="Offene Fragen"
          value={countValue(knowledge.openCount)}
          hint="Noch ohne Antwort"
        />
        <StatCard
          label="Prüfung erforderlich"
          value={countValue(knowledge.needsReviewCount)}
          hint="Antwort prüfen oder erneut bestätigen"
          tone="warning"
        />
      </div>

      <p className={styles.reviewNote}>
        <strong>Wichtig zur Einordnung:</strong> „Aktuell geprüft“ bezieht sich
        auf die fachliche Prüfung der Wissensantwort. Der hinterlegte Rechtsstand
        ist keine automatische Bestätigung, dass der Gesetzestext heute noch
        unverändert gilt; prüfe ihn bei Bedarf am amtlichen Gesetzestext.
      </p>

      <LawChangeImpacts lawId={lawId} versionId={versionId} />

      <div className={styles.toolbar}>
        <h2 className={styles.sectionHeading}>Zugeordnete Wissenseinträge</h2>
        <div className={styles.filters} aria-label="Wissenseinträge filtern">
          <label className={styles.filterLabel}>
            <span>Norm</span>
            <select
              className={`${workspaceStyles.select} ${styles.select}`}
              aria-label="Nach Norm filtern"
              value={provisionSelection}
              onChange={(event) => setProvisionSelection(event.target.value)}
            >
              <option value={ALL_PROVISIONS}>Alle Normen</option>
              <option value={NO_PROVISION}>
                Allgemeiner Gesetzesbezug ohne Paragraph
              </option>
              {knowledge.provisions.map((value) => (
                <option key={value} value={`${PROVISION_PREFIX}${value}`}>
                  {value}
                </option>
              ))}
            </select>
          </label>
          <label className={styles.filterLabel}>
            <span>Wissensstatus</span>
            <select
              className={`${workspaceStyles.select} ${styles.select}`}
              aria-label="Nach Wissensstatus filtern"
              value={status}
              onChange={(event) =>
                setStatus(event.target.value as LawKnowledgeStatus)
              }
            >
              <option value="">Alle Wissensstatus</option>
              <option value="open">
                {LAW_KNOWLEDGE_STATUS_LABELS.open}
              </option>
              <option value="unverified">
                {LAW_KNOWLEDGE_STATUS_LABELS.unverified}
              </option>
              <option value="verified">
                {LAW_KNOWLEDGE_STATUS_LABELS.verified}
              </option>
              <option value="needs_review">
                {LAW_KNOWLEDGE_STATUS_LABELS.needs_review}
              </option>
            </select>
          </label>
        </div>
      </div>

      <p className={styles.resultCount} role="status">
        {knowledge.isPending
          ? "Wissenseinträge werden geladen …"
          : knowledge.isError
            ? "Wissenseinträge konnten nicht geladen werden."
            : filtered
              ? `${knowledge.totalCount} von ${knowledge.visibleCount} sichtbaren ${knowledge.visibleCount === 1 ? "Eintrag" : "Einträgen"}`
              : `${knowledge.totalCount} ${knowledge.totalCount === 1 ? "Eintrag" : "Einträge"}`}
      </p>

      {knowledge.isError ? (
        <div className={styles.error} role="alert">
          <p>Die Wissenseinträge konnten nicht geladen werden.</p>
          <Button
            className={workspaceStyles.button}
            variant="outline"
            onClick={() => void knowledge.refetch()}
          >
            Erneut versuchen
          </Button>
        </div>
      ) : knowledge.isPending ? (
        <p className={styles.loading} role="status">
          <Loader2
            aria-hidden="true"
            className="mr-2 inline h-4 w-4 animate-spin"
          />
          Wissenseinträge werden geladen …
        </p>
      ) : knowledge.items.length > 0 ? (
        <div className={styles.knowledgeList}>
          {knowledge.items.map((item) => (
            <div className={styles.knowledgeItem} key={item.id}>
              <KnowledgeQuestionRow
                question={item}
                showAvatar
                onOpen={() => navigate(knowledgeQuestionPath(item.id))}
              />
              <LinkMeta item={item} />
            </div>
          ))}
        </div>
      ) : (
        <div className={styles.emptyState}>
          <h2>
            {filtered
              ? "Keine Wissenseinträge für diese Filter"
              : "Noch keine Wissenseinträge"}
          </h2>
          <p>
            {filtered
              ? "Passe die Norm oder den Wissensstatus an, um weitere Einträge zu sehen."
              : "Sobald Wissenseinträge mit diesem Gesetz verknüpft werden, erscheinen sie hier."}
          </p>
          {filtered && (
            <Button
              className={`${workspaceStyles.button} ${styles.resetButton}`}
              variant="outline"
              onClick={() => {
                setProvisionSelection(ALL_PROVISIONS);
                setStatus("");
              }}
            >
              Filter zurücksetzen
            </Button>
          )}
        </div>
      )}

      {knowledge.hasNextPage && (
        <div className={styles.pagination}>
          <Button
            className={workspaceStyles.button}
            variant="outline"
            disabled={knowledge.isFetching}
            onClick={() => void knowledge.fetchNextPage()}
          >
            Mehr laden (
            {Math.max(0, knowledge.totalCount - knowledge.items.length)} weitere)
          </Button>
        </div>
      )}
    </div>
  );
}
