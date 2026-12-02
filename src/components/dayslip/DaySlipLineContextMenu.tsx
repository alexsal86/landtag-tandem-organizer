import { ExternalLink } from "lucide-react";
import type { useDaySlipLineContextMenu } from "./hooks/useDaySlipLineContextMenu";

type DaySlipLineContextMenuProps = {
  contextMenu: ReturnType<typeof useDaySlipLineContextMenu>;
};

/** Kontextmenü einer Zeile an der Mausposition. */
export function DaySlipLineContextMenu({ contextMenu }: DaySlipLineContextMenuProps) {
  if (!contextMenu.menu) return null;
  return (
    <div className="fixed z-[70] min-w-44 rounded-md border border-border bg-popover p-1 shadow-xl" style={{ left: contextMenu.menu.x, top: contextMenu.menu.y }}>
      {contextMenu.source && <button className="flex w-full items-center gap-1 rounded px-2 py-1 text-left text-sm hover:bg-accent" onClick={contextMenu.openSource}><ExternalLink className="h-3 w-3" />Original öffnen</button>}
      {contextMenu.canCompleteLinkedTask && (
        <button className="flex w-full rounded px-2 py-1 text-left text-sm hover:bg-accent" onClick={contextMenu.completeLinkedTask}>Aufgabe erledigen</button>
      )}
      <button className="flex w-full rounded px-2 py-1 text-left text-sm hover:bg-accent" onClick={contextMenu.createTask}>Als Aufgabe erstellen</button>
      <button className="flex w-full rounded px-2 py-1 text-left text-sm hover:bg-accent" onClick={() => { void contextMenu.saveAsNote(); }}>Als Notiz speichern</button>
      <button className="flex w-full rounded px-2 py-1 text-left text-sm hover:bg-accent" onClick={contextMenu.snooze}>Snoozen</button>
      <button className="flex w-full rounded px-2 py-1 text-left text-sm text-destructive hover:bg-destructive/10" onClick={contextMenu.remove}>Löschen</button>
    </div>
  );
}
