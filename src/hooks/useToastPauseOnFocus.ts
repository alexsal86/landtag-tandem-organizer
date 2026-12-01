import { useEffect } from "react";

/**
 * Hält die Anzeigedauer an, solange ein Toast per Tastatur bedient wird.
 *
 * Sonner pausiert von sich aus beim Überfahren mit der Maus, beim Berühren und
 * bei verborgenem Dokument – nicht aber, wenn der Fokus per Tastatur in einem
 * Toast landet. Die Toaster-Fläche pausiert ihre Uhr, sobald sie einen
 * Zeigerkontakt meldet. Ein Fokuswechsel dorthin löst daher denselben Zustand
 * aus; beim Verlassen wird er wieder beendet. Der Fokus bleibt dabei auf dem
 * echten Bedienelement, es wird nichts verschoben.
 */

const TOASTER_SELECTOR = "[data-sonner-toaster]";
const TOAST_SELECTOR = "[data-sonner-toast]";

const emitPointer = (target: Element, type: "pointerdown" | "pointerup"): void => {
  const event = typeof PointerEvent === "function"
    ? new PointerEvent(type, { bubbles: true })
    : new Event(type, { bubbles: true });
  target.dispatchEvent(event);
};

const toastOf = (target: EventTarget | null): Element | null =>
  target instanceof Element ? target.closest(TOAST_SELECTOR) : null;

export const useToastPauseOnFocus = (): void => {
  useEffect(() => {
    const handleFocusIn = (event: FocusEvent): void => {
      if (!toastOf(event.target)) return;
      const toaster = event.target instanceof Element
        ? event.target.closest(TOASTER_SELECTOR)
        : null;
      if (toaster) emitPointer(toaster, "pointerdown");
    };

    const handleFocusOut = (event: FocusEvent): void => {
      // Fokus bleibt innerhalb eines Toasts: weiter pausiert.
      if (toastOf(event.relatedTarget)) return;
      document.querySelectorAll(TOASTER_SELECTOR).forEach((toaster: Element) => {
        emitPointer(toaster, "pointerup");
      });
    };

    document.addEventListener("focusin", handleFocusIn);
    document.addEventListener("focusout", handleFocusOut);
    return () => {
      document.removeEventListener("focusin", handleFocusIn);
      document.removeEventListener("focusout", handleFocusOut);
    };
  }, []);
};
