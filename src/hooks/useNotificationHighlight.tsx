import { useState, useEffect, useCallback, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';

export interface NotificationHighlightResult {
  highlightId: string | null;
  isHighlighted: (id: string | number | null | undefined) => boolean;
  highlightRef: (id: string | number | null | undefined) => (element: HTMLElement | null) => void;
  /** Entfernt Hervorhebung und `?highlight=` sofort (z. B. wenn das Ziel nicht sichtbar ist). */
  clearHighlight: () => void;
}

export type NotificationHighlightOptions = {
  /**
   * Timeout erst starten, wenn das Ziel tatsächlich gerendert wurde (Ref gesetzt).
   * Für Deep-Links, deren Ziel erst nachgeladen werden muss (Audit QN-10).
   */
  waitForRender?: boolean;
};

/**
 * Hook that reads ?highlight=xxx from the URL,
 * provides an isHighlighted(id) function,
 * scrolls to the highlighted element,
 * and clears the highlight after a timeout.
 *
 * Mit `waitForRender` beginnt der Timeout erst mit dem ersten gerenderten Ziel;
 * ohne diese Option bleibt das bisherige Verhalten (Start beim Öffnen) erhalten.
 */
export const useNotificationHighlight = (
  clearDelayMs = 5000,
  { waitForRender = false }: NotificationHighlightOptions = {},
): NotificationHighlightResult => {
  const [searchParams, setSearchParams] = useSearchParams();
  const highlightId = searchParams.get('highlight');
  const [activeHighlightId, setActiveHighlightId] = useState<string | null>(null);
  // Zählt gerenderte Ziele; ein Ref allein löst keinen erneuten Effekt aus.
  const [renderToken, setRenderToken] = useState(0);
  const renderedRef = useRef<boolean>(false);
  const scrolledRef = useRef<boolean>(false);

  const clearHighlight = useCallback((): void => {
    setActiveHighlightId(null);
    setSearchParams(
      (prev: URLSearchParams): URLSearchParams => {
        const next = new URLSearchParams(prev);
        next.delete('highlight');
        return next;
      },
      { replace: true },
    );
  }, [setSearchParams]);

  useEffect(() => {
    if (!highlightId) {
      setActiveHighlightId(null);
      renderedRef.current = false;
      return;
    }

    setActiveHighlightId(highlightId);
    renderedRef.current = false;
    scrolledRef.current = false;
  }, [highlightId]);

  useEffect(() => {
    if (!highlightId) {
      return;
    }
    // Ein noch nicht gerendertes Ziel bekommt keinen laufenden Timeout.
    if (waitForRender && !renderedRef.current) {
      return;
    }

    const timer = window.setTimeout(clearHighlight, clearDelayMs);

    return () => {
      window.clearTimeout(timer);
    };
  }, [clearDelayMs, clearHighlight, highlightId, renderToken, waitForRender]);

  const markRendered = useCallback((): void => {
    if (renderedRef.current) {
      return;
    }

    renderedRef.current = true;
    setRenderToken((token: number): number => token + 1);
  }, []);

  const scrollToHighlight = useCallback((element: HTMLElement | null): void => {
    if (!element || !activeHighlightId || scrolledRef.current) {
      return;
    }

    scrolledRef.current = true;
    requestAnimationFrame((): void => {
      element.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  }, [activeHighlightId]);

  const isHighlighted = useCallback((id: string | number | null | undefined): boolean => {
    if (activeHighlightId == null || id == null) {
      return false;
    }

    return activeHighlightId === String(id);
  }, [activeHighlightId]);

  const highlightRef = useCallback(
    (id: string | number | null | undefined) => {
      return (element: HTMLElement | null): void => {
        if (!isHighlighted(id) || !element) {
          return;
        }

        markRendered();
        scrollToHighlight(element);
      };
    },
    [isHighlighted, markRendered, scrollToHighlight],
  );

  return {
    highlightId: activeHighlightId,
    isHighlighted,
    highlightRef,
    clearHighlight,
  };
};
