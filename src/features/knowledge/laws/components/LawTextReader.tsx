import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from "react";
import { Link, useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import {
  ArrowLeftRight,
  BookOpen,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  FileWarning,
  Highlighter,
  Link2,
  ListTodo,
  Loader2,
  Maximize2,
  Minimize2,
  NotebookPen,
  Plus,
  Search,
  Share2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LawListLimitHint } from "./LawListLimitHint";
import { LawTextHighlightMarks } from "./LawTextHighlightMarks";
import {
  useLawProvisionKnowledgeCounts,
  useLawTaskLink,
  useLawTextHighlightMutations,
  useLawTextHighlights,
  useLegalActVersion,
  useLegalActVersions,
} from "../hooks";
import type {
  KnowledgeLawAssignResult,
  LawProvisionKnowledgeCount,
  LegalActSummary,
} from "../types";
import {
  buildLawTextTree,
  defaultLawTextProvision,
  defaultLawTextVersion,
  findLawTextProvision,
  flattenLawTextTree,
  isLawTextVersionCurrent,
  lawTextParagraphAnchor,
  lawTextPath,
  lawTextProvisionTitle,
  lawTextVersionAtDate,
  legalCompletenessLabel,
  legalDateLabel,
  legalProvisionTypeLabel,
  legalVersionKindLabel,
  legalVersionOptionLabel,
  legalVersionPeriodLabel,
  legalVersionStatusLabel,
  legalVerificationLabel,
  parseLegalProvisionParagraphs,
  promulgatedFutureVersions,
  readLawTextComparisonVersionId,
  readLawTextCutoffDate,
  readLawTextUrl,
  searchLawTextProvisions,
  withLawTextComparison,
  withLawTextCutoffDate,
  withLawTextUrlParams,
  type LawTextSearchMatch,
  type LawTextTreeNode,
} from "../reader";
import {
  lawTextKeyboardShortcut,
  lawTextNavigationProvisions,
  lawTextProvisionPosition,
  neighborLawTextProvision,
} from "../lawTextNavigation";
import { compareLawTextDocuments } from "../compare";
import {
  lawProvisionActionContext,
  lawProvisionKnowledgeCountLabel,
} from "../provisionActions";
import { knowledgeQuestionPath } from "../../logic";
import {
  LAW_READING_DEFAULT_SETTINGS,
  LAW_READING_FONT_SIZE_MAX,
  LAW_READING_FONT_SIZE_MIN,
  LAW_READING_FONT_SIZE_STEP,
  lawReadingTextWidthCh,
  lawReadingTextWidthOptions,
  normalizeLawReadingSettings,
  normalizeLawReadingTextWidth,
  type LawReadingSettings,
} from "../readingMode";
import { AskQuestionDialog } from "../../components/AskQuestionDialog";
import { LawFactionNote } from "./LawFactionNote";
import { LawPersonalAnnotations } from "./LawPersonalAnnotations";
import { LawSelectionNoteDialog } from "./LawSelectionNoteDialog";
import { LawSelectionTaskDialog } from "./LawSelectionTaskDialog";
import { LawProvisionKnowledge } from "./LawProvisionKnowledge";
import { LawKnowledgeAssignDialog } from "./LawKnowledgeAssignDialog";
import {
  buildLawSelectionExcerpt,
  lawSelectionActionsAvailable,
  type LawTextSelectionExcerpt,
} from "../selection";
import {
  lawParagraphAnchorId,
  lawParagraphAnchorIds,
  lawParagraphLegacyAnchorId,
  lawQuoteCopyText,
  validateLawHighlightInput,
} from "../annotations";
import { notify } from "@/lib/notify";
import { LawTextComparison as LawTextComparisonView } from "./LawTextComparison";
import workspaceStyles from "../../components/KnowledgeWorkspace.module.css";
import styles from "./LawDetail.module.css";

interface LawTextReaderProps {
  lawId: string;
  lawTitle: string;
  lawShortTitle?: string;
  canWrite?: boolean;
  canCreateTask?: boolean;
  legalActId: string | null;
  legalAct: LegalActSummary | null;
  officialUrl: string | null;
  params: URLSearchParams;
  onParamsChange: (params: URLSearchParams) => void;
  knowledgeEnabled?: boolean;
  /** Kontrollierter Lesemodus; ohne Prop hält der Reader ihn selbst. */
  readingMode?: boolean;
  onReadingModeChange?: (reading: boolean) => void;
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

export function LawTextReader({
  lawId,
  lawTitle,
  lawShortTitle = "",
  canWrite = false,
  canCreateTask = false,
  legalActId,
  legalAct,
  officialUrl,
  params,
  onParamsChange,
  knowledgeEnabled = true,
  readingMode,
  onReadingModeChange,
}: LawTextReaderProps) {
  const routerNavigate = useNavigate();
  const urlState = readLawTextUrl(params);
  const cutoffDate = readLawTextCutoffDate(params);
  const urlCompareLeftId = readLawTextComparisonVersionId(params);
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
  // Beim Öffnen eines Volltexttreffers ist der Suchbegriff bereits belegt.
  const [searchQuery, setSearchQuery] = useState(urlState.searchQuery);
  const [tocOpen, setTocOpen] = useState(false);
  const [internalReading, setInternalReading] = useState(false);
  const [readingSettings, setReadingSettings] = useState<LawReadingSettings>(
    LAW_READING_DEFAULT_SETTINGS,
  );
  const reading = readingMode ?? internalReading;
  const changeReading = useCallback(
    (next: boolean) => {
      setInternalReading(next);
      if (next) setTocOpen(false);
      onReadingModeChange?.(next);
    },
    [onReadingModeChange],
  );
  const changeReadingSettings = (next: Partial<LawReadingSettings>) => {
    setReadingSettings((current) =>
      normalizeLawReadingSettings({ ...current, ...next }),
    );
  };
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [comparisonOpen, setComparisonOpen] = useState(false);
  const showVersionDetails = detailsOpen || comparisonOpen;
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
  const [selectionMenu, setSelectionMenu] = useState<{
    top: number;
    left: number;
  } | null>(null);
  const [taskExcerpt, setTaskExcerpt] =
    useState<LawTextSelectionExcerpt | null>(null);
  const [noteExcerpt, setNoteExcerpt] =
    useState<LawTextSelectionExcerpt | null>(null);
  const highlightMutations = useLawTextHighlightMutations();
  const taskLink = useLawTaskLink();
  const normTextRef = useRef<HTMLDivElement>(null);
  const selectionMenuRef = useRef<HTMLDivElement>(null);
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
  const personalHighlights = useLawTextHighlights(
    lawId,
    selectedProvision?.provision_id ?? null,
    version?.id ?? null,
  );
  const inlineHighlights = personalHighlights.data ?? [];
  const navigationProvisions = useMemo(
    () => lawTextNavigationProvisions(flat),
    [flat],
  );
  const navigationPosition = lawTextProvisionPosition(
    navigationProvisions,
    selectedProvision?.canonical_key ?? null,
  );
  const previousProvision = selectedProvision
    ? neighborLawTextProvision(
        navigationProvisions,
        selectedProvision.canonical_key,
        "previous",
      )
    : null;
  const nextProvision = selectedProvision
    ? neighborLawTextProvision(
        navigationProvisions,
        selectedProvision.canonical_key,
        "next",
      )
    : null;
  const recordedNormViewRef = useRef<string | null>(null);

  // Anonymer Tageszähler für gezielt geöffnete Normen (Deep-Link, Suche,
  // Inhaltsverzeichnis). Es werden weder Konto noch Büro oder Sitzung
  // gespeichert; Fehler dürfen das Lesen nie beeinträchtigen.
  useEffect(() => {
    const provisionId = requestedProvision?.provision_id;
    if (!provisionId) return;
    const key = `${provisionId}:${activeVersionId ?? ""}`;
    if (recordedNormViewRef.current === key) return;
    recordedNormViewRef.current = key;
    void supabase
      .rpc("legal_norm_view_record", { p_provision: provisionId })
      .then(({ error }) => {
        if (error) recordedNormViewRef.current = null;
      });
  }, [requestedProvision?.provision_id, activeVersionId]);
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

  const captureTextSelection = (
    event:
      | ReactMouseEvent<HTMLDivElement>
      | ReactKeyboardEvent<HTMLDivElement>,
  ) => {
    if (
      !lawSelectionActionsAvailable({
        canWrite,
        canCreateTask,
        knowledgeEnabled,
      })
    ) {
      return;
    }
    if (!selectedProvision) return;
    const root = normTextRef.current;
    const browserSelection = window.getSelection();
    if (!root || !browserSelection || browserSelection.isCollapsed) return;
    if (browserSelection.rangeCount === 0) return;
    const range = browserSelection.getRangeAt(0);
    if (!root.contains(range.commonAncestorContainer)) return;

    const text = browserSelection.toString().replace(/\s+/g, " ").trim();
    if (!text) {
      setSelectionExcerpt(null);
      setSelectionMenu(null);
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
    const paragraphElement = startElement?.closest("[data-paragraph-label]");
    const paragraphLabel =
      paragraphElement?.getAttribute("data-paragraph-label") ?? null;
    const paragraphAnchorId = paragraphElement?.id || null;
    const textSegment = startElement?.closest<HTMLElement>("[data-law-text]");
    let contextBefore = beforeRange.toString();
    let contextAfter = afterRange.toString();
    let quoteStart: number | null = null;
    let quoteEnd: number | null = null;
    if (textSegment && textSegment.contains(range.endContainer)) {
      const segmentBefore = range.cloneRange();
      segmentBefore.selectNodeContents(textSegment);
      segmentBefore.setEnd(range.startContainer, range.startOffset);
      const segmentAfter = range.cloneRange();
      segmentAfter.selectNodeContents(textSegment);
      segmentAfter.setStart(range.endContainer, range.endOffset);
      contextBefore = segmentBefore.toString();
      contextAfter = segmentAfter.toString();
      quoteStart = contextBefore.length;
      quoteEnd = quoteStart + range.toString().length;
    }
    const excerpt = buildLawSelectionExcerpt({
      text,
      before: beforeRange.toString(),
      after: afterRange.toString(),
      provisionLabel: selectedProvision.label,
      paragraphLabel,
      paragraphAnchorId,
      quoteText: range.toString(),
      contextBefore,
      contextAfter,
      quoteStart,
      quoteEnd,
    });
    if (!excerpt) {
      setSelectionExcerpt(null);
      setSelectionMenu(null);
      return;
    }
    setSelectionExcerpt(excerpt);
    const rect =
      typeof range.getBoundingClientRect === "function"
        ? range.getBoundingClientRect()
        : null;
    const pointer =
      "clientX" in event && (event.clientX || event.clientY)
        ? { x: event.clientX, y: event.clientY }
        : rect
          ? { x: rect.left + rect.width / 2, y: rect.bottom }
          : null;
    if (!pointer) {
      setSelectionMenu(null);
      return;
    }
    setSelectionMenu({
      top: Math.max(8, Math.min(pointer.y + 10, window.innerHeight - 48)),
      left: Math.max(8, Math.min(pointer.x + 10, window.innerWidth - 280)),
    });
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

  const copyText = async (value: string, message: string) => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error("keine Zwischenablage");
      await navigator.clipboard.writeText(value);
      notify.success(message);
    } catch {
      notify.error("Kopieren war nicht möglich. Bitte den Text manuell markieren.");
    }
  };

  // Teilbare Fundstelle: Fassung und Norm stecken im Pfad, der Absatz im Anker.
  const shareUrlForParagraph = (
    paragraph: string | null,
    anchorId?: string | null,
  ) => {
    const anchor =
      lawTextParagraphAnchor(anchorId) ?? lawParagraphAnchorId(paragraph);
    return anchor ? `${shareUrl.split("#")[0]}#${anchor}` : shareUrl;
  };

  const saveHighlight = async (
    excerpt: LawTextSelectionExcerpt,
    paragraph: string | null,
  ) => {
    if (!version || !selectedProvision) return;
    const problem = validateLawHighlightInput({
      quote: excerpt.quoteText,
      paragraphLabel: paragraph,
      contextBefore: excerpt.contextBefore,
      contextAfter: excerpt.contextAfter,
      quoteStart: excerpt.quoteStart,
      quoteEnd: excerpt.quoteEnd,
    });
    if (problem) {
      notify.error(problem);
      return;
    }
    try {
      await highlightMutations.save.mutateAsync({
        lawId,
        provisionId: selectedProvision.provision_id,
        versionId: version.id,
        quote: excerpt.quoteText,
        paragraphLabel: paragraph,
        paragraphAnchor: excerpt.paragraphAnchorId,
        contextBefore: excerpt.contextBefore,
        contextAfter: excerpt.contextAfter,
        quoteStart: excerpt.quoteStart,
        quoteEnd: excerpt.quoteEnd,
      });
      notify.success("Markierung gespeichert");
      setActionNotice("Markierung zur Fassung gespeichert.");
    } catch (cause) {
      notify.error(
        cause instanceof Error
          ? cause.message
          : "Die Markierung konnte nicht gespeichert werden.",
      );
    }
  };

  useEffect(() => {
    // Ein Fassungswechsel in der Titelbox beendet einen offenen Vergleich,
    // dessen ausgewählte Dokumente sonst nicht mehr zur Anzeige passen.
    setComparisonOpen(false);
    setCompareLeftId(null);
    setCompareRightId(null);
    setSelectedCompareProvisionId(null);
  }, [activeVersionId]);

  useEffect(() => {
    // Ein Deep-Link auf einen Fassungsvergleich öffnet die linke Fassung aus
    // der URL und vergleicht sie mit der aktiven rechten Fassung. Die
    // Titelbox entfernt den Parameter bei einem Fassungswechsel, deshalb
    // öffnet dieser Effekt nicht bei jeder neuen aktiven Fassung erneut.
    if (!urlCompareLeftId || !activeVersionId) return;
    if (urlCompareLeftId === activeVersionId) return;
    setCompareLeftId(urlCompareLeftId);
    setCompareRightId(activeVersionId);
    setComparisonOpen(true);
  }, [activeVersionId, urlCompareLeftId]);

  useEffect(() => {
    // Der Deep-Link nennt optional eine betroffene Norm. Der Vergleich zeigt
    // sie hervorgehoben, sobald beide Fassungen geladen sind.
    if (!comparison || !urlState.normKey) return;
    const entry = comparison.entries.find(
      (item) =>
        item.previous?.canonical_key === urlState.normKey ||
        item.next?.canonical_key === urlState.normKey,
    );
    if (entry) setSelectedCompareProvisionId(entry.provisionId);
  }, [comparison, urlState.normKey]);

  useEffect(() => {
    setSelectionExcerpt(null);
    setSelectionQuestion(null);
    setSelectionMenu(null);
    setTaskExcerpt(null);
    setNoteExcerpt(null);
  }, [selectedProvision?.provision_id]);

  useEffect(() => {
    if (!selectionMenu) return;
    const closeOnOutside = (event: MouseEvent) => {
      if (selectionMenuRef.current?.contains(event.target as Node)) return;
      setSelectionMenu(null);
      setSelectionExcerpt(null);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setSelectionMenu(null);
      setSelectionExcerpt(null);
    };
    const closeOnScroll = () => setSelectionMenu(null);
    document.addEventListener("mousedown", closeOnOutside);
    document.addEventListener("keydown", closeOnEscape);
    window.addEventListener("scroll", closeOnScroll, true);
    return () => {
      document.removeEventListener("mousedown", closeOnOutside);
      document.removeEventListener("keydown", closeOnEscape);
      window.removeEventListener("scroll", closeOnScroll, true);
    };
  }, [selectionMenu]);

  useEffect(() => {
    if (!urlState.normKey) return;
    const node = document.getElementById("law-text-selected-norm");
    node?.scrollIntoView?.({ block: "start", behavior: "smooth" });
  }, [urlState.normKey, selectedProvision?.provision_id]);

  // Absatz-Anker geteilter Fundstellen (#law-abs-2) springen beim Laden genau
  // einmal an, damit eigenes Scrollen nicht überschrieben wird. Fehlt der
  // Absatz in der geöffneten Norm, bleibt die Fundstelle ohne Sprung lesbar.
  const scrolledAnchorRef = useRef<string | null>(null);
  useEffect(() => {
    const scrollToAnchor = () => {
      const anchor = lawTextParagraphAnchor(window.location.hash);
      if (!anchor || scrolledAnchorRef.current === anchor) return;
      const node =
        document.getElementById(anchor) ??
        Array.from(
          document.querySelectorAll<HTMLElement>("[data-law-legacy-anchor]"),
        ).find((element) => element.dataset.lawLegacyAnchor === anchor) ??
        null;
      if (!node) return;
      scrolledAnchorRef.current = anchor;
      node.scrollIntoView?.({ block: "start", behavior: "smooth" });
    };
    scrollToAnchor();
    window.addEventListener("hashchange", scrollToAnchor);
    return () => window.removeEventListener("hashchange", scrollToAnchor);
  }, [flat, selectedProvision?.provision_id]);

  const navigate = useCallback(
    (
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
      if (options.closeComparison) {
        setComparisonOpen(false);
        // Ohne URL-Bereinigung würde der direkte Fassungsvergleich beim
        // nächsten Fassungswechsel erneut geöffnet.
        next = withLawTextComparison(next, null);
      }
      setTocOpen(false);
      onParamsChange(next);
    },
    [params, onParamsChange],
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const shortcut = lawTextKeyboardShortcut(event, {
        blocked:
          asking ||
          assigning ||
          Boolean(noteExcerpt) ||
          Boolean(taskExcerpt) ||
          comparisonOpen,
      });
      if (!shortcut) return;
      if (shortcut === "toggle-reading") {
        event.preventDefault();
        changeReading(!reading);
        return;
      }
      if (!version) return;
      const targetProvision =
        shortcut === "previous-norm" ? previousProvision : nextProvision;
      if (!targetProvision) return;
      event.preventDefault();
      navigate(
        { versionId: version.id, normKey: targetProvision.canonical_key },
        { closeComparison: true },
      );
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    asking,
    assigning,
    changeReading,
    comparisonOpen,
    navigate,
    nextProvision,
    noteExcerpt,
    previousProvision,
    reading,
    taskExcerpt,
    version,
  ]);

  const openComparison = () => {
    const candidates = versions.data ?? [];
    if (!activeVersionId || candidates.length < 2) return;
    const other = candidates.find((candidate) => candidate.id !== activeVersionId);
    if (!other) return;
    setCompareLeftId(other.id);
    setCompareRightId(activeVersionId);
    setSelectedCompareProvisionId(null);
    setComparisonOpen(true);
    // Die linke Fassung steht in der URL, die rechte bleibt die aktive
    // Fassung. Damit ist der Vergleich direkt teilbar.
    onParamsChange(withLawTextComparison(params, other.id));
  };

  const closeComparison = () => {
    setComparisonOpen(false);
    setCompareLeftId(null);
    setCompareRightId(null);
    setSelectedCompareProvisionId(null);
    if (readLawTextComparisonVersionId(params)) {
      onParamsChange(withLawTextComparison(params, null));
    }
  };

  const openProvisionKnowledge = () => {
    const section = document.getElementById("law-provision-knowledge");
    if (!section) return;
    section.focus({ preventScroll: true });
    section.scrollIntoView?.({ block: "start", behavior: "smooth" });
  };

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
  const versionOptions = [...(versions.data ?? [])];
  if (
    !versionOptions.some((option) => option.id === version.id)
  ) {
    versionOptions.push(version);
  }
  const paragraphs = selectedProvision
    ? parseLegalProvisionParagraphs(selectedProvision.paragraphs)
    : [];
  const paragraphAnchorIds = lawParagraphAnchorIds(
    paragraphs.map((paragraph) => paragraph.label),
  );
  const hasNormText = Boolean(
    selectedProvision?.text_content?.trim() ||
      paragraphs.some((item) => item.text.trim()),
  );

  const readingStyle = reading
    ? ({
        "--law-reading-font-size": `${readingSettings.fontSize}px`,
        "--law-reading-line-height": readingSettings.lineHeight,
        "--law-reading-width": `${lawReadingTextWidthCh(readingSettings.textWidth)}ch`,
      } as CSSProperties)
    : undefined;

  return (
    <div className={styles.reader} data-reading={reading ? "true" : undefined}>
      <LawListLimitHint limitKey="text.versions" />
      {!reading && futureVersions.length > 0 && (
        <div className={styles.futureVersions} aria-live="polite">
          <span>Bereits verkündet, noch nicht in Kraft:</span>
          {futureVersions.map((future) => (
            <button
              key={future.id}
              type="button"
              className={styles.futureVersionButton}
              onClick={() =>
                navigate(
                  {
                    versionId: future.id,
                    normKey: selectedProvision?.canonical_key ?? null,
                  },
                  { clearCutoff: true, closeComparison: true },
                )
              }
            >
              {future.version_label} · ab {legalDateLabel(future.valid_from)}
            </button>
          ))}
        </div>
      )}

      {!reading && (
      <button
        type="button"
        className={styles.detailsToggle}
        aria-expanded={showVersionDetails}
        aria-controls="law-text-details"
        disabled={comparisonOpen}
        title={
          comparisonOpen
            ? "Während des Vergleichs bleiben die Fassungsdetails geöffnet."
            : undefined
        }
        onClick={() => setDetailsOpen((open) => !open)}
      >
        {showVersionDetails ? (
          <ChevronDown aria-hidden="true" className="h-4 w-4" />
        ) : (
          <ChevronRight aria-hidden="true" className="h-4 w-4" />
        )}
        {comparisonOpen
          ? "Fassungsdetails für den Vergleich geöffnet"
          : `Fassungsdetails ${showVersionDetails ? "ausblenden" : "anzeigen"}`}
      </button>
      )}

      {!reading && showVersionDetails && (
        <div id="law-text-details" className={styles.detailsPanel}>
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
                        {legalVersionOptionLabel(option)}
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
                        {legalVersionOptionLabel(option)}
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
        </div>
      )}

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
      </div>

      {!comparisonOpen && (
        <div className={styles.readingToolbar} role="group" aria-label="Lesemodus">
          <Button
            className={workspaceStyles.button}
            type="button"
            variant={reading ? "default" : "outline"}
            aria-pressed={reading}
            onClick={() => changeReading(!reading)}
          >
            {reading ? (
              <Minimize2 aria-hidden="true" className="h-4 w-4" />
            ) : (
              <Maximize2 aria-hidden="true" className="h-4 w-4" />
            )}
            {reading ? "Lesemodus beenden" : "Ablenkungsfreier Lesemodus"}
          </Button>
          {reading && (
            <>
              <label className={styles.readingField} htmlFor="law-reading-font-size">
                <span>Schriftgröße</span>
                <input
                  id="law-reading-font-size"
                  type="range"
                  min={LAW_READING_FONT_SIZE_MIN}
                  max={LAW_READING_FONT_SIZE_MAX}
                  step={LAW_READING_FONT_SIZE_STEP}
                  value={readingSettings.fontSize}
                  onChange={(event) =>
                    changeReadingSettings({ fontSize: Number(event.target.value) })
                  }
                />
                <span className={styles.readingValue} aria-live="polite">
                  {readingSettings.fontSize} px
                </span>
              </label>
              <label className={styles.readingField} htmlFor="law-reading-line-height">
                <span>Zeilenabstand</span>
                <input
                  id="law-reading-line-height"
                  type="range"
                  min={140}
                  max={220}
                  step={5}
                  value={Math.round(readingSettings.lineHeight * 100)}
                  onChange={(event) =>
                    changeReadingSettings({
                      lineHeight: Number(event.target.value) / 100,
                    })
                  }
                />
                <span className={styles.readingValue} aria-live="polite">
                  {readingSettings.lineHeight.toFixed(2)}
                </span>
              </label>
              <label className={styles.readingField} htmlFor="law-reading-text-width">
                <span>Textbreite</span>
                <select
                  id="law-reading-text-width"
                  className={styles.readingSelect}
                  value={readingSettings.textWidth}
                  onChange={(event) =>
                    changeReadingSettings({
                      textWidth: normalizeLawReadingTextWidth(event.target.value),
                    })
                  }
                >
                  {lawReadingTextWidthOptions().map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}
        </div>
      )}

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
      {!reading && (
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
      )}

      <div
        className={`${styles.readerGrid} ${reading ? styles.readerGridReading : ""}`}
      >
        {!reading && (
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
        )}

        <article
          className={`${styles.textPanel} ${reading ? styles.textPanelReading : ""}`}
          style={readingStyle}
          data-reading={reading ? "true" : undefined}
          aria-label="Gesetzestext"
        >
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
              <nav className={styles.normSticky} aria-label="Normnavigation">
                <Button
                  className={workspaceStyles.button}
                  type="button"
                  variant="outline"
                  disabled={!previousProvision}
                  aria-label="Vorherige Norm"
                  aria-keyshortcuts="K"
                  title="Vorherige Norm (K)"
                  onClick={() => {
                    if (!previousProvision) return;
                    navigate(
                      {
                        versionId: version.id,
                        normKey: previousProvision.canonical_key,
                      },
                      { closeComparison: true },
                    );
                  }}
                >
                  <ChevronLeft aria-hidden="true" className="h-4 w-4" />
                  <span className={styles.normNavLabel}>Vorherige Norm</span>
                </Button>
                <span className={styles.normStickyTitle}>
                  <strong>{lawTextProvisionTitle(selectedProvision)}</strong>
                  {navigationPosition && (
                    <span className={styles.normPosition}>
                      Norm {navigationPosition.index} von{" "}
                      {navigationPosition.count} · J/K
                    </span>
                  )}
                </span>
                <Button
                  className={workspaceStyles.button}
                  type="button"
                  variant="outline"
                  disabled={!nextProvision}
                  aria-label="Nächste Norm"
                  aria-keyshortcuts="J"
                  title="Nächste Norm (J)"
                  onClick={() => {
                    if (!nextProvision) return;
                    navigate(
                      {
                        versionId: version.id,
                        normKey: nextProvision.canonical_key,
                      },
                      { closeComparison: true },
                    );
                  }}
                >
                  <span className={styles.normNavLabel}>Nächste Norm</span>
                  <ChevronRight aria-hidden="true" className="h-4 w-4" />
                </Button>
              </nav>

              <header className={styles.normHeader}>
                <div>
                  <p className={styles.normType}>
                    {legalProvisionTypeLabel(selectedProvision.provision_type)}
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

              {!reading && (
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
              )}

              {!reading && actionNotice && (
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
                  <div className={styles.normText} data-norm-text data-law-text>
                    <LawTextHighlightMarks
                      text={selectedProvision.text_content}
                      highlights={inlineHighlights}
                      versionId={version.id}
                      paragraphLabel={null}
                    />
                  </div>
                )}

                {paragraphs.length > 0 && (
                  <ol className={styles.paragraphList}>
                    {paragraphs.map((paragraph, index) => {
                    const anchor = paragraphAnchorIds[index] ?? null;
                    const legacyAnchor = lawParagraphLegacyAnchorId(
                      paragraph.label,
                    );
                    return (
                      <li
                        key={`${paragraph.label}-${index}`}
                        id={anchor ?? undefined}
                        data-paragraph-label={paragraph.label || undefined}
                        data-law-legacy-anchor={
                          legacyAnchor && legacyAnchor !== anchor
                            ? legacyAnchor
                            : undefined
                        }
                        className={styles.paragraph}
                      >
                        {paragraph.label && (
                          <span className={styles.paragraphLabel}>
                            {paragraph.label}
                          </span>
                        )}
                        <span data-law-text>
                          <LawTextHighlightMarks
                            text={paragraph.text}
                            highlights={inlineHighlights}
                            versionId={version.id}
                            paragraphLabel={paragraph.label}
                          />
                        </span>
                      </li>
                    );
                  })}
                  </ol>
                )}
              </div>

              {!reading && knowledgeEnabled && (
                <LawFactionNote
                  key={selectedProvision.provision_id}
                  lawId={lawId}
                  provisionId={selectedProvision.provision_id}
                />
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

              {!reading && knowledgeEnabled && (
                <LawProvisionKnowledge
                  lawId={lawId}
                  provisionId={selectedProvision.provision_id}
                  versionId={version.id}
                  canWrite={canWrite}
                />
              )}

              {!reading && (
                <LawPersonalAnnotations
                key={`${selectedProvision.provision_id}-${version.id}`}
                lawId={lawId}
                provisionId={selectedProvision.provision_id}
                versionId={version.id}
                versionLabel={version.version_label}
              />
              )}
            </>
          )}
        </article>
      </div>
        </>
      )}

      {selectionExcerpt && selectionMenu && (
        <div
          ref={selectionMenuRef}
          className={styles.selectionMenu}
          style={{ top: selectionMenu.top, left: selectionMenu.left }}
          role="toolbar"
          aria-label="Aktionen für den markierten Text"
        >
          <button
            type="button"
            className={styles.selectionMenuButton}
            onClick={() => {
              void copyText(
                lawQuoteCopyText({
                  quote: selectionExcerpt.text,
                  lawTitle: lawTitle || act.title,
                  provisionReference: selectionExcerpt.provisionReference,
                  versionLabel: version?.version_label ?? null,
                  url: shareUrlForParagraph(
                    selectionExcerpt.paragraphLabel,
                    selectionExcerpt.paragraphAnchorId,
                  ),
                }),
                "Zitat mit Fundstelle kopiert",
              );
              setSelectionMenu(null);
            }}
          >
            <Copy aria-hidden="true" className="h-4 w-4" />
            Zitat kopieren
          </button>
          <button
            type="button"
            className={styles.selectionMenuButton}
            disabled={highlightMutations.save.isPending}
            onClick={() => {
              void saveHighlight(selectionExcerpt, selectionExcerpt.paragraphLabel);
              setSelectionMenu(null);
            }}
          >
            <Highlighter aria-hidden="true" className="h-4 w-4" />
            Markierung speichern
          </button>
          <button
            type="button"
            className={styles.selectionMenuButton}
            onClick={() => {
              setNoteExcerpt(selectionExcerpt);
              setSelectionMenu(null);
            }}
          >
            <NotebookPen aria-hidden="true" className="h-4 w-4" />
            Notiz erstellen
          </button>
          <button
            type="button"
            className={styles.selectionMenuButton}
            onClick={() => {
              void copyText(
                shareUrlForParagraph(
                  selectionExcerpt.paragraphLabel,
                  selectionExcerpt.paragraphAnchorId,
                ),
                "Fundstelle kopiert",
              );
              setSelectionMenu(null);
            }}
          >
            <Share2 aria-hidden="true" className="h-4 w-4" />
            Fundstelle teilen
          </button>
          {canWrite && knowledgeEnabled && (
            <button
              type="button"
              className={styles.selectionMenuButton}
              onClick={() => {
                setSelectionQuestion(selectionExcerpt);
                setSelectionMenu(null);
                setAsking(true);
              }}
            >
              <Plus aria-hidden="true" className="h-4 w-4" />
              Frage stellen
            </button>
          )}
          {canCreateTask && (
            <button
              type="button"
              className={styles.selectionMenuButton}
              onClick={() => {
                setTaskExcerpt(selectionExcerpt);
                setSelectionMenu(null);
              }}
            >
              <ListTodo aria-hidden="true" className="h-4 w-4" />
              Aufgabe erstellen
            </button>
          )}
        </div>
      )}

      {noteExcerpt && selectedProvision && version && (
        <LawSelectionNoteDialog
          lawId={lawId}
          provisionId={selectedProvision.provision_id}
          versionId={version.id}
          paragraphLabel={noteExcerpt.paragraphLabel}
          paragraphAnchor={noteExcerpt.paragraphAnchorId}
          quote={noteExcerpt.text}
          provisionReference={noteExcerpt.provisionReference}
          canWriteShared={canWrite && knowledgeEnabled}
          onClose={() => setNoteExcerpt(null)}
          onCreated={(message) => setActionNotice(message)}
        />
      )}

      {taskExcerpt && actionContext && (
        <LawSelectionTaskDialog
          text={taskExcerpt.text}
          provisionReference={taskExcerpt.provisionReference}
          lawTitle={lawTitle || act.title}
          lawShortTitle={lawShortTitle || legalAct?.short_title || ""}
          lawUrl={shareUrlForParagraph(
            taskExcerpt.paragraphLabel,
            taskExcerpt.paragraphAnchorId,
          )}
          linkTask={
            selectedProvision && version
              ? (taskId) =>
                  taskLink.mutateAsync({
                    taskId,
                    lawId,
                    provisionId: selectedProvision.provision_id,
                    versionId: version.id,
                    paragraphLabel: taskExcerpt.paragraphLabel,
                  })
              : undefined
          }
          onClose={() => setTaskExcerpt(null)}
          onCreated={() =>
            setActionNotice("Aufgabe aus der Markierung erstellt.")
          }
        />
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
          }}
          initialProvisionId={actionContext.provisionId}
          initialProvisionVersionId={actionContext.provisionVersionId}
          initialLegalAsOf={actionContext.legalAsOf}
          initialProvisionLabel={actionContext.provisionLabel}
          initialVersionLabel={actionContext.versionLabel}
          legalActId={legalActId ?? undefined}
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
