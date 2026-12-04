import { ExternalLink, FilterX, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  SEARCH_ENTITY_LABELS,
  SEARCH_STATUS_LABELS,
  highlightSearchText,
  type DaySlipSearchEntity,
  type DaySlipSearchEntityType,
  type DaySlipSearchHit,
  type DaySlipSearchStatus,
} from "./daySlipSearch";
import { formatDate } from "./dayslipTypes";
import type { useDaySlipSearch } from "./hooks/useDaySlipSearch";

const STATUS_ORDER: DaySlipSearchStatus[] = ["open", "done", "assigned", "snoozed", "archived"];
const ENTITY_ORDER: DaySlipSearchEntityType[] = ["task", "note", "case", "decision"];

const statusBadgeClass = (status: DaySlipSearchStatus) =>
  status === "done" ? "border-palette-green/40 bg-palette-green/10 text-palette-green"
    : status === "assigned" ? "border-primary/40 bg-primary/10 text-primary"
      : status === "snoozed" ? "border-palette-amber/40 bg-palette-amber/10 text-palette-amber"
        : status === "archived" ? "border-border/60 bg-muted/50 text-muted-foreground"
          : "border-border/60 text-muted-foreground";

type DaySlipSearchViewProps = {
  search: ReturnType<typeof useDaySlipSearch>;
  transitioning: boolean;
  onOpenHit: (hit: DaySlipSearchHit) => void;
  onOpenEntity: (entity: DaySlipSearchEntity) => void;
};

/** Volltextsuche über alle gespeicherten Tage mit Datums-, Status- und Entitätsfiltern. */
export function DaySlipSearchView({ search, transitioning, onOpenHit, onOpenEntity }: DaySlipSearchViewProps) {
  return (
    <div className={`flex-1 space-y-3 overflow-y-auto p-4 transition-all duration-300 ease-out ${transitioning ? "opacity-0 translate-y-1" : "opacity-100 translate-y-0"}`}>
      <div>
        <p className="flex items-center gap-1.5 text-sm font-medium"><Search className="h-4 w-4" /> Tageszettel durchsuchen</p>
        <p className="text-xs text-muted-foreground">Alle gespeicherten Tage, auch außerhalb des Archivs. Ein Treffer öffnet den Tag und springt zur Zeile.</p>
      </div>

      {search.localOnly && (
        <p role="status" className="rounded border border-palette-amber/40 bg-palette-amber/10 px-2 py-1 text-[11px] text-palette-amber">
          Offline: Die Suche zeigt nur Tage, die auf diesem Gerät vorhanden sind. Ältere Archivtage brauchen eine Verbindung.
        </p>
      )}

      <input
        aria-label="Tageszettel durchsuchen"
        type="search"
        value={search.query}
        onChange={event => search.setQuery(event.target.value)}
        placeholder="Text in allen Tageszetteln suchen"
        className="h-8 w-full rounded border border-border/60 bg-background px-2 text-xs"
      />

      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-[11px] text-muted-foreground">Von
          <input aria-label="Suchzeitraum von" type="date" value={search.from} onChange={event => search.setFrom(event.target.value)} className="h-8 rounded border border-border/60 bg-background px-2 text-xs text-foreground" />
        </label>
        <label className="flex flex-col gap-1 text-[11px] text-muted-foreground">Bis
          <input aria-label="Suchzeitraum bis" type="date" value={search.to} onChange={event => search.setTo(event.target.value)} className="h-8 rounded border border-border/60 bg-background px-2 text-xs text-foreground" />
        </label>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-[11px] text-muted-foreground">Status
          <select aria-label="Status filtern" value={search.status} onChange={event => search.setStatus(event.target.value as DaySlipSearchStatus | "")} className="h-8 rounded border border-border/60 bg-background px-1 text-xs text-foreground">
            <option value="">Alle Status</option>
            {STATUS_ORDER.map(status => <option key={status} value={status}>{SEARCH_STATUS_LABELS[status]}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-[11px] text-muted-foreground">Entität
          <select aria-label="Entität filtern" value={search.entity} onChange={event => search.setEntity(event.target.value as DaySlipSearchEntityType | "")} className="h-8 rounded border border-border/60 bg-background px-1 text-xs text-foreground">
            <option value="">Alle Entitäten</option>
            {ENTITY_ORDER.map(entity => <option key={entity} value={entity}>{SEARCH_ENTITY_LABELS[entity]}</option>)}
          </select>
        </label>
      </div>

      {search.active && (
        <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
          <span role="status">
            {search.loading ? "Suche läuft …" : `${search.hits.length} Treffer${search.hasMore ? " · weitere möglich" : ""}`}
          </span>
          <button type="button" className="flex items-center gap-1 rounded border border-border/60 px-2 py-0.5 hover:bg-muted" onClick={search.resetFilters}><FilterX className="h-3 w-3" />Filter zurücksetzen</button>
        </div>
      )}

      {search.error && <p role="alert" className="text-xs text-destructive">Die Suche konnte nicht geladen werden: {search.error}</p>}
      {!search.active && <p className="text-sm text-muted-foreground">Suchbegriff eingeben oder einen Filter setzen, um alle Tageszettel zu durchsuchen.</p>}
      {search.active && !search.loading && !search.error && search.hits.length === 0 && <p className="text-sm text-muted-foreground">Keine Zeile passt zu deiner Suche.</p>}

      {search.groups.map(group => (
        <section key={group.dayKey} className="space-y-1 rounded-lg border border-border/60 p-2" aria-label={`Treffer am ${formatDate(group.dayKey)}`}>
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{formatDate(group.dayKey)}</p>
            <span className="text-[10px] text-muted-foreground">{group.hits.length} {group.hits.length === 1 ? "Zeile" : "Zeilen"}{group.completedAt ? " · abgeschlossen" : ""}</span>
          </div>
          <ul className="space-y-1">
            {group.hits.map(hit => (
              <li key={`${hit.dayKey}:${hit.lineId}`} data-line-id={hit.lineId} data-day-key={hit.dayKey} className="flex items-start justify-between gap-2 rounded border border-border/40 px-2 py-1.5">
                <button type="button" className="min-w-0 flex-1 text-left" onClick={() => onOpenHit(hit)}>
                  <span className="block break-words text-sm">
                    {highlightSearchText(hit.text, search.query).map((segment, index) =>
                      segment.match
                        ? <mark key={index} className="rounded bg-primary/20 px-0.5 text-foreground">{segment.text}</mark>
                        : <span key={index}>{segment.text}</span>,
                    )}
                  </span>
                  <span className="mt-0.5 flex flex-wrap items-center gap-1 text-[10px] text-muted-foreground">
                    <span className={cn("rounded border px-1.5 py-0.5", statusBadgeClass(hit.status))}>{SEARCH_STATUS_LABELS[hit.status]}</span>
                    {hit.entity && <span className="rounded border border-border/50 px-1.5 py-0.5">{SEARCH_ENTITY_LABELS[hit.entity.type]}</span>}
                  </span>
                </button>
                <div className="flex shrink-0 items-center gap-1">
                  {hit.entity && <button type="button" className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground" aria-label={`Original öffnen: ${hit.text}`} title="Original öffnen" onClick={() => onOpenEntity(hit.entity!)}><ExternalLink className="h-3.5 w-3.5" /></button>}
                  <button type="button" className="rounded border border-border/60 px-2 py-0.5 text-[11px] hover:bg-muted" aria-label={`Zur Zeile springen: ${hit.text}`} onClick={() => onOpenHit(hit)}>Öffnen</button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}

      {search.hasMore && <button type="button" disabled={search.loading} onClick={search.loadMore} className="w-full rounded border border-border/60 px-3 py-2 text-xs hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50">
        {search.loading ? "Weitere Treffer werden geladen …" : "Weitere Treffer laden"}
      </button>}
    </div>
  );
}
