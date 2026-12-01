import { AlertTriangle, BellRing, CheckCircle2, Info, XCircle, type LucideIcon } from "lucide-react";

/**
 * Bedeutungsebene einer Meldung. Sie bestimmt Akzentfarbe und Symbol und ist
 * vom Fachbereich (Aufgabe, Termin, Entscheidung …) unabhängig.
 */
export const TOAST_SEVERITIES = ["success", "info", "warning", "error", "urgent"] as const;

export type ToastSeverity = typeof TOAST_SEVERITIES[number];

export interface ToastSeverityMeta {
  /** Bezeichnung der Bedeutungsebene (für Vorlesehilfen und Prüfungen). */
  label: string;
  icon: LucideIcon;
  order: number;
}

export const TOAST_SEVERITY_META: Record<ToastSeverity, ToastSeverityMeta> = {
  success: { label: "Erfolg", icon: CheckCircle2, order: 1 },
  info: { label: "Information", icon: Info, order: 2 },
  warning: { label: "Warnung", icon: AlertTriangle, order: 3 },
  error: { label: "Fehler", icon: XCircle, order: 4 },
  urgent: { label: "Dringend", icon: BellRing, order: 5 },
};

/** Toast-Arten des einheitlichen `notify`-Helfers. */
export type ToastKind = "success" | "error" | "warning" | "info" | "message" | "loading";

export const isToastSeverity = (value: unknown): value is ToastSeverity =>
  typeof value === "string" && (TOAST_SEVERITIES as readonly string[]).includes(value);

/**
 * Grundzuordnung der Toast-Art. Eine reine Mitteilung ist eine Information,
 * ein laufender Vorgang trägt keinen Bedeutungston.
 */
export const severityForKind = (kind: ToastKind): ToastSeverity | null => {
  switch (kind) {
    case "success":
      return "success";
    case "error":
      return "error";
    case "warning":
      return "warning";
    case "info":
    case "message":
      return "info";
    case "loading":
      return null;
  }
};

/**
 * Eingehende Glocke-Meldungen sind zunächst Information; nur die ausdrücklich
 * als dringend eingestufte Meldung erhält den dringenden Akzent.
 */
export const severityForNotificationPriority = (priority?: string | null): ToastSeverity =>
  priority === "urgent" ? "urgent" : "info";

/** Radix-Toasts ohne eigene Stufe: die Fehlervariante ist ein Fehler, sonst neutral. */
export const severityForVariant = (variant?: "default" | "destructive" | null): ToastSeverity | null =>
  variant === "destructive" ? "error" : null;

/** Gemeinsame CSS-Klasse für Akzent und Symbol der Bedeutungsebene. */
export const toastSeverityClassName = (severity: ToastSeverity): string =>
  `toast-severity-${severity}`;
