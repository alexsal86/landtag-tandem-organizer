/**
 * Bewegung des Toast-Systems: kurz, leise und flüssig.
 *
 * Die Werte sind bewusst klein: Hinweise legen nur wenige Pixel zurück, statt
 * über die ganze Kartenhöhe zu gleiten. Ein- und Ausblenden sind reine
 * Fade-/Verschiebe-Übergänge ohne Feder, Zoom oder Sprung; beim Gruppieren
 * wachsen die gestapelten Karten nur minimal. Der Toaster liest die Werte als
 * CSS-Variablen, der Selbsttest prüft die Grenzen.
 */

export const TOAST_MOTION = {
  /** Einblenden: kurz genug, um nicht aufzuhalten. */
  enterMs: 180,
  /** Ausblenden: etwas schneller als das Einblenden. */
  exitMs: 130,
  /** Höhen- und Stapelwechsel beim Gruppieren. */
  reflowMs: 200,
  /** Inhalte (Titel, Aktionen) blenden eigenständig weich nach. */
  fadeMs: 160,
  /** Zurückgelegter Weg beim Ein- und Ausblenden. */
  enterDistancePx: 6,
  exitDistancePx: 4,
  /** Zusätzliche Verkleinerung je gestapelter Karte. */
  stackScaleStep: 0.02,
  enterEase: "cubic-bezier(0.22, 1, 0.36, 1)",
  exitEase: "cubic-bezier(0.4, 0, 1, 1)",
} as const;

export const toastMotionCssVariables = (): Record<string, string> => ({
  "--toast-motion-enter-duration": `${TOAST_MOTION.enterMs}ms`,
  "--toast-motion-exit-duration": `${TOAST_MOTION.exitMs}ms`,
  "--toast-motion-reflow-duration": `${TOAST_MOTION.reflowMs}ms`,
  "--toast-motion-fade-duration": `${TOAST_MOTION.fadeMs}ms`,
  "--toast-motion-enter-distance": `${TOAST_MOTION.enterDistancePx}px`,
  "--toast-motion-exit-distance": `${TOAST_MOTION.exitDistancePx}px`,
  "--toast-motion-stack-step": `${TOAST_MOTION.stackScaleStep}`,
  "--toast-motion-enter-ease": TOAST_MOTION.enterEase,
  "--toast-motion-exit-ease": TOAST_MOTION.exitEase,
});
