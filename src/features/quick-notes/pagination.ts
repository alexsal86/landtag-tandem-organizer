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

export type NotePageSlice = { notes: QuickNote[]; nextCursor: NoteCursor | null };
export type NotePageFetcher = (cursor: NoteCursor | null, signal?: AbortSignal) => Promise<NotePageSlice>;

/**
 * Cursor, Seitenzahl und Serialisierung der Liste (Audit QN-05/QN-12).
 *
 * Neuladen (`reload`) und Nachladen (`advance`) teilen sich diesen Zustand.
 * Ohne Serialisierung konnte eine späte Antwort des Neuladens den Cursor
 * zurücksetzen und die gerade angehängte Seite aus dem Cache verdrängen;
 * umgekehrt konnte ein Nachladen Seiten doppelt oder gar nicht anfügen.
 * Beide laufen deshalb nacheinander.
 */
export class NotePagination {
  // Ein Neuladen holt genau so viele Seiten wie zuvor, damit „Mehr laden“ bei
  // Fensterfokus nicht springt.
  private loadedPages = 1;
  private lastCursor: NoteCursor | null = null;
  private more = false;
  private queue: Promise<unknown> = Promise.resolve();

  get pages() { return this.loadedPages; }
  get cursor() { return this.lastCursor; }
  get hasMore() { return this.more; }

  /** Führt Listenarbeit in Ankunftsreihenfolge aus. */
  runExclusive<T>(work: () => Promise<T>): Promise<T> {
    const run = this.queue.then(work, work);
    this.queue = run.then(() => undefined, () => undefined);
    return run;
  }

  /** Holt so viele Seiten, wie zuvor geladen waren; die erste Seite immer. */
  async reload(fetchPage: NotePageFetcher, signal?: AbortSignal): Promise<QuickNote[]> {
    const target = Math.max(1, this.loadedPages);
    let notes: QuickNote[] = [];
    let cursor: NoteCursor | null = null;
    let fetched = 0;
    let hasMore: boolean;
    do {
      const page = await fetchPage(cursor, signal);
      notes = appendNotePage(notes, page.notes);
      cursor = page.nextCursor;
      hasMore = Boolean(cursor);
      fetched += 1;
    } while (hasMore && fetched < target);
    this.loadedPages = Math.max(1, fetched);
    this.lastCursor = cursor;
    this.more = hasMore;
    return notes;
  }

  /** Lädt die nächste Seite hinter dem Cursor; `null`, wenn es keine gibt. */
  async advance(fetchPage: NotePageFetcher, signal?: AbortSignal): Promise<NotePageSlice | null> {
    if (!this.more) return null;
    const page = await fetchPage(this.lastCursor, signal);
    this.lastCursor = page.nextCursor;
    this.loadedPages += 1;
    this.more = Boolean(page.nextCursor);
    return page;
  }
}