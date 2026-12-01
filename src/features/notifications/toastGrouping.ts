import type { Notification, NotificationData } from "@/hooks/useNotifications";
import { resolveNotificationCategory, type NotificationCategory } from "./notificationCategories";
import { TOAST_MAX_AGE_MS } from "./toastDisplayClaim";

/** Höchstzahl gleichzeitig sichtbarer Toasts. */
export const MAX_VISIBLE_TOASTS = 3;

/**
 * Zeitfenster, in dem Meldungen zum selben Objekt als eine Gruppe gelten.
 * Es beginnt mit der ersten Meldung; danach beginnt eine neue Gruppe, damit
 * ein Toast nur aktuelle Meldungen zählt und nicht über Stunden anwächst.
 */
export const TOAST_GROUP_WINDOW_MS = 2 * 60_000;

/** Obergrenze der gemerkten Gruppen (nur Speicher, keine Anzeige). */
const MAX_REMEMBERED_GROUPS = 50;

export interface ToastGroup {
  key: string;
  /** Ziel- und Fachbereichsschlüssel; identische Meldungen landen hier. */
  category: NotificationCategory;
  count: number;
  latest: Notification;
  /** Mindestens eine Meldung im aktuellen Fenster ist dringend. */
  urgent: boolean;
  /** Bereits gemeldete Meldungs-IDs im aktuellen Fenster – verhindert Doppelmeldungen. */
  seen: ReadonlySet<string>;
  /** Beginn des aktuellen Zeitfensters (ms seit Epoche). */
  windowStartedAt: number;
}

const ENTITY_KEYS: Array<keyof NotificationData> = [
  "case_item_id",
  "caseItemId",
  "task_id",
  "taskId",
  "decision_id",
  "document_id",
  "documentId",
  "appointment_id",
  "appointmentId",
  "meeting_id",
  "noteId",
  "note_id",
  "poll_id",
  "request_id",
  "planning_id",
  "content_item_id",
];

/** Stabiler Bezug auf das betroffene Objekt, sofern die Daten eines nennen. */
export const entityIdFromData = (data: NotificationData | null | undefined): string | null => {
  for (const key of ENTITY_KEYS) {
    const value = data?.[key];
    if (typeof value === "string" && value.trim() !== "") return value.trim();
  }
  return null;
};

/** Stabiler Bezug auf das betroffene Objekt, sofern die Meldung eines nennt. */
export const notificationEntityId = (notification: Notification): string | null =>
  entityIdFromData(notification.data);

/**
 * Gruppenschlüssel: gleicher Fachbereich und gleiches Objekt teilen sich einen
 * Toast – etwa mehrere Kommentare zu demselben Vorgang. Ohne Objektbezug bleibt
 * jede Meldung für sich, damit nichts fachlich Fremdes zusammenrutscht.
 */
export const toastGroupKey = (notification: Notification): string => {
  const typeName = notification.notification_types?.name ?? notification.data?.type ?? null;
  const category = resolveNotificationCategory(typeName, notification.notification_types?.category);
  const entityId = notificationEntityId(notification);

  return entityId
    ? `toast-group:${category}:${entityId}`
    : `toast-single:${notification.id}`;
};

export interface ToastGroupSummary {
  title: string;
  description: string;
  count: number;
}

/** Überschrift und Text einer Gruppe: bei mehreren Meldungen zählt die Überschrift. */
export const summarizeToastGroup = (group: ToastGroup): ToastGroupSummary => {
  const latestMessage = group.latest.message || "Sie haben eine neue Benachrichtigung erhalten.";

  if (group.count <= 1) {
    return {
      title: group.latest.title || "Neue Benachrichtigung",
      description: latestMessage,
      count: group.count,
    };
  }

  return {
    title: `${group.count} neue Meldungen`,
    description: latestMessage,
    count: group.count,
  };
};

/**
 * Nur ungelesene, frische Meldungen dürfen eine Gruppe bilden. Gelesene,
 * abgeschlossene und nach einer Verbindungspause verspätet zugestellte
 * Meldungen zählen weder mit noch lösen sie einen Hinweis aus.
 */
export const isGroupableNotification = (
  notification: Notification,
  { now = Date.now(), maxAgeMs = TOAST_MAX_AGE_MS }: { now?: number; maxAgeMs?: number } = {},
): boolean => {
  if (notification.is_read) return false;
  const created = Date.parse(notification.created_at);
  if (!Number.isFinite(created)) return true;
  return now - created <= maxAgeMs;
};

/**
 * Fügt eine Meldung ihrer Gruppe hinzu. Eine bereits gemeldete Meldungs-ID gibt
 * dieselbe Gruppe unverändert zurück; der Aufrufer zeigt dann keinen zweiten
 * Toast. Eine neue Gruppe beginnt, sobald das Zeitfenster der bisherigen
 * abgelaufen ist; ihre Dringlichkeit stammt dann allein aus der neuen Meldung.
 * Nicht gruppierbare Meldungen (gelesen, abgeschlossen, zu alt) geben `null`
 * zurück: Sie fließen in keine Gruppe ein und erscheinen nicht als Hinweis.
 */
export const addNotificationToGroup = (
  group: ToastGroup | undefined,
  notification: Notification,
  now: number = Date.now(),
): ToastGroup | null => {
  if (!isGroupableNotification(notification, { now })) return null;

  const key = toastGroupKey(notification);
  const typeName = notification.notification_types?.name ?? notification.data?.type ?? null;
  const category = resolveNotificationCategory(typeName, notification.notification_types?.category);

  // Jede neue Gruppe bewertet ihre Dringlichkeit selbst; frühere Meldungen und
  // abgelaufene Fenster werden nicht geerbt.
  const urgent = notification.priority === "urgent";

  if (!group || group.key !== key || now - group.windowStartedAt >= TOAST_GROUP_WINDOW_MS) {
    return {
      key,
      category,
      count: 1,
      latest: notification,
      urgent,
      seen: new Set([notification.id]),
      windowStartedAt: now,
    };
  }

  if (group.seen.has(notification.id)) return group;

  return {
    key: group.key,
    category: group.category,
    count: group.count + 1,
    latest: notification,
    urgent: group.urgent || urgent,
    seen: new Set(group.seen).add(notification.id),
    windowStartedAt: group.windowStartedAt,
  };
};

/**
 * Merkt eine Gruppe und hält den Speicher begrenzt. Abgelaufene Fenster werden
 * dabei entfernt, damit eine spätere Meldung eine neue Gruppe beginnt, statt
 * den alten Zähler fortzuschreiben.
 */
export const rememberToastGroup = (
  groups: Map<string, ToastGroup>,
  group: ToastGroup,
  now: number = Date.now(),
): Map<string, ToastGroup> => {
  groups.set(group.key, group);

  for (const [key, entry] of groups) {
    if (now - entry.windowStartedAt >= TOAST_GROUP_WINDOW_MS) groups.delete(key);
  }

  while (groups.size > MAX_REMEMBERED_GROUPS) {
    const oldest = groups.keys().next().value;
    if (oldest === undefined) break;
    groups.delete(oldest);
  }

  return groups;
};
