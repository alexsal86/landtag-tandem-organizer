import type { NoteWrite } from "./storage";

/**
 * Zustandsregeln des lokalen Ausgangskorbs (Audit QN-12).
 *
 * Die Regeln sind rein: Sie bekommen die gespeicherten Vorgänge und
 * entscheiden, was als Nächstes übertragen werden darf. Die dauerhafte
 * Speicherung und die atomare Vorgängerbestimmung bleiben in `storage.ts`.
 */

export type QueuedWriteInput = {
  note?: { id: string; title: string | null; content: string; revision?: number };
  title?: string | null;
  content?: string;
  color?: string | null;
  isPinned?: boolean;
  patch?: Record<string, unknown>;
};

/**
 * Baut den Vorgang für einen neuen lokalen Schreibwunsch. Anlegen, Bearbeiten
 * und Metadaten unterscheiden sich nur in `kind` und der Nutzlast; Titel und
 * Text einer Metadatenänderung stammen immer aus dem bekannten Notizstand.
 */
export function buildQueuedWrite(args: {
  input: QueuedWriteInput;
  noteId: string;
  scopeId: string;
  operationId: string;
  baseRevision?: number;
  createdAt: string;
}): NoteWrite {
  const { input, noteId, scopeId, operationId, baseRevision, createdAt } = args;
  const isPatch = input.patch !== undefined;
  return {
    id: operationId,
    scope: scopeId,
    noteId,
    kind: isPatch ? "patch" : input.note ? "edit" : "create",
    title: isPatch ? input.note?.title ?? null : input.title ?? null,
    content: isPatch ? input.note?.content ?? "" : input.content ?? "",
    ...(isPatch
      ? { patch: input.patch }
      : { color: input.color, isPinned: input.isPinned }),
    baseRevision,
    createdAt,
    status: "pending",
  };
}

/**
 * Ein Vorgang darf nur laufen, wenn er selbst wartet, nicht auf einen
 * Vorgänger wartet und keine andere Zeile derselben Notiz nicht mehr wartet.
 * So bleibt die Reihenfolge je Notiz erhalten, ohne die Ketten aller Notizen
 * gegenseitig zu blockieren.
 */
export function isWriteSendable(write: NoteWrite, writes: NoteWrite[]): boolean {
  return write.status === "pending"
    && !write.dependsOn
    && !writes.some(other => other.noteId === write.noteId && other.status !== "pending");
}

/**
 * Textkonflikte brauchen eine Entscheidung über den Text. Metadaten sind
 * feldweise und dürfen erneut versucht werden; fremde Arbeitsbereiche nie.
 */
export function canRetryWrite(write: NoteWrite, scopeId: string): boolean {
  return write.scope === scopeId
    && !(write.status === "conflict" && write.kind !== "patch");
}
