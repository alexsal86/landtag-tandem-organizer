import type { Action } from "sonner";

import type { Notification } from "@/hooks/useNotifications";
import { buildDeepLinkPath } from "@/utils/notificationDeepLinks";

/**
 * Handlungsarten, die ein Toast anbieten kann. Der Kontext entscheidet, welche
 * sinnvoll ist: öffnen, antworten, abstimmen oder die letzte Aktion zurücknehmen.
 */
export type ToastActionKind = "open" | "reply" | "vote" | "undo";

export const TOAST_ACTION_LABELS: Record<ToastActionKind, string> = {
  open: "Öffnen",
  reply: "Antworten",
  vote: "Abstimmen",
  undo: "Rückgängig",
};

/** Meldungen, die eine Stimme oder Antwort erwarten. */
const VOTE_TYPES = new Set<string>([
  "task_decision_request",
  "task_decision_digest",
  "task_decision_daily_digest",
  "decision_request",
]);

/** Meldungen, auf die fachlich eine Antwort gehört. */
const REPLY_TYPES = new Set<string>([
  "message_received",
  "task_decision_comment_received",
  "task_decision_comment_reply",
  "task_decision_creator_response",
  "task_decision_mention",
  "knowledge_qa_assigned",
  "knowledge_qa_due",
  "knowledge_qa_review_requested",
  "case_item_comment",
]);

/**
 * Wählt die Handlung anhand des Meldungstyps. Ohne fachlichen Anlass bleibt es
 * beim Öffnen des Vorgangs; ein Antwortformular im Ziel zählt ebenfalls als
 * Antwort.
 */
export const resolveToastActionKind = (
  typeName?: string | null,
  path?: string | null,
): ToastActionKind => {
  const type = (typeName ?? "").trim().toLowerCase();

  if (VOTE_TYPES.has(type) || type.startsWith("poll_")) return "vote";
  if (REPLY_TYPES.has(type)) return "reply";
  if (path?.includes("respond=1")) return "reply";
  return "open";
};

/** Zielpfad eines Toasts; absolute Fremdlinks bleiben unverändert. */
export const resolveToastActionTarget = (path: string): { external: string } | { internal: string } => {
  const target = new URL(path, window.location.href);
  if (target.origin !== window.location.origin) return { external: target.href };
  return { internal: `${target.pathname}${target.search}${target.hash}` };
};

/**
 * Navigiert aus einem Toast heraus. Der Toast entsteht außerhalb des Routers,
 * deshalb wird die History direkt fortgeschrieben und der Router über ein
 * popstate-Ereignis informiert.
 */
export const navigateToToastTarget = (path: string): void => {
  if (typeof window === "undefined") return;

  const target = resolveToastActionTarget(path);
  if ("external" in target) {
    window.location.assign(target.external);
    return;
  }

  const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  if (target.internal === current) return;

  window.history.pushState({}, "", target.internal);
  window.dispatchEvent(new PopStateEvent("popstate"));
};

/** Beschriftungen der ursachenabhängigen Recovery-Aktionen. */
export const TOAST_RECOVERY_LABELS = {
  reauth: "Neu anmelden",
  reload: "Ansicht neu laden",
  conflict: "Konfliktvergleich",
} as const;

/** Anmeldeziel mit Rücksprung auf die aktuelle Ansicht. */
export const authRecoveryTarget = (): string => {
  if (typeof window === "undefined") return "/auth";
  const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  if (current === "/auth" || current.startsWith("/auth?")) return "/auth";
  return `/auth?redirect=${encodeURIComponent(current)}`;
};

/**
 * Führt nach einer abgelaufenen Sitzung zurück zur Anmeldung. Ein vollständiger
 * Seitenwechsel verwirft den veralteten Sitzungszustand; nach erfolgreicher
 * Anmeldung kehrt die Person an dieselbe Stelle zurück.
 */
export const reauthToastAction = (
  onReauthenticate: () => void | Promise<void> = () => {
    if (typeof window !== "undefined") window.location.assign(authRecoveryTarget());
  },
  label: string = TOAST_RECOVERY_LABELS.reauth,
): Action => toastAction(label, onReauthenticate);

/** Lädt die aktuelle Ansicht neu, wenn der lokale Stand veraltet ist. */
export const reloadToastAction = (
  onReload: () => void | Promise<void> = () => {
    if (typeof window !== "undefined") window.location.reload();
  },
  label: string = TOAST_RECOVERY_LABELS.reload,
): Action => toastAction(label, onReload);

/** Öffnet den fachlichen Vergleich für einen erkannten Konflikt. */
export const conflictToastAction = (
  onCompareConflict: () => void | Promise<void>,
  label: string = TOAST_RECOVERY_LABELS.conflict,
): Action => toastAction(label, onCompareConflict);

/** Primäre Handlung eines Toasts mit Ziel und passender Beschriftung. */
export const openToastAction = (path: string, kind: ToastActionKind = "open"): Action => ({
  label: TOAST_ACTION_LABELS[kind],
  onClick: () => navigateToToastTarget(path),
});

/** Handlung mit eigener Beschriftung und Rückruf. */
export const toastAction = (
  label: string,
  onSelect: () => void | Promise<void>,
): Action => ({
  label,
  onClick: () => {
    void onSelect();
  },
});

/** Rückgängig-Handlung für eine gerade ausgeführte Aktion. */
export const undoToastAction = (
  onUndo: () => void | Promise<void>,
  label: string = TOAST_ACTION_LABELS.undo,
): Action => toastAction(label, onUndo);

/** Erneut-versuchen-Handlung für fortbestehende Probleme. */
export const retryToastAction = (
  onRetry: () => void | Promise<void>,
  label = "Erneut versuchen",
): Action => toastAction(label, onRetry);

/** Beschriftung der zweiten Handlung, die in die Benachrichtigungszentrale führt. */
export const INBOX_ACTION_LABEL = "In der Zentrale";

/** Pfad in die Benachrichtigungszentrale, wahlweise auf genau eine Meldung. */
export const notificationInboxTarget = (notificationId?: string): string => {
  const base = "/notifications";
  if (!notificationId) return base;
  return `${base}?${new URLSearchParams({ notification: notificationId }).toString()}`;
};

/**
 * Zweite Handlung: selbst wenn der Toast verschwindet, bleibt die Meldung in der
 * Zentrale auffindbar und wird dort hervorgehoben. Das Schließen selbst hat
 * keine Wirkung auf den Lesestatus.
 */
export const inboxToastAction = (
  notificationId: string,
  label: string = INBOX_ACTION_LABEL,
): Action => ({
  label,
  onClick: () => navigateToToastTarget(notificationInboxTarget(notificationId)),
});

export interface NotificationToastLinks {
  inboxPath: string;
  action: Action;
  /** Fehlt, wenn die primäre Handlung bereits in die Zentrale führt. */
  cancel?: Action;
}

/**
 * Handlungen einer eingehenden Benachrichtigung: primär das fachliche Ziel
 * (öffnen, antworten, abstimmen), zweitens der Weg in die Zentrale.
 */
export const notificationToastLinks = (notification: Notification): NotificationToastLinks => {
  const inboxPath = notificationInboxTarget(notification.id);
  const path = buildDeepLinkPath(notification);

  if (!path || path === inboxPath) {
    return { inboxPath, action: openToastAction(inboxPath) };
  }

  const typeName = notification.notification_types?.name ?? notification.data?.type ?? null;
  return {
    inboxPath,
    action: openToastAction(path, resolveToastActionKind(typeName, path)),
    cancel: inboxToastAction(notification.id),
  };
};
