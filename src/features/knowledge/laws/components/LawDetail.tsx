import { useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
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
import { useLaw, useLawKnowledge, useLegalAct } from "../hooks";
import type {
  KnowledgeLawAssignResult,
  LawKnowledgeItem,
} from "../types";
import {
  LAW_KNOWLEDGE_STATUS_LABELS,
  knowledgeLawLinkLabel,
  lawJurisdictionLabel,
  type LawKnowledgeStatus,
  type LawProvisionMode,
} from "../logic";
import {
  LAW_DETAIL_TAB_PARAM,
  LAW_PROCEEDING_LEGISLATURE_PARAM,
  LAW_PROCEEDING_RELATION_PARAM,
  normalizeLawDetailTab,
  readLawProceedingFilters,
} from "../proceedings";
import type {
  LawDetailTab,
  LawProceedingFilters,
} from "../proceedings";
import {
  LAW_CHRONOLOGY_FROM_PARAM,
  LAW_CHRONOLOGY_KIND_PARAM,
  LAW_CHRONOLOGY_PROVISION_PARAM,
  LAW_CHRONOLOGY_TO_PARAM,
  readLawChronologyFilters,
} from "../chronology";
import type { LawChronologyFilters } from "../chronology";
import { CentralLawDetail } from "./CentralLawDetail";
import { LawChronologyPanel } from "./LawChronologyPanel";
import { LawEditDialog } from "./LawEditDialog";
import { LawKnowledgeAssignDialog } from "./LawKnowledgeAssignDialog";
import { LawProceedingsPanel } from "./LawProceedingsPanel";
import { LawTextReader } from "./LawTextReader";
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

export function LawDetail({ lawId }: { lawId: string }) {
  const law = useLaw(lawId);
  const centralAct = useLegalAct(law.data ? undefined : lawId);

  if (!law.isPending && !law.isError && !law.data && centralAct.data) {
    return <CentralLawDetail lawId={lawId} act={centralAct.data} />;
  }

  return <LocalLawDetail lawId={lawId} law={law} />;
}

function LocalLawDetail({
  lawId,
  law,
}: {
  lawId: string;
  law: ReturnType<typeof useLaw>;
}) {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = normalizeLawDetailTab(params.get(LAW_DETAIL_TAB_PARAM));
  const proceedingFilters = readLawProceedingFilters(params);
  const chronologyFilters = readLawChronologyFilters(params);
  const legalAct = useLegalAct(law.data?.legal_act_id);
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

  const changeTab = (next: LawDetailTab) => {
    const nextParams = new URLSearchParams(params);
    if (next === "fachwissen") {
      nextParams.delete(LAW_DETAIL_TAB_PARAM);
    } else {
      nextParams.set(LAW_DETAIL_TAB_PARAM, next);
    }
    setParams(nextParams);
  };

  const changeChronologyFilters = (next: LawChronologyFilters) => {
    const nextParams = new URLSearchParams(params);
    nextParams.set(LAW_DETAIL_TAB_PARAM, "chronik");
    if (next.kind === "all") nextParams.delete(LAW_CHRONOLOGY_KIND_PARAM);
    else nextParams.set(LAW_CHRONOLOGY_KIND_PARAM, next.kind);
    if (!next.from) nextParams.delete(LAW_CHRONOLOGY_FROM_PARAM);
    else nextParams.set(LAW_CHRONOLOGY_FROM_PARAM, next.from);
    if (!next.to) nextParams.delete(LAW_CHRONOLOGY_TO_PARAM);
    else nextParams.set(LAW_CHRONOLOGY_TO_PARAM, next.to);
    if (!next.provision) nextParams.delete(LAW_CHRONOLOGY_PROVISION_PARAM);
    else nextParams.set(LAW_CHRONOLOGY_PROVISION_PARAM, next.provision);
    setParams(nextParams);
  };

  const changeProceedingFilters = (next: LawProceedingFilters) => {
    const nextParams = new URLSearchParams(params);
    if (next.legislature === null) {
      nextParams.delete(LAW_PROCEEDING_LEGISLATURE_PARAM);
    } else {
      nextParams.set(
        LAW_PROCEEDING_LEGISLATURE_PARAM,
        String(next.legislature),
      );
    }
    if (next.relationType === null) {
      nextParams.delete(LAW_PROCEEDING_RELATION_PARAM);
    } else {
      nextParams.set(LAW_PROCEEDING_RELATION_PARAM, next.relationType);
    }
    setParams(nextParams);
  };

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
              {law.data.legal_act_id && (
                <div
                  className={styles.centralAct}
                  aria-label="Verknüpfte öffentliche Rechtsvorschrift"
                >
                  <Link2 aria-hidden="true" className="h-4 w-4" />
                  <div className={styles.centralActBody}>
                    <p className={styles.centralActLabel}>
                      Verknüpfte öffentliche Rechtsvorschrift
                    </p>
                    {legalAct.isPending ? (
                      <p className={styles.centralActMeta}>
                        Wird geladen …
                      </p>
                    ) : legalAct.isError || !legalAct.data ? (
                      <p className={styles.centralActMeta}>
                        Die verknüpfte Vorschrift konnte nicht geladen werden.
                      </p>
                    ) : (
                      <>
                        <p className={styles.centralActTitle}>
                          {legalAct.data.title}
                        </p>
                        <p className={styles.centralActMeta}>
                          {legalAct.data.short_title}
                          {legalAct.data.official_abbreviation
                            ? ` · ${legalAct.data.official_abbreviation}`
                            : ""}
                          {" · "}
                          {lawJurisdictionLabel(legalAct.data.jurisdiction)}
                        </p>
                        {legalAct.data.source_url && (
                          <a
                            className={styles.centralActLink}
                            href={legalAct.data.source_url}
                            target="_blank"
                            rel="noreferrer noopener"
                          >
                            Zentralen Gesetzestext öffnen
                            <ExternalLink
                              aria-hidden="true"
                              className="h-3.5 w-3.5"
                            />
                          </a>
                        )}
                      </>
                    )}
                  </div>
                </div>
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

          <div className={styles.tabs} role="tablist" aria-label="Gesetzesakte">
            <button
              type="button"
              role="tab"
              id="law-tab-fachwissen"
              className={`${styles.tab} ${tab === "fachwissen" ? styles.tabActive : ""}`}
              aria-selected={tab === "fachwissen"}
              aria-controls={
                tab === "fachwissen" ? "law-panel-fachwissen" : undefined
              }
              onClick={() => changeTab("fachwissen")}
            >
              Fachwissen
            </button>
            <button
              type="button"
              role="tab"
              id="law-tab-gesetzestext"
              className={`${styles.tab} ${tab === "gesetzestext" ? styles.tabActive : ""}`}
              aria-selected={tab === "gesetzestext"}
              aria-controls={
                tab === "gesetzestext" ? "law-panel-gesetzestext" : undefined
              }
              onClick={() => changeTab("gesetzestext")}
            >
              Gesetzestext
            </button>
            <button
              type="button"
              role="tab"
              id="law-tab-vorgaenge"
              className={`${styles.tab} ${tab === "vorgaenge" ? styles.tabActive : ""}`}
              aria-selected={tab === "vorgaenge"}
              aria-controls={
                tab === "vorgaenge" ? "law-panel-vorgaenge" : undefined
              }
              onClick={() => changeTab("vorgaenge")}
            >
              Parlamentarische Vorgänge
            </button>
            <button
              type="button"
              role="tab"
              id="law-tab-chronik"
              className={`${styles.tab} ${tab === "chronik" ? styles.tabActive : ""}`}
              aria-selected={tab === "chronik"}
              aria-controls={
                tab === "chronik" ? "law-panel-chronik" : undefined
              }
              onClick={() => changeTab("chronik")}
            >
              Chronik
            </button>
          </div>

          <div
            role="tabpanel"
            id="law-panel-fachwissen"
            aria-labelledby="law-tab-fachwissen"
            hidden={tab !== "fachwissen"}
          >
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
          </div>

          {tab === "gesetzestext" && (
            <div
              role="tabpanel"
              id="law-panel-gesetzestext"
              aria-labelledby="law-tab-gesetzestext"
            >
              <LawTextReader
                lawId={law.data.id}
                lawTitle={law.data.title}
                lawShortTitle={law.data.short_title}
                canWrite={canWrite && !law.data.archived_at}
                legalActId={law.data.legal_act_id}
                legalAct={legalAct.data ?? null}
                officialUrl={law.data.official_url}
                params={params}
                onParamsChange={setParams}
              />
            </div>
          )}

          {tab === "vorgaenge" && (
            <LawProceedingsPanel
              law={law.data}
              canWrite={canWrite}
              filters={proceedingFilters}
              onFiltersChange={changeProceedingFilters}
            />
          )}

          {tab === "chronik" && (
            <LawChronologyPanel
              law={law.data}
              filters={chronologyFilters}
              onFiltersChange={changeChronologyFilters}
            />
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
