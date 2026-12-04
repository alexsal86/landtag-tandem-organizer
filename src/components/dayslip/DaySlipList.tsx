import { createElement, useMemo, type ReactNode } from "react";
import { ArrowUpRight, Check, ChevronDown, List, ListTree, Plus, RotateCcw, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { DAY_SLIP_FILTERS, DAY_SLIP_GROUPS, matchesDaySlipFilter, type DaySlipFilter, type DaySlipListEntry } from "./daySlipListModel";
import { DEFAULT_WORKFLOW_COLORS, WORKFLOW_TYPE_LABELS, type WorkflowColor, type WorkflowType } from "@/features/workflow-colors/workflowColors";
import { DAY_SLIP_CHIP_STATUS_LABELS, type DaySlipChipStatus } from "./daySlipChipStatus";
import { DaySlipStatusIcon } from "./DaySlipStatusIcon";
import type { DaySlipPreviewTarget } from "./DaySlipSourcePreview";
import { DaySlipPages } from "./DaySlipPages";
import { STALE_CARRY_THRESHOLD, type CarryAge } from "./daySlipCarryAge";
import { formatDate } from "./dayslipTypes";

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
            "shrink-0 rounded-full border border-transparent px-1.5 py-1 text-xs whitespace-nowrap sm:px-2.5 text-muted-foreground hover:bg-[rgb(240,242,237)] dark:hover:text-slate-950",
            filter === key && "border-border bg-[rgb(240,242,237)] font-semibold text-foreground dark:text-slate-950",
          )}>
            {label} <span className="font-normal tabular-nums opacity-75">{entries.filter(entry => matchesDaySlipFilter(entry, key)).length}</span>
          </button>
        ))}
      </div>
      <div className="flex shrink-0 items-center gap-0.5">
        {/* Eine neue Zeile ist nie verknüpft und fiele unter „Verknüpft“ sofort heraus. */}
        {onAdd && filter !== "linked" && <button type="button" aria-label="Neue Zeile" title="Neue Zeile" className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground" onClick={onAdd}><Plus className="size-4" aria-hidden="true" /></button>}
        <button type="button" aria-label={viewLabel} title={viewLabel} className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground" onClick={onToggle}>
          {grouped ? <List className="size-4" aria-hidden="true" /> : <ListTree className="size-4" aria-hidden="true" />}
        </button>
      </div>
    </div>
  );
}

// Die Zeilenmarke ist zugleich Neu-Zeile und Abhaken: leere Zeilen tragen ein
// Plus, bestehende zeigen sofort das X (ohne Drehübergang), erledigte den Haken.
function DaySlipToggleIcon({ done, empty }: { done: boolean; empty: boolean }) {
  if (done) return <Check className="size-[18px]" aria-hidden="true" />;
  if (empty) return <Plus className="size-[18px]" aria-hidden="true" />;
  return <X className="size-[18px]" aria-hidden="true" />;
}

// Render the editor's inline text formats without carrying over stored DOM attributes.
function renderLineContent(nodes: NodeListOf<ChildNode>): ReactNode {
  return Array.from(nodes, (node, key) => {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent;
    if (!(node instanceof HTMLElement)) return null;

    switch (node.localName) {
      case "br": return <br key={key} />;
      case "b":
      case "strong": return <strong key={key}>{renderLineContent(node.childNodes)}</strong>;
      case "i":
      case "em": return <em key={key}>{renderLineContent(node.childNodes)}</em>;
      case "u":
      case "s":
      case "sub":
      case "sup":
      case "code":
      case "mark":
        return createElement(node.localName, { key }, renderLineContent(node.childNodes));
      case "span": {
        const { textDecoration, fontWeight, fontStyle } = node.style;
        return <span key={key} style={{ textDecoration, fontWeight, fontStyle }}>{renderLineContent(node.childNodes)}</span>;
      }
      case "script":
      case "style": return null;
      default: return renderLineContent(node.childNodes);
    }
  });
}

export function DaySlipList({ entries, html, filter, grouped, readOnly, carryAges, workflowColors = DEFAULT_WORKFLOW_COLORS, chipStatuses, onOpenLine, onToggleDone, onOpenSource, onAddLine }: {
  entries: DaySlipListEntry[];
  filter: DaySlipFilter;
  grouped: boolean;
  html: string;
  readOnly: boolean;
  /** Farben der Typ-Chips; ohne Angabe gelten die Standardfarben. */
  workflowColors?: Record<WorkflowType, WorkflowColor>;
  /** Frist-/Erledigt-Status je Zeile für den Chip. */
  chipStatuses?: Record<string, DaySlipChipStatus>;
  /** Übernahme-Zähler je Zeile; ab der dritten Mitnahme erscheint das Alterszeichen. */
  carryAges?: Record<string, CarryAge>;
  onOpenLine: (id: string) => void;
  onToggleDone: (id: string) => void;
  onOpenSource: (target: DaySlipPreviewTarget) => void;
  onAddLine?: () => void;
}) {
  const contentById = useMemo(() => {
    const doc = new DOMParser().parseFromString(html, "text/html");
    return new Map(Array.from(doc.querySelectorAll<HTMLParagraphElement>("p[data-line-id]"), line => [
      line.dataset.lineId, renderLineContent(line.childNodes),
    ]));
  }, [html]);
  const visible = entries.filter(entry => matchesDaySlipFilter(entry, filter));
  const renderEntries = (items: DaySlipListEntry[]) => (
    <ul>
      {items.map(({ id, text, done, priority, source }) => {
        const chipStatus = chipStatuses?.[id] ?? null;
        const statusLabel = chipStatus ? DAY_SLIP_CHIP_STATUS_LABELS[chipStatus] : null;
        const carryAge = carryAges?.[id];
        const carried = carryAge?.count ?? 0;
        const derivedNote = carryAge?.derived && carryAge.sinceDayKey
          ? ` · aus Vortagen abgeleitet (seit ${formatDate(carryAge.sinceDayKey)})`
          : "";
        const empty = !text.trim();
        return (
        <li key={id} data-done={done} data-priority={priority} className={cn("day-slip-item group/line relative mb-0.5 flex min-h-9 items-center gap-1 pl-1.5", source ? "pr-[7.75rem]" : "pr-1")}>
          {!readOnly && <button type="button" data-empty={empty ? "true" : undefined} aria-label={empty ? "Neue Zeile schreiben" : `${done ? "Erneut öffnen" : "Abhaken"}: ${text}`} className="day-slip-toggle absolute left-0 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded text-muted-foreground hover:bg-muted" onClick={() => empty ? onOpenLine(id) : onToggleDone(id)}>
            <DaySlipToggleIcon done={done} empty={empty} />
          </button>}
          <button type="button" data-day-slip-list-line="true" data-line-id={id} className={cn("min-w-0 flex-1 text-left whitespace-pre-wrap [overflow-wrap:anywhere] transition-[padding] duration-150", !readOnly && "group-hover/line:pl-[26px] group-focus-within/line:pl-[26px]")} onClick={() => onOpenLine(id)}>{contentById.get(id) ?? text}</button>
          {carried >= STALE_CARRY_THRESHOLD && (
            <span
              className="mt-0.5 inline-flex shrink-0 items-center gap-0.5 rounded border border-border/60 px-1 py-0.5 text-[10px] text-muted-foreground"
              data-derived={carryAge?.derived ? "true" : undefined}
              title={`${carried}× mitgenommen${derivedNote} – noch aktuell?`}
              aria-label={`${carried}-mal mitgenommen${derivedNote} – noch aktuell?`}
            >
              <RotateCcw className="size-2.5" aria-hidden="true" />{carried}×
            </span>
          )}
          {source && (
            <button
              type="button"
              aria-label={`Vorschau: ${text}${statusLabel ? ` – ${statusLabel}` : ""}`}
              aria-haspopup="dialog"
              data-workflow-color={workflowColors[source.type]}
              data-chip-status={chipStatus ?? undefined}
              title={`${WORKFLOW_TYPE_LABELS[source.type]} öffnen${statusLabel ? ` · ${statusLabel}` : ""}`}
              className="workflow-chip absolute right-0.5 top-1/2 inline-flex h-6 -translate-y-1/2 items-center gap-1 rounded-md px-1.5 text-[11px]"
              onClick={event => onOpenSource({ source, text, anchor: event.currentTarget })}
            >
              {WORKFLOW_TYPE_LABELS[source.type]}
              <DaySlipStatusIcon status={chipStatus} />
              <ArrowUpRight className="size-3" aria-hidden="true" />
            </button>
          )}
        </li>
        );
      })}
    </ul>
  );

  // Dieselbe Zeile schließt die flache Liste ab und steht in der gruppierten
  // Ansicht unter jeder Gruppe, damit neues Anlegen überall gleich aussieht.
  const addLineRow = !readOnly && onAddLine && filter !== "linked" ? (
    <ul>
      <li className="day-slip-item group/line relative mb-0.5 flex min-h-9 items-center gap-1 pl-1.5 pr-1">
        <button type="button" aria-label="Neue Zeile schreiben" title="Neuen Punkt eintragen" className="absolute left-0 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded text-muted-foreground hover:bg-muted" onClick={onAddLine}>
          <Plus className="size-[18px]" aria-hidden="true" />
        </button>
        {/* Der Hinweis steht neben dem Plus und verschwindet mit dem Öffnen des Editors. */}
        <button type="button" className="min-w-0 flex-1 pl-[26px] text-left text-sm italic text-muted-foreground/70" onClick={onAddLine}>Neuen Punkt eintragen</button>
      </li>
    </ul>
  ) : null;

  const emptyText = filter === "linked"
    ? "Keine verknüpften Punkte. Verknüpfe eine Aufgabe über + Aufgabe im Editor."
    : "Keine passenden Zeilen.";

  return (
    <DaySlipPages>
      <div className="editor-input day-slip-list-content flex-1">
        {grouped ? DAY_SLIP_GROUPS.map(([key, label]) => {
          const items = visible.filter(entry => entry.group === key);
          if (!items.length) return null;
          return (
            <details key={key} open className="group border-b border-border/60 pb-1 last:border-b-0">
              <summary className="flex cursor-pointer list-none items-center gap-1.5 py-1.5 text-xs font-semibold [&::-webkit-details-marker]:hidden">
                <ChevronDown className="size-3.5 -rotate-90 group-open:rotate-0" aria-hidden="true" />
                {label} <span className="font-normal text-muted-foreground">{items.filter(entry => entry.open).length} offen</span>
              </summary>
              {renderEntries(items)}
              {/* Eine neue Zeile kann nicht verknüpft sein, deshalb gibt es sie hier nicht. */}
              {key === "linked" ? null : addLineRow}
            </details>
          );
        }) : (
          <>
            {visible.length === 0 ? <p className="py-2 text-sm text-muted-foreground">{emptyText}</p> : renderEntries(visible)}
            {addLineRow}
          </>
        )}
        {grouped && visible.length === 0 && (
          <>
            <p className="py-2 text-sm text-muted-foreground">{emptyText}</p>
            {addLineRow}
          </>
        )}
      </div>
    </DaySlipPages>
  );
}
