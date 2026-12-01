import { useEffect, useMemo, useState } from "react";
import {
  resolveToastLayout,
  type ToastLayout,
  type ToastPositionPreference,
  type ToastSizePreference,
} from "@/features/notifications/toastLayout";

/**
 * Misst die verfügbare Bildschirmfläche und übersetzt sie in die Maße des
 * Toast-Systems. Reagiert auf Größenänderung, Drehung, Tastatur, sichere
 * Randzonen und ein fokussiertes Eingabefeld.
 */

const EDITABLE_SELECTOR = "input, textarea, select, [contenteditable='true']";

interface ViewportSnapshot {
  width: number;
  height: number;
  keyboardInset: number;
  activeFieldTop: number | null;
  safeAreaBottom: number;
}

const readSafeAreaBottom = (): number => {
  if (typeof window === "undefined") return 0;
  const value = window.getComputedStyle(document.documentElement).getPropertyValue("--toast-safe-bottom");
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
};

const readActiveFieldTop = (): number | null => {
  if (typeof document === "undefined") return null;
  const active = document.activeElement;
  if (!(active instanceof HTMLElement) || !active.matches(EDITABLE_SELECTOR)) return null;
  const rect = active.getBoundingClientRect();
  return rect.height > 0 ? rect.top : null;
};

const readSnapshot = (): ViewportSnapshot => {
  if (typeof window === "undefined") {
    return { width: 1280, height: 900, keyboardInset: 0, activeFieldTop: null, safeAreaBottom: 0 };
  }

  const visualViewport = window.visualViewport;
  const height = window.innerHeight;
  const keyboardInset = visualViewport
    ? Math.max(0, Math.round(height - visualViewport.height - visualViewport.offsetTop))
    : 0;

  return {
    width: window.innerWidth,
    height,
    keyboardInset,
    activeFieldTop: readActiveFieldTop(),
    safeAreaBottom: readSafeAreaBottom(),
  };
};

const sameSnapshot = (a: ViewportSnapshot, b: ViewportSnapshot): boolean =>
  a.width === b.width
  && a.height === b.height
  && a.keyboardInset === b.keyboardInset
  && a.activeFieldTop === b.activeFieldTop
  && a.safeAreaBottom === b.safeAreaBottom;

export interface ToastLayoutPreferences {
  position: ToastPositionPreference;
  size: ToastSizePreference;
}

export const useToastLayout = ({ position, size }: ToastLayoutPreferences): ToastLayout => {
  const [snapshot, setSnapshot] = useState<ViewportSnapshot>(readSnapshot);

  useEffect(() => {
    let frame = 0;

    const update = (): void => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        setSnapshot((previous: ViewportSnapshot) => {
          const next = readSnapshot();
          return sameSnapshot(previous, next) ? previous : next;
        });
      });
    };

    window.addEventListener("resize", update);
    window.addEventListener("orientationchange", update);
    document.addEventListener("focusin", update);
    document.addEventListener("focusout", update);

    const visualViewport = window.visualViewport;
    visualViewport?.addEventListener("resize", update);
    visualViewport?.addEventListener("scroll", update);

    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", update);
      window.removeEventListener("orientationchange", update);
      document.removeEventListener("focusin", update);
      document.removeEventListener("focusout", update);
      visualViewport?.removeEventListener("resize", update);
      visualViewport?.removeEventListener("scroll", update);
    };
  }, []);

  return useMemo(
    () => resolveToastLayout({
      viewportWidth: snapshot.width,
      viewportHeight: snapshot.height,
      preferredPosition: position,
      size,
      keyboardInset: snapshot.keyboardInset,
      activeFieldTop: snapshot.activeFieldTop,
      safeAreaBottom: snapshot.safeAreaBottom,
    }),
    [snapshot, position, size],
  );
};
