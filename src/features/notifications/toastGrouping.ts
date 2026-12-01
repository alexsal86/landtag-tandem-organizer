import type { Notification, NotificationData } from "@/hooks/useNotifications";
import { resolveNotificationCategory, type NotificationCategory } from "./notificationCategories";

/** Höchstzahl gleichzeitig sichtbarer Toasts. */
export const MAX_VISIBLE_TOASTS = 3;

/** Obergrenze der gemerkten Gruppen (nur Speicher, keine Anzeige). */
const MAX_REMEMBERED_GROUPS = 50;

export interface ToastGroup {
  key: string;
  /** Ziel- und Fachbereichsschlüssel; identische Meldungen landen hier. */
  category: NotificationCategory;
  count: number;
  latest: Notification;
  /** Mindestens eine Meldung der Gruppe ist dringend; der Akzent bleibt erhalten. */
  urgent: boolean;
  /** Bereits gemeldete Meldungs-IDs – verhindert Doppelmeldungen. */
  seen: ReadonlySet<string>;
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

/** Stabiler Bezug auf das betroffene Objekt, sofern die Meldung eines nennt. */
export const notificationEntityId = (notification: Notification): string | null => {
  const data = notification.data ?? {};
  for (const key of ENTITY_KEYS) {
    const value = data[key];
    if (typeof value === "string" && value.trim() !== "") return value.trim();
  }
  return null;
};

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
 * Fügt eine Meldung ihrer Gruppe hinzu. Eine bereits gemeldete Meldungs-ID gibt
 * dieselbe Gruppe unverändert zurück; der Aufrufer zeigt dann keinen zweiten
 * Toast. Das Ergebnis ist immer ein neues Objekt, außer beim Duplikat.
 */
export const addNotificationToGroup = (
  group: ToastGroup | undefined,
  notification: Notification,
): ToastGroup => {
  const key = toastGroupKey(notification);
  const typeName = notification.notification_types?.name ?? notification.data?.type ?? null;
  const category = resolveNotificationCategory(typeName, notification.notification_types?.category);

  const urgent = notification.priority === "urgent";

  if (!group) {
    return {
      key,
      category,
      count: 1,
      latest: notification,
      urgent,
      seen: new Set([notification.id]),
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
  };
};

/** Merkt eine Gruppe und hält den Speicher begrenzt (älteste zuerst). */
export const rememberToastGroup = (
  groups: Map<string, ToastGroup>,
  group: ToastGroup,
): Map<string, ToastGroup> => {
  groups.set(group.key, group);

  while (groups.size > MAX_REMEMBERED_GROUPS) {
    const oldest = groups.keys().next().value;
    if (oldest === undefined) break;
    groups.delete(oldest);
  }

  return groups;
};
