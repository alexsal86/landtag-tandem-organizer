import type { NoteScope, NoteWrite } from "./storage";
import { scopeKey } from "./storage";
import type { QuickNote } from "./types";

/**
 * Legt wartende lokale Schreibvorgänge über den zuletzt gelesenen Serverstand.
 *
 * Textänderungen ersetzen Titel und Inhalt, Metadaten-Patches nur die Felder im
 * Patch. Archivieren und Löschen blenden die Notiz aus, weil die Serverliste sie
 * ebenfalls nicht mehr liefert; der wartende Vorgang bleibt sichtbar.
 *
 * Bewusst ohne Netzwerk- oder Speicherzugriff, damit die Regel im Selbsttest
 * geprüft werden kann.
 */
export function overlayWrites(notes: QuickNote[], writes: NoteWrite[], scope: NoteScope): QuickNote[] {
  const result = new Map(notes.map(note => [note.id, note]));
  // Ausgeblendet wird erst am Ende: so kann ein späteres „Archivieren
  // rückgängig“ dieselbe Notiz wieder einblenden, ohne den Inhalt zu verlieren.
  const hidden = new Set<string>();
  for (const write of writes) {
    if (write.scope !== scopeKey(scope)) continue;
    const failure = writes.find(other => other.noteId === write.noteId && other.status !== "pending");
    const sync = { sync_status: failure?.status ?? write.status, sync_error: failure?.error ?? write.error };
    const old = result.get(write.noteId);
    if (write.kind === "patch") {
      if (!old) continue;
      if (write.patch?.is_archived || write.patch?.deleted_at) hidden.add(write.noteId);
      else if (write.patch?.is_archived === false || write.patch?.deleted_at === null) hidden.delete(write.noteId);
      result.set(write.noteId, { ...old, ...(write.patch ?? {}), ...sync } as QuickNote);
      continue;
    }
    // Freigegebene oder gelöschte Notizen ohne Serverstand nicht wieder einblenden;
    // der wartende Vorgang bleibt für die Rettung des Textes erhalten.
    if (!old && write.kind !== "create") continue;
    result.set(write.noteId, {
      id: write.noteId, color: write.color ?? null,
      is_pinned: write.isPinned ?? false, created_at: write.createdAt, updated_at: write.createdAt,
      user_id: scope.userId, tenant_id: scope.tenantId, revision: 0,
      ...old, title: write.title, content: write.content, ...sync,
    });
  }
  return [...result.values()].filter(note => !hidden.has(note.id));
}
