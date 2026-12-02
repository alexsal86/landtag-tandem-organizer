import { ChevronLeft, ChevronRight, ClipboardPen, Folder, PanelRightClose, PanelRightOpen, Search, Settings, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useDaySlipLayout } from "./DaySlipLayout";
import { formatDate } from "./dayslipTypes";
import type { DaySlipDayView, OpenPastDay } from "./daySlipNavigation";
import { DaySlipCommandHelp } from "./DaySlipCommandHelp";

type DaySlipPanelHeaderProps = {
  dayView: DaySlipDayView;
  pastOpenDays: OpenPastDay[];
  saveStatus: string;
  saveError: string | null;
  deadlineError: string | null;
  onRetrySave: () => void;
  onSelectDay: (key: string) => void;
  onToday: () => void;
  onToggleSearch: () => void;
  onToggleSettings: () => void;
  onToggleArchive: () => void;
  onClose: () => void;
};

/** Kopf des Zettels: Tag, Andocken, Einstellungen, Archiv und Tagwechsel. */
export function DaySlipPanelHeader({
  dayView,
  pastOpenDays,
  saveStatus,
  saveError,
  deadlineError,
  onRetrySave,
  onSelectDay,
  onToday,
  onToggleSearch,
  onToggleSettings,
  onToggleArchive,
  onClose,
}: DaySlipPanelHeaderProps) {
  const layout = useDaySlipLayout();
  const docked = !!(layout?.docked && layout.host);

  return (
    <>
      <div className="border-b border-border/60 px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-lg font-semibold"><ClipboardPen className="h-5 w-5" /> Tageszettel</p>
            <p className="truncate text-xs text-muted-foreground">{formatDate(dayView.key)}</p>
            {/* Der Pin ist ohne Andockplatz deaktiviert; der Hinweis nennt den Grund sichtbar. */}
            {!docked && layout?.desktop && !layout.canDock && (
              <p className="mt-0.5 text-[11px] text-muted-foreground">Schwebt über dem Inhalt – Andocken ab {layout.minDockWidth} px</p>
            )}
          </div>
          <div className="flex items-center gap-2">
            <DaySlipCommandHelp />
            {layout?.desktop && <button type="button" className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent" onClick={() => layout.setDocked(!docked)} disabled={!layout.canDock} aria-label={docked ? "Tageszettel schwebend anzeigen" : "Tageszettel rechts andocken"} title={!layout.canDock ? `Andocken erst ab ${layout.minDockWidth} px Fensterbreite, damit der Inhalt lesbar bleibt` : docked ? "Schwebend anzeigen" : "Rechts andocken"}>
              {docked ? <PanelRightClose className="h-4 w-4" /> : <PanelRightOpen className="h-4 w-4" />}
            </button>}
            <button type="button" className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground" onClick={onToggleSearch} aria-label="Suche anzeigen"><Search className="h-4 w-4" /></button>
            <button type="button" className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground" onClick={onToggleSettings} aria-label="Einstellungen anzeigen"><Settings className="h-4 w-4" /></button>
            <button type="button" className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground" onClick={onToggleArchive} aria-label="Archiv anzeigen"><Folder className="h-4 w-4" /></button>
            <button type="button" className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground" onClick={onClose} aria-label="Panel schließen"><X className="h-4 w-4" /></button>
          </div>
        </div>
        <div className="mt-1 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <button type="button" className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40" disabled={!dayView.canGoPrevious} onClick={() => { if (dayView.previousKey) onSelectDay(dayView.previousKey); }} aria-label="Vorheriger Tageszettel" title="Vorheriger gespeicherter Tag"><ChevronLeft className="h-4 w-4" /></button>
            <button type="button" className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40" disabled={!dayView.canGoNext} onClick={() => { if (dayView.nextKey) onSelectDay(dayView.nextKey); }} aria-label="Nächster Tageszettel" title="Nächster gespeicherter Tag"><ChevronRight className="h-4 w-4" /></button>
            <span className={cn("rounded border px-1.5 py-0.5 text-[10px]", dayView.isToday ? "border-border/60 text-muted-foreground" : dayView.completedAt ? "border-palette-green/40 bg-palette-green/10 text-palette-green" : "border-palette-amber/40 bg-palette-amber/10 text-palette-amber")}>
              {dayView.isToday ? "Heute" : dayView.completedAt ? "Abgeschlossen" : "Nicht abgeschlossen"}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {pastOpenDays.length > 0 && (
              <Popover>
                <PopoverTrigger asChild>
                  <button type="button" className="rounded border border-palette-amber/40 bg-palette-amber/10 px-2 py-0.5 text-[11px] text-palette-amber hover:bg-palette-amber/20">
                    {pastOpenDays.length} offene {pastOpenDays.length === 1 ? "Vortag" : "Vortage"}
                  </button>
                </PopoverTrigger>
                <PopoverContent className="w-64 p-1" align="end" sideOffset={4}>
                  <p className="px-2 py-1 text-[11px] text-muted-foreground">Tage ohne Abschluss mit offenen Punkten</p>
                  <div className="max-h-64 overflow-y-auto">
                    {pastOpenDays.map(entry => (
                      <button key={entry.dayKey} type="button" className="flex w-full items-center justify-between gap-2 rounded px-2 py-1.5 text-left text-xs hover:bg-muted" onClick={() => onSelectDay(entry.dayKey)}>
                        <span>{formatDate(entry.dayKey)}</span>
                        <span className="text-muted-foreground">{entry.openCount} offen</span>
                      </button>
                    ))}
                  </div>
                </PopoverContent>
              </Popover>
            )}
            {!dayView.isToday && <button type="button" className="rounded border border-border/60 px-2 py-0.5 text-[11px] hover:bg-muted" onClick={onToday}>Heute</button>}
          </div>
        </div>
      </div>

      {dayView.isToday && <div className="border-b px-4 py-2 text-xs" role="status" aria-live="polite">
        {saveStatus === "loading" ? "Tageszettel wird geladen …" : saveStatus === "error" ? "Speichern fehlgeschlagen" : saveError ? "Serverabgleich ausstehend" : saveStatus === "saving" ? "Speichert …" : "Gespeichert"}
        {/* Offline-first: Der lokale Stand bleibt benutzbar, der fehlende Abgleich wird angeboten. */}
        {saveError && <><p className="mt-1 text-destructive">{saveError}</p><button className="mt-1 underline" onClick={onRetrySave}>Erneut versuchen</button></>}
        {deadlineError && <p className="mt-1 text-destructive">Fristen konnten nicht aktualisiert werden. Die Aktualisierung wird erneut versucht.</p>}
      </div>}
    </>
  );
}
