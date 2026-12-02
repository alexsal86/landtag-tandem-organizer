import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { archiveStatusLabel, type ArchiveLineStatus } from "./daySlipArchive";
import type { useDaySlipArchiveView } from "./hooks/useDaySlipArchiveView";

const MOODS = ["😞", "🙁", "😐", "🙂", "😄"] as const;

const archiveBadgeClass = (status: ArchiveLineStatus) =>
  status === "done" ? "border-palette-green/40 bg-palette-green/10 text-palette-green"
    : status === "assigned" ? "border-primary/40 bg-primary/10 text-primary"
      : status === "snoozed" ? "border-palette-amber/40 bg-palette-amber/10 text-palette-amber"
        : "border-border/60 text-muted-foreground";

type DaySlipArchiveViewProps = {
  archive: ReturnType<typeof useDaySlipArchiveView>;
  transitioning: boolean;
};

/** Archiv (nur lesen): Suche, Tagesauswahl, Direktsprung und seitenweises Nachladen. */
export function DaySlipArchiveView({ archive, transitioning }: DaySlipArchiveViewProps) {
  return (
    <div className={`flex-1 space-y-3 overflow-y-auto p-4 transition-all duration-300 ease-out ${transitioning ? "opacity-0 translate-y-1" : "opacity-100 translate-y-0"}`}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium">Archiv (nur lesen)</p>
        <div className="flex items-center gap-1">
          <button type="button" className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40" aria-label="Vorheriger Archivtag" title="Älterer Archivtag" disabled={!archive.neighbours.previousKey} onClick={() => archive.neighbours.previousKey && archive.selectCursor(archive.neighbours.previousKey)}><ChevronLeft className="h-4 w-4" /></button>
          <button type="button" className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40" aria-label="Nächster Archivtag" title="Neuerer Archivtag" disabled={!archive.neighbours.nextKey} onClick={() => archive.neighbours.nextKey && archive.selectCursor(archive.neighbours.nextKey)}><ChevronRight className="h-4 w-4" /></button>
        </div>
      </div>
      <input aria-label="Archiv durchsuchen" type="search" value={archive.query} onChange={event => archive.setQuery(event.target.value)} placeholder="Text oder Datum suchen" className="h-8 w-full rounded border border-border/60 bg-background px-2 text-xs" />
      <div className="flex flex-wrap items-center gap-2">
        <label className="text-[11px] text-muted-foreground" htmlFor="archive-date-jump">Zu Datum springen</label>
        <input id="archive-date-jump" aria-label="Archivdatum" type="date" className="h-8 rounded border border-border/60 bg-background px-2 text-xs" onChange={event => {
          const key = event.target.value;
          if (!key) return;
          void archive.openDate(key);
        }} />
        {archive.notice && <span role="status" className="text-[11px] text-palette-amber">{archive.notice}</span>}
      </div>
      {archive.entries.length === 0 && <p className="text-sm text-muted-foreground">Noch keine abgeschlossenen Tage geladen.</p>}
      {archive.entries.length > 0 && archive.filtered.length === 0 && <p className="text-sm text-muted-foreground">Kein abgeschlossener Tag passt zu „{archive.query}“.</p>}
      {archive.filtered.map((entry) => {
        const dayData = archive.store[entry.key];
        const mood = dayData?.dayMood ? MOODS[dayData.dayMood - 1] : "—";
        const completedInfo = dayData?.completedAt ? `Abgeschlossen um ${new Date(dayData.completedAt).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })}` : "Nicht explizit abgeschlossen";
        return (
          <div key={entry.key} className={cn("rounded-lg border p-3", entry.key === archive.cursorKey ? "border-primary/50 bg-primary/5" : "border-border/60")}>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{entry.label}</p>
                <p className="text-[11px] text-muted-foreground/90">{completedInfo} · {entry.counts.done} erledigt · {entry.counts.assigned} zugewiesen{entry.counts.snoozed > 0 ? ` · ${entry.counts.snoozed} Wiedervorlage` : ""} · {entry.counts.open} offen · Stimmung: {mood}</p>
              </div>
              <button type="button" className="shrink-0 rounded border border-border/60 px-2 py-0.5 text-[11px] hover:bg-muted" onClick={() => archive.openDay(entry.key)}>Öffnen</button>
            </div>
            <ul className="mt-2 space-y-1">
              {entry.lines.length === 0 && <li className="text-sm text-muted-foreground">—</li>}
              {entry.lines.map((line) => (
                <li key={line.id} className="flex items-start justify-between gap-2 text-sm">
                  <span className={cn("min-w-0 break-words", line.status === "done" && "text-muted-foreground line-through")}>{line.text}</span>
                  <span className={cn("shrink-0 rounded border px-1.5 py-0.5 text-[10px]", archiveBadgeClass(line.status))}>{archiveStatusLabel(line)}</span>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
      {/* Das Archiv lädt seitenweise: erst auf Anforderung kommen ältere Jahre dazu. */}
      {archive.hasMore && <button type="button" disabled={archive.loading} onClick={() => { void archive.loadOlder(); }} className="w-full rounded border border-border/60 px-3 py-2 text-xs hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50">
        {archive.loading ? "Ältere Tage werden geladen …" : "Ältere Tage laden"}
      </button>}
    </div>
  );
}
