import type { QuickNote } from "./types";

/**
 * Keyset-Pagination aus Stufe 2 (docs/quick-notes/scaling.md). Der Cursor hängt
 * an den Sortierwerten der letzten Zeile statt an einem Offset, damit Einfügen
 * und Anheften die Seiten nicht verschieben. Die Datenbank prüft dieselbe
 * Reihenfolge in `list_quick_notes_page` (`20261129090000_quick_note_keyset_pagination.sql`).
 */

/** Seitengröße der aktiven Liste; die RPC begrenzt zusätzlich auf 1 bis 200. */
export const NOTE_PAGE_SIZE = 50;

export type NoteCursor = { is_pinned: boolean; created_at: string; id: string };

/** Sortierschlüssel einer Zeile: `(is_pinned desc, created_at desc, id desc)`. */
export function noteCursorOf(note: Pick<QuickNote, "id" | "created_at" | "is_pinned">): NoteCursor {
  return { is_pinned: Boolean(note.is_pinned), created_at: note.created_at, id: note.id };
}

/** `null`, wenn der Wert kein gültiger Cursor ist; die Oberfläche fragt dann neu ab. */
export function parseNoteCursor(value: unknown): NoteCursor | null {
  if (!value || typeof value !== "object") return null;
  const cursor = value as Record<string, unknown>;
  if (typeof cursor.id !== "string" || typeof cursor.created_at !== "string" || typeof cursor.is_pinned !== "boolean") return null;
  if (Number.isNaN(Date.parse(cursor.created_at))) return null;
  return { is_pinned: cursor.is_pinned, created_at: cursor.created_at, id: cursor.id };
}

/** Hängt eine Seite an; eine bereits geladene Notiz bleibt an ihrem Platz. */
export function appendNotePage(loaded: QuickNote[], page: QuickNote[]): QuickNote[] {
  const seen = new Set(loaded.map(note => note.id));
  return [...loaded, ...page.filter(note => !seen.has(note.id))];
}
