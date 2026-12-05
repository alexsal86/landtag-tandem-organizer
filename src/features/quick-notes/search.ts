import type { QuickNote } from "./types";

/**
 * Serverseitige Volltextsuche (Stufe 3 in docs/quick-notes/scaling.md).
 *
 * Die Datenbank filtert, rankt und paginiert; hier stehen nur die Regeln, die
 * auch offline und im Selbsttest gelten: Cursor-Vertrag, lokales Trefferkriterium
 * für wartende Änderungen und der Ausschnitt für lokale Treffer. Die
 * SQL-Funktion `quick_note_plain_text` entfernt dieselbe Auszeichnung.
 */

/** Seitengröße der Suche; die RPC begrenzt zusätzlich auf 1 bis 50. */
export const NOTE_SEARCH_PAGE_SIZE = 30;

export type NoteSearchCursor = {
  version: 1;
  q: string;
  rank: number;
  created_at: string;
  id: string;
};

/** `null`, wenn der Cursor beschädigt ist oder zu einer anderen Suche gehört. */
export function parseNoteSearchCursor(value: unknown, query: string): NoteSearchCursor | null {
  if (!value || typeof value !== "object") return null;
  const cursor = value as Record<string, unknown>;
  if (cursor.version !== 1 || cursor.q !== query) return null;
  if (typeof cursor.rank !== "number" || !Number.isFinite(cursor.rank) || cursor.rank < 0) return null;
  if (typeof cursor.created_at !== "string" || Number.isNaN(Date.parse(cursor.created_at))) return null;
  if (typeof cursor.id !== "string" || cursor.id.length === 0) return null;
  return { version: 1, q: query, rank: cursor.rank, created_at: cursor.created_at, id: cursor.id };
}

/** Auszeichnung entfernen und Leerraum zusammenfassen (wie quick_note_plain_text). */
export function plainNoteText(value: string | null | undefined): string {
  return (value ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Lokales Trefferkriterium für Notizen, die der Server noch nicht kennt oder
 * deren Text lokal neuer ist. Es ist bewusst eine Teilstring-Suche (Groß-/
 * Kleinschreibung egal): Der Server stemmt deutsche Wörter, lokal wäre das
 * nicht reproduzierbar, und ein wartender Vorgang soll nicht verschwinden.
 */
export function noteMatchesSearch(note: QuickNote, query: string): boolean {
  const needle = query.trim().toLocaleLowerCase("de");
  if (!needle) return true;
  return [note.title, note.content, note.meetings?.title]
    .some(value => plainNoteText(value).toLocaleLowerCase("de").includes(needle));
}

/** Ausschnitt mit denselben Markern wie ts_headline (`[[[` … `]]]`). */
export function noteSearchSnippet(note: QuickNote, query: string, maxLength = 160): string {
  const plain = plainNoteText(note.content) || plainNoteText(note.title);
  const needle = query.trim();
  const index = needle ? plain.toLocaleLowerCase("de").indexOf(needle.toLocaleLowerCase("de")) : -1;
  if (index < 0) return plain.slice(0, maxLength).trim();
  const start = Math.max(0, index - Math.floor(maxLength / 3));
  const window = plain.slice(start, start + maxLength).trim();
  const localIndex = index - start;
  const end = localIndex + needle.length;
  if (localIndex < 0 || end > window.length) return window;
  return `${window.slice(0, localIndex)}[[[${window.slice(localIndex, end)}]]]${window.slice(end)}`;
}

/**
 * Hängt lokale Treffer vor die Servertreffer. Eine bereits geladene Notiz bleibt
 * genau einmal enthalten; der Serverausschnitt hat Vorrang.
 */
export function mergeLocalSearchResults(server: QuickNote[], local: QuickNote[], query: string): QuickNote[] {
  const seen = new Set(server.map(note => note.id));
  const extra = local.filter(note => !seen.has(note.id) && noteMatchesSearch(note, query));
  return [...extra, ...server];
}
