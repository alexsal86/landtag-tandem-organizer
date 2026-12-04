import { useEffect, useRef } from "react";
import { ExternalLink, History } from "lucide-react";
import type { useDaySlipLineContextMenu } from "./hooks/useDaySlipLineContextMenu";

type DaySlipLineContextMenuProps = {
  contextMenu: ReturnType<typeof useDaySlipLineContextMenu>;
};

/** Kontextmenü einer Zeile an der Mausposition oder per Shift+F10. */
export function DaySlipLineContextMenu({ contextMenu }: DaySlipLineContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!contextMenu.menu?.keyboard) return;
    const frame = requestAnimationFrame(() => {
      menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [contextMenu.menu]);

  return (
    <>
      {contextMenu.menu && (
        <div
          ref={menuRef}
          role="menu"
          aria-label="Zeilenbefehle"
          className="fixed z-[70] min-w-44 rounded-md border border-border bg-popover p-1 shadow-xl"
          style={{ left: contextMenu.menu.x, top: contextMenu.menu.y }}
          onClick={event => event.stopPropagation()}
          onMouseDown={event => event.stopPropagation()}
        >
          {contextMenu.source && <button role="menuitem" className="flex w-full items-center gap-1 rounded px-2 py-1 text-left text-sm hover:bg-accent" onClick={contextMenu.openSource}><ExternalLink className="h-3 w-3" />Original öffnen</button>}
          {contextMenu.canCompleteLinkedTask && (
            <button role="menuitem" className="flex w-full rounded px-2 py-1 text-left text-sm hover:bg-accent" onClick={contextMenu.completeLinkedTask}>Aufgabe erledigen</button>
          )}
          <button role="menuitem" className="flex w-full rounded px-2 py-1 text-left text-sm hover:bg-accent" onClick={contextMenu.createTask}>Als Aufgabe erstellen</button>
          <button role="menuitem" className="flex w-full rounded px-2 py-1 text-left text-sm hover:bg-accent" onClick={contextMenu.insertBelow}>Neue Zeile darunter</button>
          <button role="menuitem" className="flex w-full rounded px-2 py-1 text-left text-sm hover:bg-accent" onClick={() => { void contextMenu.saveAsNote(); }}>Als Notiz speichern</button>
          {contextMenu.snoozeOpen ? (
            <div className="space-y-1 p-1">
              <input
                autoFocus
                aria-label="Grund der Wiedervorlage"
                placeholder="Grund (optional)"
                value={contextMenu.snoozeNote}
                onChange={event => contextMenu.setSnoozeNote(event.target.value)}
                onKeyDown={event => {
                  if (event.key === "Enter") { event.preventDefault(); contextMenu.confirmSnooze(); }
                  if (event.key === "Escape") { event.preventDefault(); contextMenu.cancelSnooze(); }
                }}
                className="h-7 w-full rounded border border-border/60 bg-background px-2 text-xs"
              />
              <div className="flex items-center gap-2 text-xs">
                <button type="button" className="rounded border border-border/60 px-2 py-0.5 hover:bg-muted" onClick={contextMenu.confirmSnooze}>Vertagen</button>
                <button type="button" className="underline" onClick={contextMenu.cancelSnooze}>Abbrechen</button>
              </div>
            </div>
          ) : (
            <button role="menuitem" className="flex w-full rounded px-2 py-1 text-left text-sm hover:bg-accent" onClick={contextMenu.snooze}>Snoozen</button>
          )}
          <button role="menuitem" className="flex w-full items-center gap-1 rounded px-2 py-1 text-left text-sm hover:bg-accent" onClick={contextMenu.showHistory}><History className="h-3 w-3" />Verlauf anzeigen</button>
          <button role="menuitem" className="flex w-full rounded px-2 py-1 text-left text-sm text-destructive hover:bg-destructive/10" onClick={contextMenu.remove}>Löschen</button>
        </div>
      )}

      {contextMenu.history && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/30 p-4" onClick={contextMenu.closeHistory} role="presentation">
          <div
            role="dialog"
            aria-label="Verlauf der Zeile"
            className="w-full max-w-sm space-y-2 rounded-lg border border-border bg-background p-3 shadow-xl"
            onClick={event => event.stopPropagation()}
          >
            <p className="text-sm font-medium">Verlauf der Zeile</p>
            <p className="break-words text-xs text-muted-foreground">{contextMenu.history.title}</p>
            {contextMenu.history.entries.length ? (
              <ul className="space-y-1 text-xs">
                {contextMenu.history.entries.map((entry, index) => (
                  <li key={`${entry.kind}-${index}`} className={entry.kind === "error" ? "text-destructive" : undefined}>
                    {entry.text}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-muted-foreground">Für diese Zeile ist noch kein Verlauf gespeichert.</p>
            )}
            <button type="button" className="rounded border border-border/60 px-2 py-1 text-xs hover:bg-muted" onClick={contextMenu.closeHistory}>Schließen</button>
          </div>
        </div>
      )}
    </>
  );
}
