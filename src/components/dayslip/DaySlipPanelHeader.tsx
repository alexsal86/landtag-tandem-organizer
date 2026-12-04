import { useEffect, useState, type ReactNode } from "react";
import { AlertTriangle, ArrowLeft, ChevronLeft, ChevronRight, CircleHelp, Cloud, CloudOff, CloudUpload, Ellipsis, ClipboardPen, Search, X } from "lucide-react";
import { Anchor as PopoverAnchor } from "@radix-ui/react-popover";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useDaySlipLayout } from "./DaySlipLayout";
import { formatDate } from "./dayslipTypes";
import type { DaySlipDayView, OpenPastDay } from "./daySlipNavigation";
import type { SaveStatus } from "./hooks/useDaySlipPersistence";
import { DaySlipCommandHelp } from "./DaySlipCommandHelp";
import type { DaySlipSyncSummary } from "./daySlipSyncStatus";

type DaySlipPanelHeaderProps = {
  dayView: DaySlipDayView;
  pastOpenDays: OpenPastDay[];
  saveStatus: SaveStatus;
  /** Ob der Serverstand in dieser Sitzung erfolgreich geladen wurde. */
  serverSynced: boolean;
  saveError: string | null;
  deadlineError: string | null;
  sync: DaySlipSyncSummary;
  appointments?: ReactNode;
  onRetrySave: () => void;
  onSelectDay: (key: string) => void;
  onToday: () => void;
  onToggleSearch: () => void;
  onToggleSettings: () => void;
  onToggleArchive: () => void;
  onClose: () => void;
  onBackToSheet?: () => void;
};

const iconButtonClass = "flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40 disabled:hover:bg-transparent";
const menuItemClass = "rounded-md px-2.5 py-2 text-sm";
export function DaySlipPanelHeader({
  dayView,
  pastOpenDays,
  saveStatus,
  serverSynced,
  saveError,
  deadlineError,
  sync,
  appointments,
  onRetrySave,
  onSelectDay,
  onToday,
  onToggleSearch,
  onToggleSettings,
  onToggleArchive,
  onClose,
  onBackToSheet,
}: DaySlipPanelHeaderProps) {
  const layout = useDaySlipLayout();
  const docked = !!(layout?.docked && layout.host);

  const [commandsOpen, setCommandsOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const dockLabel = docked ? "Schwebend anzeigen" : "Rechts andocken";
  const dockHint = layout && !layout.canDock ? `Andocken erst ab ${layout.minDockWidth} px Fensterbreite` : undefined;
  // `?` erreicht die Kürzelhilfe auch ohne Maus, aber nicht beim Tippen im
  // Editor oder in einem Eingabefeld. Die sichtbare Legende erklärt den Rest.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "?" || event.repeat || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (target?.closest('input, textarea, select, [contenteditable], [role="textbox"], [role="menu"], [data-radix-popper-content-wrapper]')) return;
      event.preventDefault();
      setHelpOpen(true);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);
  const syncStatus = saveStatus === "loading" ? "Tageszettel wird geladen …"
    : saveError && !serverSynced ? "Serverabgleich ausstehend"
    : saveError || saveStatus === "error" ? "Speichern fehlgeschlagen"
    : saveStatus === "saving" ? "Speichert …"
    : "Gespeichert";
  const statusLabel = dayView.isToday ? syncStatus : dayView.completedAt ? "Abgeschlossen" : "Nicht abgeschlossen";
  const statusColor = !dayView.isToday ? (dayView.completedAt ? "bg-green-700 dark:bg-green-500" : "bg-palette-amber")
    : saveStatus === "error" ? "bg-destructive"
    : saveError ? "bg-destructive"
    : saveStatus === "saved" ? "bg-green-700 dark:bg-green-500" : saveStatus === "saving" ? "bg-palette-amber" : "bg-muted-foreground";
  const SyncIcon = sync.state === "offline" ? CloudOff
    : sync.state === "error" ? AlertTriangle
    : sync.state === "pending" || sync.state === "syncing" ? CloudUpload
    : Cloud;
  const commandHelpContent = (close: () => void) => (
    <PopoverContent aria-label="Befehle im Tageszettel" align="end" alignOffset={-26} sideOffset={12} collisionPadding={8} className="z-[60] max-h-[var(--radix-popover-content-available-height)] w-80 max-w-[calc(100vw-1rem)] space-y-3 overflow-y-auto rounded-xl text-sm">
      <button type="button" className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground" onClick={() => { close(); onBackToSheet?.(); }}><ArrowLeft className="size-3.5" />Zurück zum Zettel</button>
      <DaySlipCommandHelp />
    </PopoverContent>
  );

  return (
    <header className="shrink-0 border-b border-border/60 px-4 pb-1.5 pt-2">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex min-w-0 items-center gap-2.5 text-lg font-semibold">
          <ClipboardPen className="size-[18px] shrink-0" aria-hidden="true" />
          Tageszettel
        </h2>
        <div className="flex items-center gap-0.5">
          <Popover open={helpOpen} onOpenChange={setHelpOpen}>
            <PopoverTrigger asChild>
              <button type="button" className={iconButtonClass} aria-label="Kürzelhilfe">
                <CircleHelp className="size-4" aria-hidden="true" />
              </button>
            </PopoverTrigger>
            {commandHelpContent(() => setHelpOpen(false))}
          </Popover>
          <button type="button" className={iconButtonClass} onClick={onToggleSearch} aria-label="Suche anzeigen">
            <Search className="size-4" aria-hidden="true" />
          </button>
          <Popover open={commandsOpen} onOpenChange={setCommandsOpen}>
            <DropdownMenu modal={false}>
              <PopoverAnchor asChild>
                <DropdownMenuTrigger asChild>
                  <button type="button" className={iconButtonClass} aria-label="Weitere Optionen">
                    <Ellipsis className="size-[18px]" aria-hidden="true" />
                  </button>
                </DropdownMenuTrigger>
              </PopoverAnchor>
              <DropdownMenuContent
                onCloseAutoFocus={event => {
                  // The command popover owns focus after selecting its menu item.
                  if (commandsOpen) event.preventDefault();
                }}
                align="end" alignOffset={-26} sideOffset={12} collisionPadding={8} className="z-[60] w-[180px] rounded-xl bg-background p-1 shadow-xl">
                <DropdownMenuItem className={menuItemClass} onSelect={onToggleArchive}>Archiv</DropdownMenuItem>
                <DropdownMenuItem className={menuItemClass} onSelect={onToggleSettings}>Einstellungen</DropdownMenuItem>
                <DropdownMenuItem className={menuItemClass} onSelect={() => setCommandsOpen(true)}>Befehle</DropdownMenuItem>
                {layout?.desktop && (
                  <DropdownMenuItem className={menuItemClass} disabled={!layout.canDock} onSelect={() => layout.setDocked(!docked)}>
                    <span>{dockLabel}{dockHint && <span className="block text-xs">{dockHint}</span>}</span>
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
            {commandHelpContent(() => setCommandsOpen(false))}
          </Popover>
          <button type="button" className={iconButtonClass} onClick={onClose} aria-label="Panel schließen">
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      </div>
      <div className="mt-0.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <div className="flex min-w-0 items-center gap-1">
          <button type="button" className={cn(iconButtonClass, "size-6")} disabled={!dayView.canGoPrevious} onClick={() => { if (dayView.previousKey) onSelectDay(dayView.previousKey); }} aria-label="Vorheriger Tageszettel" title="Vorheriger gespeicherter Tag"><ChevronLeft className="size-4" aria-hidden="true" /></button>
          <button type="button" className={cn(iconButtonClass, "size-6")} disabled={!dayView.canGoNext} onClick={() => { if (dayView.nextKey) onSelectDay(dayView.nextKey); }} aria-label="Nächster Tageszettel" title="Nächster gespeicherter Tag"><ChevronRight className="size-4" aria-hidden="true" /></button>
          <time dateTime={dayView.key} className="text-xs text-muted-foreground">{formatDate(dayView.key)}</time>
          <span className="ml-1 inline-flex shrink-0 items-center" role={dayView.isToday ? "status" : undefined} title={statusLabel}>
            <span className={cn("size-2 rounded-full", statusColor)} aria-hidden="true" />
            <span className="sr-only">{statusLabel}</span>
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Popover>
            <PopoverTrigger asChild>
              <button
                type="button"
                aria-label={sync.label}
                title={sync.details.length ? sync.details.join(" · ") : sync.label}
                className={cn(
                  "inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px]",
                  sync.state === "error" && "border-destructive/40 bg-destructive/10 text-destructive",
                  sync.state === "offline" && "border-palette-amber/40 bg-palette-amber/10 text-palette-amber",
                  (sync.state === "pending" || sync.state === "syncing") && "border-border/60 bg-muted/40 text-muted-foreground",
                  sync.state === "ok" && "border-transparent text-muted-foreground hover:bg-muted",
                )}
              >
                <SyncIcon className="size-3" aria-hidden="true" />
                <span>{sync.state === "ok" ? "Synchron"
                  : sync.pendingCount > 0 ? `${sync.pendingCount} wartend`
                  : sync.state === "offline" ? "Offline"
                  : sync.state === "syncing" ? "Überträgt …"
                  : "Nicht übertragen"}</span>
              </button>
            </PopoverTrigger>
            <PopoverContent align="end" sideOffset={4} className="w-72 space-y-2 text-xs">
              <p className="font-medium" role={sync.state === "error" ? "alert" : "status"}>{sync.label}</p>
              {sync.details.length > 0 && (
                <ul className="max-h-40 space-y-1 overflow-y-auto text-muted-foreground">
                  {sync.details.map(detail => <li key={detail}>{detail}</li>)}
                </ul>
              )}
              {sync.pendingCount > 0 && (
                <button type="button" className="underline" onClick={onRetrySave}>Jetzt übertragen</button>
              )}
            </PopoverContent>
          </Popover>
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

      {dayView.isToday && (saveError || deadlineError || saveStatus === "error") && (
        <div className="mt-2 rounded-md border border-destructive/25 bg-destructive/10 px-2 py-1.5 text-xs" role="alert">
          {(saveError || saveStatus === "error") && <p className="text-destructive">{saveError ?? syncStatus}</p>}
          {(saveError || saveStatus === "error") && <button type="button" className="mt-1 underline" onClick={onRetrySave}>Erneut versuchen</button>}
          {deadlineError && <p className="mt-1 text-destructive">Fristen konnten nicht aktualisiert werden. Die Aktualisierung wird erneut versucht.</p>}
        </div>
      )}
      {onBackToSheet && <button type="button" className="mt-2 flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground" onClick={onBackToSheet}><ArrowLeft className="size-3.5" />Zurück zum Zettel</button>}
      {appointments}
    </header>
  );
}
