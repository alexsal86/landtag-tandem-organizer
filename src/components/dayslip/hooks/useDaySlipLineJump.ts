import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { $getRoot, type LexicalEditor } from "lexical";
import { $isDaySlipLineNode } from "@/components/lexical/DaySlipLineNode";

const HIGHLIGHT_CLASSES = ["ring-2", "ring-primary", "bg-primary/10", "rounded"];
const HIGHLIGHT_MS = 2400;

type LineJumpTarget = { dayKey: string; lineId: string; edit: boolean };

/**
 * Springt nach Trefferwahl zu einer Zeile des sichtbaren Zettels. Der Editor wird beim
 * Tageswechsel neu aufgebaut und setzt seine Klassennamen beim Rendern zurück; deshalb
 * wird die Markierung kurz wiederholt gesetzt, bis sie nach einigen Sekunden verblasst.
 */
export function useDaySlipLineJump({
  editorRef,
  containerRef,
  editorReadyVersion,
  activeDayKey,
  enabled,
}: {
  editorRef: RefObject<LexicalEditor | null>;
  /** Panelbereich, damit das Highlight auch eine sichtbare Listenzeile findet. */
  containerRef?: RefObject<HTMLElement | null>;
  editorReadyVersion: number;
  activeDayKey: string;
  enabled: boolean;
}) {
  const [target, setTarget] = useState<LineJumpTarget | null>(null);
  const highlight = useRef<ReturnType<typeof setInterval> | null>(null);

  const jumpTo = useCallback((dayKey: string, lineId: string, edit = false) => setTarget({ dayKey, lineId, edit }), []);

  useEffect(() => () => { if (highlight.current) clearInterval(highlight.current); }, []);

  useEffect(() => {
    if (!target || !enabled || target.dayKey !== activeDayKey) return;
    let attempts = 0;
    let timer: ReturnType<typeof setTimeout>;

    const attempt = () => {
      const editor = editorRef.current;
      const scope = containerRef?.current ?? editor?.getRootElement();
      // Der Editor bleibt beim Wechsel in die Liste versteckt im DOM. Deshalb
      // zählt nur die sichtbare Zeile, egal ob im Editor oder in der Liste.
      const element = Array.from(scope?.querySelectorAll<HTMLElement>("[data-line-id]") ?? []).find(line =>
        line.dataset.lineId === target.lineId &&
        !line.closest('[hidden], [aria-hidden="true"], details:not([open])'),
      );
      if (!element) {
        if (attempts++ < 25) timer = setTimeout(attempt, 60);
        return;
      }
      if (target.edit && editor?.isEditable()) editor.focus(() => editor.update(() => {
        const node = $getRoot().getChildren().find(child => $isDaySlipLineNode(child) && child.getLineId() === target.lineId);
        node?.selectEnd();
      }));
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
  }, [activeDayKey, containerRef, editorReadyVersion, editorRef, enabled, target]);

  return { jumpTo, pending: target };
}
