import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowLeftRight,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  Clipboard,
  ExternalLink,
  FileWarning,
  Link2,
  Loader2,
  Plus,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  useLawProvisionKnowledgeCounts,
  useLegalActVersion,
  useLegalActVersions,
} from "../hooks";
import type {
  KnowledgeLawAssignResult,
  LawProvisionKnowledgeCount,
  LegalActSummary,
  LegalActVersionSummary,
} from "../types";
import {
  buildLawTextTree,
  defaultLawTextProvision,
  defaultLawTextVersion,
  findLawTextProvision,
  flattenLawTextTree,
  isLawTextVersionCurrent,
  lawTextPath,
  lawTextProvisionTitle,
  lawTextVersionAtDate,
  legalCompletenessLabel,
  legalDateLabel,
  legalVersionKindLabel,
  legalVersionOptionLabel,
  legalVersionPeriodLabel,
  legalVersionStatusLabel,
  legalVerificationLabel,
  normalizeLawTextDate,
  parseLegalProvisionParagraphs,
  promulgatedFutureVersions,
  readLawTextCutoffDate,
  readLawTextUrl,
  searchLawTextProvisions,
  withLawTextCutoffDate,
  withLawTextUrlParams,
  type LawTextSearchMatch,
  type LawTextTreeNode,
} from "../reader";
import { compareLawTextDocuments } from "../compare";
import {
  lawProvisionActionContext,
  lawProvisionKnowledgeCountLabel,
} from "../provisionActions";
import { knowledgeQuestionPath } from "../../logic";
import { AskQuestionDialog } from "../../components/AskQuestionDialog";
import { LawProvisionKnowledge } from "./LawProvisionKnowledge";
import { LawKnowledgeAssignDialog } from "./LawKnowledgeAssignDialog";
import {
  buildLawSelectionExcerpt,
  type LawTextSelectionExcerpt,
} from "../selection";
import { LawTextComparison as LawTextComparisonView } from "./LawTextComparison";
import workspaceStyles from "../../components/KnowledgeWorkspace.module.css";
import styles from "./LawDetail.module.css";

interface LawTextReaderProps {
  lawId: string;
  lawTitle: string;
  lawShortTitle?: string;
  canWrite?: boolean;
  legalActId: string | null;
  legalAct: LegalActSummary | null;
  officialUrl: string | null;
  params: URLSearchParams;
  onParamsChange: (params: URLSearchParams) => void;
  knowledgeEnabled?: boolean;
  knowledgeScope?: "law" | "legal_act";
}

function treeContainsKey(node: LawTextTreeNode, key: string): boolean {
  return (
    node.provision.canonical_key === key ||
    node.children.some((child) => treeContainsKey(child, key))
  );
}

function TocItem({
  node,
  lawId,
  versionId,
  selectedKey,
  depth,
  counts,
  onNavigate,
}: {
  node: LawTextTreeNode;
  lawId: string;
  versionId: string;
  selectedKey: string | null;
  depth: number;
  counts: ReadonlyMap<string, LawProvisionKnowledgeCount>;
  onNavigate: () => void;
}) {
  const provision = node.provision;
  const hasChildren = node.children.length > 0;
  const [expanded, setExpanded] = useState(
    depth === 0 || Boolean(selectedKey && treeContainsKey(node, selectedKey)),
  );
  const selected = provision.canonical_key === selectedKey;
  const count = counts.get(provision.provision_id);
  const countLabel = lawProvisionKnowledgeCountLabel(count);
  const title = provision.heading
    ? `${provision.label} ${provision.heading}`
    : provision.label;

  useEffect(() => {
    if (selectedKey && treeContainsKey(node, selectedKey)) {
      setExpanded(true);
    }
  }, [node, selectedKey]);

  return (
    <li className={styles.tocItem}>
      <div className={styles.tocNodeRow}>
        {hasChildren ? (
          <button
            type="button"
            className={styles.tocExpand}
            aria-expanded={expanded}
            aria-label={`${title} ${expanded ? "einklappen" : "ausklappen"}`}
            onClick={() => setExpanded((open) => !open)}
          >
            {expanded ? (
              <ChevronDown aria-hidden="true" className="h-3.5 w-3.5" />
            ) : (
              <ChevronRight aria-hidden="true" className="h-3.5 w-3.5" />
            )}
          </button>
        ) : (
          <span className={styles.tocExpandPlaceholder} aria-hidden="true" />
        )}
        <Link
          className={`${styles.tocLink} ${selected ? styles.tocLinkSelected : ""}`}
          to={lawTextPath(lawId, {
            versionId,
            normKey: provision.canonical_key,
          })}
          aria-current={selected ? "page" : undefined}
          onClick={onNavigate}
        >
          <span className={styles.tocLabel}>{provision.label}</span>
          {provision.heading && (
            <span className={styles.tocHeading}>{provision.heading}</span>
          )}
          {countLabel && (
            <span className={styles.tocCounts} aria-label={countLabel}>
              {count && count.visible_count > 0 && (
                <span className={styles.tocCount}>
                  {count.visible_count} Wissen
                </span>
              )}
              {count && count.open_count > 0 && (
                <span className={`${styles.tocCount} ${styles.tocCountOpen}`}>
                  {count.open_count} offen
                </span>
              )}
            </span>
          )}
        </Link>
      </div>
      {hasChildren && expanded && (
        <TocItems
          nodes={node.children}
          lawId={lawId}
          versionId={versionId}
          selectedKey={selectedKey}
          depth={depth + 1}
          counts={counts}
          onNavigate={onNavigate}
        />
      )}
    </li>
  );
}

function TocItems({
  nodes,
  lawId,
  versionId,
  selectedKey,
  depth,
  counts,
  onNavigate,
}: {
  nodes: readonly LawTextTreeNode[];
  lawId: string;
  versionId: string;
  selectedKey: string | null;
  depth: number;
  counts: ReadonlyMap<string, LawProvisionKnowledgeCount>;
  onNavigate: () => void;
}) {
  return (
    <ul className={styles.tocList} data-depth={depth}>
      {nodes.map((node) => (
        <TocItem
          key={node.provision.provision_id}
          node={node}
          lawId={lawId}
          versionId={versionId}
          selectedKey={selectedKey}
          depth={depth}
          counts={counts}
          onNavigate={onNavigate}
        />
      ))}
    </ul>
  );
}

function SearchResults({
  matches,
  lawId,
  versionId,
  onNavigate,
}: {
  matches: readonly LawTextSearchMatch[];
  lawId: string;
  versionId: string;
  onNavigate: () => void;
}) {
  return (
    <ul className={styles.searchResults} aria-label="Suchtreffer im Gesetz">
      {matches.map((match) => (
        <li key={`${match.provision.provision_id}-${match.field}`}>
          <Link
            className={styles.searchResult}
            to={lawTextPath(lawId, {
              versionId,
              normKey: match.provision.canonical_key,
            })}
            onClick={onNavigate}
          >
            <span className={styles.searchResultTitle}>
              {lawTextProvisionTitle(match.provision)}
            </span>
            <span className={styles.searchResultMeta}>{match.field}</span>
            <span className={styles.searchResultSnippet}>{match.snippet}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function EmptyState({
  title,
  text,
  officialUrl,
  sourceUrl,
}: {
  title: string;
  text: string;
  officialUrl: string | null;
  sourceUrl?: string | null;
}) {
  return (
    <div className={styles.readerEmpty}>
      <BookOpen aria-hidden="true" className={styles.emptyIcon} />
      <h2>{title}</h2>
      <p>{text}</p>
      <div className={styles.emptyActions}>
        {officialUrl && (
          <a
            className={styles.externalLink}
            href={officialUrl}
            target="_blank"
            rel="noreferrer noopener"
          >
            Amtlichen Gesetzestext der Akte öffnen
            <ExternalLink aria-hidden="true" className="h-4 w-4" />
          </a>
        )}
        {sourceUrl && (
          <a
            className={styles.externalLink}
            href={sourceUrl}
            target="_blank"
            rel="noreferrer noopener"
          >
            Quelle der öffentlichen Vorschrift öffnen
            <ExternalLink aria-hidden="true" className="h-4 w-4" />
          </a>
        )}
      </div>
    </div>
  );
}

function StatusBadge({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: "neutral" | "ok" | "warning";
}) {
  return (
    <span
      className={`${styles.statusBadge} ${
        tone === "ok"
          ? styles.statusOk
          : tone === "warning"
            ? styles.statusWarning
            : ""
      }`}
    >
      {children}
    </span>
  );
}

function VersionOption({
  version,
}: {
  version: LegalActVersionSummary;
}) {
  return <>{legalVersionOptionLabel(version)}</>;
}

export function LawTextReader({
  lawId,
  lawTitle,
  lawShortTitle = "",
  canWrite = false,
  knowledgeScope = "law",
  legalActId,
  legalAct,
  officialUrl,
  params,
  onParamsChange,
  knowledgeEnabled = true,
}: LawTextReaderProps) {
  const routerNavigate = useNavigate();
  const urlState = readLawTextUrl(params);
  const cutoffDate = readLawTextCutoffDate(params);
  const versions = useLegalActVersions(legalActId);
  const fallbackVersion = defaultLawTextVersion(versions.data ?? []);
  const cutoffVersion = cutoffDate
    ? lawTextVersionAtDate(versions.data ?? [], cutoffDate)
    : null;
  const activeVersionId =
    urlState.versionId ??
    cutoffVersion?.id ??
    (cutoffDate ? null : fallbackVersion?.id ?? null);
  const versionDoc = useLegalActVersion(activeVersionId);
  const [searchQuery, setSearchQuery] = useState("");
  const [tocOpen, setTocOpen] = useState(false);
  const [copyNotice, setCopyNotice] = useState("");
  const [cutoffInput, setCutoffInput] = useState(cutoffDate ?? "");
  const [comparisonOpen, setComparisonOpen] = useState(false);
  const [compareLeftId, setCompareLeftId] = useState<string | null>(null);
  const [compareRightId, setCompareRightId] = useState<string | null>(null);
  const [selectedCompareProvisionId, setSelectedCompareProvisionId] =
    useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const [actionNotice, setActionNotice] = useState("");
  const [selectionExcerpt, setSelectionExcerpt] =
    useState<LawTextSelectionExcerpt | null>(null);
  const [selectionQuestion, setSelectionQuestion] =
    useState<LawTextSelectionExcerpt | null>(null);
  const normTextRef = useRef<HTMLDivElement>(null);
  const askButton = useRef<HTMLButtonElement>(null);
  const assignButton = useRef<HTMLButtonElement>(null);
  const knowledgeCounts = useLawProvisionKnowledgeCounts(
    knowledgeEnabled ? lawId : null,
  );
  const countsByProvision = useMemo(
    () =>
      new Map<string, LawProvisionKnowledgeCount>(
        (knowledgeCounts.data ?? []).map(
          (count): [string, LawProvisionKnowledgeCount] => [
            count.provision_id,
            count,
          ],
        ),
      ),
    [knowledgeCounts.data],
  );
  const compareLeftDoc = useLegalActVersion(compareLeftId);
  const compareRightDoc = useLegalActVersion(compareRightId);
  const comparison = useMemo(
    () =>
      comparisonOpen && compareLeftDoc.data && compareRightDoc.data
        ? compareLawTextDocuments(compareLeftDoc.data, compareRightDoc.data)
        : null,
    [comparisonOpen, compareLeftDoc.data, compareRightDoc.data],
  );
  const comparisonPending =
    comparisonOpen && (compareLeftDoc.isPending || compareRightDoc.isPending);
  const comparisonError =
    comparisonOpen && (compareLeftDoc.isError || compareRightDoc.isError);
  const futureVersions = promulgatedFutureVersions(versions.data ?? []);
  const doc = versionDoc.data;
  const version = doc?.version;
  const tree = useMemo(
    () => buildLawTextTree(doc?.provisions ?? []),
    [doc?.provisions],
  );
  const flat = useMemo(() => flattenLawTextTree(tree), [tree]);
  const defaultProvision = useMemo(
    () => defaultLawTextProvision(tree),
    [tree],
  );
  const requestedProvision = findLawTextProvision(flat, urlState.normKey);
  const selectedProvision = requestedProvision ?? defaultProvision;
  const actionContext =
    selectedProvision && version
      ? lawProvisionActionContext(lawId, selectedProvision, version)
      : null;
  const selectedCount = selectedProvision
    ? countsByProvision.get(selectedProvision.provision_id)
    : undefined;
  const missingRequestedNorm = Boolean(
    urlState.normKey && !requestedProvision,
  );

  const captureTextSelection = () => {
    if (!canWrite || !knowledgeEnabled || !selectedProvision) return;
    const root = normTextRef.current;
    const browserSelection = window.getSelection();
    if (!root || !browserSelection || browserSelection.isCollapsed) return;
    if (browserSelection.rangeCount === 0) return;
    const range = browserSelection.getRangeAt(0);
    if (!root.contains(range.commonAncestorContainer)) return;

    const text = browserSelection.toString().replace(/\s+/g, " ").trim();
    if (!text) {
      setSelectionExcerpt(null);
      return;
    }

    const beforeRange = range.cloneRange();
    beforeRange.selectNodeContents(root);
    beforeRange.setEnd(range.startContainer, range.startOffset);
    const afterRange = range.cloneRange();
    afterRange.selectNodeContents(root);
    afterRange.setStart(range.endContainer, range.endOffset);

    const startElement =
      range.startContainer instanceof Element
        ? range.startContainer
        : range.startContainer.parentElement;
    const paragraphLabel = startElement?.closest("[data-paragraph-label]")
      ?.getAttribute("data-paragraph-label") ?? null;
    const excerpt = buildLawSelectionExcerpt({
      text: text.slice(0, 4000),
      before: beforeRange.toString(),
      after: afterRange.toString(),
      provisionLabel: selectedProvision.label,
      paragraphLabel,
    });
    setSelectionExcerpt(excerpt);
  };
  const searchMatches = useMemo(
    () => searchLawTextProvisions(flat, searchQuery),
    [flat, searchQuery],
  );
  const cleanSearch = searchQuery.trim();
  const sharePath = lawTextPath(lawId, {
    versionId: activeVersionId,
    normKey: selectedProvision?.canonical_key ?? null,
  });
  const shareUrl =
    typeof window === "undefined"
      ? sharePath
      : new URL(sharePath, window.location.origin).toString();

  useEffect(() => {
    setCutoffInput(cutoffDate ?? "");
  }, [cutoffDate]);

  useEffect(() => {
    setSelectionExcerpt(null);
    setSelectionQuestion(null);
  }, [selectedProvision?.provision_id]);

  useEffect(() => {
    if (!urlState.normKey) return;
    const node = document.getElementById("law-text-selected-norm");
    node?.scrollIntoView?.({ block: "start", behavior: "smooth" });
  }, [urlState.normKey, selectedProvision?.provision_id]);

  const navigate = (
    selection: {
      versionId: string | null;
      normKey: string | null;
    },
    options: {
      cutoffDate?: string | null;
      clearCutoff?: boolean;
      closeComparison?: boolean;
    } = {},
  ) => {
    let next = withLawTextUrlParams(params, selection);
    if (options.cutoffDate !== undefined) {
      next = withLawTextCutoffDate(next, options.cutoffDate);
    } else if (options.clearCutoff) {
      next = withLawTextCutoffDate(next, null);
    }
    if (options.closeComparison) setComparisonOpen(false);
    setTocOpen(false);
    onParamsChange(next);
  };

  const applyCutoff = (value: string) => {
    setCutoffInput(value);
    const normalized = normalizeLawTextDate(value);
    if (!normalized) {
      if (!value) {
        navigate(
          { versionId: null, normKey: null },
          { cutoffDate: null, closeComparison: true },
        );
      }
      return;
    }
    if (!versions.data) return;
    const selected = lawTextVersionAtDate(versions.data, normalized);
    navigate(
      { versionId: selected?.id ?? null, normKey: null },
      { cutoffDate: normalized, closeComparison: true },
    );
  };

  const openComparison = () => {
    const candidates = versions.data ?? [];
    if (!activeVersionId || candidates.length < 2) return;
    const other = candidates.find((candidate) => candidate.id !== activeVersionId);
    if (!other) return;
    setCompareLeftId(activeVersionId);
    setCompareRightId(other.id);
    setSelectedCompareProvisionId(null);
    setComparisonOpen(true);
  };

  const closeComparison = () => {
    setComparisonOpen(false);
    setCompareLeftId(null);
    setCompareRightId(null);
    setSelectedCompareProvisionId(null);
  };

  const copyShareLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopyNotice("Link kopiert.");
    } catch {
      setCopyNotice("Link konnte nicht kopiert werden.");
    }
  };

  const openProvisionKnowledge = () => {
    const section = document.getElementById("law-provision-knowledge");
    if (!section) return;
    section.focus({ preventScroll: true });
    section.scrollIntoView?.({ block: "start", behavior: "smooth" });
  };

  if (!legalActId) {
    return (
      <div className={styles.reader}>
        <EmptyState
          title="Noch kein zentraler Gesetzestext verknüpft"
          text="Diese Gesetzesakte ist nicht mit einer öffentlichen Rechtsvorschrift verbunden. Die Akte bleibt vollständig nutzbar; der hinterlegte amtliche Link führt weiterhin zur Quelle."
          officialUrl={officialUrl}
        />
      </div>
    );
  }

  if (versions.isError) {
    return (
      <div className={styles.reader}>
        <div className={styles.readerError} role="alert">
          <FileWarning aria-hidden="true" className="h-5 w-5" />
          <div>
            <h2>Fassungen konnten nicht geladen werden</h2>
            <p>
              Der öffentliche Bestand ist momentan nicht erreichbar. Der
              amtliche Link der Akte bleibt verfügbar.
            </p>
            <Button
              className={workspaceStyles.button}
              variant="outline"
              onClick={() => void versions.refetch()}
            >
              Erneut versuchen
            </Button>
          </div>
        </div>
        {officialUrl && (
          <a
            className={styles.externalLink}
            href={officialUrl}
            target="_blank"
            rel="noreferrer noopener"
          >
            Amtlichen Gesetzestext der Akte öffnen
            <ExternalLink aria-hidden="true" className="h-4 w-4" />
          </a>
        )}
      </div>
    );
  }

  if (versions.isPending && !urlState.versionId) {
    return (
      <div className={styles.reader}>
        <p className={styles.loading} role="status">
          <Loader2 aria-hidden="true" className="mr-2 inline h-4 w-4 animate-spin" />
          Gesetzesfassungen werden geladen …
        </p>
      </div>
    );
  }

  if (!activeVersionId && cutoffDate) {
    return (
      <div className={styles.reader}>
        <EmptyState
          title="Keine Fassung zum Stichtag"
          text={`Für den ${legalDateLabel(cutoffDate)} ist keine veröffentlichte Fassung mit gesichertem Gültigkeitszeitraum vorhanden. Es wird keine Fassung aus einem anderen Zeitraum als Ersatz konstruiert.`}
          officialUrl={officialUrl}
          sourceUrl={legalAct?.source_url}
        />
      </div>
    );
  }

  if (!activeVersionId) {
    return (
      <div className={styles.reader}>
        <EmptyState
          title="Noch keine veröffentlichte Fassung"
          text="Für die verknüpfte öffentliche Rechtsvorschrift ist noch kein veröffentlichter Volltext importiert. Die Zuordnung bleibt bestehen; sobald eine Fassung veröffentlicht ist, erscheint sie hier."
          officialUrl={officialUrl}
          sourceUrl={legalAct?.source_url}
        />
      </div>
    );
  }

  if (versionDoc.isError) {
    return (
      <div className={styles.reader}>
        <div className={styles.readerError} role="alert">
          <FileWarning aria-hidden="true" className="h-5 w-5" />
          <div>
            <h2>Gesetzestext konnte nicht geladen werden</h2>
            <p>
              Die ausgewählte Fassung ist nicht erreichbar. Prüfe den Link oder
              wähle eine andere Fassung.
            </p>
            <Button
              className={workspaceStyles.button}
              variant="outline"
              onClick={() => void versionDoc.refetch()}
            >
              Erneut versuchen
            </Button>
          </div>
        </div>
        {officialUrl && (
          <a
            className={styles.externalLink}
            href={officialUrl}
            target="_blank"
            rel="noreferrer noopener"
          >
            Amtlichen Gesetzestext der Akte öffnen
            <ExternalLink aria-hidden="true" className="h-4 w-4" />
          </a>
        )}
      </div>
    );
  }

  if (versionDoc.isPending) {
    return (
      <div className={styles.reader}>
        <p className={styles.loading} role="status">
          <Loader2 aria-hidden="true" className="mr-2 inline h-4 w-4 animate-spin" />
          Gesetzestext wird geladen …
        </p>
      </div>
    );
  }

  if (!doc || !version) {
    return (
      <div className={styles.reader}>
        <EmptyState
          title="Diese Fassung ist nicht mehr verfügbar"
          text="Die im Link referenzierte Fassung ist nicht vorhanden oder nicht veröffentlicht. Das kann passieren, wenn ein historischer Stand nicht importiert wurde oder ein Link auf eine zurückgezogene Fassung zeigt. Der amtliche Link der Akte bleibt verfügbar."
          officialUrl={officialUrl}
          sourceUrl={legalAct?.source_url}
        />
      </div>
    );
  }

  if (doc.act.id !== legalActId || version.act_id !== legalActId) {
    return (
      <div className={styles.reader}>
        <EmptyState
          title="Fassung gehört nicht zu dieser Akte"
          text="Der Link verweist auf eine andere öffentliche Rechtsvorschrift. Aus Sicherheitsgründen wird der Text nicht mit dieser Akte vermischt."
          officialUrl={officialUrl}
        />
      </div>
    );
  }

  if (!version.is_published) {
    return (
      <div className={styles.reader}>
        <EmptyState
          title="Fassung ist nicht veröffentlicht"
          text="Die im Link referenzierte Fassung ist zwar vorhanden, aber noch nicht veröffentlicht. Für den Reader werden ausschließlich veröffentlichte Fassungen verwendet."
          officialUrl={officialUrl}
          sourceUrl={legalAct?.source_url}
        />
      </div>
    );
  }

  const act = doc.act;
  const officialReference =
    version.official_reference ?? act.official_reference;
  const sourceUrl = version.source_url ?? act.source_url;
  const current = isLawTextVersionCurrent(version);
  const isHistorical = !current && version.status !== "future";
  const isOfficialPromulgation =
    version.version_kind === "official_promulgation";
  const versionOptions = [...(versions.data ?? [])];
  if (
    !versionOptions.some((option) => option.id === version.id)
  ) {
    versionOptions.push(version);
  }
  const paragraphs = selectedProvision
    ? parseLegalProvisionParagraphs(selectedProvision.paragraphs)
    : [];
  const hasNormText = Boolean(
    selectedProvision?.text_content?.trim() ||
      paragraphs.some((item) => item.text.trim()),
  );

  return (
    <div className={styles.reader}>
      <div className={styles.readerHeader}>
        <div className={styles.readerTitleBlock}>
          <p className={styles.eyebrow}>Digitaler Gesetzestext</p>
          <h2 className={styles.readerTitle}>{act.title}</h2>
          <p className={styles.readerSubtitle}>
            {act.official_abbreviation || act.short_title}
            {act.gliederungsnummer ? ` · ${act.gliederungsnummer}` : ""}
            {lawTitle && lawTitle !== act.title
              ? ` · Verknüpft mit der Akte „${lawTitle}“`
              : ""}
          </p>
        </div>
        <div className={styles.versionControls}>
          <label className={styles.versionSelect} htmlFor="law-text-version">
            <span>Ausgewählte Fassung</span>
            <select
              id="law-text-version"
              className={workspaceStyles.select}
              value={activeVersionId}
              onChange={(event) =>
                navigate(
                  {
                    versionId: event.target.value || null,
                    normKey: null,
                  },
                  { clearCutoff: true, closeComparison: true },
                )
              }
            >
              {versionOptions.map((option) => (
                <option key={option.id} value={option.id}>
                  <VersionOption version={option} />
                </option>
              ))}
            </select>
          </label>
          <label className={styles.cutoffField} htmlFor="law-text-cutoff">
            <span>Rechtsstand am Stichtag</span>
            <span className={styles.cutoffRow}>
              <Input
                id="law-text-cutoff"
                type="date"
                value={cutoffInput}
                disabled={versions.isPending}
                onChange={(event) => applyCutoff(event.target.value)}
              />
              {cutoffDate && (
                <Button
                  className={workspaceStyles.button}
                  type="button"
                  variant="outline"
                  onClick={() =>
                    navigate(
                      { versionId: null, normKey: null },
                      { cutoffDate: null, closeComparison: true },
                    )
                  }
                >
                  Aktuell
                </Button>
              )}
            </span>
          </label>
        </div>
      </div>

      {futureVersions.length > 0 && (
        <div className={styles.futureVersions} aria-live="polite">
          <span>Bereits verkündet, noch nicht in Kraft:</span>
          {futureVersions.map((future) => (
            <button
              key={future.id}
              type="button"
              className={styles.futureVersionButton}
              onClick={() =>
                navigate(
                  { versionId: future.id, normKey: null },
                  { clearCutoff: true, closeComparison: true },
                )
              }
            >
              {future.version_label} · ab {legalDateLabel(future.valid_from)}
            </button>
          ))}
        </div>
      )}

      <div className={styles.legalNotice}>
        <ShieldCheck aria-hidden="true" className="h-5 w-5" />
        <div>
          <strong>
            {isOfficialPromulgation
              ? "Digital gespeicherte amtliche Verkündung."
              : "Digitale Lesefassung, keine amtliche Verkündung."}
          </strong>{" "}
          {isOfficialPromulgation
            ? "Maßgeblich bleibt die Verkündung in der angegebenen amtlichen Fundstelle. Die digitale Speicherung ersetzt keine Rechtsprüfung."
            : "Rechtsverbindlich ist ausschließlich die amtliche Verkündung in der angegebenen Fundstelle. Die hier gespeicherte Fassung dient der Orientierung und ersetzt keine Rechtsprüfung."}
        </div>
      </div>

      <div className={styles.metaGrid} aria-label="Fassungsdaten">
        <div className={styles.metaCard}>
          <span className={styles.metaLabel}>Fassungsart</span>
          <strong>{legalVersionKindLabel(version.version_kind)}</strong>
          <span>{version.version_label}</span>
        </div>
        <div className={styles.metaCard}>
          <span className={styles.metaLabel}>Gültigkeitszeitraum</span>
          <strong>{legalVersionPeriodLabel(version)}</strong>
          <span>{legalVersionStatusLabel(version.status)}</span>
        </div>
        <div className={styles.metaCard}>
          <span className={styles.metaLabel}>Amtliche Fundstelle</span>
          <strong>{officialReference || "nicht hinterlegt"}</strong>
          <span>
            Verkündet am {legalDateLabel(version.promulgated_on)}
          </span>
        </div>
        <div className={styles.metaCard}>
          <span className={styles.metaLabel}>Quelle</span>
          {sourceUrl ? (
            <a
              className={styles.externalLink}
              href={sourceUrl}
              target="_blank"
              rel="noreferrer noopener"
            >
              Quelle öffnen
              <ExternalLink aria-hidden="true" className="h-3.5 w-3.5" />
            </a>
          ) : (
            <strong>Kein Quellenlink hinterlegt</strong>
          )}
          {version.source_document_id && (
            <span>Dokument: {version.source_document_id}</span>
          )}
        </div>
        <div className={styles.metaCard}>
          <span className={styles.metaLabel}>Verifizierung</span>
          <StatusBadge
            tone={version.verification_status === "verified" ? "ok" : "warning"}
          >
            {legalVerificationLabel(version.verification_status)}
          </StatusBadge>
          <span>
            {version.verified_at
              ? `Geprüft am ${legalDateLabel(version.verified_at)}`
              : "Noch keine Verifizierung hinterlegt"}
          </span>
        </div>
        <div className={styles.metaCard}>
          <span className={styles.metaLabel}>Vollständigkeit</span>
          {doc.is_complete ? (
            <strong>Vollständig ausgewiesen</strong>
          ) : (
            <StatusBadge tone="warning">
              {legalCompletenessLabel(version.completeness, false)}
            </StatusBadge>
          )}
          <span>
            {doc.is_complete
              ? "Alle verfügbaren Normen sind vorhanden."
              : "Die Datenlage ist ausdrücklich unvollständig."}
          </span>
        </div>
      </div>

      <div className={styles.compareOpenBar}>
        {!comparisonOpen ? (
          <>
            <p>
              Zwei veröffentlichte Fassungen ausdrücklich auswählen und
              Normänderungen mit hervorgehobenen Textstellen vergleichen.
            </p>
            <Button
              className={workspaceStyles.button}
              type="button"
              variant="outline"
              disabled={versionOptions.length < 2}
              onClick={openComparison}
            >
              <ArrowLeftRight aria-hidden="true" className="h-4 w-4" />
              Fassungen vergleichen
            </Button>
          </>
        ) : (
          <div className={styles.compareControls}>
            <label className={styles.compareField} htmlFor="law-text-compare-left">
              <span>Fassung A</span>
              <select
                id="law-text-compare-left"
                className={workspaceStyles.select}
                value={compareLeftId ?? ""}
                onChange={(event) => {
                  setCompareLeftId(event.target.value || null);
                  setSelectedCompareProvisionId(null);
                }}
              >
                {versionOptions.map((option) => (
                  <option key={option.id} value={option.id}>
                    <VersionOption version={option} />
                  </option>
                ))}
              </select>
            </label>
            <label className={styles.compareField} htmlFor="law-text-compare-right">
              <span>Fassung B</span>
              <select
                id="law-text-compare-right"
                className={workspaceStyles.select}
                value={compareRightId ?? ""}
                onChange={(event) => {
                  setCompareRightId(event.target.value || null);
                  setSelectedCompareProvisionId(null);
                }}
              >
                {versionOptions.map((option) => (
                  <option key={option.id} value={option.id}>
                    <VersionOption version={option} />
                  </option>
                ))}
              </select>
            </label>
            <div className={styles.compareFieldActions}>
              <Button
                className={workspaceStyles.button}
                type="button"
                variant="outline"
                onClick={closeComparison}
              >
                Vergleich schließen
              </Button>
            </div>
          </div>
        )}
      </div>

      <div className={styles.noticeStack}>
        {isHistorical && (
          <p className={styles.warningNotice} role="status">
            <FileWarning aria-hidden="true" className="h-4 w-4" />
            Diese Fassung ist historisch und nicht mehr der aktuelle
            Gültigkeitsstand.
          </p>
        )}
        {!current && version.status === "future" && (
          <p className={styles.warningNotice} role="status">
            <FileWarning aria-hidden="true" className="h-4 w-4" />
            Diese Fassung tritt erst in der Zukunft in Kraft.
          </p>
        )}
        {!doc.is_complete && doc.completeness_notice && (
          <p className={styles.warningNotice} role="alert">
            <FileWarning aria-hidden="true" className="h-4 w-4" />
            {doc.completeness_notice}
          </p>
        )}
        {missingRequestedNorm && (
          <p className={styles.warningNotice} role="alert">
            <FileWarning aria-hidden="true" className="h-4 w-4" />
            Die im Link referenzierte Norm „{urlState.normKey}“ ist in dieser
            Fassung nicht enthalten. Stattdessen wird die erste verfügbare Norm
            angezeigt.
          </p>
        )}
        {version.notes && (
          <p className={styles.infoNotice}>{version.notes}</p>
        )}
        <div className={styles.shareRow}>
          <label htmlFor="law-text-share-link">Direkt teilbarer Link</label>
          <div className={styles.shareControls}>
            <Input
              id="law-text-share-link"
              readOnly
              value={shareUrl}
              aria-label="Teilbarer Link zu Gesetz, Fassung und Norm"
              onFocus={(event) => event.target.select()}
            />
            <Button
              className={workspaceStyles.button}
              variant="outline"
              type="button"
              onClick={() => void copyShareLink()}
            >
              {copyNotice === "Link kopiert." ? (
                <Check aria-hidden="true" className="h-4 w-4" />
              ) : (
                <Clipboard aria-hidden="true" className="h-4 w-4" />
              )}
              Link kopieren
            </Button>
          </div>
          {copyNotice && (
            <span className={styles.copyNotice} role="status">
              {copyNotice}
            </span>
          )}
        </div>
      </div>

      {comparisonOpen ? (
        <div className={styles.readerComparison}>
          {comparisonError ? (
            <div className={styles.readerError} role="alert">
              <FileWarning aria-hidden="true" className="h-5 w-5" />
              <div>
                <h2>Vergleichsfassung konnte nicht geladen werden</h2>
                <p>
                  Eine der ausgewählten Fassungen ist nicht erreichbar. Es wird
                  kein Ersatztext aus einer anderen Fassung angezeigt.
                </p>
              </div>
            </div>
          ) : comparisonPending ? (
            <p className={styles.loading} role="status">
              <Loader2
                aria-hidden="true"
                className="mr-2 inline h-4 w-4 animate-spin"
              />
              Vergleichsfassungen werden geladen …
            </p>
          ) : compareLeftId === compareRightId ? (
            <p className={styles.infoNotice}>
              Bitte zwei unterschiedliche Fassungen auswählen, um sie zu
              vergleichen.
            </p>
          ) : comparison ? (
            <LawTextComparisonView
              comparison={comparison}
              selectedProvisionId={selectedCompareProvisionId}
              onSelectProvision={setSelectedCompareProvisionId}
            />
          ) : (
            <div className={styles.readerError} role="alert">
              <FileWarning aria-hidden="true" className="h-5 w-5" />
              <div>
                <h2>Vergleich nicht verfügbar</h2>
                <p>
                  Für die ausgewählten Fassungen liegt kein vollständiger
                  Vergleichsdatensatz vor. Es wird keine scheinbar vollständige
                  Fassung konstruiert.
                </p>
                {officialUrl && (
                  <a
                    className={styles.externalLink}
                    href={officialUrl}
                    target="_blank"
                    rel="noreferrer noopener"
                  >
                    Amtlichen Gesetzestext der Akte öffnen
                    <ExternalLink aria-hidden="true" className="h-4 w-4" />
                  </a>
                )}
              </div>
            </div>
          )}
        </div>
      ) : (
        <>
      <button
        type="button"
        className={styles.tocToggle}
        aria-expanded={tocOpen}
        aria-controls="law-text-toc"
        onClick={() => setTocOpen((open) => !open)}
      >
        {tocOpen ? (
          <ChevronDown aria-hidden="true" className="h-4 w-4" />
        ) : (
          <ChevronRight aria-hidden="true" className="h-4 w-4" />
        )}
        Inhaltsverzeichnis {tocOpen ? "ausblenden" : "anzeigen"}
      </button>

      <div className={styles.readerGrid}>
        <aside
          id="law-text-toc"
          className={`${styles.tocPanel} ${tocOpen ? styles.tocPanelOpen : ""}`}
          aria-label="Inhaltsverzeichnis und Suche"
        >
          <label className={styles.searchField} htmlFor="law-text-search">
            <span>Im Gesetz suchen</span>
            <span className={styles.searchInputWrap}>
              <Search aria-hidden="true" className={styles.searchIcon} />
              <Input
                id="law-text-search"
                value={searchQuery}
                maxLength={120}
                placeholder="§, Artikel, Stichwort …"
                onChange={(event) => setSearchQuery(event.target.value)}
              />
              {searchQuery && (
                <button
                  type="button"
                  className={styles.clearSearch}
                  aria-label="Suche löschen"
                  onClick={() => setSearchQuery("")}
                >
                  <X aria-hidden="true" className="h-4 w-4" />
                </button>
              )}
            </span>
          </label>
          {cleanSearch ? (
            <div className={styles.searchSummary} role="status">
              {searchMatches.length === 0
                ? "Keine Treffer im geladenen Wortlaut."
                : `${searchMatches.length} Treffer im Wortlaut`}
            </div>
          ) : (
            <p className={styles.tocHint}>
              {flat.length} {flat.length === 1 ? "Norm" : "Normen"} in dieser
              Fassung
            </p>
          )}
          <nav aria-label="Inhaltsverzeichnis des Gesetzes">
            {cleanSearch ? (
              searchMatches.length > 0 ? (
                <SearchResults
                  matches={searchMatches}
                  lawId={lawId}
                  versionId={version.id}
                  onNavigate={() => setTocOpen(false)}
                />
              ) : (
                <p className={styles.tocEmpty}>
                  Durchsuche den vollständigen verfügbaren Wortlaut dieser
                  Fassung.
                </p>
              )
            ) : tree.length > 0 ? (
              <TocItems
                nodes={tree}
                lawId={lawId}
                versionId={version.id}
                selectedKey={selectedProvision?.canonical_key ?? null}
                depth={0}
                counts={countsByProvision}
                onNavigate={() => setTocOpen(false)}
              />
            ) : (
              <p className={styles.tocEmpty}>Keine Normen vorhanden.</p>
            )}
          </nav>
        </aside>

        <article className={styles.textPanel} aria-label="Gesetzestext">
          {!selectedProvision ? (
            <div className={styles.textEmpty}>
              <BookOpen aria-hidden="true" className="h-6 w-6" />
              <h3>Kein Normtext vorhanden</h3>
              <p>
                Diese Fassung enthält keine auswählbare Norm. Prüfe die
                Vollständigkeitsangabe und den amtlichen Link.
              </p>
            </div>
          ) : (
            <>
              <header className={styles.normHeader}>
                <div>
                  <p className={styles.normType}>
                    {selectedProvision.provision_type}
                  </p>
                  <h3 id="law-text-selected-norm">
                    {lawTextProvisionTitle(selectedProvision)}
                  </h3>
                  <p className={styles.normMeta}>
                    {legalDateLabel(selectedProvision.valid_from)}
                    {selectedProvision.valid_to
                      ? ` bis ${legalDateLabel(selectedProvision.valid_to)}`
                      : " · unbefristet"}
                    {selectedProvision.status !== "in_force"
                      ? ` · ${legalVersionStatusLabel(selectedProvision.status)}`
                      : ""}
                  </p>
                </div>
              </header>

              <div
                className={styles.normActions}
                aria-label="Wissensaktionen zur ausgewählten Norm"
              >
                {canWrite && actionContext && (
                  <>
                    <Button
                      ref={askButton}
                      className={workspaceStyles.button}
                      type="button"
                      variant="outline"
                      onClick={() => {
                        setActionNotice("");
                        setSelectionQuestion(null);
                        setAsking(true);
                      }}
                    >
                      <Plus aria-hidden="true" className="h-4 w-4" />
                      Wissensfrage stellen
                    </Button>
                    <Button
                      ref={assignButton}
                      className={workspaceStyles.button}
                      type="button"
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
                <Button
                  className={workspaceStyles.button}
                  type="button"
                  variant="ghost"
                  onClick={openProvisionKnowledge}
                >
                  <BookOpen aria-hidden="true" className="h-4 w-4" />
                  Zugeordnetes Wissen öffnen
                  {selectedCount && selectedCount.visible_count > 0
                    ? ` (${selectedCount.visible_count})`
                    : ""}
                </Button>
              </div>

              {actionNotice && (
                <p className={styles.actionNotice} role="status">
                  {actionNotice}
                </p>
              )}

              <div
                ref={normTextRef}
                className={styles.normTextBody}
                onMouseUp={captureTextSelection}
                onKeyUp={captureTextSelection}
              >
                {selectedProvision.text_content?.trim() && (
                  <div className={styles.normText} data-norm-text>
                    {selectedProvision.text_content}
                  </div>
                )}

                {paragraphs.length > 0 && (
                  <ol className={styles.paragraphList}>
                    {paragraphs.map((paragraph, index) => (
                      <li
                        key={`${paragraph.label}-${index}`}
                        className={styles.paragraph}
                        data-paragraph-label={paragraph.label || undefined}
                      >
                        {paragraph.label && (
                          <span className={styles.paragraphLabel}>
                            {paragraph.label}
                          </span>
                        )}
                        <span>{paragraph.text}</span>
                      </li>
                    ))}
                  </ol>
                )}
              </div>

              {selectionExcerpt && (
                <div className={styles.selectionAction} role="status">
                  <div className={styles.selectionActionBody}>
                    <strong>
                      Markierter Text · {selectionExcerpt.provisionReference}
                    </strong>
                    <p>{selectionExcerpt.text}</p>
                  </div>
                  <Button
                    className={workspaceStyles.button}
                    type="button"
                    onClick={() => {
                      setSelectionQuestion(selectionExcerpt);
                      setAsking(true);
                    }}
                  >
                    <Plus aria-hidden="true" className="h-4 w-4" />
                    Wissensfrage stellen
                  </Button>
                </div>
              )}

              {!hasNormText && (
                <div className={styles.textEmpty}>
                  <BookOpen aria-hidden="true" className="h-5 w-5" />
                  <p>
                    Für diese Gliederung ist kein eigener Wortlaut gespeichert.
                    Wähle eine untergeordnete Norm im Inhaltsverzeichnis.
                  </p>
                </div>
              )}

              {knowledgeEnabled && (
                <LawProvisionKnowledge
                  lawId={lawId}
                  provisionId={selectedProvision.provision_id}
                  versionId={version.id}
                />
              )}
            </>
          )}
        </article>
      </div>
        </>
      )}

      {asking && actionContext && (
        <AskQuestionDialog
          initialQuestion=""
          initialDescription={selectionQuestion?.excerpt ?? ""}
          initialProvisionReference={
            selectionQuestion?.provisionReference ?? ""
          }
          lawContext={{
            id: lawId,
            title: lawTitle || act.title,
            shortTitle: lawShortTitle || legalAct?.short_title || "",
            legalProvisionId: actionContext.provisionId,
            legalProvisionVersionId: actionContext.provisionVersionId,
            provisionLabel:
              selectionQuestion?.provisionReference ??
              actionContext.provisionLabel,
            versionLabel: actionContext.versionLabel,
            legalAsOf: actionContext.legalAsOf,
          }}
          onClose={() => {
            setAsking(false);
            setSelectionQuestion(null);
          }}
          onCreated={(id) => {
            setAsking(false);
            setSelectionQuestion(null);
            void knowledgeCounts.refetch();
            routerNavigate(knowledgeQuestionPath(id));
          }}
          onReturnFocus={() => askButton.current?.focus()}
        />
      )}

      {assigning && actionContext && (
        <LawKnowledgeAssignDialog
          law={{
            id: lawId,
            title: lawTitle || act.title,
            short_title: lawShortTitle || legalAct?.short_title || "",
            legal_act_id: legalActId,
            archived_at: null,
          }}
          initialProvisionId={actionContext.provisionId}
          initialProvisionVersionId={actionContext.provisionVersionId}
          initialLegalAsOf={actionContext.legalAsOf}
          initialProvisionLabel={actionContext.provisionLabel}
          initialVersionLabel={actionContext.versionLabel}
          legalActId={
            knowledgeScope === "legal_act" ? (legalActId ?? undefined) : undefined
          }
          onClose={() => setAssigning(false)}
          onAssigned={(result: KnowledgeLawAssignResult) => {
            setAssigning(false);
            void knowledgeCounts.refetch();
            setActionNotice(
              result.skipped.length > 0
                ? `${result.assigned.length} ${result.assigned.length === 1 ? "Zuordnung wurde" : "Zuordnungen wurden"} angelegt; ${result.skipped.length} ${result.skipped.length === 1 ? "Eintrag war" : "Einträge waren"} bereits vorhanden oder nicht mehr verfügbar.`
                : `${result.assigned.length} ${result.assigned.length === 1 ? "Zuordnung wurde" : "Zuordnungen wurden"} angelegt.`,
            );
          }}
          onReturnFocus={() => assignButton.current?.focus()}
        />
      )}
    </div>
  );
}
