import { useRef, useState } from "react";
import {
  Link,
  useNavigate,
  useSearchParams,
} from "react-router-dom";
import {
  ArrowLeft,
  ExternalLink,
  Link2,
  Plus,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useActionPermission } from "@/hooks/useActionPermission";
import type {
  KnowledgeLawAssignResult,
  LegalActSummary,
} from "../types";
import {
  LAW_DETAIL_TAB_PARAM,
  LAW_PROCEEDING_LEGISLATURE_PARAM,
  LAW_PROCEEDING_RELATION_PARAM,
  normalizeLawDetailTab,
  readLawProceedingFilters,
} from "../proceedings";
import type { LawDetailTab, LawProceedingFilters } from "../proceedings";
import {
  LAW_CHRONOLOGY_FROM_PARAM,
  LAW_CHRONOLOGY_KIND_PARAM,
  LAW_CHRONOLOGY_PROVISION_PARAM,
  LAW_CHRONOLOGY_TO_PARAM,
  readLawChronologyFilters,
} from "../chronology";
import type { LawChronologyFilters } from "../chronology";
import { lawJurisdictionLabel } from "../logic";
import { knowledgeQuestionPath } from "../../logic";
import { AskQuestionDialog } from "../../components/AskQuestionDialog";
import { LawChronologyPanel } from "./LawChronologyPanel";
import { LawKnowledgeAssignDialog } from "./LawKnowledgeAssignDialog";
import { LawKnowledgeOverview } from "./LawKnowledgeOverview";
import { LawProceedingsPanel } from "./LawProceedingsPanel";
import { LawTopicsPanel } from "./LawTopicsPanel";
import { LegalWatchButton } from "./LegalWatchButton";
import { LawTextReader } from "./LawTextReader";
import { LawTextVersionControls } from "./LawTextVersionControls";
import workspaceStyles from "../../components/KnowledgeWorkspace.module.css";
import styles from "./LawDetail.module.css";

/**
 * Zentrale Vorschriften werden ohne lokale laws-Kopie gelesen. Wissensfragen,
 * Zuordnungen und die Chronik hängen deshalb direkt am veröffentlichten
 * Rechtsakt und bleiben für alle Büros gleichzeitig lesbar.
 */
export function CentralLawDetail({
  lawId,
  act,
}: {
  lawId: string;
  act: LegalActSummary;
}) {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const abbreviation = act.official_abbreviation || act.short_title;
  const tabParam = params.get(LAW_DETAIL_TAB_PARAM);
  const tab: LawDetailTab = tabParam
    ? normalizeLawDetailTab(tabParam)
    : "gesetzestext";
  const chronologyFilters = readLawChronologyFilters(params);
  const proceedingFilters = readLawProceedingFilters(params);
  const { allowed: canWrite } = useActionPermission("knowledge.write");
  const { allowed: canCreateTask } = useActionPermission("tasks.create");
  const archived = Boolean(act.archived_at);
  const canContribute = canWrite && !archived;
  const [asking, setAsking] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const [actionNotice, setActionNotice] = useState("");
  const [readingMode, setReadingMode] = useState(false);
  const askButton = useRef<HTMLButtonElement>(null);
  const assignButton = useRef<HTMLButtonElement>(null);

  const changeTab = (next: LawDetailTab) => {
    const nextParams = new URLSearchParams(params);
    nextParams.set(LAW_DETAIL_TAB_PARAM, next);
    setParams(nextParams);
  };

  const changeProceedingFilters = (next: LawProceedingFilters) => {
    const nextParams = new URLSearchParams(params);
    nextParams.set(LAW_DETAIL_TAB_PARAM, "vorgaenge");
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

  return (
    <section
      className={styles.detail}
      data-reading={readingMode ? "true" : undefined}
      aria-label="Zentrales Gesetz"
    >
      <Link
        className={styles.back}
        to="/wissen?ansicht=gesetze"
      >
        <ArrowLeft aria-hidden="true" className="h-4 w-4" />
        Zurück zu den zentralen Gesetzen
      </Link>

      <header className={styles.header}>
        <div className={styles.titleBlock}>
          <div className={styles.titleLine}>
            <h1 id="law-detail-heading" className={styles.title}>
              {act.title}
            </h1>
            <span className={workspaceStyles.badge}>{abbreviation}</span>
            <span
              className={`${workspaceStyles.badge} ${styles.centralOnlyBadge}`}
            >
              Zentral
            </span>
          </div>
          <p className={styles.jurisdiction}>
            Geltungsbereich: {lawJurisdictionLabel(act.jurisdiction)}
          </p>
          {act.official_reference && (
            <p className={styles.jurisdiction}>
              Amtliche Fundstelle: {act.official_reference}
            </p>
          )}
          {act.source_url ? (
            <a
              className={styles.officialLink}
              href={act.source_url}
              target="_blank"
              rel="noreferrer noopener"
            >
              Zentralen Gesetzestext öffnen
              <ExternalLink aria-hidden="true" className="h-4 w-4" />
            </a>
          ) : (
            <p className={styles.noOfficialLink}>
              Kein amtlicher Gesetzestext hinterlegt.
            </p>
          )}
          {archived && (
            <p className={styles.archivedNotice}>
              Diese Vorschrift ist archiviert. Sie bleibt mit ihren Fassungen
              und den bestehenden Wissensbezügen lesbar, neue Wissensfragen und
              Zuordnungen sind jedoch nicht mehr möglich.
            </p>
          )}
          <div className="mt-3">
            <LegalWatchButton legalActId={lawId} disabled={archived} />
          </div>
          {tab === "gesetzestext" && (
            <LawTextVersionControls
              legalActId={lawId}
              params={params}
              onParamsChange={setParams}
              className={styles.headerVersionControls}
            />
          )}
        </div>
      </header>

      {!readingMode && (
        <LawTopicsPanel lawId={lawId} canWrite={canContribute} />
      )}

      <div className={styles.centralActions}>
        {canContribute && (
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
      </div>

      {actionNotice && (
        <p className={styles.actionNotice} role="status">
          {actionNotice}
        </p>
      )}

      <div className={styles.tabs} role="tablist" aria-label="Zentrales Gesetz">
        <button
          type="button"
          role="tab"
          id="law-tab-fachwissen"
          className={`${styles.tab} ${tab === "fachwissen" ? styles.tabActive : ""}`}
          aria-selected={tab === "fachwissen"}
          aria-controls={tab === "fachwissen" ? "law-panel-fachwissen" : undefined}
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
          aria-controls={tab === "chronik" ? "law-panel-chronik" : undefined}
          onClick={() => changeTab("chronik")}
        >
          Chronik
        </button>
      </div>

      {tab === "fachwissen" && (
        <LawKnowledgeOverview lawId={act.id} params={params} />
      )}

      {tab === "gesetzestext" && (
        <div
          role="tabpanel"
          id="law-panel-gesetzestext"
          aria-labelledby="law-tab-gesetzestext"
        >
          <LawTextReader
            lawId={lawId}
            lawTitle={act.title}
            lawShortTitle={abbreviation}
            legalActId={lawId}
            legalAct={act}
            officialUrl={act.source_url}
            params={params}
            onParamsChange={setParams}
            canWrite={canContribute}
            canCreateTask={canCreateTask}
            knowledgeEnabled
            readingMode={readingMode}
            onReadingModeChange={setReadingMode}
          />
        </div>
      )}

      {tab === "vorgaenge" && (
        <LawProceedingsPanel
          law={{
            id: act.id,
            title: act.title,
            short_title: abbreviation,
            archived_at: act.archived_at,
          }}
          canWrite={canWrite}
          filters={proceedingFilters}
          onFiltersChange={changeProceedingFilters}
        />
      )}

      {tab === "chronik" && (
        <LawChronologyPanel
          law={{ id: act.id }}
          filters={chronologyFilters}
          onFiltersChange={changeChronologyFilters}
        />
      )}

      {asking && (
        <AskQuestionDialog
          initialQuestion=""
          lawContext={{
            id: act.id,
            title: act.title,
            shortTitle: abbreviation,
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
          law={{
            id: act.id,
            title: act.title,
            short_title: abbreviation,
          }}
          legalActId={act.id}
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
    </section>
  );
}
