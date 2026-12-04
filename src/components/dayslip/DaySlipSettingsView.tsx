import { useState } from "react";
import { DaySlipTemplatePreview } from "./DaySlipTemplatePreview";
import { parseRuleLine, weekdayKey } from "./dayslipTypes";
import { daySlipLinePriority } from "@/components/lexical/DaySlipLineNode";
import { Pencil, Trash2 } from "lucide-react";
import { WeeklyRoutineGrid } from "./WeeklyRoutineGrid";
import { WEEK_DAYS, WEEK_DAY_LABELS } from "./dayslipTypes";
import type { useDaySlipSettingsForm } from "./hooks/useDaySlipSettingsForm";

type DaySlipSettingsViewProps = {
  form: ReturnType<typeof useDaySlipSettingsForm>;
  /** Ob die Wochentagsvorlage für heute bereits entschieden ist. */
  dayTemplateInjected: boolean;
  transitioning: boolean;
  todayKey: string;
  /** Sperrt Schreibzugriffe, solange der Serverstand unbekannt ist. */
  disabled?: boolean;
  /** Lädt den Serverstand nach; ohne ihn wäre die Sperre eine Sackgasse. */
  onRetry?: () => void;
};

/** Einstellungen: wiederkehrende Punkte, Wochenroutine und Tagesvorlagen. */
export function DaySlipSettingsView({ form, dayTemplateInjected, transitioning, todayKey, disabled = false, onRetry }: DaySlipSettingsViewProps) {
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const today = weekdayKey(new Date(`${todayKey}T12:00:00`));
  return (
    <>
      {disabled && (
        <div role="status" className="mx-4 mt-4 rounded border border-amber-500/40 bg-amber-500/10 px-2 py-1.5 text-xs text-amber-800 dark:text-amber-300">
          <p>Einstellungen sind gesperrt, bis der Serverabgleich wieder steht. Deine Tageszettel bleiben lokal bearbeitbar.</p>
          {onRetry && <button type="button" className="mt-1 underline" onClick={onRetry}>Erneut versuchen</button>}
        </div>
      )}
    <fieldset disabled={disabled} className="contents">
    <div className={`flex-1 space-y-4 overflow-y-auto p-4 transition-all duration-300 ease-out ${transitioning ? "opacity-0 translate-y-1" : "opacity-100 translate-y-0"}`}>
      <div><p className="text-sm font-medium">Einstellungen</p><p className="text-xs text-muted-foreground">Wiederkehrende Punkte verwalten</p></div>
      {form.hasLegacy && !form.legacyImported && <button className="rounded border px-3 py-2 text-xs" onClick={() => form.setShowLegacy(true)}>Kontoungebundene Altkopie prüfen</button>}
      <div className="space-y-2 rounded-lg border border-border/60 p-3">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Wiederkehrende Punkte</p>
        <div className="mb-2 flex flex-wrap gap-1">
          {WEEK_DAYS.map((day) => (
            <button key={day} type="button" aria-pressed={form.recurringDraftWeekday === day} onClick={() => form.setRecurringDraftWeekday(day)} className={`rounded border px-2 py-0.5 text-[11px] transition-colors ${form.recurringDraftWeekday === day ? "border-primary/60 bg-primary/15 text-primary" : "border-border/60 hover:bg-muted"}`}>{WEEK_DAY_LABELS[day]}</button>
          ))}
        </div>
        <div className="flex gap-2">
          <input aria-label="Neuer wiederkehrender Punkt" onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); form.addRecurringItem(); } }} value={form.recurringDraft} onChange={(e) => form.setRecurringDraft(e.target.value)} placeholder="z. B. Inbox prüfen" className="h-8 flex-1 rounded border border-border/60 bg-background px-2 text-xs" />
          <button type="button" onClick={form.addRecurringItem} className="rounded border border-border/60 px-2 text-xs hover:bg-muted">Hinzufügen</button>
        </div>
        <WeeklyRoutineGrid recurringItems={form.recurringItems} onChangeWeekday={form.changeRecurringWeekday} />
        <div className="space-y-2">
          {form.recurringItems.length === 0 && <p className="text-xs text-muted-foreground">Noch keine wiederkehrenden Punkte gespeichert.</p>}
          {form.recurringItems.map((item, index) => (
            <div key={item.id} className="flex items-center gap-2 rounded border border-border/50 px-2 py-1.5 text-xs">
              {form.recurringEditIndex === index ? (
                <>
                  <input value={form.recurringEditDraft} onChange={(e) => form.setRecurringEditDraft(e.target.value)} className="h-7 flex-1 rounded border border-border/60 bg-background px-2 text-xs" />
                  <button type="button" className="rounded border border-border/60 px-2 py-1 hover:bg-muted" onClick={form.saveEditRecurringItem}>Speichern</button>
                  <button type="button" className="rounded border border-border/60 px-2 py-1 hover:bg-muted" onClick={form.cancelEditRecurringItem}>Abbrechen</button>
                </>
              ) : (
                <>
                  <span className="flex-1">{item.text}</span>
                  <span className="rounded border border-border/50 px-1.5 py-0.5 text-[10px] text-muted-foreground">{WEEK_DAY_LABELS[item.weekday]}</span>
                  <button type="button" className="rounded p-1 hover:bg-muted" onClick={() => form.startEditRecurringItem(index)} aria-label="Bearbeiten"><Pencil className="h-3.5 w-3.5" /></button>
                  <button type="button" className="rounded p-1 text-destructive hover:bg-destructive/10" onClick={() => form.removeRecurringItem(index)} aria-label="Löschen"><Trash2 className="h-3.5 w-3.5" /></button>
                </>
              )}
            </div>
          ))}
        </div>
      </div>
      <div className="space-y-2 rounded-lg border border-border/60 p-3">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Tagesvorlagen</p>
        <p className="text-xs text-muted-foreground">Fügt vordefinierte Blöcke mit Trennlinien ein. Die Wochentag-Zuordnung wird nur an noch leeren, unbegonnenen Tagen automatisch übernommen.</p>
        <div className="space-y-1 rounded border border-border/50 p-2">
          <p className="text-[11px] font-medium">Automatisch je Wochentag</p>
          <details className="text-[11px] text-muted-foreground"><summary className="cursor-pointer">Wie funktioniert das?</summary><p>Zum Beispiel Dienstag = Plenartag, Donnerstag = Ausschuss. Steht im Kalender ein Termin vom Typ Ausschuss, gilt die Ausschuss-Vorlage auch an einem anderen Wochentag. Nur der Termintyp zählt, nicht der Titel. Gilt einmal pro Tag und nur an noch leeren Zetteln; begonnene Zettel bleiben auch nach späterem Leeren unverändert.</p></details>
          <p className="text-[11px] text-muted-foreground">
            {dayTemplateInjected
              ? "Für heute ist die Entscheidung gefallen: automatisch kommt keine Vorlage mehr dazu. Jede Vorlage bleibt manuell wählbar."
              : "Beim ersten Öffnen eines noch leeren Zettels wird die Vorlage für heute automatisch eingefügt."}
          </p>
          {WEEK_DAYS.filter((day) => day !== "all").map((day) => (
            <label key={day} className={`flex items-center gap-2 rounded px-1 py-1 text-xs ${today === day ? "bg-muted" : ""}`}>
              <span className="w-20 shrink-0">{WEEK_DAY_LABELS[day]}{today === day && <span className="ml-1 text-[10px] text-primary">heute</span>}</span>
              <select
                aria-label={`Vorlage für ${WEEK_DAY_LABELS[day]}`}
                className="h-7 flex-1 rounded border border-border/60 bg-background px-1 text-xs"
                value={form.weekdayTemplates[day] ?? ""}
                onChange={(event) => form.setWeekdayTemplates((prev) => ({ ...prev, [day]: event.target.value || undefined }))}
              >
                <option value="">Keine Vorlage</option>
                {form.dayTemplates.map((template) => <option key={template.id} value={template.id}>{template.name}</option>)}
              </select>
            </label>
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-medium">Deine Vorlagen</h3>
          <button type="button" className="rounded border border-border/60 px-2 py-1 text-xs hover:bg-muted" onClick={() => form.prepareYesterdayTemplate(todayKey)}>Gestrigen Zettel als Vorlage</button>
        </div>
        <div className="space-y-2">
          {form.dayTemplates.map(template => {
            const lines = template.lines.filter(line => line.trim() && !parseRuleLine(line).isRule);
            return (
              <div key={template.id} className="space-y-2 rounded-lg border border-border/60 p-2">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium">{template.name}</p>
                    <p className="text-[11px] text-muted-foreground">{lines.length} Zeilen · {lines.filter(line => daySlipLinePriority(line) === "high").length} wichtig · {lines.filter(line => daySlipLinePriority(line) === "normal").length} Priorität</p>
                  </div>
                  {deleteId === template.id ? <>
                    <button type="button" className="text-xs text-destructive underline" onClick={() => { form.removeDayTemplate(template.id); setDeleteId(null); }}>Löschen bestätigen</button>
                    <button type="button" className="text-xs underline" onClick={() => setDeleteId(null)}>Abbrechen</button>
                  </> : <>
                    <button type="button" className="rounded border px-2 py-1 text-xs hover:bg-muted" onClick={() => form.applyDayTemplate(template)}>Einfügen</button>
                    <button type="button" className="rounded p-1 hover:bg-muted" aria-label={`${template.name} bearbeiten`} onClick={() => { form.startEditDayTemplate(template); setDeleteId(null); document.getElementById("dayslip-template-name")?.focus(); }}><Pencil className="size-3.5" /></button>
                    <button type="button" className="rounded p-1 text-destructive hover:bg-muted" aria-label={`${template.name} löschen`} onClick={() => setDeleteId(template.id)}><Trash2 className="size-3.5" /></button>
                  </>}
                </div>
                <DaySlipTemplatePreview lines={template.lines} limit={4} />
              </div>
            );
          })}
        </div>
        <div className="space-y-2 border-t border-border/60 pt-2">
          <h3 className="text-sm font-medium">{form.dayTemplateEditId ? "Vorlage bearbeiten" : "Neue Vorlage"}</h3>
          <input id="dayslip-template-name" aria-label="Vorlagenname" value={form.dayTemplateDraftName} onChange={(e) => form.setDayTemplateDraftName(e.target.value)} placeholder="Vorlagenname" className="h-8 w-full rounded border border-border/60 bg-background px-2 text-xs" />
          <textarea aria-label="Zeilen der Vorlage" value={form.dayTemplateDraftLines} onChange={(e) => form.setDayTemplateDraftLines(e.target.value)} placeholder={"Zeilen eingeben (eine pro Zeile).\n--- Überschrift --- → wird zur Trennlinie\n!! Wichtig → wird rot markiert\n! Priorität → wird gelb markiert"} className="min-h-[90px] w-full rounded border border-border/60 bg-background px-2 py-1.5 text-xs" />
          <p className="text-[11px] text-muted-foreground"><code>--- Titel ---</code> Trennlinie · <code>!!</code> wichtig · <code>!</code> Priorität</p>
          <DaySlipTemplatePreview lines={form.dayTemplateDraftLines.split("\n")} />
          <div className="flex items-center gap-2">
            <button type="button" onClick={form.saveDayTemplate} disabled={!form.dayTemplateDraftName.trim() || !form.dayTemplateDraftLines.trim()} className="rounded border border-border/60 px-2 py-1 text-xs hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50">{form.dayTemplateEditId ? "Speichern" : "Neu anlegen"}</button>
            {form.dayTemplateEditId && <button type="button" className="rounded border border-border/60 px-2 py-1 text-xs hover:bg-muted" onClick={form.resetTemplateDraft}>Abbrechen</button>}
          </div>
        </div>
      </div>
    </div>
    </fieldset>
    </>
  );
}
