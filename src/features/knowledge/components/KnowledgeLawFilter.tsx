import { useEffect, useRef, useState } from "react";
import { Loader2, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLaw, useLaws } from "../laws/hooks";
import styles from "./KnowledgeWorkspace.module.css";

/**
 * Durchsuchbare Gesetzesauswahl neben den Wissensfiltern. Der gewählte
 * Gesetzeswert steht als `gesetz` in der URL und wird serverseitig mit den
 * übrigen Filtern kombiniert.
 */
export function KnowledgeLawFilter({
  value,
  onChange,
}: {
  value: string;
  onChange: (lawId: string) => void;
}) {
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const laws = useLaws({ search, archived: "active", pageSize: 20 });
  const selected = useLaw(value || null);

  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        container.current &&
        !container.current.contains(event.target)
      )
        setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  const select = (lawId: string) => {
    onChange(lawId);
    setSearch("");
    setOpen(false);
  };

  const label = selected.data
    ? `${selected.data.title}${selected.data.short_title ? ` (${selected.data.short_title})` : ""}`
    : value
      ? "Gesetz ausgewählt"
      : "";

  return (
    <div className={styles.lawFilter} ref={container}>
      <div className={styles.lawFilterSearch}>
        <Search aria-hidden="true" className={styles.lawFilterIcon} />
        <Input
          className={styles.lawFilterInput}
          aria-label="Gesetz suchen"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls="knowledge-law-filter-options"
          placeholder="Gesetz suchen …"
          value={search}
          onFocus={() => setOpen(true)}
          onChange={(event) => {
            setSearch(event.target.value);
            setOpen(true);
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") setOpen(false);
          }}
        />
        {(laws.isFetching || laws.debouncing) && (
          <Loader2
            aria-label="Gesetzessuche läuft"
            className={`${styles.lawFilterSpinner} animate-spin`}
          />
        )}
      </div>
      {value && (
        <span className={styles.lawFilterChip}>
          <span>{label}</span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className={styles.lawFilterClear}
            aria-label="Gesetzesfilter entfernen"
            onClick={() => select("")}
          >
            <X className="h-3.5 w-3.5" />
          </Button>
        </span>
      )}
      {open && (
        <div
          id="knowledge-law-filter-options"
          className={styles.lawFilterOptions}
          role="listbox"
          aria-label="Gesetz auswählen"
        >
          <Button
            type="button"
            role="option"
            aria-selected={!value}
            className={`${styles.lawFilterOption} ${!value ? styles.selectedLawFilter : ""}`}
            onClick={() => select("")}
          >
            <span className={styles.lawFilterTitle}>Alle Gesetze</span>
          </Button>
          {laws.isPending || laws.debouncing ? (
            <p className={styles.lawFilterHint}>Gesetze werden gesucht …</p>
          ) : laws.isError ? (
            <p role="alert" className={styles.lawFilterHint}>
              Gesetze konnten nicht geladen werden.
            </p>
          ) : laws.items.length === 0 ? (
            <p className={styles.lawFilterHint}>
              {search
                ? "Keine passenden aktiven Gesetze gefunden."
                : "Noch keine aktiven Gesetze im Katalog."}
            </p>
          ) : (
            laws.items.map((law) => (
              <Button
                key={law.id}
                type="button"
                role="option"
                aria-selected={value === law.id}
                className={`${styles.lawFilterOption} ${value === law.id ? styles.selectedLawFilter : ""}`}
                onClick={() => select(law.id)}
              >
                <span className={styles.lawFilterTitle}>{law.title}</span>
                <span className={styles.lawFilterShort}>{law.short_title}</span>
              </Button>
            ))
          )}
          {laws.hasNextPage && (
            <Button
              type="button"
              variant="ghost"
              className={styles.lawFilterOption}
              disabled={laws.isFetching}
              onClick={() => void laws.fetchNextPage()}
            >
              Mehr Gesetze laden
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
