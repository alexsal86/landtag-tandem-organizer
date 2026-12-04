import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { notify } from "@/lib/notify";
import { sourcePath } from "../daySlipState";
import type { RemovedDaySlipLine } from "../daySlipState";
import type { DaySlipLineHistoryEntry } from "../daySlipLineHistory";
import type { DaySlipSource, ResolveTarget, TaskOptions } from "../dayslipTypes";

export type DaySlipContextMenuTarget = {
  x: number;
  y: number;
  lineId: string;
  text: string;
  /** Per Tastatur geöffnet: erster Eintrag bekommt den Fokus. */
  keyboard?: boolean;
  /** Fokusziel, zu dem Escape zurückführt. */
  returnFocusTo?: HTMLElement;
};

type LineContextMenuOptions = {
  sources?: Record<string, DaySlipSource>;
  struckLineIds: string[];
  deleteLine: (lineId: string) => RemovedDaySlipLine | null;
  restoreLine: (removed: RemovedDaySlipLine) => void;
  createFromLine: (lineId: string, text: string, target: "note" | "task", taskOptions?: TaskOptions) => Promise<boolean>;
  toggleStrike: (lineId: string) => void;
  toggleResolveLine: (lineId: string, text: string, target: ResolveTarget, snoozeUntil?: string, taskOptions?: TaskOptions, snoozeNote?: string) => void;
  /** Legt direkt unter der Zeile eine leere Zeile an. */
  insertLineBelow: (lineId: string) => void;
  /** Öffnet den Dialog „Als Aufgabe erstellen“ für diese Zeile. */
  startTask: (lineId: string, text: string) => void;
  /** Verlauf der Zeile aus den vorhandenen Tagesdaten. */
  historyFor: (lineId: string) => DaySlipLineHistoryEntry[];
};

/**
 * Kontextmenü einer Zettelzeile: Öffnen an der Mausposition, Schließen bei Klick
 * oder Scrollen und die Aktionen auf der Zeile.
 */
export function useDaySlipLineContextMenu({
  sources,
  struckLineIds,
  deleteLine,
  restoreLine,
  createFromLine,
  toggleStrike,
  toggleResolveLine,
  insertLineBelow,
  startTask,
  historyFor,
}: LineContextMenuOptions) {
  const navigate = useNavigate();
  const [menu, setMenu] = useState<DaySlipContextMenuTarget | null>(null);
  const [history, setHistory] = useState<{ title: string; entries: DaySlipLineHistoryEntry[] } | null>(null);
  const [snoozeOpen, setSnoozeOpen] = useState(false);
  const [snoozeNote, setSnoozeNote] = useState("");

  useEffect(() => {
    const close = () => setMenu(null);
    window.addEventListener("click", close);
    window.addEventListener("scroll", close);
    return () => {
      window.removeEventListener("click", close);
      window.removeEventListener("scroll", close);
    };
  }, []);

  const open = useCallback((target: DaySlipContextMenuTarget) => setMenu(target), []);
  const close = useCallback(() => setMenu(null), []);

  // Escape schließt nur das Menü und gibt den Fokus an die Zeile zurück,
  // statt zusätzlich das schwebende Panel oder die Hilfe zu schließen.
  useEffect(() => {
    if (!menu) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      const returnFocusTo = menu.returnFocusTo;
      setSnoozeOpen(false);
      setSnoozeNote("");
      setMenu(null);
      requestAnimationFrame(() => {
        if (returnFocusTo?.isConnected) returnFocusTo.focus({ preventScroll: true });
      });
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, [menu]);

  const source = menu ? sources?.[menu.lineId] : undefined;
  const canCompleteLinkedTask = !!source?.completeTask && !!menu && !struckLineIds.includes(menu.lineId);

  const openSource = useCallback(() => {
    if (!menu) return;
    const linked = sources?.[menu.lineId];
    setMenu(null);
    if (linked) navigate(sourcePath(linked));
  }, [menu, navigate, sources]);

  const completeLinkedTask = useCallback(() => {
    if (!menu) return;
    toggleStrike(menu.lineId);
    setMenu(null);
  }, [menu, toggleStrike]);

  const createTask = useCallback(() => {
    if (!menu) return;
    startTask(menu.lineId, menu.text);
    setMenu(null);
  }, [menu, startTask]);

  const insertBelow = useCallback(() => {
    if (!menu) return;
    const lineId = menu.lineId;
    setMenu(null);
    insertLineBelow(lineId);
  }, [insertLineBelow, menu]);

  const saveAsNote = useCallback(async () => {
    if (!menu) return;
    if (await createFromLine(menu.lineId, menu.text, "note")) {
      notify.success("Notiz erstellt / verknüpft");
      setMenu(null);
    } else {
      notify.error("Notiz konnte nicht gespeichert werden. Bitte erneut versuchen.");
    }
  }, [createFromLine, menu]);

  const snooze = useCallback(() => {
    setSnoozeNote("");
    setSnoozeOpen(true);
  }, []);

  const confirmSnooze = useCallback(() => {
    if (!menu) return;
    toggleResolveLine(menu.lineId, menu.text, "snoozed", undefined, undefined, snoozeNote);
    setSnoozeOpen(false);
    setSnoozeNote("");
    setMenu(null);
  }, [menu, snoozeNote, toggleResolveLine]);

  const cancelSnooze = useCallback(() => {
    setSnoozeOpen(false);
    setSnoozeNote("");
  }, []);

  const showHistory = useCallback(() => {
    if (!menu) return;
    setHistory({ title: menu.text, entries: historyFor(menu.lineId) });
    setMenu(null);
  }, [historyFor, menu]);

  const closeHistory = useCallback(() => setHistory(null), []);

  const remove = useCallback(() => {
    if (!menu) return;
    setMenu(null);
    const removed = deleteLine(menu.lineId);
    if (!removed) {
      notify.info("Bereits verknüpfte Zeilen bleiben erhalten.");
      return;
    }
    notify.undoable("Zeile gelöscht", {
      description: menu.text,
      duration: 8000,
      onUndo: () => restoreLine(removed),
      undoneMessage: "Zeile wiederhergestellt",
    });
  }, [deleteLine, menu, restoreLine]);

  return {
    menu,
    source,
    canCompleteLinkedTask,
    open,
    close,
    openSource,
    completeLinkedTask,
    createTask,
    insertBelow,
    saveAsNote,
    snooze,
    snoozeOpen,
    snoozeNote,
    setSnoozeNote,
    confirmSnooze,
    cancelSnooze,
    history,
    showHistory,
    closeHistory,
    remove,
  };
}
