import { useState } from "react";
import { BookmarkPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useResolvedUserRole } from "@/hooks/useResolvedUserRole";
import {
  focusTemplateNameError, focusTemplatePatch, focusTemplateSummary, focusTemplateValues,
  hasFocusTemplateValues, type FocusTemplateSource, type FocusTemplateValues,
} from "@/features/appointments/focusTemplates";
import { useFocusTemplates } from "./useFocusTemplates";

/**
 * Mandantenbezogene Terminvorlagen im Editor „Für den Abgeordneten“.
 * Übernehmen schreibt nur in den Entwurf; gespeichert wird erst mit der
 * Ansicht. Anlegen dürfen Mandanten-Admins (RLS), Lesen alle Mitglieder.
 */
export function FocusTemplatePicker({ value, onApply }: {
  value?: FocusTemplateSource;
  onApply: (values: FocusTemplateValues) => void;
}) {
  const { templates, loading, save } = useFocusTemplates();
  const { isAdmin } = useResolvedUserRole();
  const [selected, setSelected] = useState("");
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const template = templates.find(candidate => candidate.id === selected);
  const current = focusTemplateValues(value ?? {});
  const nameError = focusTemplateNameError(name);

  if (!templates.length && !isAdmin && !loading) return null;

  const apply = () => {
    if (!template) return;
    const patch = focusTemplatePatch(template);
    setStatus(`„${template.name}“ übernommen (${focusTemplateSummary(patch)}). Werte bleiben bis zum Speichern änderbar.`);
    onApply(patch);
  };

  const persist = async () => {
    if (nameError || !hasFocusTemplateValues(current) || saving) return;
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

  return (
    <div className="space-y-2 rounded-lg border border-dashed bg-background p-3">
      <p className="text-sm font-medium">Terminvorlage</p>
      {loading && !templates.length && <p className="text-xs text-muted-foreground">Vorlagen werden geladen …</p>}
      {templates.length > 0 && <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-40 flex-1 space-y-1 text-sm">
          <span className="text-xs text-muted-foreground">Vorlage übernehmen</span>
          <Select value={selected} onValueChange={setSelected}>
            <SelectTrigger aria-label="Terminvorlage wählen"><SelectValue placeholder="Vorlage wählen" /></SelectTrigger>
            <SelectContent>
              {templates.map(candidate => <SelectItem key={candidate.id} value={candidate.id}>{candidate.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </label>
        <Button type="button" size="sm" disabled={!template} onClick={apply}>Übernehmen</Button>
      </div>}
      {isAdmin && <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-40 flex-1 space-y-1 text-sm">
          <span className="text-xs text-muted-foreground">Aktuelle Angaben als Vorlage</span>
          <Input value={name} maxLength={80} placeholder="Name der Vorlage"
            onChange={event => setName(event.target.value)} />
        </label>
        <Button type="button" size="sm" variant="outline"
          disabled={!!nameError || !hasFocusTemplateValues(current) || saving}
          onClick={() => void persist()}>
          <BookmarkPlus aria-hidden="true" className="size-4" />
          {saving ? "Speichern…" : "Vorlage speichern"}
        </Button>
      </div>}
      {isAdmin && !hasFocusTemplateValues(current) && <p className="text-xs text-muted-foreground">
        Beitrag, Dresscode, Darstellung oder Puffer ausfüllen, um eine Vorlage zu speichern.
      </p>}
      {status && <p role="status" className="text-xs text-muted-foreground">{status}</p>}
    </div>
  );
}
