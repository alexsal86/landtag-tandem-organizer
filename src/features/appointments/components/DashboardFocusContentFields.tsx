import { useEffect, useRef, useState } from "react";
import { ChevronDown, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";
import {
  contributionOptions, dressCodeOptions, focusModes, focusModeLabels, maxDashboardKeyPoints, maxDashboardKeyPointLength,
  focusValuesEqual, isKeyPointRef, readDashboardKeyPoints,
  type DashboardFocusContent, type DashboardKeyPoint, type DeputyFocusData, type FocusPreparationData,
} from "@/features/appointments/dashboardFocus";
import { focusSuggestionHint, isFocusTargetFilled, type FocusSuggestion } from "@/features/appointments/focusSuggestions";
import { toggleBriefingKeyPoint, type BriefingStatement } from "@/features/appointments/briefingKeyPoints";
import { useDepartureBuffer } from "@/features/appointments/departureBuffer";
import { DeputyFocusPreview, type FocusPreviewAppointment } from "./DeputyFocusPreview";
import { FocusTemplatePicker } from "./FocusTemplatePicker";
import { DashboardContactField } from "./DashboardContactField";

const selectClass = "h-9 w-full rounded-md border bg-background px-2";
const blankPoint: DashboardKeyPoint = { text: "", visible: true };

export function DashboardFocusContentFields({ value, onChange, refLabels, knownRefs }: {
  value?: DashboardFocusContent;
  onChange: (patch: DashboardFocusContent) => void;
  refLabels?: Record<string, string>;
  /** Referenzen der aktuellen Briefing-Aussagen; ohne Angabe gilt jede Markierung als gültig. */
  knownRefs?: ReadonlySet<string>;
}) {
  const [custom, setCustom] = useState(false);
  const contribution = value?.dashboard_contribution ?? "";
  const isPreset = contributionOptions.some(option => option === contribution);
  const isCustom = !isPreset && (custom || Boolean(contribution));
  const entries = value?.dashboard_key_points ?? [];
  const refEntries = entries.filter(isKeyPointRef);
  // Verwaiste Markierungen (Aussage gelöscht oder ersetzt) belegen keinen Platz
  // und werden getrennt gekennzeichnet, statt als „Im Briefing markiert“ zu gelten.
  const orphanRefs = knownRefs ? refEntries.filter(entry => !knownRefs.has(entry.ref)) : [];
  const validRefs = knownRefs ? refEntries.filter(entry => knownRefs.has(entry.ref)) : refEntries;
  const occupied = knownRefs
    ? entries.filter(entry => !isKeyPointRef(entry) || knownRefs.has(entry.ref)).length
    : entries.length;
  const textPoints = entries.filter((entry): entry is DashboardKeyPoint => !isKeyPointRef(entry));
  const points = textPoints.length ? textPoints : [blankPoint];
  const withRefs = (next: DashboardKeyPoint[]) => [...next, ...refEntries];

  function changePoint(index: number, patch: Partial<DashboardKeyPoint>) {
    onChange({ dashboard_key_points: withRefs(points.map((point, i) => i === index ? { ...point, ...patch } : point)) });
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="space-y-1 text-sm">
          <span>Dein Beitrag</span>
          <select className={selectClass} value={isCustom ? "custom" : contribution} onChange={event => {
            const selected = event.target.value;
            setCustom(selected === "custom");
            onChange(selected
              ? { dashboard_contribution: selected === "custom" ? "" : selected }
              : { dashboard_contribution: null, dashboard_contribution_minutes: null });
          }}>
            <option value="">Kein Beitrag</option>
            {contributionOptions.map(option => <option key={option}>{option}</option>)}
            <option value="custom">Anderer Beitrag</option>
          </select>
        </label>
        <label className="space-y-1 text-sm">
          <span>Dauer des Beitrags in Minuten</span>
          <Input type="number" min={1} max={1440} step={1} disabled={!contribution.trim()}
            value={value?.dashboard_contribution_minutes ?? ""} onChange={event => {
              const minutes = event.target.valueAsNumber;
              if (event.target.value === "" || Number.isInteger(minutes) && minutes >= 1 && minutes <= 1440) {
                onChange({ dashboard_contribution_minutes: event.target.value === "" ? null : minutes });
              }
            }} />
        </label>
        <label className="space-y-1 text-sm">
          <span>Dresscode</span>
          <select className={selectClass} value={value?.dashboard_dress_code ?? ""} onChange={event => {
            onChange({ dashboard_dress_code: dressCodeOptions.find(option => option === event.target.value) ?? null });
          }}>
            <option value="">Keine Angabe</option>
            {dressCodeOptions.map(option => <option key={option}>{option}</option>)}
          </select>
        </label>
        {isCustom && <label className="space-y-1 text-sm sm:col-span-3">
          <span>Eigener Beitrag</span>
          <Input value={contribution} maxLength={200} onChange={event => onChange({ dashboard_contribution: event.target.value })} />
        </label>}
      </div>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Das Wichtigste</legend>
        <p className="text-xs text-muted-foreground">
          Bis zu {maxDashboardKeyPoints} Stichpunkte oder Briefing-Markierungen erscheinen im Abgeordneten-Dashboard.
        </p>
        {validRefs.map(entry => (
          <div key={entry.ref} className="flex items-center gap-2 rounded-md border bg-muted/30 px-2 py-1">
            <span className="min-w-0 flex-1 break-words text-sm">{refLabels?.[entry.ref] ?? "Im Briefing markiert"}</span>
            <span className="shrink-0 text-xs text-muted-foreground">Briefing</span>
            <Button type="button" variant="ghost" size="icon" className="shrink-0" aria-label="Briefing-Markierung entfernen"
              onClick={() => onChange({ dashboard_key_points: entries.filter(candidate => candidate !== entry) })}>
              <X className="size-4" aria-hidden="true" />
            </Button>
          </div>
        ))}
        {orphanRefs.length > 0 && <div className="space-y-2 rounded-md border border-dashed border-destructive/40 bg-destructive/5 px-2 py-2">
          <p className="text-xs font-medium">Markierungen ohne Briefing-Aussage</p>
          <p className="text-xs text-muted-foreground">
            Die Aussage wurde im Briefing gelöscht oder ersetzt. Diese Markierungen belegen keinen der
            {` ${maxDashboardKeyPoints} `}Plätze und werden beim Speichern entfernt.
          </p>
          {orphanRefs.map(entry => (
            <div key={entry.ref} className="flex items-center gap-2">
              <span className="min-w-0 flex-1 break-words text-sm text-muted-foreground">
                Aussage nicht mehr im Briefing
              </span>
              <Button type="button" variant="ghost" size="icon" className="shrink-0"
                aria-label="Verwaiste Briefing-Markierung entfernen"
                onClick={() => onChange({ dashboard_key_points: entries.filter(candidate => candidate !== entry) })}>
                <X className="size-4" aria-hidden="true" />
              </Button>
            </div>
          ))}
        </div>}
        {points.map((point, index) => (
          <div key={index} className="flex items-center gap-2">
            <input type="checkbox" className="size-4 shrink-0 accent-primary"
              aria-label={`Stichpunkt ${index + 1} im Dashboard anzeigen`}
              checked={point.visible} onChange={event => changePoint(index, { visible: event.target.checked })} />
            <Input aria-label={`Stichpunkt ${index + 1}`} placeholder="Stichpunkt in aller Kürze"
              maxLength={maxDashboardKeyPointLength} value={point.text} onChange={event => changePoint(index, { text: event.target.value })} />
            <Button type="button" variant="ghost" size="icon" className="shrink-0" aria-label={`Stichpunkt ${index + 1} entfernen`}
              disabled={points.length === 1 && !point.text}
              onClick={() => onChange({ dashboard_key_points: withRefs(points.filter((_, i) => i !== index)) })}>
              <X className="size-4" aria-hidden="true" />
            </Button>
          </div>
        ))}
        {occupied < maxDashboardKeyPoints && <Button type="button" variant="outline" size="sm"
          onClick={() => onChange({ dashboard_key_points: withRefs([...points, blankPoint]) })}>
          Stichpunkt hinzufügen
        </Button>}
      </fieldset>
    </div>
  );
}

/** Felder, die der gemeinsame Editor schreibt: ausschließlich Spalten am Termin. */
export type DeputyFocusPatch = DashboardFocusContent & {
  dashboard_focus?: string | null;
  travel_minutes?: number | null;
  dashboard_contact_id?: string | null;
  departure_buffer_minutes?: number | null;
};

/** Anzeigewerte dürfen roh aus der Datenbank kommen; der Editor normalisiert sie. */
export type DeputyFocusValue = Omit<DeputyFocusPatch, "dashboard_dress_code" | "dashboard_key_points"> & {
  dashboard_dress_code?: unknown;
  dashboard_key_points?: unknown;
};

/**
 * Gemeinsamer, optionaler Editor „Für den Abgeordneten“.
 *
 * Dieselben Felder und derselbe Datensatz in Terminanlage, Kalenderbearbeitung,
 * Kurz- und Langbriefing: Er schreibt die Dashboard-Spalten des Termins, nicht
 * preparation_data. `onSave` bleibt den Ansichten vorbehalten, die selbst
 * speichern (Briefings); Anlage und Kalender übernehmen die Werte in ihren
 * bestehenden Speichervorgang.
 */
export function DeputyFocusEditor({ value, onChange, onSave, saving = false, dirty = false, suggestions = [], statements = [], appointment, briefingReady = false, preparation }: {
  value?: DeputyFocusValue;
  onChange: (patch: Partial<DeputyFocusPatch>) => void;
  onSave?: () => void | Promise<void>;
  saving?: boolean;
  dirty?: boolean;
  suggestions?: FocusSuggestion[];
  statements?: BriefingStatement[];
  /** Termin der aktuellen Ansicht für die Live-Vorschau; ohne ihn keine Vorschau. */
  appointment?: FocusPreviewAppointment | null;
  briefingReady?: boolean;
  preparation?: FocusPreparationData | null;
}) {
  const departureBuffer = useDepartureBuffer();
  // Der Editor führt seinen Entwurf selbst: Die Vorschau muss auch dann die
  // ungespeicherten Eingaben zeigen, wenn der Elternwert noch den gespeicherten
  // Stand trägt. Übernommen wird nur ein inhaltlich neuer Stand – ein Neuladen
  // der Terminabfrage mit denselben Werten überschreibt den Entwurf nicht.
  const [draft, setDraft] = useState<DeputyFocusValue>(value ?? {});
  const adoptedValue = useRef<DeputyFocusValue>(value ?? {});
  useEffect(() => {
    const next = value ?? {};
    if (focusValuesEqual(adoptedValue.current, next)) return;
    adoptedValue.current = next;
    setDraft(next);
  }, [value]);
  const update = (patch: Partial<DeputyFocusPatch>) => {
    setDraft(previous => ({ ...previous, ...patch }));
    onChange(patch);
  };
  const points = readDashboardKeyPoints(draft.dashboard_key_points);
  const content: DashboardFocusContent = {
    dashboard_contribution: draft.dashboard_contribution ?? null,
    dashboard_contribution_minutes: draft.dashboard_contribution_minutes ?? null,
    dashboard_dress_code: dressCodeOptions.find(option => option === draft.dashboard_dress_code) ?? null,
    dashboard_key_points: points,
  };
  const filled = Boolean(content.dashboard_contribution?.trim() || content.dashboard_dress_code
    || points.some(entry => !isKeyPointRef(entry) && entry.text.trim()) || draft.travel_minutes || draft.dashboard_contact_id
    || draft.departure_buffer_minutes != null
    || (draft.dashboard_focus && draft.dashboard_focus !== "auto"));
  const [open, setOpen] = useState(filled);
  const current: DeputyFocusData = {
    dashboard_contact_id: draft.dashboard_contact_id ?? null,
    dashboard_contribution: draft.dashboard_contribution ?? null,
    dashboard_contribution_minutes: draft.dashboard_contribution_minutes ?? null,
    travel_minutes: draft.travel_minutes ?? null,
  };
  // Nur Markierungen, deren Aussage das Briefing noch kennt, belegen einen Platz.
  const knownRefs = statements.length ? new Set(statements.map(statement => statement.ref)) : undefined;
  const selectedRefs = new Set(points
    .filter(entry => isKeyPointRef(entry) && (!knownRefs || knownRefs.has(entry.ref)))
    .map(entry => (entry as { ref: string }).ref));
  const occupied = points.filter(entry => !isKeyPointRef(entry) || !knownRefs || knownRefs.has(entry.ref)).length;
  const atLimit = occupied >= maxDashboardKeyPoints;
  const refLabels = statements.length
    ? Object.fromEntries(statements.map(statement => [statement.ref, statement.text]))
    : undefined;
  const openSuggestions = suggestions.filter(suggestion => !isFocusTargetFilled(current, suggestion.target));
  // Eingeklappt nur ein Hinweis auf die Anzahl: nichts wird vorausgewählt oder übernommen.
  const suggestionHint = focusSuggestionHint(openSuggestions.length, !open);
  const applySuggestion = (suggestion: FocusSuggestion) => {
    update(suggestion.target === "dashboard_contact_id" ? { dashboard_contact_id: String(suggestion.value) }
      : suggestion.target === "dashboard_contribution" ? { dashboard_contribution: String(suggestion.value) }
        : suggestion.target === "dashboard_contribution_minutes" ? { dashboard_contribution_minutes: Number(suggestion.value) }
          : { travel_minutes: Number(suggestion.value) });
  };

  return (
    <Collapsible open={open} onOpenChange={setOpen} className="rounded-xl border bg-muted/20">
      <CollapsibleTrigger asChild>
        <button type="button" className="flex w-full items-start justify-between gap-3 p-3 text-left">
          <span className="min-w-0">
            <span className="block text-sm font-medium">Für den Abgeordneten</span>
            {suggestionHint && <span className="mt-1 inline-flex items-center rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
              {suggestionHint}
            </span>}
            <span className={cn("block text-xs text-muted-foreground", suggestionHint && "mt-1")}>
              Optional: Was in „Als Nächstes“ erscheint. Dieselben Angaben am Termin gelten in Kalender, Kurz- und Langbriefing.
            </span>
          </span>
          <ChevronDown aria-hidden="true" className={cn("mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
        </button>
      </CollapsibleTrigger>
      <CollapsibleContent className="space-y-4 border-t p-3">
        <FocusTemplatePicker value={draft} onApply={update} />
        {openSuggestions.length > 0 && <div className="space-y-2 rounded-lg border border-dashed bg-background p-3">
          <div>
            <p className="text-sm font-medium">Vorschläge aus Termin und Briefing</p>
            <p className="text-xs text-muted-foreground">Nur eindeutige Quellen; ausgefüllte Angaben bleiben unverändert. Schätzwerte sind markiert und vor dem Speichern korrigierbar.</p>
          </div>
          <ul className="space-y-2">
            {openSuggestions.map(suggestion => (
              <li key={suggestion.target} className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm">
                    <span className="font-medium">{suggestion.title}:</span> {suggestion.display}
                    {suggestion.estimated && <span className="ml-1.5 rounded bg-palette-amber/15 px-1.5 py-0.5 text-[11px] font-medium text-palette-amber">Schätzung</span>}
                  </p>
                  <p className="text-xs text-muted-foreground">{suggestion.source}</p>
                </div>
                <Button type="button" size="sm" variant="outline" onClick={() => applySuggestion(suggestion)}>
                  Übernehmen
                </Button>
              </li>
            ))}
          </ul>
        </div>}
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="space-y-1 text-sm">
            <span>Darstellung in „Als Nächstes“</span>
            <select className={selectClass} value={draft.dashboard_focus ?? "auto"}
              onChange={event => update({ dashboard_focus: event.target.value === "auto" ? null : event.target.value })}>
              {focusModes.map(mode => <option key={mode} value={mode}>{focusModeLabels[mode]}</option>)}
            </select>
          </label>
          <label className="space-y-1 text-sm">
            <span>Fahrtzeit in Minuten</span>
            <Input type="number" min={1} max={1440} step={1} value={draft.travel_minutes ?? ""}
              onChange={event => {
                const minutes = event.target.valueAsNumber;
                if (event.target.value === "" || Number.isInteger(minutes) && minutes >= 1 && minutes <= 1440) {
                  update({ travel_minutes: event.target.value === "" ? null : minutes });
                }
              }} />
            <span className="block text-xs text-muted-foreground">
              Ohne Angabe gilt die Fahrtzeit aus dem Briefing.
            </span>
          </label>
          <label className="space-y-1 text-sm">
            <span>Abfahrtspuffer in Minuten</span>
            <Input type="number" min={0} max={60} step={1} placeholder={`Standard: ${departureBuffer}`}
              value={draft.departure_buffer_minutes ?? ""} onChange={event => {
                const minutes = event.target.valueAsNumber;
                if (event.target.value === "" || Number.isInteger(minutes) && minutes >= 0 && minutes <= 60) {
                  update({ departure_buffer_minutes: event.target.value === "" ? null : minutes });
                }
              }} />
            <span className="block text-xs text-muted-foreground">
              Leer = persönlicher Standard ({departureBuffer} Min., änderbar in den Einstellungen).
            </span>
          </label>
        </div>
        <DashboardFocusContentFields value={content} onChange={update} refLabels={refLabels} knownRefs={knownRefs} />
        {statements.length > 0 && <fieldset className="space-y-2 rounded-lg border bg-background p-3">
          <legend className="text-sm font-medium">Aussagen aus dem Briefing markieren</legend>
          <p className="text-xs text-muted-foreground">
            {selectedRefs.size}/{maxDashboardKeyPoints} markiert. Markiertes erscheint erst mit der Freigabe des Briefings
            im Dashboard und wird aus dem Briefing gelesen – es entsteht keine Textkopie.
          </p>
          {[...new Set(statements.map(statement => statement.group))].map(group => (
            <div key={group} className="space-y-1">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{group}</p>
              {statements.filter(statement => statement.group === group).map(statement => (
                <label key={statement.ref} className="flex items-start gap-2 text-sm">
                  <input type="checkbox" className="mt-1 size-4 shrink-0 accent-primary"
                    checked={selectedRefs.has(statement.ref)}
                    disabled={!selectedRefs.has(statement.ref) && atLimit}
                    onChange={() => update({ dashboard_key_points: toggleBriefingKeyPoint(points, statement.ref) })} />
                  <span className="min-w-0 break-words">{statement.text}</span>
                </label>
              ))}
            </div>
          ))}
        </fieldset>}
        <DashboardContactField value={draft.dashboard_contact_id} onChange={contactId => update({ dashboard_contact_id: contactId })} />
        {appointment && <DeputyFocusPreview value={draft} appointment={appointment} briefingReady={briefingReady}
          preparation={preparation} statements={statements} />}
        {onSave && <div className="flex justify-end">
          <Button type="button" size="sm" onClick={() => void onSave()} disabled={!dirty || saving}>
            {saving ? "Speichern…" : "Für den Abgeordneten speichern"}
          </Button>
        </div>}
      </CollapsibleContent>
    </Collapsible>
  );
}
