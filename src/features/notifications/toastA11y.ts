import { TOAST_SEVERITY_META, type ToastSeverity } from "./toastSeverity";

/**
 * Barrierefreie Ausgabe: Fehler und dringende Meldungen werden sofort
 * angekündigt, alles andere höflich. Vorlesehilfen bekommen die Bedeutung als
 * kurzen Vorsatz, damit der reine Titel nicht ohne Kontext vorgelesen wird; der
 * Fachbereich steht bereits sichtbar in der Kontextzeile.
 */

export type ToastLivePoliteness = "polite" | "assertive";

export const toastLiveRegionFor = (severity: ToastSeverity | null | undefined): ToastLivePoliteness =>
  severity === "error" || severity === "urgent" ? "assertive" : "polite";

/** Vorsatz für die Vorlesehilfe, z. B. „Dringend: “. */
export const toastAnnouncementPrefix = (severity: ToastSeverity | null | undefined): string =>
  severity ? `${TOAST_SEVERITY_META[severity].label}: ` : "";
