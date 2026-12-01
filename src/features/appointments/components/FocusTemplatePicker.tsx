import { useState } from "react";
import { BookmarkPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useResolvedUserRole } from "@/hooks/useResolvedUserRole";
import { dressCodeOptions, focusModeLabels, focusModes } from "@/features/appointments/dashboardFocus";
import {
  focusTemplateNameConflict, focusTemplateNameError, focusTemplatePatch, focusTemplateSummary,
  focusTemplateValues, hasFocusTemplateValues, type FocusTemplateRow, type FocusTemplateSource,
  type FocusTemplateValues,
} from "@/features/appointments/focusTemplates";
import { useFocusTemplates } from "./useFocusTemplates";

const editSelectClass = "h-9 w-full rounded-md border bg-background px-2";

/** Rohwerte des Bearbeitungsformulars; die Prüfung bleibt in focusTemplateValues. */
function editSource(template: FocusTemplateRow): FocusTemplateSource {
  return focusTemplatePatch(template);
}

function inputNumber(value: unknown): number | "" {
  return typeof value === "number" && Number.isFinite(value) ? value : "";
}

/**
 * Mandantenbezogene Terminvorlagen im Editor „Für den Abgeordneten“.
 * Übernehmen schreibt nur in den Entwurf; gespeichert wird erst mit der
 * Ansicht. Anlegen, Bearbeiten und Umbenennen dürfen Mandanten-Admins (RLS),
 * Lesen alle Mitglieder.
 */
export function FocusTemplatePicker({ value, onApply }: {
  value?: FocusTemplateSource;
  onApply: (values: FocusTemplateValues) => void;
}) {
  const { templates, loading, save, update } = useFocusTemplates();
  const { isAdmin } = useResolvedUserRole();
  const [selected, setSelected] = useState("");
  const [name, setName] = useState("");
  const [editName, setEditName] = useState("");
  const [editValues, setEditValues] = useState<FocusTemplateSource>({});
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const template = templates.find(candidate => candidate.id === selected);
  const current = focusTemplateValues(value ?? {});
  const createNameError = focusTemplateNameError(name) ?? focusTemplateNameConflict(name, templates);
  const editPreview = focusTemplateValues(editValues);
  const editNameError = focusTemplateNameError(editName)
    ?? focusTemplateNameConflict(editName, templates, template?.id);

  if (!templates.length && !isAdmin && !loading) return null;

  const selectTemplate = (id: string) => {
    setSelected(id);
    setStatus(null);
    const next = templates.find(candidate => candidate.id === id);
    setEditName(next?.name ?? "");
    setEditValues(next ? editSource(next) : {});
  };

  const apply = () => {
    if (!template) return;
    const patch = focusTemplatePatch(template);
    setStatus(`„${template.name}“ übernommen (${focusTemplateSummary(patch)}). Werte bleiben bis zum Speichern änderbar.`);
    onApply(patch);
  };

  const persist = async () => {
    if (createNameError || !hasFocusTemplateValues(current) || saving) return;
    setSaving(true);
    try {
      await save(name, current);
      setStatus(`Vorlage „${name.trim()}“ gespeichert.`);
      setName("");
    } catch {
      setStatus("Vorlage konnte nicht gespeichert werden.");
    } finally {
      setSaving(false);
    }
  };

  const persistEdit = async () => {
    if (!template || editNameError || !hasFocusTemplateValues(editPreview) || saving) return;
    setSaving(true);
    try {
      await update(template.id, editName, editPreview);
      setStatus(`Vorlage „${editName.trim()}“ aktualisiert.`);
    } catch {
      setStatus("Vorlage konnte nicht aktualisiert werden.");
    } finally {
      setSaving(false);
    }
  };

  const contribution = typeof editValues.dashboard_contribution === "string"
    ? editValues.dashboard_contribution : "";

  return (
    <div className="space-y-2 rounded-lg border border-dashed bg-background p-3">
      <p className="text-sm font-medium">Terminvorlage</p>
      {loading && !templates.length && <p className="text-xs text-muted-foreground">Vorlagen werden geladen …</p>}
      {templates.length > 0 && <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-40 flex-1 space-y-1 text-sm">
          <span className="text-xs text-muted-foreground">Vorlage übernehmen</span>
          <Select value={selected} onValueChange={selectTemplate}>
            <SelectTrigger aria-label="Terminvorlage wählen"><SelectValue placeholder="Vorlage wählen" /></SelectTrigger>
            <SelectContent>
              {templates.map(candidate => <SelectItem key={candidate.id} value={candidate.id}>{candidate.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </label>
        <Button type="button" size="sm" disabled={!template} onClick={apply}>Übernehmen</Button>
      </div>}

      {isAdmin && template && <div className="space-y-2 rounded-lg border bg-muted/20 p-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-sm font-medium">Vorlage bearbeiten</p>
          <p className="text-xs text-muted-foreground">Übernimmt: {focusTemplateSummary(editPreview)}</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-sm">
            <span>Name der Vorlage</span>
            <Input aria-label="Name der Vorlage" maxLength={80} value={editName}
              onChange={event => setEditName(event.target.value)} />
          </label>
          <label className="space-y-1 text-sm">
            <span>Beitrag</span>
            <Input aria-label="Beitrag der Vorlage" maxLength={200} value={contribution}
              placeholder="Kein Beitrag"
              onChange={event => setEditValues(previous => ({
                ...previous, dashboard_contribution: event.target.value || null,
              }))} />
          </label>
          <label className="space-y-1 text-sm">
            <span>Redezeit in Minuten</span>
            <Input aria-label="Redezeit der Vorlage" type="number" min={1} max={1440} step={1}
              value={inputNumber(editValues.dashboard_contribution_minutes)}
              onChange={event => {
                const minutes = event.target.valueAsNumber;
                if (event.target.value === "") {
                  setEditValues(previous => ({ ...previous, dashboard_contribution_minutes: null }));
                } else if (Number.isInteger(minutes) && minutes >= 1 && minutes <= 1440) {
                  setEditValues(previous => ({ ...previous, dashboard_contribution_minutes: minutes }));
                }
              }} />
            <span className="block text-xs text-muted-foreground">Nur zusammen mit einem Beitrag.</span>
          </label>
          <label className="space-y-1 text-sm">
            <span>Dresscode</span>
            <select className={editSelectClass}
              value={typeof editValues.dashboard_dress_code === "string" ? editValues.dashboard_dress_code : ""}
              onChange={event => setEditValues(previous => ({
                ...previous, dashboard_dress_code: event.target.value || null,
              }))}>
              <option value="">Nicht setzen</option>
              {dressCodeOptions.map(option => <option key={option} value={option}>{option}</option>)}
            </select>
          </label>
          <label className="space-y-1 text-sm">
            <span>Darstellung in „Als Nächstes“</span>
            <select className={editSelectClass}
              value={typeof editValues.dashboard_focus === "string" ? editValues.dashboard_focus : "auto"}
              onChange={event => setEditValues(previous => ({
                ...previous, dashboard_focus: event.target.value === "auto" ? null : event.target.value,
              }))}>
              <option value="auto">Nicht setzen</option>
              {focusModes.filter(mode => mode !== "auto").map(mode =>
                <option key={mode} value={mode}>{focusModeLabels[mode]}</option>)}
            </select>
          </label>
          <label className="space-y-1 text-sm">
            <span>Abfahrtspuffer in Minuten</span>
            <Input aria-label="Abfahrtspuffer der Vorlage" type="number" min={0} max={60} step={1}
              value={inputNumber(editValues.departure_buffer_minutes)}
              onChange={event => {
                const minutes = event.target.valueAsNumber;
                if (event.target.value === "") {
                  setEditValues(previous => ({ ...previous, departure_buffer_minutes: null }));
                } else if (Number.isInteger(minutes) && minutes >= 0 && minutes <= 60) {
                  setEditValues(previous => ({ ...previous, departure_buffer_minutes: minutes }));
                }
              }} />
            <span className="block text-xs text-muted-foreground">0 ist ein gültiger Puffer; leer = nicht setzen.</span>
          </label>
        </div>
        {editNameError && <p role="alert" className="text-xs text-destructive">{editNameError}</p>}
        {!hasFocusTemplateValues(editPreview) && <p role="alert" className="text-xs text-destructive">
          Mindestens eine Angabe muss gesetzt sein.
        </p>}
        <Button type="button" size="sm"
          disabled={!!editNameError || !hasFocusTemplateValues(editPreview) || saving}
          onClick={() => void persistEdit()}>
          {saving ? "Speichern…" : "Vorlage aktualisieren"}
        </Button>
      </div>}

      {isAdmin && <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-40 flex-1 space-y-1 text-sm">
          <span className="text-xs text-muted-foreground">Aktuelle Angaben als Vorlage</span>
          <Input aria-label="Name der neuen Vorlage" value={name} maxLength={80} placeholder="Name der Vorlage"
            onChange={event => setName(event.target.value)} />
        </label>
        <Button type="button" size="sm" variant="outline"
          disabled={!!createNameError || !hasFocusTemplateValues(current) || saving}
          onClick={() => void persist()}>
          <BookmarkPlus aria-hidden="true" className="size-4" />
          {saving ? "Speichern…" : "Vorlage speichern"}
        </Button>
      </div>}
      {isAdmin && createNameError && name.trim() && <p role="alert" className="text-xs text-destructive">{createNameError}</p>}
      {isAdmin && !hasFocusTemplateValues(current) && <p className="text-xs text-muted-foreground">
        Beitrag, Dresscode, Darstellung oder Puffer ausfüllen, um eine Vorlage zu speichern.
      </p>}
      {status && <p role="status" className="text-xs text-muted-foreground">{status}</p>}
    </div>
  );
}
