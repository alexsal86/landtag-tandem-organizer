import { Fragment, createElement } from "react";
import { toast as sonnerToast, type ExternalToast } from "sonner";

import { ToastCategoryHeading } from "@/features/notifications/ToastCategoryHeading";
import {
  NOTIFICATION_CATEGORY_META,
  toastCategoryClassName,
  type NotificationCategory,
} from "@/features/notifications/notificationCategories";
import { PERSISTENT_TOAST_DURATION, resolveToastDuration } from "@/features/notifications/toastDuration";
import { toastAnnouncementPrefix } from "@/features/notifications/toastA11y";
import {
  REDACTED_TOAST_DESCRIPTION,
  REDACTED_TOAST_MESSAGE,
  rememberSensitiveToastId,
  shouldRedactToast,
} from "@/features/notifications/toastPrivacy";
import type { ToastPriority } from "@/features/notifications/toastPreferences";
import {
  TOAST_SEVERITY_META,
  severityForKind,
  toastSeverityClassName,
  type ToastKind,
  type ToastSeverity,
} from "@/features/notifications/toastSeverity";

/**
 * Phase E — unified toast helpers.
 * Use these instead of calling sonner directly so success/error/warn/info
 * styling stays consistent across the app.
 *
 * Jede Meldung trägt zwei Achsen: ihre Bedeutung (Erfolg, Information, Warnung,
 * Fehler, dringend) mit Akzent und Symbol sowie optional ihren Fachbereich
 * (Aufgabe, Entscheidung, Termin, Nachricht …) als Kontextzeile.
 *
 * Die Anzeigedauer folgt der Bedeutung und dem Textumfang und respektiert die
 * persönliche Einstellung; fortbestehende Probleme bleiben als kritischer
 * Hinweis stehen, bis sie geschlossen werden.
 *
 * Usage:
 *   notify.success("Gespeichert");
 *   notify.error("Fehler beim Speichern", { description: err.message });
 *   notify.info("Synchronisiert", { category: "documents" });
 *   notify.urgent("Frist läuft heute ab", { category: "tasks", action: openToastAction("/tasks") });
 *   notify.critical("Synchronisierung fehlgeschlagen", { action: retryToastAction(retry) });
 */

export type ToastCategory = NotificationCategory;
export type ToastOptions = ExternalToast & {
  category?: ToastCategory;
  /** Fortbestehendes Problem: bleibt bis zum Schließen sichtbar. */
  persistent?: boolean;
  /** Priorität der Meldung: steuert die Dauerregel „ab Priorität stehen lassen“. */
  priority?: ToastPriority;
  /**
   * Vertraulicher Inhalt (z. B. eingehende Glocken-Meldung): Bei fehlendem
   * Fensterfokus, im Vollbild oder im Schutzmodus „immer“ wird der Inhalt
   * durch einen neutralen Hinweis ersetzt.
   */
  sensitive?: boolean;
};

const toastFns: Record<ToastKind, (message: React.ReactNode, data?: ExternalToast) => string | number> = {
  success: sonnerToast.success,
  error: sonnerToast.error,
  warning: sonnerToast.warning,
  info: sonnerToast.info,
  message: sonnerToast.message,
  loading: sonnerToast.loading,
};

const show = (
  kind: ToastKind,
  message: string,
  options?: ToastOptions,
  forcedSeverity?: ToastSeverity,
): string | number => {
  const { category, persistent, priority, sensitive, ...rest } = options ?? {};
  const severity = forcedSeverity ?? severityForKind(kind);
  const redacted = shouldRedactToast({ sensitive: sensitive === true });
  const messageText = redacted ? REDACTED_TOAST_MESSAGE : message;
  const descriptionText = redacted ? REDACTED_TOAST_DESCRIPTION : rest.description;
  const action = redacted ? undefined : rest.action;

  const duration =
    kind === "loading"
      ? PERSISTENT_TOAST_DURATION
      : rest.duration ??
        resolveToastDuration({
          severity,
          message: messageText,
          description: descriptionText,
          hasAction: Boolean(action),
          persistent: persistent === true,
          priority,
        });

  const classes = [
    rest.className,
    category ? toastCategoryClassName(category) : "",
    // Die typisierten Toasts erhalten ihre Klasse zentral im Toaster; nur eine
    // erzwungene Ebene (dringend) bringt sie selbst mit.
    forcedSeverity ? toastSeverityClassName(forcedSeverity) : "",
  ]
    .filter(Boolean)
    .join(" ");

  // Ein laufender Toast behält seinen Spinner; sonst zeigt der Chip das Symbol
  // der Bedeutungsebene (Erfolg, Information, Warnung, Fehler, dringend).
  const icon =
    rest.icon ??
    (severity && kind !== "loading"
      ? createElement(TOAST_SEVERITY_META[severity].icon, { "aria-hidden": true })
      : undefined);

  // Bedeutung und Fachbereich gehen als versteckter Vorsatz an die Vorlesehilfe;
  // sichtbar bleibt die ruhige Karte unverändert, bei vertraulichem Inhalt
  // ersetzt der neutrale Text den eigentlichen Auszug.
  const displayedBody = category
    ? createElement(ToastCategoryHeading, { category, children: messageText })
    : messageText;

  const content = severity
    ? createElement(
        Fragment,
        null,
        createElement("span", { className: "sr-only" }, toastAnnouncementPrefix(severity)),
        displayedBody,
      )
    : displayedBody;

  const id = !classes && !icon
    ? toastFns[kind](content, { ...rest, description: descriptionText, action, duration })
    : toastFns[kind](content, {
        ...rest,
        description: descriptionText,
        action,
        duration,
        className: classes || undefined,
        icon,
      });

  // Vertrauliche Hinweise werden gemerkt: Wechselt der Kontext in eine
  // Präsentation oder Freigabe, entfernt der Toaster sie sofort.
  if (sensitive === true) rememberSensitiveToastId(id);

  return id;
};

export const notify = {
  success: (message: string, opts?: ToastOptions) => show("success", message, opts),
  error: (message: string, opts?: ToastOptions) => show("error", message, opts),
  warning: (message: string, opts?: ToastOptions) => show("warning", message, opts),
  info: (message: string, opts?: ToastOptions) => show("info", message, opts),
  /** Dringende Meldung: eigener Akzent, eigenes Symbol, sonst wie eine Information. */
  urgent: (message: string, opts?: ToastOptions) => show("message", message, opts, "urgent"),
  /**
   * Fortbestehendes Problem: bleibt stehen, bis es geschlossen wird. Eine feste
   * `id` ersetzt einen älteren Hinweis zum selben Problem statt ihn zu häufen.
   */
  critical: (message: string, opts?: ToastOptions) => show("error", message, { ...opts, persistent: true }),
  message: (message: string, opts?: ToastOptions) => show("message", message, opts, "info"),
  loading: (message: string, opts?: ToastOptions) => show("loading", message, opts),
  promise: sonnerToast.promise,
  dismiss: sonnerToast.dismiss,
};

export { sonnerToast as toast };
