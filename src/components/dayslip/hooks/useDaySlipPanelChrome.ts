import { useCallback, useEffect, useState } from "react";
import { useDaySlipLayout } from "../DaySlipLayout";

export type DaySlipPanelView = "default" | "settings" | "archive" | "search";

/**
 * Rahmen des Tageszettels: Sichtbarkeit, Andocken, Tastenkürzel und der Wechsel
 * zwischen Tagesansicht, Einstellungen und Archiv. Die Inhalte selbst kennen
 * diesen Zustand nicht.
 */
export function useDaySlipPanelChrome() {
  const layout = useDaySlipLayout();
  const docked = !!(layout?.docked && layout.host);
  const setDockVisible = layout?.setVisible;
  const [open, setOpen] = useState(() => {
    try {
      const saved = localStorage.getItem("day-slip-panel-open");
      return saved !== null ? JSON.parse(saved) : false;
    } catch {
      return false;
    }
  });
  const [view, setView] = useState<DaySlipPanelView>("default");
  const [contentTransitioning, setContentTransitioning] = useState(false);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem("day-slip-panel-open", JSON.stringify(open));
    } catch {
      /* Panel visibility is optional. */
    }
  }, [open]);

  useEffect(() => {
    setDockVisible?.(open);
    return () => setDockVisible?.(false);
  }, [open, setDockVisible]);

  // On small screens the panel covers the page, so the page behind it must not scroll.
  useEffect(() => {
    if (!open) return;
    const media = window.matchMedia("(max-width: 1023px)");
    const previousOverflow = document.body.style.overflow;
    const updateScrollLock = () => {
      document.body.style.overflow = media.matches ? "hidden" : previousOverflow;
    };
    updateScrollLock();
    media.addEventListener("change", updateScrollLock);
    return () => {
      media.removeEventListener("change", updateScrollLock);
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.altKey && event.key.toLowerCase() === "j") {
        event.preventDefault();
        setOpen(previous => !previous);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const switchView = useCallback((next: DaySlipPanelView) => {
    setContentTransitioning(true);
    requestAnimationFrame(() => {
      setView(next);
      setTimeout(() => setContentTransitioning(false), 360);
    });
  }, []);

  /** Fades the panel out; the caller flushes and resets its own state. */
  const closePanel = useCallback((flush: () => unknown, onClosed?: () => void) => {
    void flush();
    setClosing(true);
    setTimeout(() => {
      onClosed?.();
      setOpen(false);
      setClosing(false);
    }, 220);
  }, []);

  return {
    layout,
    docked,
    open,
    setOpen,
    view,
    showSettings: view === "settings",
    showArchive: view === "archive",
    showSearch: view === "search",
    switchView,
    contentTransitioning,
    closing,
    closePanel,
  };
}
