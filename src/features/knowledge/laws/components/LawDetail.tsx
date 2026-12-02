import { useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  ExternalLink,
  Link2,
  Loader2,
  Pencil,
  Plus,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useActionPermission } from "@/hooks/useActionPermission";
import { useLaw, useLawKnowledge } from "../hooks";
import type {
  KnowledgeLawAssignResult,
  LawKnowledgeItem,
} from "../types";
import {
  LAW_KNOWLEDGE_STATUS_LABELS,
  lawJurisdictionLabel,
  lawProvisionLabel,
  type LawKnowledgeStatus,
  type LawProvisionMode,
} from "../logic";
import { LawEditDialog } from "./LawEditDialog";
import { LawKnowledgeAssignDialog } from "./LawKnowledgeAssignDialog";
import { AskQuestionDialog } from "../../components/AskQuestionDialog";
import { KnowledgeQuestionRow } from "../../components/KnowledgeQuestionRow";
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
            {lawProvisionLabel(link.provision_reference)}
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

export function LawDetail({ lawId }: { lawId: string }) {
  const navigate = useNavigate();
  const law = useLaw(lawId);
  const { allowed: canManage } = useActionPermission("knowledge.manage");
  const { allowed: canWrite } = useActionPermission("knowledge.write");
  const [editing, setEditing] = useState(false);
  const [asking, setAsking] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const [actionNotice, setActionNotice] = useState("");
  const editButton = useRef<HTMLButtonElement>(null);
  const askButton = useRef<HTMLButtonElement>(null);
  const assignButton = useRef<HTMLButtonElement>(null);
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

  const filtered =
    provisionSelection !== ALL_PROVISIONS || status !== "";
  const countValue = (value: number) =>
    knowledge.isPending || knowledge.isError ? "–" : value;

  return (
    <section className={styles.detail} aria-label="Gesetzesdetail">
      <Link className={styles.back} to="/wissen?ansicht=gesetze">
        <ArrowLeft aria-hidden="true" className="h-4 w-4" />
        Zurück zum Gesetzeskatalog
      </Link>

      {law.isPending ? (
        <p className={styles.loading} role="status">
          Gesetz wird geladen …
        </p>
      ) : law.isError ? (
        <div className={styles.error} role="alert">
          <p>Das Gesetz konnte nicht geladen werden.</p>
          <Button
            className={workspaceStyles.button}
            variant="outline"
            onClick={() => void law.refetch()}
          >
            Erneut versuchen
          </Button>
        </div>
      ) : !law.data ? (
        <div className={styles.emptyState}>
          <h2>Gesetz nicht verfügbar</h2>
          <p>
            Der Eintrag existiert nicht oder du hast keinen Zugriff darauf.
          </p>
          <Link className={styles.textLink} to="/wissen?ansicht=gesetze">
            Zum Gesetzeskatalog
          </Link>
        </div>
      ) : (
        <>
          <header className={styles.header}>
            <div className={styles.titleBlock}>
              <div className={styles.titleLine}>
                <h1 id="law-detail-heading" className={styles.title}>
                  {law.data.title}
                </h1>
                <span className={workspaceStyles.badge}>
                  {law.data.short_title}
                </span>
                {law.data.archived_at && (
                  <span
                    className={`${workspaceStyles.badge} ${styles.archivedBadge}`}
                  >
                    Archiviert
                  </span>
                )}
              </div>
              <p className={styles.jurisdiction}>
                Geltungsbereich: {lawJurisdictionLabel(law.data.jurisdiction)}
              </p>
              {law.data.official_url ? (
                <a
                  className={styles.officialLink}
                  href={law.data.official_url}
                  target="_blank"
                  rel="noreferrer noopener"
                >
                  Amtlichen Gesetzestext öffnen
                  <ExternalLink aria-hidden="true" className="h-4 w-4" />
                </a>
              ) : (
                <p className={styles.noOfficialLink}>
                  Kein amtlicher Gesetzestext hinterlegt.
                </p>
              )}
              {law.data.description.trim() && (
                <p className={styles.description}>{law.data.description}</p>
              )}
            </div>
            <div className={styles.headerActions}>
              {canWrite && !law.data.archived_at && (
                <>
                  <Button
                    ref={askButton}
                    className={`${workspaceStyles.button} ${styles.editButton}`}
                    onClick={() => {
                      setActionNotice("");
                      setAsking(true);
                    }}
                  >
                    <Plus aria-hidden="true" className="h-4 w-4" />
                    Wissensfrage stellen
                  </Button>
                  <Button
                    ref={assignButton}
                    className={`${workspaceStyles.button} ${styles.editButton}`}
                    variant="outline"
                    onClick={() => {
                      setActionNotice("");
                      setAssigning(true);
                    }}
                  >
                    <Link2 aria-hidden="true" className="h-4 w-4" />
                    Bestehendes Wissen zuordnen
                  </Button>
                </>
              )}
              {canManage && !law.data.archived_at && (
                <Button
                  ref={editButton}
                  className={`${workspaceStyles.button} ${styles.editButton}`}
                  variant="outline"
                  onClick={() => setEditing(true)}
                >
                  <Pencil aria-hidden="true" className="h-4 w-4" />
                  Bearbeiten
                </Button>
              )}
            </div>
          </header>

          {actionNotice && (
            <p className={styles.actionNotice} role="status">
              {actionNotice}
            </p>
          )}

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
            <strong>Wichtig zur Einordnung:</strong> „Aktuell geprüft“ bezieht
            sich auf die fachliche Prüfung der Wissensantwort. Der hinterlegte
            Rechtsstand ist keine automatische Bestätigung, dass der
            Gesetzestext heute noch unverändert gilt; prüfe ihn bei Bedarf am
            amtlichen Gesetzestext.
          </p>

          <div className={styles.toolbar}>
            <h2 className={styles.sectionHeading}>
              Zugeordnete Wissenseinträge
            </h2>
            <div className={styles.filters} aria-label="Wissenseinträge filtern">
              <label className={styles.filterLabel}>
                <span>Norm</span>
                <select
                  className={`${workspaceStyles.select} ${styles.select}`}
                  aria-label="Nach Norm filtern"
                  value={provisionSelection}
                  onChange={(event) =>
                    setProvisionSelection(event.target.value)
                  }
                >
                  <option value={ALL_PROVISIONS}>Alle Normen</option>
                  <option value={NO_PROVISION}>
                    Allgemeiner Gesetzesbezug ohne Paragraph
                  </option>
                  {knowledge.provisions.map((value) => (
                    <option
                      key={value}
                      value={`${PROVISION_PREFIX}${value}`}
                    >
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
                {Math.max(
                  0,
                  knowledge.totalCount - knowledge.items.length,
                )}{" "}
                weitere)
              </Button>
            </div>
          )}

          {editing && (
            <LawEditDialog
              mode="edit"
              law={law.data}
              onClose={() => setEditing(false)}
              onSaved={() => setEditing(false)}
              onReturnFocus={() => editButton.current?.focus()}
            />
          )}
          {asking && (
            <AskQuestionDialog
              initialQuestion=""
              lawContext={{
                id: law.data.id,
                title: law.data.title,
                shortTitle: law.data.short_title,
              }}
              onClose={() => setAsking(false)}
              onCreated={(id) => {
                setAsking(false);
                navigate(knowledgeQuestionPath(id));
              }}
              onReturnFocus={() => askButton.current?.focus()}
            />
          )}
          {assigning && (
            <LawKnowledgeAssignDialog
              law={law.data}
              onClose={() => setAssigning(false)}
              onAssigned={(result: KnowledgeLawAssignResult) => {
                setAssigning(false);
                setActionNotice(
                  result.skipped.length > 0
                    ? `${result.assigned.length} ${result.assigned.length === 1 ? "Zuordnung wurde" : "Zuordnungen wurden"} angelegt; ${result.skipped.length} ${result.skipped.length === 1 ? "Eintrag war" : "Einträge waren"} bereits vorhanden oder nicht mehr verfügbar.`
                    : `${result.assigned.length} ${result.assigned.length === 1 ? "Zuordnung wurde" : "Zuordnungen wurden"} angelegt.`,
                );
              }}
              onReturnFocus={() => assignButton.current?.focus()}
            />
          )}
        </>
      )}
    </section>
  );
}
