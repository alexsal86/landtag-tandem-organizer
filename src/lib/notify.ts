import { Fragment, createElement } from "react";
import { toast as sonnerToast, type Action, type ExternalToast } from "sonner";

import { ToastCategoryHeading } from "@/features/notifications/ToastCategoryHeading";
import { ToastProgress, normalizeToastProgress } from "@/features/notifications/ToastProgress";
import { ToastQuickActions, type ToastQuickAction } from "@/features/notifications/ToastQuickActions";
import {
  toastCategoryClassName,
  type NotificationCategory,
} from "@/features/notifications/notificationCategories";
import { PERSISTENT_TOAST_DURATION, resolveToastDuration } from "@/features/notifications/toastDuration";
import { toastAnnouncementPrefix, toastLiveRegionFor } from "@/features/notifications/toastA11y";
import {
  conflictToastAction,
  reauthToastAction,
  reloadToastAction,
  retryToastAction,
  undoToastAction,
} from "@/features/notifications/toastActions";
import {
  classifyToastError,
  describeToastError,
  isTechnicalErrorText,
  resolveToastRecovery,
  sanitizeToastErrorDescription,
  type ToastRecoveryKind,
} from "@/features/notifications/toastError";
import { debugConsole } from "@/utils/debugConsole";
import {
  REDACTED_TOAST_DESCRIPTION,
  REDACTED_TOAST_MESSAGE,
  isSensitiveToastId,
  rememberSensitiveToastId,
  shouldRedactToast,
} from "@/features/notifications/toastPrivacy";
import { areSuccessToastsHeld } from "@/features/notifications/toastQuietContext";
import { dismissToast, toastContextSnapshot, trackToastContext } from "@/features/notifications/toastSession";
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
  /**
   * Explizite Erfolgsmeldung, die auch bei ungespeicherten Änderungen sichtbar
   * bleiben muss. Normale Erfolge werden in diesem Kontext zurückgehalten.
   */
  allowWhileEditing?: boolean;
  /**
   * Höchstens zwei unmittelbar ausführbare Aktionen (z. B. „Erledigt“ und
   * „Gesehen“). Sie erscheinen als kompakte Schaltflächenzeile in derselben
   * Karte; bei vertraulichem Inhalt entfallen sie wie der Inhalt selbst.
   */
  quickActions?: ToastQuickAction[];
  /** Wird nach erfolgreicher Sofort-Aktion aufgerufen (z. B. als gelesen führen). */
  onQuickActionSettled?: (action: ToastQuickAction) => void;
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
  const {
    category, persistent, priority, sensitive, progress: rawProgress, allowWhileEditing,
    quickActions: rawQuickActions, onQuickActionSettled, cancel: rawCancel, ...rest
  } = options ?? {};
  // Ruhiger Kontext: ungespeicherte Änderungen im Editor oder Dialog halten
  // normale Erfolge zurück. Fehler, Konflikte, Warnungen und Dringendes sind
  // eigene Toast-Arten und bleiben davon unberührt.
  if (kind === "success" && areSuccessToastsHeld() && allowWhileEditing !== true && priority !== "urgent") {
    return -1;
  }
  const severity = forcedSeverity ?? severityForKind(kind);
  // Ein bereits vertraulicher Hinweis bleibt es auch bei späteren Updates
  // derselben Kennung, etwa beim Abschluss einer Fortschrittsmeldung.
  const effectiveSensitive = sensitive === true
    || (rest.id !== undefined && isSensitiveToastId(rest.id));
  const redacted = shouldRedactToast({ sensitive: effectiveSensitive });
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
  // Geschützte Hinweise verraten auch über Kategorie, zweite Handlung oder
  // Sofort-Aktionen nichts: Es bleibt beim neutralen Text ohne Bedienelemente.
  const displayCategory = redacted ? undefined : category;
  const cancel = redacted ? undefined : rawCancel;

  const duration =
    kind === "loading"
      ? PERSISTENT_TOAST_DURATION
      : rest.duration ??
        resolveToastDuration({
          severity,
          message: messageText,
          description: descriptionText,
          hasAction: Boolean(action) || (rawQuickActions?.length ?? 0) > 0,
          persistent: persistent === true,
          priority,
        });

  const classes = [
    rest.className,
    displayCategory ? toastCategoryClassName(displayCategory) : "",
    // Eine einzige Quelle für den Bedeutungsakzent: Die Klasse kommt mit der
    // Meldung, nicht zusätzlich aus den Typ-Klassen des Toasters.
    severity ? toastSeverityClassName(severity) : "",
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
  const displayedBody = displayCategory
    ? createElement(ToastCategoryHeading, { category: displayCategory, children: messageText })
    : messageText;

  // Ein laufender Vorgang zeigt seinen Fortschritt in derselben Karte. Der
  // Balken erscheint nur mit einem gültigen Prozentwert; der Statustext steht
  // in Titel und Beschreibung und wird über dieselbe Toast-ID aktualisiert.
  const progress = kind === "loading" ? normalizeToastProgress(rawProgress) : undefined;
  // Vertrauliche Hinweise zeigen auch keine Schaltflächen: schon ihre
  // Beschriftung würde den Vorgang verraten.
  const quickActions = redacted ? undefined : rawQuickActions;
  const body = createElement(
    Fragment,
    null,
    displayedBody,
    progress === undefined ? null : createElement(ToastProgress, { value: progress }),
    quickActions && quickActions.length > 0
      ? createElement(ToastQuickActions, {
          actions: quickActions,
          onSettled: onQuickActionSettled,
        })
      : null,
  );

  const announcement = severity
    ? createElement(
        Fragment,
        null,
        createElement("span", { className: "sr-only" }, toastAnnouncementPrefix(severity)),
        body,
      )
    : body;
  // Fehler und Dringendes kündigen Vorlesehilfen sofort an (role="alert");
  // alles andere übernimmt die höfliche Live-Region des Toasters.
  const content = severity && toastLiveRegionFor(severity) === "assertive"
    ? createElement("div", { role: "alert", "aria-atomic": true }, announcement)
    : announcement;

  const id = !classes && !icon
    ? toastFns[kind](content, { ...rest, description: descriptionText, action, cancel, duration })
    : toastFns[kind](content, {
        ...rest,
        description: descriptionText,
        action,
        cancel,
        duration,
        className: classes || undefined,
        icon,
      });

  // Ursprungskontext merken: Ein späterer Konto- oder Bürowechsel schließt
  // genau die Hinweise des bisherigen Kontexts und lässt neue stehen.
  trackToastContext(id);
  // Vertrauliche Hinweise werden gemerkt: Wechselt der Kontext in eine
  // Präsentation oder Freigabe, entfernt der Toaster sie sofort.
  if (effectiveSensitive) rememberSensitiveToastId(id);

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
 *
 * Ein laufender Fortschritt gehört zum Arbeitskontext, in dem er begonnen hat:
 * Nach Abmeldung, Konto- oder Mandantenwechsel werden seine Zwischenstände und
 * sein Abschluss verworfen, statt im neuen Kontext aufzupoppen.
 */
export const startToastProgress = (message: string, opts: ToastOptions = {}): ToastProgressHandle => {
  const id = opts.id ?? `toast-progress-${Date.now()}-${progressToastSequence++}`;
  const contextGeneration = toastContextSnapshot().generation;
  const contextStillCurrent = (): boolean => toastContextSnapshot().generation === contextGeneration;
  const base: ToastOptions = { ...opts, id };
  let currentMessage = message;
  let currentDescription = opts.description;

  show("loading", currentMessage, { ...base, description: currentDescription, progress: opts.progress });

  // Beim Abschluss zählt die normale Dauer der Erfolgs- oder Fehlermeldung,
  // nicht die dauerhafte Laufzeit der Fortschrittsanzeige. Der letzte
  // Statustext verfällt, damit keine veraltete Zwischenmeldung stehen bleibt;
  // eine im Abschlussaufruf gesetzte Beschreibung und Dauer bleiben erhalten.
  const completionOptions = (extra?: ToastOptions): ToastOptions => {
    const {
      id: _id, progress: _progress, duration: _duration, description: _description,
      quickActions: _quickActions, onQuickActionSettled: _onQuickActionSettled, ...baseRest
    } = base;
    // Ein ausdrücklich gestarteter Fortschritt darf seinen Abschluss auch dann
    // zeigen, wenn parallel ein Editor ungespeicherte Änderungen hält.
    return { ...baseRest, ...extra, id, allowWhileEditing: true };
  };

  return {
    id,
    update: (next) => {
      if (!contextStillCurrent()) return;
      if (next.message !== undefined) currentMessage = next.message;
      if (next.description !== undefined) currentDescription = next.description;
      show("loading", currentMessage, {
        ...base,
        description: currentDescription,
        progress: next.progress ?? opts.progress,
      });
    },
    success: (nextMessage, extra) =>
      contextStillCurrent()
        ? show("success", nextMessage ?? currentMessage, completionOptions(extra))
        : -1,
    error: (nextMessage, extra) =>
      contextStillCurrent()
        ? show("error", nextMessage ?? currentMessage, completionOptions(extra))
        : -1,
    // Auch ein verspätetes Aufräumen darf keinen Hinweis des neuen Kontexts
    // treffen, der dieselbe ausdrückliche Kennung verwendet.
    dismiss: () => {
      if (contextStillCurrent()) dismissToast(id);
    },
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
    allowWhileEditing: true,
    action: undoToastAction(() => {
      void runUndo();
    }, undoLabel),
  });

  return id;
};

export type ActionErrorRecovery = "auto" | "reauth" | "reload" | "conflict" | "none";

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
  /**
   * Ursachenabhängige Recovery-Aktion. `auto` wählt anhand des Fehlers:
   * Sitzung → „Neu anmelden“, Konflikt → „Konfliktvergleich“ (mit Callback)
   * oder „Ansicht neu laden“, veralteter Stand/Netzwerk → „Ansicht neu laden“.
   * Mit `none` wird keine automatische Aktion angeboten.
   */
  recovery?: ActionErrorRecovery;
  /** Eigene Beschriftung der Recovery-Aktion. */
  recoveryLabel?: string;
  /** Eigener Weg zur erneuten Anmeldung; Standard ist /auth mit Rücksprung. */
  onReauthenticate?: () => void | Promise<void>;
  /** Eigenes Neuladen; Standard ist window.location.reload(). */
  onReload?: () => void | Promise<void>;
  /** Fachlicher Konfliktvergleich; ohne ihn wird bei Konflikten neu geladen. */
  onCompareConflict?: () => void | Promise<void>;
  /** Wiederkehrende gleiche Fehler zu einem Toast zusammenfassen. Standard: an. */
  dedupe?: boolean;
  /** Eigene Kennung für die Zusammenfassung; sonst Aktion + Ursache + Text. */
  dedupeKey?: string;
  /** Zeitfenster der Zusammenfassung in Millisekunden; 0 schaltet sie ab. */
  dedupeWindowMs?: number;
}

const DEFAULT_ACTION_ERROR_DEDUPE_WINDOW_MS = 8000;
const MAX_REMEMBERED_ACTION_ERRORS = 100;
const recentActionErrors = new Map<string, { id: string | number; at: number }>();

/** Setzt die Zusammenfassung wiederkehrender Fehler zurück (z. B. für Tests). */
export const resetActionErrorDeduplication = (): void => {
  recentActionErrors.clear();
};

const hashActionErrorKey = (value: string): string => {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
};

const isToastActive = (id: string | number): boolean =>
  sonnerToast.getToasts().some((entry) => entry.id === id);

const pruneRecentActionErrors = (now: number, windowMs: number): void => {
  for (const [key, entry] of recentActionErrors) {
    if (now - entry.at >= windowMs) recentActionErrors.delete(key);
  }
  while (recentActionErrors.size >= MAX_REMEMBERED_ACTION_ERRORS) {
    const oldest = recentActionErrors.keys().next().value;
    if (oldest === undefined) break;
    recentActionErrors.delete(oldest);
  }
};

const buildActionErrorRecovery = ({
  kind,
  recovery = "auto",
  recoveryLabel,
  onReauthenticate,
  onReload,
  onCompareConflict,
}: {
  kind: ReturnType<typeof classifyToastError>;
  recovery?: ActionErrorRecovery;
  recoveryLabel?: string;
  onReauthenticate?: () => void | Promise<void>;
  onReload?: () => void | Promise<void>;
  onCompareConflict?: () => void | Promise<void>;
}): Action | undefined => {
  const automatic = resolveToastRecovery(kind, { conflictComparison: Boolean(onCompareConflict) });
  const selected: ToastRecoveryKind | null =
    recovery === "auto"
      ? automatic
      : recovery === "none"
        ? null
        : recovery === "conflict"
          ? "compare-conflict"
          : recovery;

  if (selected === "reauth") return reauthToastAction(onReauthenticate, recoveryLabel);
  if (selected === "compare-conflict") {
    return onCompareConflict
      ? conflictToastAction(onCompareConflict, recoveryLabel)
      : reloadToastAction(onReload, recoveryLabel);
  }
  if (selected === "reload") return reloadToastAction(onReload, recoveryLabel);
  return undefined;
};

/**
 * Meldet eine fehlgeschlagene Benutzeraktion mit klarer Wirkung und
 * Handlungsmöglichkeit. Der technische Fehler wird nur geloggt, nie angezeigt.
 * Die Recovery-Aktion folgt der Ursache; gleiche Fehler werden innerhalb eines
 * kurzen Fensters zu einer Meldung zusammengefasst.
 *
 * ```ts
 * notify.actionError("Speichern", {
 *   error,
 *   impact: "Die Änderung wurde nicht gespeichert.",
 *   nextStep: "Prüfen Sie die Eingaben und versuchen Sie es erneut.",
 *   retry: save,
 *   onCompareConflict: openConflictComparison,
 * });
 * ```
 */
export const showActionError = (action: string, opts: ActionErrorOptions = {}): string | number => {
  const {
    error,
    impact,
    nextStep,
    retry,
    retryLabel,
    recovery,
    recoveryLabel,
    onReauthenticate,
    onReload,
    onCompareConflict,
    dedupe = true,
    dedupeKey,
    dedupeWindowMs = DEFAULT_ACTION_ERROR_DEDUPE_WINDOW_MS,
    ...toastOptions
  } = opts;

  if (error) debugConsole.error(`[Toast] ${action} fehlgeschlagen`, error);

  const kind = classifyToastError(error);
  const description = describeToastError({ error, impact, nextStep });
  const recoveryAction = buildActionErrorRecovery({
    kind,
    recovery,
    recoveryLabel,
    onReauthenticate,
    onReload,
    onCompareConflict,
  });
  const retryAction = retry ? retryToastAction(retry, retryLabel) : undefined;
  const primaryAction = retryAction ?? toastOptions.action ?? recoveryAction;
  const secondaryAction = toastOptions.cancel
    ?? (recoveryAction && primaryAction !== recoveryAction ? recoveryAction : undefined);

  const canDedupe = dedupe && toastOptions.id === undefined && dedupeWindowMs > 0;
  const key = dedupeKey ?? `${action}\u0000${kind}\u0000${toastOptions.category ?? ""}\u0000${description}`;
  const now = Date.now();
  if (canDedupe) {
    pruneRecentActionErrors(now, dedupeWindowMs);
    const previous = recentActionErrors.get(key);
    // Nur eine noch sichtbare Meldung wird zusammengefasst. Wurde sie geschlossen,
    // muss derselbe Fehler wieder erscheinen; die stabile ID ersetzt dann den
    // alten, nicht mehr aktiven Toast, statt die Anzeige zu überspringen.
    if (previous && now - previous.at < dedupeWindowMs && isToastActive(previous.id)) return previous.id;
  }

  const id = toastOptions.id ?? (canDedupe ? `action-error-${hashActionErrorKey(key)}` : undefined);
  const result = show("error", `${action} fehlgeschlagen`, {
    ...toastOptions,
    ...(id === undefined ? {} : { id }),
    description,
    action: primaryAction,
    cancel: secondaryAction,
  });

  if (canDedupe) {
    recentActionErrors.set(key, { id: result, at: now });
    pruneRecentActionErrors(now, dedupeWindowMs);
  }

  return result;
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
  dismiss: dismissToast,
};

export { sonnerToast as toast };
