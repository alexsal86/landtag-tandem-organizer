/**
 * Verbindungspause: Nach einem Abbruch liefert Realtime keine verpassten
 * Ereignisse nach. Beim Wiederverbinden gleicht die App die Liste ab und meldet
 * ungelesene, unbekannte und bereits abgelegte Meldungen als eine
 * Sammelmeldung. Ganz frische Meldungen bleiben ausgenommen, weil für sie
 * gleich ein eigener Toast kommt.
 */

/** Meldungen jünger als diese Grenze gelten noch als laufende Zustellung. */
export const MISSED_NOTIFICATION_MIN_AGE_MS = 5_000;

export interface MissedNotificationLike {
  id: string;
  is_read: boolean;
  created_at: string;
}

export interface CountMissedInput {
  now: number;
  knownIds: ReadonlySet<string>;
  minAgeMs?: number;
}

/**
 * Zählt ungelesene Meldungen, die beim letzten Abgleich noch nicht bekannt
 * waren und nicht gerade erst eingetroffen sind.
 */
export const countMissedNotifications = (
  items: readonly MissedNotificationLike[],
  { now, knownIds, minAgeMs = MISSED_NOTIFICATION_MIN_AGE_MS }: CountMissedInput,
): number => items.filter((item) => {
  if (item.is_read || knownIds.has(item.id)) return false;
  const created = Date.parse(item.created_at);
  if (!Number.isFinite(created)) return true;
  return now - created >= minAgeMs;
}).length;

export const missedNotificationsMessage = (count: number): string =>
  count === 1
    ? "1 Meldung während der Verbindungspause eingegangen"
    : `${count} Meldungen während der Verbindungspause eingegangen`;
