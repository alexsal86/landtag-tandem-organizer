import { useCallback, useEffect, useState, type DragEvent } from "react";
import { notify } from "@/lib/notify";
import type { DaySlipSource } from "../dayslipTypes";

type DragDropOptions = {
  /** Annahmebereit: geladen, nicht in Verarbeitung und heute nicht abgeschlossen. */
  canDrop: boolean;
  isToday: boolean;
  ready: boolean;
  isProcessing: boolean;
  todayCompleted: boolean;
  /** Wechselt auf den heutigen Zettel, falls gerade ein Vortag offen ist. */
  onSwitchToToday: () => void;
  /** Öffnet den Zettel in der Tagesansicht, nachdem Zeilen übernommen wurden. */
  onShowSheet: () => void;
  appendLinesToToday: (lines: string[], source?: DaySlipSource) => boolean;
};

const DAY_SLIP_TYPES = ["application/x-mywork-task-title", "text/plain"];
const SOURCE_TYPES = ["task", "note", "case", "decision"] as const;
const TYPE_ICONS: Record<string, string> = { task: "✅", note: "📝", case: "💼", decision: "🗳️" };

/**
 * Übernahme per Drag & Drop: Markierung während eines Zugs, Hervorhebung des
 * Zettelknopfs und das Einfügen der abgelegten Zeile in den heutigen Zettel.
 */
export function useDaySlipDragDrop({
  canDrop,
  isToday,
  ready,
  isProcessing,
  todayCompleted,
  onSwitchToToday,
  onShowSheet,
  appendLinesToToday,
}: DragDropOptions) {
  const [isDragging, setIsDragging] = useState(false);
  const [isOverButton, setIsOverButton] = useState(false);

  useEffect(() => {
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const reset = () => {
      clearTimeout(timeout);
      setIsDragging(false);
      setIsOverButton(false);
    };
    const track = (event: globalThis.DragEvent) => {
      const types = event.dataTransfer?.types ?? [];
      if (!canDrop || (!types.includes("application/x-mywork-task-title") && !types.includes("text/plain"))) return;
      setIsDragging(true);
      clearTimeout(timeout);
      // Also clear the highlight when a drag leaves the browser or is cancelled externally.
      timeout = setTimeout(reset, 600);
    };
    document.addEventListener("dragstart", track);
    document.addEventListener("dragover", track);
    document.addEventListener("drop", reset);
    document.addEventListener("dragend", reset);
    window.addEventListener("blur", reset);
    return () => {
      clearTimeout(timeout);
      document.removeEventListener("dragstart", track);
      document.removeEventListener("dragover", track);
      document.removeEventListener("drop", reset);
      document.removeEventListener("dragend", reset);
      window.removeEventListener("blur", reset);
    };
  }, [canDrop]);

  const handleDrop = useCallback((event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    if (!isToday) onSwitchToToday();
    setIsDragging(false);
    setIsOverButton(false);

    const droppedTaskTitle = event.dataTransfer.getData("application/x-mywork-task-title").trim();
    const droppedTaskId = event.dataTransfer.getData("application/x-mywork-task-id").trim();
    const droppedItemType = event.dataTransfer.getData("application/x-mywork-item-type").trim();
    const droppedPlainText = event.dataTransfer.getData("text/plain").trim();
    const rawValue = droppedTaskTitle || droppedPlainText;
    if (!rawValue) return;

    const icon = (droppedItemType && TYPE_ICONS[droppedItemType]) || (droppedTaskTitle ? "✅" : "");
    const withIcon = icon && !rawValue.startsWith(icon) ? `${icon} ${rawValue}` : rawValue;
    if (todayCompleted || !ready || isProcessing) {
      notify.info("Bitte den Tageszettel zuerst öffnen und den Tag gegebenenfalls wieder öffnen.");
      return;
    }
    const sourceType = (SOURCE_TYPES as readonly string[]).includes(droppedItemType)
      ? droppedItemType as DaySlipSource["type"]
      : "task";
    appendLinesToToday([withIcon], droppedTaskId ? { type: sourceType, id: droppedTaskId } : undefined);
    onShowSheet();
  }, [appendLinesToToday, isProcessing, isToday, onShowSheet, onSwitchToToday, ready, todayCompleted]);

  const handleButtonDragOver = useCallback((event: DragEvent<HTMLButtonElement>) => {
    const hasDaySlipData = DAY_SLIP_TYPES.some(type => event.dataTransfer.types.includes(type));
    if (!hasDaySlipData || !canDrop) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    setIsDragging(true);
    setIsOverButton(true);
  }, [canDrop]);

  const handleButtonDrop = useCallback((event: DragEvent<HTMLButtonElement>) => {
    handleDrop(event as unknown as DragEvent<HTMLElement>);
  }, [handleDrop]);

  const handleButtonDragLeave = useCallback((event: DragEvent<HTMLButtonElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setIsOverButton(false);
  }, []);

  return {
    isDragging,
    isOverButton,
    handleDrop,
    handleButtonDragOver,
    handleButtonDrop,
    handleButtonDragLeave,
  };
}
