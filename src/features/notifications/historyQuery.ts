/**
 * Reine Logik für die Benachrichtigungshistorie: Seitenbereich, Seitenzahl und
 * Suchfilter. Die Datenbankabfragen selbst stehen im Hook; hier bleibt nur, was
 * ohne Verbindung prüfbar ist.
 */

export type NotificationStatusFilter = 'all' | 'unread' | 'read';

export interface NotificationFilters {
  status: NotificationStatusFilter;
  search: string;
}

/** Eine Seite der Historie; der Ungelesen-Zähler ist davon unabhängig. */
export const NOTIFICATION_PAGE_SIZE = 25;

export const DEFAULT_NOTIFICATION_FILTERS: NotificationFilters = { status: 'all', search: '' };

// PostgREST trennt Filter mit Kommas und Muster mit Prozentzeichen; beides darf
// aus einer Sucheingabe nicht in den Filterausdruck gelangen.
export const sanitizeNotificationSearchTerm = (value: string): string =>
  value.trim().replace(/[,()*%\\]/g, ' ').replace(/\s+/g, ' ').trim();

/** Bereich für `.range()`; Seiten sind 1-basiert und gehen nie unter 1. */
export const notificationPageRange = (
  page: number,
  pageSize: number = NOTIFICATION_PAGE_SIZE,
): { page: number; from: number; to: number } => {
  const safePage = Number.isFinite(page) ? Math.max(1, Math.floor(page)) : 1;
  const safeSize = Number.isFinite(pageSize) ? Math.max(1, Math.floor(pageSize)) : NOTIFICATION_PAGE_SIZE;
  const from = (safePage - 1) * safeSize;
  return { page: safePage, from, to: from + safeSize - 1 };
};

/** Mindestens eine Seite, auch bei leerem Ergebnis; sonst „Seite 1 von 1“. */
export const notificationPageCount = (
  total: number,
  pageSize: number = NOTIFICATION_PAGE_SIZE,
): number => Math.max(1, Math.ceil(Math.max(0, total) / Math.max(1, pageSize)));

/** Suchmuster als PostgREST-`or`-Ausdruck; ohne Begriff wird nicht gefiltert. */
export const notificationSearchOr = (search: string): string | null => {
  const term = sanitizeNotificationSearchTerm(search);
  return term ? `title.ilike.%${term}%,message.ilike.%${term}%` : null;
};
