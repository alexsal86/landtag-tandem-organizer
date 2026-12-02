import { ArrowUpRight, Check, ChevronDown, List, ListTree, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { DAY_SLIP_FILTERS, DAY_SLIP_GROUPS, matchesDaySlipFilter, type DaySlipFilter, type DaySlipListEntry } from "./daySlipListModel";
import type { DaySlipSource } from "./dayslipTypes";

export function DaySlipListToolbar({ entries, filter, grouped, onFilter, onToggle, onAdd }: {
  entries: DaySlipListEntry[];
  filter: DaySlipFilter;
  grouped: boolean;
  onFilter: (filter: DaySlipFilter) => void;
  onToggle: () => void;
  onAdd?: () => void;
}) {
  const viewLabel = grouped ? "Flache Liste anzeigen" : "Gruppierte Liste anzeigen";
  return (
    <div className="flex shrink-0 items-center gap-1 border-b border-border/60 px-3 py-1.5">
      <div role="group" aria-label="Tageszettel filtern" className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
        {DAY_SLIP_FILTERS.map(([key, label]) => (
          <button key={key} type="button" aria-pressed={filter === key} onClick={() => onFilter(key)} className={cn(
            "shrink-0 rounded-full border border-transparent px-1.5 py-1 text-xs whitespace-nowrap sm:px-2.5 text-muted-foreground hover:bg-muted",
            filter === key && "border-border bg-muted font-semibold text-foreground",
          )}>
            {label} <span className="font-normal tabular-nums text-muted-foreground">{entries.filter(entry => matchesDaySlipFilter(entry, key)).length}</span>
          </button>
        ))}
      </div>
      <div className="flex shrink-0 items-center gap-0.5">
        {onAdd && <button type="button" aria-label="Neue Zeile" title="Neue Zeile" className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground" onClick={onAdd}><Plus className="size-4" aria-hidden="true" /></button>}
        <button type="button" aria-label={viewLabel} title={viewLabel} className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground" onClick={onToggle}>
          {grouped ? <List className="size-4" aria-hidden="true" /> : <ListTree className="size-4" aria-hidden="true" />}
        </button>
      </div>
    </div>
  );
}

export function DaySlipList({ entries, filter, grouped, readOnly, onOpenLine, onToggleDone, onOpenSource }: {
  entries: DaySlipListEntry[];
  filter: DaySlipFilter;
  grouped: boolean;
  readOnly: boolean;
  onOpenLine: (id: string) => void;
  onToggleDone: (id: string) => void;
  onOpenSource: (source: DaySlipSource) => void;
}) {
  const visible = entries.filter(entry => matchesDaySlipFilter(entry, filter));
  const renderEntries = (items: DaySlipListEntry[]) => (
    <ul className="space-y-0.5">
      {items.map(({ id, text, done, priority, source }) => (
        <li key={id} className={cn("flex items-start gap-1 rounded px-2 py-1 text-sm", priority === "high" && "bg-priority-high/10", priority === "normal" && "bg-palette-amber/10")}>
          {!readOnly && <button type="button" aria-label={`${done ? "Erneut öffnen" : "Abhaken"}: ${text}`} className="mt-0.5 grid size-4 shrink-0 place-items-center rounded border border-muted-foreground/60 text-primary" onClick={() => onToggleDone(id)}>
            {done && <Check className="size-3" aria-hidden="true" />}
          </button>}
          <button type="button" className={cn("min-w-0 flex-1 text-left whitespace-pre-wrap [overflow-wrap:anywhere] hover:underline", done && "text-muted-foreground line-through")} onClick={() => onOpenLine(id)}>{text}</button>
          {source && <button type="button" aria-label={`Original öffnen: ${text}`} className="shrink-0 rounded p-0.5 text-primary hover:bg-muted" onClick={() => onOpenSource(source)}><ArrowUpRight className="size-4" aria-hidden="true" /></button>}
        </li>
      ))}
    </ul>
  );

  return (
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain border-b border-border/60 px-3 py-1">
      {visible.length === 0 ? <p className="py-2 text-sm text-muted-foreground">Keine passenden Zeilen.</p> : grouped ? DAY_SLIP_GROUPS.map(([key, label]) => {
        const items = visible.filter(entry => entry.group === key);
        if (!items.length) return null;
        return (
          <details key={key} open className="group border-b border-border/60 pb-1 last:border-b-0">
            <summary className="flex cursor-pointer list-none items-center gap-1.5 py-1.5 text-xs font-semibold [&::-webkit-details-marker]:hidden">
              <ChevronDown className="size-3.5 -rotate-90 group-open:rotate-0" aria-hidden="true" />
              {label} <span className="font-normal text-muted-foreground">{items.filter(entry => entry.open).length} offen</span>
            </summary>
            {renderEntries(items)}
          </details>
        );
      }) : renderEntries(visible)}
    </div>
  );
}
