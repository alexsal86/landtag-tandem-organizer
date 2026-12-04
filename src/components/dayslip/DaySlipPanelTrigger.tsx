import type { DragEvent, RefObject } from "react";
import { Check, ClipboardPen, Plus } from "lucide-react";
import { cn } from "@/lib/utils";

type DaySlipPanelTriggerProps = {
  open: boolean;
  docked: boolean;
  unresolvedCount: number;
  canDrop: boolean;
  isDragging: boolean;
  isOverButton: boolean;
  showCompletePulse: boolean;
  /** Auslöser; bekommt nach dem Schließen des Panels den Fokus zurück. */
  buttonRef?: RefObject<HTMLButtonElement | null>;
  onToggle: () => void;
  onDragOver: (event: DragEvent<HTMLButtonElement>) => void;
  onDragLeave: (event: DragEvent<HTMLButtonElement>) => void;
  onDrop: (event: DragEvent<HTMLButtonElement>) => void;
};

/** Schwebender Knopf, der den Zettel öffnet und abgelegte Aufgaben annimmt. */
export function DaySlipPanelTrigger({
  open,
  docked,
  unresolvedCount,
  canDrop,
  isDragging,
  isOverButton,
  showCompletePulse,
  buttonRef,
  onToggle,
  onDragOver,
  onDragLeave,
  onDrop,
}: DaySlipPanelTriggerProps) {
  if (docked && open) return null;
  const accepting = isDragging && canDrop;
  return (
    <button ref={buttonRef} type="button" tabIndex={open ? -1 : undefined} aria-hidden={open || undefined} className={cn(
      open && "dayslip-trigger-hidden pointer-events-none",
      "fixed bottom-6 right-6 z-50 flex h-14 w-14 items-center justify-center rounded-full border shadow-lg backdrop-blur transition-[transform,opacity,background-color,box-shadow] duration-200 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
      accepting
        ? "border-palette-green bg-palette-green text-white ring-4 ring-palette-green/30 scale-110"
        : "border-border/70 bg-background/90 hover:bg-muted",
      accepting && isOverButton && "scale-125 ring-8 ring-palette-green/40 shadow-xl",
    )} aria-label={accepting ? "Zum Tageszettel hinzufügen" : "Tageszettel öffnen (Strg+Alt+J)"} onClick={onToggle} onDragOver={onDragOver} onDragLeave={onDragLeave} onDrop={onDrop}>
      {accepting ? <>
        <Plus className="pointer-events-none h-9 w-9" strokeWidth={3} aria-hidden="true" />
        <span className="pointer-events-none absolute bottom-full right-0 mb-4 whitespace-nowrap rounded-lg bg-popover px-3 py-2 text-xs font-medium text-popover-foreground shadow-lg border border-palette-green/40">{isOverButton ? "Loslassen zum Hinzufügen" : "Hier zum Tageszettel hinzufügen"}</span>
      </> : showCompletePulse ? <Check className="h-5 w-5 text-palette-green" /> : <ClipboardPen className="h-5 w-5" />}
      {unresolvedCount > 0 && !accepting && <span className="pointer-events-none absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#397d16] px-1 text-[10px] font-semibold text-white">{unresolvedCount}</span>}
    </button>
  );
}
