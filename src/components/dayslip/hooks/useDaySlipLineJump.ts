import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import type { LexicalEditor } from "lexical";

const HIGHLIGHT_CLASSES = ["ring-2", "ring-primary", "bg-primary/10", "rounded"];
const HIGHLIGHT_MS = 2400;

type LineJumpTarget = { dayKey: string; lineId: string };

/**
 * Springt nach Trefferwahl zu einer Zeile des sichtbaren Zettels. Der Editor wird beim
 * Tageswechsel neu aufgebaut und setzt seine Klassennamen beim Rendern zurück; deshalb
 * wird die Markierung kurz wiederholt gesetzt, bis sie nach einigen Sekunden verblasst.
 */
export function useDaySlipLineJump({
  editorRef,
  editorReadyVersion,
  activeDayKey,
  enabled,
}: {
  editorRef: RefObject<LexicalEditor | null>;
  editorReadyVersion: number;
  activeDayKey: string;
  enabled: boolean;
}) {
  const [target, setTarget] = useState<LineJumpTarget | null>(null);
  const highlight = useRef<ReturnType<typeof setInterval> | null>(null);

  const jumpTo = useCallback((dayKey: string, lineId: string) => setTarget({ dayKey, lineId }), []);

  useEffect(() => () => { if (highlight.current) clearInterval(highlight.current); }, []);

  useEffect(() => {
    if (!target || !enabled || target.dayKey !== activeDayKey) return;
    let attempts = 0;
    let timer: ReturnType<typeof setTimeout>;

    const attempt = () => {
      const root = editorRef.current?.getRootElement();
      const element = root?.querySelector<HTMLElement>(`[data-line-id="${target.lineId}"]`) ?? null;
      if (!element) {
        if (attempts++ < 25) timer = setTimeout(attempt, 60);
        return;
      }
      const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      element.scrollIntoView?.({ block: "center", behavior: reducedMotion ? "auto" : "smooth" });

      if (highlight.current) clearInterval(highlight.current);
      element.classList.add(...HIGHLIGHT_CLASSES);
      const started = Date.now();
      highlight.current = setInterval(() => {
        if (!element.isConnected) {
          if (highlight.current) clearInterval(highlight.current);
          highlight.current = null;
          return;
        }
        element.classList.add(...HIGHLIGHT_CLASSES);
        if (Date.now() - started >= HIGHLIGHT_MS) {
          element.classList.remove(...HIGHLIGHT_CLASSES);
          if (highlight.current) clearInterval(highlight.current);
          highlight.current = null;
        }
      }, 120);

      setTarget(null);
    };

    timer = setTimeout(attempt, 0);
    return () => clearTimeout(timer);
  }, [activeDayKey, editorReadyVersion, editorRef, enabled, target]);

  return { jumpTo, pending: target };
}
