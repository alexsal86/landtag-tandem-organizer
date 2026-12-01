import { useEffect, useId } from "react";

import { holdSuccessToasts, releaseSuccessToasts } from "./toastQuietContext";

/**
 * Hält normale Erfolgs-Toasts zurück, solange der aufrufende Editor oder
 * Dialog ungespeicherte Änderungen hat. Mehrere offene Editoren werden
 * gleichzeitig berücksichtigt; jeder Aufrufer räumt seinen eigenen Anteil
 * beim Schließen oder Speichern wieder ab.
 */
export function useUnsavedChangesToastHold(hasUnsavedChanges: boolean): void {
  const ownerId = useId();

  useEffect(() => {
    if (!hasUnsavedChanges) return;

    holdSuccessToasts(ownerId);
    return () => releaseSuccessToasts(ownerId);
  }, [hasUnsavedChanges, ownerId]);
}
