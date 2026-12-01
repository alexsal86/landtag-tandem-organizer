import type { ReactNode } from "react";

import { notify } from "@/lib/notify";
import type { NotificationCategory } from "@/features/notifications/notificationCategories";
import { severityForVariant, type ToastSeverity } from "@/features/notifications/toastSeverity";

/**
 * Einheitliche Meldungen über das Sonner-System.
 *
 * Diese Datei ist die schmale Übergangsschnittstelle für den früheren
 * Radix-Toast (`toast({ title, description, variant })`): Sie übersetzt die
 * alten Aufrufe in `notify` und nutzt damit dieselbe Gestaltung, dieselben
 * Dauern, dieselben Kategorie- und Prioritätsregeln sowie dieselben
 * Barrierefreiheits-Einstellungen wie alle anderen Module. Ein zweiter
 * Toast-Renderer existiert nicht mehr.
 */

export type ToastVariant = "default" | "destructive";

export interface ToastOptions {
  title?: ReactNode;
  description?: ReactNode;
  variant?: ToastVariant;
  duration?: number;
  category?: NotificationCategory;
  /** Bedeutungsebene; ohne Angabe entscheidet die Variante (neutral = Information). */
  severity?: ToastSeverity;
  /** Fortbestehendes Problem: bleibt bis zum Schließen sichtbar. */
  persistent?: boolean;
  /** Inhalt ist vertraulich; im geschützten Kontext nur neutraler Hinweis. */
  sensitive?: boolean;
}

export interface ToastResult {
  id: string | number;
  dismiss: () => void;
  update: (next: Partial<ToastOptions>) => void;
}

const plainText = (value: ReactNode): string | undefined =>
  typeof value === "string" ? value : undefined;

type NotifyKind = "success" | "error" | "warning" | "info" | "urgent";

const notifyFor: Record<NotifyKind, (message: string, options: Parameters<typeof notify.success>[1]) => string | number> = {
  success: notify.success,
  error: notify.error,
  warning: notify.warning,
  info: notify.info,
  urgent: notify.urgent,
};

const kindFor = (severity: ToastSeverity | undefined, variant: ToastVariant | undefined): NotifyKind => {
  if (severity) return severity;
  return severityForVariant(variant) ?? "info";
};

const render = (options: ToastOptions, id?: string | number): string | number => {
  const kind = kindFor(options.severity, options.variant);
  const title = plainText(options.title) ?? "";
  const description = plainText(options.description);

  return notifyFor[kind](title, {
    ...(id === undefined ? {} : { id }),
    description,
    category: options.category,
    duration: options.duration,
    persistent: options.persistent,
    sensitive: options.sensitive,
  });
};

/**
 * Zeigt eine Meldung im einheitlichen Toast-System. Rückgabe wie bisher:
 * `id`, `dismiss` und `update` (aktualisiert denselben Hinweis).
 */
export const toast = (options: ToastOptions): ToastResult => {
  const id = render(options);
  let current = options;

  return {
    id,
    dismiss: () => notify.dismiss(id),
    update: (next: Partial<ToastOptions>) => {
      current = { ...current, ...next };
      render(current, id);
    },
  };
};

export const useToast = () => ({
  /** Der sichtbare Zustand liegt im Sonner-Toaster; hier bleibt er leer. */
  toasts: [] as const,
  toast,
  dismiss: (id?: string | number) => notify.dismiss(id),
});

export { toast as default };
