/**
 * Bildschirmgerechte Maße für Toasts: Telefon, Tablet und Desktop.
 *
 * Reine Rechnung, damit die Regeln im Selbsttest prüfbar sind: Auf dem Telefon
 * erscheinen Hinweise immer unten (der Kopfbereich trägt die Navigation), die
 * Breite folgt der verfügbaren Fläche, und Tastatur sowie ein fokussiertes
 * Eingabefeld heben den Toast an, statt ihn zu verdecken.
 */

import { MAX_VISIBLE_TOASTS } from "./toastGrouping";

export type ToastBreakpoint = "phone" | "tablet" | "desktop";
export type ToastPositionPreference = "top-right" | "top-center" | "bottom-right";
export type ToastPlacement = ToastPositionPreference | "bottom-center";
export type ToastSizePreference = "normal" | "large";

export interface ToastLayoutMetrics {
  /** Rand zur Bildschirmkante in px. */
  gutter: number;
  /** Abstand zwischen zwei Toasts in px. */
  gap: number;
  normalWidth: number;
  largeWidth: number;
  /** Abstand zur Seite, an der der Toast sitzt. */
  sideOffset: number;
  /** Abstand zur Oberkante, damit Kopfzeile und Navigation frei bleiben. */
  topOffset: number;
  visibleToasts: number;
  /** Obergrenze der Toastbreite auf dem Telefon. */
  maxWidth: number;
}

export const TOAST_LAYOUT_METRICS: Record<ToastBreakpoint, ToastLayoutMetrics> = {
  phone: {
    gutter: 12, gap: 8, normalWidth: 0, largeWidth: 0,
    sideOffset: 12, topOffset: 76, visibleToasts: 2, maxWidth: 480,
  },
  tablet: {
    gutter: 16, gap: 10, normalWidth: 360, largeWidth: 440,
    sideOffset: 16, topOffset: 76, visibleToasts: MAX_VISIBLE_TOASTS, maxWidth: 440,
  },
  desktop: {
    gutter: 24, gap: 14, normalWidth: 380, largeWidth: 520,
    sideOffset: 24, topOffset: 24, visibleToasts: MAX_VISIBLE_TOASTS, maxWidth: 520,
  },
};

export const toastBreakpointForWidth = (viewportWidth: number): ToastBreakpoint => {
  if (viewportWidth < 640) return "phone";
  if (viewportWidth < 1024) return "tablet";
  return "desktop";
};

/**
 * Auf dem Telefon immer unten: oben liegt die Navigation, und ein Toast soll
 * weder Kopfzeile noch Menü verdecken. Tablet und Desktop behalten die Wahl.
 */
export const toastPlacementFor = (
  breakpoint: ToastBreakpoint,
  preferredPosition: ToastPositionPreference,
): ToastPlacement => (breakpoint === "phone" ? "bottom-center" : preferredPosition);

export const toastWidthFor = (
  breakpoint: ToastBreakpoint,
  viewportWidth: number,
  size: ToastSizePreference,
): number => {
  const metrics = TOAST_LAYOUT_METRICS[breakpoint];
  const available = Math.max(0, viewportWidth - metrics.gutter * 2);
  if (breakpoint === "phone") return Math.round(Math.min(available, metrics.maxWidth));

  const target = size === "large" ? metrics.largeWidth : metrics.normalWidth;
  return Math.round(Math.max(0, Math.min(target, available)));
};

export interface ToastOffsetInput {
  breakpoint: ToastBreakpoint;
  placement: ToastPlacement;
  viewportHeight: number;
  /** Höhe der eingeblendeten Tastatur bzw. überdeckter Bereich unten in px. */
  keyboardInset?: number;
  /** Oberkante des fokussierten Eingabefelds in Viewport-Koordinaten. */
  activeFieldTop?: number | null;
  /** Sichere Randzone (env(safe-area-inset-bottom)) in px. */
  safeAreaBottom?: number;
}

/**
 * Abstand zur Bildschirmkante. Unten kommen sichere Randzone, Tastatur und ein
 * fokussiertes Eingabefeld hinzu; oben bleibt die Kopfzeile frei.
 */
export const toastOffsetFor = ({
  breakpoint,
  placement,
  viewportHeight,
  keyboardInset = 0,
  activeFieldTop = null,
  safeAreaBottom = 0,
}: ToastOffsetInput): number => {
  const metrics = TOAST_LAYOUT_METRICS[breakpoint];
  if (placement.startsWith("top")) return metrics.topOffset;

  const safe = Math.max(0, safeAreaBottom);
  const keyboard = Math.max(0, keyboardInset);
  // Ein Feld in der unteren Hälfte wird freigehalten – aber höchstens so weit,
  // dass der Hinweis nicht in die obere Bildschirmhälfte wandert.
  const fieldClearance = keyboard === 0 && activeFieldTop !== null && activeFieldTop > viewportHeight * 0.5
    ? Math.min(viewportHeight * 0.45, viewportHeight - activeFieldTop + metrics.gutter)
    : 0;

  return Math.round(metrics.sideOffset + safe + Math.max(keyboard, fieldClearance));
};

export interface ToastLayoutInput {
  viewportWidth: number;
  viewportHeight: number;
  preferredPosition: ToastPositionPreference;
  size: ToastSizePreference;
  keyboardInset?: number;
  activeFieldTop?: number | null;
  safeAreaBottom?: number;
}

export interface ToastLayout {
  breakpoint: ToastBreakpoint;
  position: ToastPlacement;
  width: number;
  offset: number;
  gap: number;
  visibleToasts: number;
}

export const resolveToastLayout = ({
  viewportWidth,
  viewportHeight,
  preferredPosition,
  size,
  keyboardInset = 0,
  activeFieldTop = null,
  safeAreaBottom = 0,
}: ToastLayoutInput): ToastLayout => {
  const breakpoint = toastBreakpointForWidth(viewportWidth);
  const position = toastPlacementFor(breakpoint, preferredPosition);
  const metrics = TOAST_LAYOUT_METRICS[breakpoint];

  return {
    breakpoint,
    position,
    width: toastWidthFor(breakpoint, viewportWidth, size),
    offset: toastOffsetFor({ breakpoint, placement: position, viewportHeight, keyboardInset, activeFieldTop, safeAreaBottom }),
    gap: metrics.gap,
    visibleToasts: metrics.visibleToasts,
  };
};
