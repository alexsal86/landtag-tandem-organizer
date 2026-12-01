import { Fragment, createElement } from "react";
import { toast as sonnerToast, type ExternalToast } from "sonner";

import { ToastCategoryHeading } from "@/features/notifications/ToastCategoryHeading";
import { ToastProgress, normalizeToastProgress } from "@/features/notifications/ToastProgress";
import {
  NOTIFICATION_CATEGORY_META,
  toastCategoryClassName,
  type NotificationCategory,
} from "@/features/notifications/notificationCategories";
import { PERSISTENT_TOAST_DURATION, resolveToastDuration } from "@/features/notifications/toastDuration";
import { toastAnnouncementPrefix } from "@/features/notifications/toastA11y";
import { retryToastAction, undoToastAction } from "@/features/notifications/toastActions";
import {
  describeToastError,
  isTechnicalErrorText,
  sanitizeToastErrorDescription,
} from "@/features/notifications/toastError";
import { debugConsole } from "@/utils/debugConsole";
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
 * Ruhige Oberfläche: Reine Navigation, Filter- und Ansichtswechsel, Autosave
 * und erfolgreiche Hintergrundläufe erzeugen keinen Erfolgs-Toast. Das Ergebnis
 * zeigen die aktualisierte Ansicht oder ein dezenter Status im Arbeitsbereich
 * (`role="status"`); Fehler bleiben als Toast sichtbar.
 *
 * Usage:
 *   notify.success("Gespeichert");
 *   notify.error("Fehler beim Speichern", { description: err.message });
 *   notify.info("Synchronisiert", { category: "documents" });
 *   notify.urgent("Frist läuft heute ab", { category: "tasks", action: openToastAction("/tasks") });
 *   notify.critical("Synchronisierung fehlgeschlagen", { action: retryToastAction(retry) });
 *   notify.undoable("Gelöscht", { onUndo: restore });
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
  /**
   * Fortschritt einer laufenden Aktion in Prozent (0–100). Nur bei
   * `notify.progress` sichtbar; ohne gültigen Wert bleibt es beim Spinner.
   */
  progress?: number;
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
  const { category, persistent, priority, sensitive, progress: rawProgress, ...rest } = options ?? {};
  const severity = forcedSeverity ?? severityForKind(kind);
  const redacted = shouldRedactToast({ sensitive: sensitive === true });
  // Technische Details gehören ins Log, nicht in die Oberfläche. Die zentrale
  // Bereinigung greift auch für ältere Aufrufer, die noch error.message
  // übergeben; der Nutzer sieht stattdessen Wirkung und nächsten Schritt.
  const messageText = redacted
    ? REDACTED_TOAST_MESSAGE
    : kind === "error" && (isTechnicalErrorText(message) || /^fehler\.?$/i.test(message.trim()))
      ? "Aktion fehlgeschlagen"
      : message;
  const rawDescription = redacted ? REDACTED_TOAST_DESCRIPTION : rest.description;
  const descriptionText = !redacted && kind === "error" && typeof rawDescription === "string"
    ? sanitizeToastErrorDescription(rawDescription)
    : rawDescription;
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

  // Ein laufender Vorgang zeigt seinen Fortschritt in derselben Karte. Der
  // Balken erscheint nur mit einem gültigen Prozentwert; der Statustext steht
  // in Titel und Beschreibung und wird über dieselbe Toast-ID aktualisiert.
  const progress = kind === "loading" ? normalizeToastProgress(rawProgress) : undefined;
  const body = progress === undefined
    ? displayedBody
    : createElement(
        Fragment,
        null,
        displayedBody,
        createElement(ToastProgress, { value: progress }),
      );

  const content = severity
    ? createElement(
        Fragment,
        null,
        createElement("span", { className: "sr-only" }, toastAnnouncementPrefix(severity)),
        body,
      )
    : body;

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

export interface ToastProgressUpdate {
  /** Neuer Titel; ohne Angabe bleibt der bisherige stehen. */
  message?: string;
  /** Neuer Statustext; ohne Angabe bleibt der bisherige stehen. */
  description?: string;
  /** Fortschritt in Prozent (0–100). */
  progress?: number;
}

/**
 * Steuerung einer laufenden Fortschrittsmeldung. Alle Methoden verwenden
 * dieselbe Toast-ID: Aus der laufenden Meldung wird an Ort und Stelle die
 * Erfolgs- oder Fehlermeldung, statt einen zweiten Toast zu stapeln.
 */
export interface ToastProgressHandle {
  readonly id: string | number;
  update: (update: ToastProgressUpdate) => void;
  success: (message?: string, opts?: ToastOptions) => string | number;
  error: (message?: string, opts?: ToastOptions) => string | number;
  dismiss: () => void;
}

let progressToastSequence = 0;

/**
 * Startet eine Fortschrittsmeldung für eine länger laufende Benutzeraktion.
 *
 * ```ts
 * const task = notify.progress("Brief wird erstellt", { category: "documents", progress: 10 });
 * task.update({ description: "PDF wird erzeugt", progress: 45 });
 * task.success("PDF erstellt");
 * ```
 *
 * Für denselben Vorgang den zurückgegebenen Controller weiterverwenden; eine
 * eigene `id` ersetzt eine bereits laufende Meldung statt sie zu verdoppeln.
 */
export const startToastProgress = (message: string, opts: ToastOptions = {}): ToastProgressHandle => {
  const id = opts.id ?? `toast-progress-${Date.now()}-${progressToastSequence++}`;
  const base: ToastOptions = { ...opts, id };
  let currentMessage = message;
  let currentDescription = opts.description;

  show("loading", currentMessage, { ...base, description: currentDescription, progress: opts.progress });

  // Beim Abschluss zählt die normale Dauer der Erfolgs- oder Fehlermeldung,
  // nicht die dauerhafte Laufzeit der Fortschrittsanzeige. Der letzte
  // Statustext verfällt, damit keine veraltete Zwischenmeldung stehen bleibt;
  // eine im Abschlussaufruf gesetzte Beschreibung und Dauer bleiben erhalten.
  const completionOptions = (extra?: ToastOptions): ToastOptions => {
    const { id: _id, progress: _progress, duration: _duration, description: _description, ...baseRest } = base;
    return { ...baseRest, ...extra, id };
  };

  return {
    id,
    update: (next) => {
      if (next.message !== undefined) currentMessage = next.message;
      if (next.description !== undefined) currentDescription = next.description;
      show("loading", currentMessage, {
        ...base,
        description: currentDescription,
        progress: next.progress ?? opts.progress,
      });
    },
    success: (nextMessage, extra) =>
      show("success", nextMessage ?? currentMessage, completionOptions(extra)),
    error: (nextMessage, extra) =>
      show("error", nextMessage ?? currentMessage, completionOptions(extra)),
    dismiss: () => sonnerToast.dismiss(id),
  };
};

export interface UndoableToastOptions extends ToastOptions {
  /** Stellt den Zustand vor der Aktion wieder her. */
  onUndo: () => void | Promise<void>;
  /** Beschriftung der Aktion; Standard ist „Rückgängig“. */
  undoLabel?: string;
  /** Titel während des Zurücknehmens. */
  undoMessage?: string;
  /** Statustext während des Zurücknehmens. */
  undoDescription?: string;
  /** Titel nach erfolgreichem Zurücknehmen. */
  undoneMessage?: string;
  /** Beschreibung nach erfolgreichem Zurücknehmen. */
  undoneDescription?: string;
  /** Titel, wenn das Zurücknehmen fehlschlägt. */
  undoFailedMessage?: string;
}

/**
 * Zeigt eine Erfolgsmeldung mit direkter Rückgängig-Handlung.
 *
 * Der Klick auf „Rückgängig“ verwendet dieselbe Toast-ID: Aus der Meldung wird
 * ein Fortschritt und daraus das Ergebnis. Damit entstehen für denselben
 * Vorgang keine aufeinanderfolgenden Toasts. Schlägt das Zurücknehmen fehl,
 * bietet die Fehlermeldung „Erneut versuchen“ an.
 */
export const showUndoable = (message: string, opts: UndoableToastOptions): string | number => {
  const {
    onUndo,
    undoLabel,
    undoMessage = "Wird rückgängig gemacht…",
    undoDescription,
    undoneMessage = "Rückgängig gemacht",
    undoneDescription,
    undoFailedMessage = "Rückgängig machen fehlgeschlagen",
    ...toastOptions
  } = opts;

  let running = false;
  let id: string | number | null = null;

  const runUndo = async (): Promise<void> => {
    if (running || id === null) return;
    running = true;

    const progress = startToastProgress(undoMessage, {
      ...toastOptions,
      id,
      // Die ursprüngliche Erfolgsaktion darf während des Zurücknehmens nicht
      // erneut angeboten werden; der Statustext der Aktion verfällt ebenfalls.
      action: undefined,
      description: undoDescription,
      progress: undefined,
    });

    try {
      await onUndo();
      progress.success(undoneMessage, {
        action: undefined,
        description: undoneDescription,
      });
    } catch (error) {
      running = false;
      progress.error(undoFailedMessage, {
        action: retryToastAction(() => {
          void runUndo();
        }),
        description: error instanceof Error ? error.message : undefined,
      });
    }
  };

  id = show("success", message, {
    ...toastOptions,
    action: undoToastAction(() => {
      void runUndo();
    }, undoLabel),
  });

  return id;
};

export interface ActionErrorOptions extends ToastOptions {
  /** Ursprünglicher Fehler; Details bleiben im Debug-Log. */
  error?: unknown;
  /** Was die fehlgeschlagene Aktion für den aktuellen Stand bedeutet. */
  impact?: string;
  /** Was die Person als Nächstes tun kann. */
  nextStep?: string;
  /** Optionaler direkter Wiederholungsversuch. */
  retry?: () => void | Promise<void>;
  retryLabel?: string;
}

/**
 * Meldet eine fehlgeschlagene Benutzeraktion mit klarer Wirkung und
 * Handlungsmöglichkeit. Der technische Fehler wird nur geloggt, nie angezeigt.
 *
 * ```ts
 * notify.actionError("Speichern", {
 *   error,
 *   impact: "Die Änderung wurde nicht gespeichert.",
 *   nextStep: "Prüfen Sie die Eingaben und versuchen Sie es erneut.",
 *   retry: save,
 * });
 * ```
 */
export const showActionError = (action: string, opts: ActionErrorOptions = {}): string | number => {
  const { error, impact, nextStep, retry, retryLabel, ...toastOptions } = opts;

  if (error) debugConsole.error(`[Toast] ${action} fehlgeschlagen`, error);

  return show("error", `${action} fehlgeschlagen`, {
    ...toastOptions,
    description: describeToastError({ error, impact, nextStep }),
    action: retry ? retryToastAction(retry, retryLabel) : toastOptions.action,
  });
};

export const notify = {
  success: (message: string, opts?: ToastOptions) => show("success", message, opts),
  error: (message: string, opts?: ToastOptions) => show("error", message, opts),
  /** Fehlgeschlagene Aktion mit Wirkung, nächstem Schritt und optionalem Retry. */
  actionError: showActionError,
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
  /** Laufende Aktion mit Statusupdates; Abschluss ersetzt dieselbe Meldung. */
  progress: startToastProgress,
  /** Erfolgsmeldung mit direkter, zuverlässig umkehrbarer Rückgängig-Handlung. */
  undoable: showUndoable,
  promise: sonnerToast.promise,
  dismiss: sonnerToast.dismiss,
};

export { sonnerToast as toast };
