import { useState } from "react";
import { Link2, Loader2, Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { useLegalAct, useLegalActSearch } from "../hooks";
import {
  isLegalActLinkedToOtherLaw,
  lawJurisdictionLabel,
  legalActMatchLabel,
  legalActSuggestionQuery,
} from "../logic";
import styles from "./LawCatalog.module.css";

interface LegalActPickerProps {
  selectedId: string | null | undefined;
  lawId?: string;
  lawTitle: string;
  lawShortTitle: string;
  onSelect: (legalActId: string | null) => void;
  disabled?: boolean;
  invalid?: boolean;
}

function publishedLabel(count: number): string {
  return count > 0
    ? "Veröffentlichte zentrale Fassung verfügbar"
    : "Noch keine veröffentlichte zentrale Fassung";
}

export function LegalActPicker({
  selectedId,
  lawId,
  lawTitle,
  lawShortTitle,
  onSelect,
  disabled = false,
  invalid = false,
}: LegalActPickerProps) {
  const [query, setQuery] = useState("");
  const selected = useLegalAct(selectedId);
  const suggestionQuery =
    query.trim() || legalActSuggestionQuery(lawTitle, lawShortTitle);
  const search = useLegalActSearch(suggestionQuery, {
    enabled: !disabled,
    pageSize: 10,
  });
  const showingSuggestions = !query.trim();
  const hasSearchTerm = suggestionQuery.trim().length >= 2;

  return (
    <div className={styles.legalActPicker}>
      <div className={styles.legalActHint}>
        <Link2 aria-hidden="true" className="h-4 w-4" />
        <span>
          Optional: Verknüpfe die Akte mit einer öffentlichen
          Rechtsvorschrift. Die Auswahl ist jederzeit änderbar; es wird nichts
          automatisch anhand ähnlicher Titel zusammengeführt.
        </span>
      </div>

      {selectedId && (
        <div className={styles.legalActSelected} aria-live="polite">
          <div>
            <p className={styles.legalActSelectedTitle}>
              {selected.isPending
                ? "Verknüpfte Rechtsvorschrift wird geladen …"
                : selected.data?.title ??
                  "Die verknüpfte Rechtsvorschrift ist nicht mehr verfügbar."}
            </p>
            {selected.data && (
              <p className={styles.legalActMeta}>
                {selected.data.short_title}
                {selected.data.official_abbreviation
                  ? ` · ${selected.data.official_abbreviation}`
                  : ""}{" "}
                · {lawJurisdictionLabel(selected.data.jurisdiction)}
              </p>
            )}
          </div>
          {!disabled && (
            <button
              type="button"
              className={styles.legalActClear}
              onClick={() => onSelect(null)}
            >
              <X aria-hidden="true" className="h-4 w-4" />
              Auswahl entfernen
            </button>
          )}
        </div>
      )}

      <label className={styles.legalActSearch}>
        <span className={styles.legalActSearchLabel}>
          {selectedId
            ? "Andere öffentliche Rechtsvorschrift suchen"
            : "Öffentliche Rechtsvorschrift suchen"}
        </span>
        <span className={styles.legalActSearchField}>
          <Search aria-hidden="true" className={styles.legalActSearchIcon} />
          <Input
            id="law-legal-act-search"
            value={query}
            disabled={disabled}
            aria-invalid={invalid || undefined}
            aria-describedby={
              invalid ? "law-legal-act-error" : "law-legal-act-hint"
            }
            maxLength={100}
            placeholder="Titel, Abkürzung oder Rechtsgebiet …"
            onChange={(event) => setQuery(event.target.value)}
          />
          {(search.isFetching || search.debouncing) && (
            <Loader2
              aria-label="Auswahl wird durchsucht"
              className={styles.legalActSearchPending}
            />
          )}
        </span>
      </label>

      <p id="law-legal-act-hint" className={styles.legalActAssist}>
        {showingSuggestions
          ? "Mögliche Übereinstimmungen aus Titel und Abkürzung. Erst ein Klick übernimmt die Auswahl."
          : "Durchsucht Titel, Kurzbezeichnung, amtliche Abkürzung und Rechtsgebiet."}
      </p>

      <div
        className={styles.legalActResults}
        aria-label={
          showingSuggestions
            ? "Mögliche öffentliche Rechtsvorschriften"
            : "Suchergebnisse öffentlicher Rechtsvorschriften"
        }
      >
        {!hasSearchTerm ? (
          <p className={styles.legalActState} role="status">
            Bitte mindestens zwei Zeichen eingeben.
          </p>
        ) : search.isError ? (
          <p className={styles.legalActState} role="alert">
            Die öffentlichen Rechtsvorschriften konnten nicht geladen werden.
          </p>
        ) : search.isPending || search.debouncing ? (
          <p className={styles.legalActState} role="status">
            Auswahl wird geladen …
          </p>
        ) : search.items.length === 0 ? (
          <p className={styles.legalActState} role="status">
            Keine passende öffentliche Rechtsvorschrift gefunden.
          </p>
        ) : (
          <ul className={styles.legalActList}>
            {search.items.map((candidate) => {
              const selectedCandidate = candidate.id === selectedId;
              const linkedElsewhere = isLegalActLinkedToOtherLaw(
                candidate,
                lawId,
              );
              return (
                <li key={candidate.id}>
                  <button
                    type="button"
                    className={`${styles.legalActOption} ${
                      selectedCandidate ? styles.legalActOptionSelected : ""
                    } ${linkedElsewhere ? styles.legalActOptionDisabled : ""}`}
                    disabled={disabled || linkedElsewhere}
                    aria-pressed={selectedCandidate}
                    onClick={() => onSelect(candidate.id)}
                  >
                    <span className={styles.legalActOptionBody}>
                      <span className={styles.legalActOptionTitle}>
                        {candidate.title}
                      </span>
                      <span className={styles.legalActMeta}>
                        {candidate.short_title}
                        {candidate.official_abbreviation
                          ? ` · ${candidate.official_abbreviation}`
                          : ""}{" "}
                        · {lawJurisdictionLabel(candidate.jurisdiction)}
                      </span>
                      <span className={styles.legalActAssist}>
                        {legalActMatchLabel(candidate, suggestionQuery)} ·{" "}
                        {publishedLabel(candidate.published_version_count)}
                      </span>
                      {linkedElsewhere && (
                        <span className={styles.legalActDuplicate}>
                          Bereits mit „{candidate.linked_law_title}“ verknüpft
                        </span>
                      )}
                    </span>
                    {selectedCandidate && (
                      <span className={styles.legalActCurrent}>Ausgewählt</span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {search.items.length > 0 && (
        <p className={styles.legalActCount} role="status">
          {search.totalCount} Treffer im öffentlichen Bestand
        </p>
      )}
    </div>
  );
}
