import { useEffect, useRef, useState, type FormEvent } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Loader2, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import ProceedingDetails from "@/features/parlis/ProceedingDetails";
import { loadPage, pageSize } from "@/features/parlis/page";
import {
  parlisDateFormat,
  type Proceeding,
} from "@/features/parlis/documents";
import "@/features/parlis/parlis.css";
import { useLawProceedingMutations } from "../proceedingsHooks";
import {
  LAW_PROCEEDING_RELATIONS,
  describeLawProceedingRelation,
  lawProceedingAssignmentError,
  lawProceedingCreatePayload,
  normalizeLawProceedingLegislature,
  validateLawProceedingDraft,
} from "../proceedings";
import type { LawProceedingDraft } from "../proceedings";
import workspaceStyles from "../../components/KnowledgeWorkspace.module.css";
import styles from "./LawDetail.module.css";

const legislatures = Array.from({ length: 18 - 9 + 1 }, (_, index) => 18 - index);

function formatDatum(value: string | null) {
  if (!value) return "";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : parlisDateFormat.format(parsed);
}

export function LawProceedingAssignDialog({
  law,
  defaultLegislature,
  onClose,
  onAssigned,
  onReturnFocus,
}: {
  law: {
    id: string;
    title: string;
    short_title: string;
  };
  defaultLegislature?: number | null;
  onClose: () => void;
  onAssigned: (created: unknown) => void;
  onReturnFocus?: () => void;
}) {
  const [legislature, setLegislature] = useState(
    defaultLegislature ?? legislatures[0],
  );
  const [mode, setMode] = useState<"search" | "manual">("search");
  const [search, setSearch] = useState("");
  const [searchText, setSearchText] = useState("");
  const [selected, setSelected] = useState<Proceeding | null>(null);
  const [manualVorgangsId, setManualVorgangsId] = useState("");
  const [relationType, setRelationType] = useState("");
  const [provisionReference, setProvisionReference] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const assignment = useLawProceedingMutations();
  const loadMore = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setSearchText(search.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  const results = useInfiniteQuery({
    queryKey: ["law-proceeding-picker", legislature, searchText],
    enabled: mode === "search",
    initialPageParam: 0,
    queryFn: ({ signal, pageParam }) =>
      loadPage(
        {
          period: legislature,
          search_text: searchText,
          page_offset: pageParam,
        },
        signal,
      ),
    getNextPageParam: (last, pages, offset) =>
      last.rows.length === pageSize && offset + pageSize < (pages[0]?.count ?? 0)
        ? offset + pageSize
        : undefined,
    staleTime: 60_000,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
  });

  const rows = results.data?.pages.flatMap((page) => page.rows) ?? [];
  const first = results.data?.pages[0];
  const searching = search.trim() !== searchText;

  const draft: LawProceedingDraft = {
    lawId: law.id,
    legislature: String(legislature),
    vorgangsId:
      mode === "manual" ? manualVorgangsId : (selected?.vorgangs_id ?? ""),
    relationType,
    provisionReference,
    note,
  };
  const validation = validateLawProceedingDraft(draft);
  const canSubmit =
    !assignment.isPending &&
    normalizeLawProceedingLegislature(legislature) !== null &&
    relationType.length > 0 &&
    (mode === "manual" ? manualVorgangsId.length > 0 : selected !== null);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    const fieldError =
      validation.legislature ??
      validation.vorgangsId ??
      validation.relationType ??
      validation.provisionReference ??
      validation.note;
    if (fieldError) {
      setError(fieldError);
      return;
    }
    const payload = lawProceedingCreatePayload(draft);
    if (!payload) {
      setError("Bitte Wahlperiode, Vorgang und fachliche Einordnung prüfen.");
      return;
    }
    try {
      const created = await assignment.mutateAsync({
        name: "law_proceeding_link_create",
        args: payload,
      });
      onAssigned(created);
    } catch (cause) {
      setError(
        lawProceedingAssignmentError(
          cause instanceof Error ? cause.message : "",
        ),
      );
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !assignment.isPending) onClose();
      }}
    >
      <DialogContent
        className={`${workspaceStyles.theme} ${workspaceStyles.dialog} ${styles.assignDialog} ${styles.proceedingDialog}`}
        overlayClassName="bg-black/40"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          onReturnFocus?.();
        }}
      >
        <DialogHeader className={workspaceStyles.dialogHeader}>
          <DialogTitle className={workspaceStyles.dialogTitle}>
            Parlamentarischen Vorgang zuordnen
          </DialogTitle>
          <DialogDescription className={workspaceStyles.dialogDescription}>
            Suche einen importierten PARLIS-Vorgang und ordne ihn{" "}
            {law.short_title} mit einer fachlichen Einordnung zu. Es wird nichts
            automatisch übernommen; die Zuordnung entsteht nur durch deine
            Bestätigung.
          </DialogDescription>
        </DialogHeader>

        <form noValidate onSubmit={submit}>
          <div className={styles.assignContext}>
            <span>{law.title}</span>
            <span>{law.short_title}</span>
          </div>

          <div className={styles.assignContextFields}>
            <div className={workspaceStyles.formField}>
              <Label htmlFor="law-proceeding-legislature">Wahlperiode</Label>
              <select
                id="law-proceeding-legislature"
                className={`${workspaceStyles.select} ${styles.select}`}
                value={legislature}
                onChange={(event) => {
                  setLegislature(Number(event.target.value));
                  setSelected(null);
                  setError("");
                }}
              >
                {legislatures.map((period) => (
                  <option key={period} value={period}>
                    {period}. Wahlperiode
                  </option>
                ))}
              </select>
            </div>
            <div className={workspaceStyles.formField}>
              <Label htmlFor="law-proceeding-relation">
                Fachliche Beziehung
              </Label>
              <select
                id="law-proceeding-relation"
                className={`${workspaceStyles.select} ${styles.select}`}
                value={relationType}
                aria-invalid={Boolean(validation.relationType)}
                onChange={(event) => {
                  setRelationType(event.target.value);
                  setError("");
                }}
              >
                <option value="">Bitte auswählen</option>
                {LAW_PROCEEDING_RELATIONS.map((relation) => (
                  <option key={relation.value} value={relation.value}>
                    {relation.label}
                  </option>
                ))}
              </select>
              <p className={styles.assignHint}>
                {relationType
                  ? describeLawProceedingRelation(relationType)
                  : "Die Einordnung beschreibt den fachlichen Bezug, nicht den amtlichen Verfahrensstatus."}
              </p>
            </div>
          </div>

          <fieldset className={styles.pickerMode}>
            <legend className="sr-only">Vorgang auswählen</legend>
            <label>
              <input
                type="radio"
                name="law-proceeding-mode"
                checked={mode === "search"}
                onChange={() => {
                  setMode("search");
                  setError("");
                }}
              />
              PARLIS durchsuchen
            </label>
            <label>
              <input
                type="radio"
                name="law-proceeding-mode"
                checked={mode === "manual"}
                onChange={() => {
                  setMode("manual");
                  setSelected(null);
                  setError("");
                }}
              />
              Vorgangs-ID manuell eingeben
            </label>
          </fieldset>

          {mode === "search" ? (
            <>
              <div className={workspaceStyles.formField}>
                <Label htmlFor="law-proceeding-search">Vorgang suchen</Label>
                <div className={styles.assignSearch}>
                  <Search
                    aria-hidden="true"
                    className={styles.assignSearchIcon}
                  />
                  <Input
                    className={workspaceStyles.formInput}
                    style={{ paddingLeft: 36, paddingRight: 36 }}
                    id="law-proceeding-search"
                    type="search"
                    autoFocus
                    value={search}
                    onChange={(event) => {
                      setSearch(event.target.value);
                      setSelected(null);
                      setError("");
                    }}
                    placeholder="Titel, Schlagwort, Drucksache …"
                    maxLength={200}
                  />
                  {(results.isFetching || searching) && (
                    <Loader2
                      aria-label="PARLIS-Suche läuft"
                      className={styles.assignSearchPending}
                    />
                  )}
                </div>
              </div>

              <div className={styles.pickerResults} aria-busy={results.isFetching}>
                {results.isError ? (
                  <p className={styles.pickerState} role="alert">
                    Die PARLIS-Suche konnte nicht geladen werden.
                  </p>
                ) : results.isPending ? (
                  <p className={styles.pickerState} role="status">
                    Vorgänge werden geladen …
                  </p>
                ) : rows.length === 0 ? (
                  <p className={styles.pickerState}>
                    Keine Vorgänge gefunden. Passe die Wahlperiode an oder gib
                    die Vorgangs-ID manuell ein.
                  </p>
                ) : (
                  <fieldset>
                    <legend className={styles.pickerLegend}>
                      {first?.count != null
                        ? `${first.count} Treffer`
                        : "Treffer"}
                      {selected ? " · ein Vorgang ausgewählt" : ""}
                    </legend>
                    <ul className={styles.pickerList}>
                      {rows.map((row) => {
                        const checked =
                          selected?.vorgangs_id === row.vorgangs_id;
                        return (
                          <li key={`${legislature}-${row.vorgangs_id}`}>
                            <label
                              className={`${styles.pickerOption} ${checked ? styles.pickerOptionSelected : ""}`}
                            >
                              <input
                                type="radio"
                                name="law-proceeding"
                                checked={checked}
                                onChange={() => {
                                  setSelected(row);
                                  setError("");
                                }}
                              />
                              <span className={styles.pickerText}>
                                <span className={styles.pickerMeta}>
                                  {[
                                    row.vorgangstyp,
                                    row.drucksache,
                                    formatDatum(row.datum),
                                  ]
                                    .filter(Boolean)
                                    .join(" · ")}
                                </span>
                                <span className={styles.pickerTitle}>
                                  {row.titel || row.vorgangs_id}
                                </span>
                              </span>
                            </label>
                          </li>
                        );
                      })}
                    </ul>
                  </fieldset>
                )}
                {results.hasNextPage && (
                  <div className={styles.pickerMore}>
                    <Button
                      ref={loadMore}
                      type="button"
                      className={workspaceStyles.button}
                      variant="outline"
                      disabled={results.isFetching}
                      onClick={() => void results.fetchNextPage()}
                    >
                      {results.isFetchingNextPage
                        ? "Weitere Vorgänge werden geladen …"
                        : "Weitere Vorgänge anzeigen"}
                    </Button>
                  </div>
                )}
              </div>

              {selected && (
                <details className={styles.pickerPreview}>
                  <summary>Text und Unterzeichner anzeigen</summary>
                  <div className="parlis-page">
                    <ProceedingDetails vorgangsId={selected.vorgangs_id} />
                  </div>
                </details>
              )}
            </>
          ) : (
            <div className={workspaceStyles.formField}>
              <Label htmlFor="law-proceeding-manual">Vorgangs-ID</Label>
              <Input
                className={workspaceStyles.formInput}
                id="law-proceeding-manual"
                autoFocus
                value={manualVorgangsId}
                onChange={(event) => {
                  setManualVorgangsId(event.target.value);
                  setError("");
                }}
                placeholder="z. B. V-246382"
                maxLength={100}
                aria-invalid={Boolean(validation.vorgangsId)}
              />
              <p className={styles.assignHint}>
                Die ID muss exakt dem importierten PARLIS-Vorgang der gewählten
                Wahlperiode entsprechen; führende oder abschließende Leerzeichen
                werden abgewiesen.
              </p>
            </div>
          )}

          <div className={styles.assignContextFields}>
            <div className={workspaceStyles.formField}>
              <Label htmlFor="law-proceeding-provision">
                Paragraphenreferenz (optional)
              </Label>
              <Input
                className={workspaceStyles.formInput}
                id="law-proceeding-provision"
                value={provisionReference}
                onChange={(event) => setProvisionReference(event.target.value)}
                placeholder="z. B. § 23 Abs. 2"
                maxLength={200}
                aria-invalid={Boolean(validation.provisionReference)}
              />
            </div>
            <div className={workspaceStyles.formField}>
              <Label htmlFor="law-proceeding-note">
                Interne Anmerkung (optional)
              </Label>
              <Input
                className={workspaceStyles.formInput}
                id="law-proceeding-note"
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="Nur für das Büro sichtbar"
                maxLength={2000}
                aria-invalid={Boolean(validation.note)}
              />
            </div>
          </div>

          <p className={styles.assignHint}>
            Die Zuordnung ist eine fachliche Einordnung. Regierungsantworten
            oder PARLIS-Texte werden nicht als geprüftes Fraktionswissen
            übernommen.
          </p>

          {error && (
            <p role="alert" className={styles.assignError}>
              {error}
            </p>
          )}

          <div className={styles.assignFooter}>
            <span className={styles.assignSelection} role="status">
              {mode === "manual"
                ? manualVorgangsId
                  ? "Manuelle Vorgangs-ID"
                  : "Keine Vorgangs-ID"
                : selected
                  ? `${selected.drucksache || selected.vorgangs_id} ausgewählt`
                  : "Kein Vorgang ausgewählt"}
            </span>
            <div
              className={`${workspaceStyles.formActions} ${styles.assignActions}`}
            >
              <Button
                className={`${workspaceStyles.button} ${workspaceStyles.ghostButton}`}
                type="button"
                variant="outline"
                disabled={assignment.isPending}
                onClick={onClose}
              >
                Abbrechen
              </Button>
              <Button
                className={`${workspaceStyles.button} ${workspaceStyles.primaryButton}`}
                disabled={!canSubmit}
              >
                {assignment.isPending ? "Wird zugeordnet …" : "Zuordnen"}
              </Button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
