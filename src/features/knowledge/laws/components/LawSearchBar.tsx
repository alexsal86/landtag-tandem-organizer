import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type RefObject,
} from "react";
import { useNavigate } from "react-router-dom";
import { Loader2, Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { lawDetailPath } from "../logic";
import {
  legalVersionPeriodLabel,
  legalVersionStatusLabel,
} from "../reader";
import {
  LEGAL_SEARCH_MAX_QUERY,
  LEGAL_SEARCH_MIN_QUERY,
  legalNormHitLabel,
  legalNormHitPath,
  legalSearchSuggestionPath,
  normalizeLegalSearchQuery,
  parseLegalNormQuery,
  stepLegalSearchIndex,
} from "../search";
import type {
  LegalNormHit,
  LegalSearchHistoryEntry,
  LegalSearchSuggestion,
} from "../search";
import {
  useLegalNormLookup,
  useLegalSearchHistory,
  useLegalSearchHistoryMutations,
  useLegalSearchSuggestions,
} from "../hooks";
import workspaceStyles from "../../components/KnowledgeWorkspace.module.css";
import styles from "./LawSearchBar.module.css";

type AssistEntry =
  | { group: string; type: "history"; entry: LegalSearchHistoryEntry }
  | { group: string; type: "norm"; hit: LegalNormHit }
  | { group: string; type: "suggestion"; suggestion: LegalSearchSuggestion };

export interface LawSearchBarProps {
  query: string;
  onQueryChange: (value: string) => void;
  /** Der Fokus-Fokus der Wissensansicht springt mit „/“ hierher. */
  inputRef?: RefObject<HTMLInputElement | null>;
  fullTextPending?: boolean;
  fullTextDebouncing?: boolean;
  /** Eingebettete Arbeitsflächen wählen den Rechtsakt, statt die Route zu wechseln. */
  onOpenAct?: (actId: string) => void;
}

/**
 * Suchzeile des Gesetzesbereichs. Sie erkennt ausdrückliche Normangaben
 * („§ 90 SchG“, „Art. 12 GG“, „§ 7 Abs. 2“), zeigt Autovervollständigung für
 * Gesetze, Normen und juristische Begriffe und bietet die persönliche
 * Suchhistorie erneut ausführbar an. Die eigentliche Wortlautsuche läuft
 * unverändert über die gemeinsame Suchzeile der Wissensansicht.
 */
export function LawSearchBar({
  query,
  onQueryChange,
  inputRef,
  fullTextPending = false,
  fullTextDebouncing = false,
  onOpenAct,
}: LawSearchBarProps) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const localInputRef = useRef<HTMLInputElement>(null);
  const resolvedRef = inputRef ?? localInputRef;
  const closeTimer = useRef<number | null>(null);
  const listId = useId();
  const normalized = normalizeLegalSearchQuery(query);
  const normQuery = parseLegalNormQuery(normalized);
  const normLookup = useLegalNormLookup(normalized);
  const suggestions = useLegalSearchSuggestions(normalized);
  const history = useLegalSearchHistory();
  const { record, remove, clear } = useLegalSearchHistoryMutations();

  useEffect(() => {
    return () => {
      if (closeTimer.current) window.clearTimeout(closeTimer.current);
    };
  }, []);

  const entries = useMemo(() => {
    const list: AssistEntry[] = [];
    if (!normalized) {
      for (const entry of history.data ?? []) {
        list.push({ group: "Zuletzt gesucht", type: "history", entry });
      }
      return list;
    }
    for (const hit of normLookup.items.slice(0, 5)) {
      list.push({ group: "Normtreffer", type: "norm", hit });
    }
    for (const suggestion of suggestions.items) {
      // Aufgelöste Normen liefert bereits legal_norm_lookup inklusive Absatz.
      if (suggestion.kind === "norm") continue;
      list.push({
        group: suggestion.kind === "act" ? "Gesetze" : "Begriffe",
        type: "suggestion",
        suggestion,
      });
    }
    return list;
  }, [normalized, history.data, normLookup.items, suggestions.items]);

  const showHistory = open && !normalized && entries.length > 0;
  const showSuggestions = open && normalized.length >= LEGAL_SEARCH_MIN_QUERY;
  const showPanel = showHistory || showSuggestions;
  const activeEntry = activeIndex >= 0 ? entries[activeIndex] : undefined;

  const close = () => {
    setOpen(false);
    setActiveIndex(-1);
  };

  const scheduleClose = () => {
    if (closeTimer.current) window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => {
      setOpen(false);
      setActiveIndex(-1);
    }, 120);
  };

  const remember = (
    value: string,
    kind: "suche" | "norm",
    resultCount = 0,
  ) => {
    record.mutate({ query: value, kind, resultCount });
  };

  const submit = () => {
    if (normalized.length < LEGAL_SEARCH_MIN_QUERY) return;
    // Eine eindeutige Normangabe springt direkt in die geltende Fassung;
    // mehrdeutige Angaben bleiben als Trefferliste sichtbar.
    const direct =
      normQuery && normLookup.items.length === 1 ? normLookup.items[0] : null;
    remember(normalized, normQuery ? "norm" : "suche", normLookup.items.length);
    close();
    if (direct) {
      if (onOpenAct) onOpenAct(direct.actId);
      else navigate(legalNormHitPath(direct));
    }
  };

  const activate = (entry: AssistEntry) => {
    if (entry.type === "history") {
      onQueryChange(entry.entry.query);
      remember(entry.entry.query, entry.entry.kind, entry.entry.resultCount);
      close();
      return;
    }
    if (entry.type === "norm") {
      remember(entry.hit.query, "norm", 1);
      close();
      if (onOpenAct) onOpenAct(entry.hit.actId);
      else navigate(legalNormHitPath(entry.hit));
      return;
    }
    const suggestion = entry.suggestion;
    const path = legalSearchSuggestionPath(suggestion);
    if (path) {
      remember(suggestion.query, "norm", 1);
      close();
      if (onOpenAct && suggestion.actId) onOpenAct(suggestion.actId);
      else navigate(path);
      return;
    }
    if (suggestion.kind === "act" && suggestion.actId) {
      remember(suggestion.query, "suche", 1);
      close();
      if (onOpenAct) onOpenAct(suggestion.actId);
      else navigate(lawDetailPath(suggestion.actId));
      return;
    }
    // Begriffe übernehmen den redaktionellen Suchbegriff in die Suchzeile.
    onQueryChange(suggestion.query);
    setActiveIndex(-1);
  };

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      if (showPanel) close();
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (entries.length === 0) return;
      setOpen(true);
      setActiveIndex((current) =>
        stepLegalSearchIndex(
          current,
          event.key === "ArrowDown" ? 1 : -1,
          entries.length,
        ),
      );
      return;
    }
    if (event.key === "Tab") {
      close();
      return;
    }
    if (event.key === "Enter" && !event.shiftKey && !event.ctrlKey && !event.metaKey) {
      if (activeEntry) {
        event.preventDefault();
        activate(activeEntry);
        return;
      }
      submit();
    }
  };

  const pending =
    fullTextPending ||
    fullTextDebouncing ||
    suggestions.isFetching ||
    normLookup.isFetching;

  return (
    <div className={styles.searchBar}>
      <div className={workspaceStyles.search}>
        <Search className={workspaceStyles.searchIcon} />
        <Input
          ref={resolvedRef}
          className={workspaceStyles.searchInput}
          aria-label="Gesetzeswortlaut oder Norm durchsuchen"
          aria-describedby={
            normalized.length === 1 ? "law-search-min-hint" : undefined
          }
          aria-expanded={showPanel}
          aria-controls={showPanel ? `${listId}-list` : undefined}
          aria-autocomplete="list"
          aria-activedescendant={
            activeIndex >= 0 ? `${listId}-option-${activeIndex}` : undefined
          }
          role="combobox"
          placeholder="§ 90 SchG, Art. 12 GG oder Wortlaut …"
          maxLength={LEGAL_SEARCH_MAX_QUERY}
          value={query}
          onChange={(event) => {
            onQueryChange(event.target.value);
            setActiveIndex(-1);
            setOpen(true);
          }}
          onFocus={() => {
            if (closeTimer.current) window.clearTimeout(closeTimer.current);
            setOpen(true);
          }}
          onBlur={scheduleClose}
          onKeyDown={handleKeyDown}
        />
        {pending && (
          <Loader2
            aria-label="Suche läuft"
            className={`${workspaceStyles.searchPending} animate-spin`}
          />
        )}
      </div>

      {normalized.length === 1 && (
        <p id="law-search-min-hint" className={workspaceStyles.searchHint} role="status">
          Mindestens 2 Zeichen eingeben.
        </p>
      )}

      {showPanel && (
        <div
          className={styles.panel}
          id={`${listId}-list`}
          role="listbox"
          aria-label={showHistory ? "Zuletzt gesucht" : "Suchvorschläge"}
        >
          {showHistory && (
            <div className={styles.panelHeader}>
              <span>Zuletzt gesucht</span>
              <button
                type="button"
                className={styles.clearAll}
                onClick={() => clear.mutate()}
                disabled={clear.isPending}
              >
                Verlauf löschen
              </button>
            </div>
          )}

          {entries.map((entry, index) => (
            <div key={entryKey(entry)} className={styles.entry}>
              {(index === 0 || entries[index - 1].group !== entry.group) && (
                <p className={styles.groupLabel}>{entry.group}</p>
              )}
              <div className={styles.entryRow}>
                <button
                  type="button"
                  role="option"
                  id={`${listId}-option-${index}`}
                  aria-selected={index === activeIndex}
                  className={`${styles.option} ${
                    index === activeIndex ? styles.optionActive : ""
                  }`}
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => activate(entry)}
                >
                  <span className={styles.optionLabel}>{entryLabel(entry)}</span>
                  <span className={styles.optionDetail}>{entryDetail(entry)}</span>
                </button>
                {entry.type === "history" && (
                  <button
                    type="button"
                    className={styles.removeEntry}
                    aria-label={`„${entry.entry.query}“ aus dem Verlauf entfernen`}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={(event) => {
                      event.stopPropagation();
                      remove.mutate(entry.entry.id);
                    }}
                  >
                    <X aria-hidden="true" className={styles.removeIcon} />
                  </button>
                )}
              </div>
            </div>
          ))}

          {showSuggestions &&
            entries.length === 0 &&
            !suggestions.isFetching &&
            !suggestions.debouncing &&
            !normLookup.isFetching && (
              <p className={styles.empty}>
                Keine Vorschläge. Die Eingabetaste sucht im Wortlaut.
              </p>
            )}

          {record.isError || remove.isError || clear.isError ? (
            <p className={styles.error} role="alert">
              Der Suchverlauf konnte nicht gespeichert werden.
            </p>
          ) : null}
        </div>
      )}

    </div>
  );
}

function entryKey(entry: AssistEntry): string {
  if (entry.type === "history") return `history-${entry.entry.id}`;
  if (entry.type === "norm")
    return `norm-${entry.hit.actId}-${entry.hit.provisionId}`;
  return `suggestion-${entry.suggestion.kind}-${entry.suggestion.label}-${entry.suggestion.actId ?? ""}`;
}

function entryLabel(entry: AssistEntry): string {
  if (entry.type === "history") return entry.entry.query;
  if (entry.type === "norm") return legalNormHitLabel(entry.hit);
  return entry.suggestion.label;
}

function entryDetail(entry: AssistEntry): string {
  if (entry.type === "history") {
    return entry.entry.kind === "norm" ? "Normabfrage" : "Suchanfrage";
  }
  if (entry.type === "norm") {
    const parts = [entry.hit.detail];
    if (entry.hit.versionStatus) {
      parts.push(legalVersionStatusLabel(entry.hit.versionStatus));
    }
    if (entry.hit.validFrom) {
      parts.push(
        legalVersionPeriodLabel({
          valid_from: entry.hit.validFrom,
          valid_to: entry.hit.validTo,
        }),
      );
    }
    if (entry.hit.absatz && !entry.hit.absatzAvailable) {
      parts.push("Absatz nicht gefunden – Norm wird geöffnet");
    }
    return parts.filter(Boolean).join(" · ");
  }
  return [
    entry.suggestion.detail,
    entry.suggestion.versionStatus
      ? legalVersionStatusLabel(entry.suggestion.versionStatus)
      : "",
  ]
    .filter(Boolean)
    .join(" · ");
}
