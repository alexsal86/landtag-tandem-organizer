import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";

/**
 * Serverseitige Seiten für Archiv und Papierkorb (Auftrag 27 / QN-19).
 *
 * Die Datenbank filtert, sucht und paginiert; hier stehen nur der Cursor-
 * Vertrag und die Zeilenform. Beide Sichten zeigen ausschließlich eigene
 * Notizen des gewählten Mandanten; die RPC prüft Mitgliedschaft und RLS
 * unverändert.
 */

/** Seitengröße; die RPC begrenzt zusätzlich auf 1 bis 100. */
export const NOTE_ARCHIVE_PAGE_SIZE = 50;

export type NoteArchiveBucket = "archive" | "trash";
export type NoteArchiveFilter = "all" | "pinned" | "linked" | "expiring";

export type NoteArchiveCursor = {
  version: 1;
  bucket: NoteArchiveBucket;
  q: string;
  filter: NoteArchiveFilter;
  at: string;
  id: string;
};

export type NoteArchiveItem = {
  id: string;
  title: string | null;
  content: string;
  color: string | null;
  is_pinned: boolean;
  revision: number;
  user_id: string;
  tenant_id: string;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
  deleted_at: string | null;
  permanent_delete_at: string | null;
};

export type NoteArchivePage = {
  items: NoteArchiveItem[];
  nextCursor: NoteArchiveCursor | null;
  limit: number;
  bucket: NoteArchiveBucket;
};

const itemSchema = z.object({
  id: z.string(),
  title: z.string().nullable(),
  content: z.string(),
  color: z.string().nullable(),
  is_pinned: z.boolean().nullable().transform(Boolean),
  revision: z.number(),
  user_id: z.string(),
  tenant_id: z.string(),
  created_at: z.string(),
  updated_at: z.string(),
  archived_at: z.string().nullable().optional(),
  deleted_at: z.string().nullable().optional(),
  permanent_delete_at: z.string().nullable().optional(),
});
const pageSchema = z.object({
  items: itemSchema.array(),
  next_cursor: z.unknown().nullable().optional(),
  limit: z.number(),
  bucket: z.enum(["archive", "trash"]),
});

const cursorSchema = z.object({
  version: z.literal(1),
  bucket: z.enum(["archive", "trash"]),
  q: z.string(),
  filter: z.string(),
  at: z.string(),
  id: z.string(),
});

/** Normalisiert den Suchbegriff wie die RPC (leer = keine Suche). */
export function normalizeNoteArchiveQuery(query: string): string {
  return query.trim();
}

/** `null`, wenn der Cursor beschädigt ist oder zu einer anderen Abfrage gehört. */
export function parseNoteArchiveCursor(
  value: unknown,
  expected: { bucket: NoteArchiveBucket; query: string; filter: NoteArchiveFilter },
): NoteArchiveCursor | null {
  const parsed = cursorSchema.safeParse(value);
  if (!parsed.success) return null;
  const cursor = parsed.data;
  if (cursor.bucket !== expected.bucket || cursor.q !== normalizeNoteArchiveQuery(expected.query)
    || cursor.filter !== expected.filter) return null;
  if (Number.isNaN(Date.parse(cursor.at)) || cursor.id.length === 0) return null;
  return cursor as NoteArchiveCursor;
}

export const noteArchiveKey = (
  scope: { userId: string; tenantId: string },
  bucket: NoteArchiveBucket,
) => ["quick-notes", scope.userId, scope.tenantId, "archive", bucket] as const;

/**
 * Gezielter Papierkorb-Stand genau einer Notiz, unabhängig von Suche und
 * Filter der Liste. Ein Filter wie „Läuft bald ab“ darf eine noch vorhandene
 * Notiz nicht so aussehen lassen, als wäre sie verschwunden; sonst würde ein
 * echter Berechtigungsfehler stillschweigend unterdrückt. Nur eigene Notizen
 * des gewählten Mandanten zählen.
 */
export async function fetchTrashedNote(
  scope: { userId: string; tenantId: string },
  noteId: string,
  signal?: AbortSignal,
): Promise<boolean> {
  if (!scope.userId || !scope.tenantId || !noteId) return false;
  let request = supabase.from("quick_notes")
    .select("id")
    .eq("id", noteId)
    .eq("user_id", scope.userId)
    .eq("tenant_id", scope.tenantId)
    .not("deleted_at", "is", null);
  if (signal) request = request.abortSignal(signal);
  const { data, error } = await request;
  if (error) throw error;
  return Boolean(data && data.length > 0);
}

/** Eine Seite Archiv oder Papierkorb mit serverseitiger Suche und Filter. */
export async function fetchNoteArchivePage(
  bucket: NoteArchiveBucket,
  tenantId: string,
  options: {
    query?: string;
    filter?: NoteArchiveFilter;
    limit?: number;
    cursor?: NoteArchiveCursor | null;
  } = {},
  signal?: AbortSignal,
): Promise<NoteArchivePage> {
  const query = normalizeNoteArchiveQuery(options.query ?? "");
  const filter = options.filter ?? "all";
  const args = {
    p_tenant_id: tenantId,
    // Ohne Suchbegriff NULL; die generierten RPC-Typen führen die Nullability nicht.
    p_query: (query || null) as unknown as string,
    p_filter: filter,
    p_limit: options.limit ?? NOTE_ARCHIVE_PAGE_SIZE,
    ...(options.cursor ? { p_cursor: options.cursor } : {}),
  };
  let request = bucket === "archive"
    ? supabase.rpc("list_quick_notes_archive", args)
    : supabase.rpc("list_quick_notes_trash", args);
  if (signal) request = request.abortSignal(signal);
  const { data, error } = await request;
  if (error) throw error;
  const parsed = pageSchema.parse(data);
  return {
    items: parsed.items.map(item => ({
      ...item,
      archived_at: item.archived_at ?? null,
      deleted_at: item.deleted_at ?? null,
      permanent_delete_at: item.permanent_delete_at ?? null,
    })),
    nextCursor: parseNoteArchiveCursor(parsed.next_cursor, { bucket, query, filter }),
    limit: parsed.limit,
    bucket: parsed.bucket,
  };
}
