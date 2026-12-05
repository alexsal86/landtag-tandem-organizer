/**
 * PostgREST-Doppel für den Schreibpfad der Quick Notes.
 *
 * Es nimmt die echten HTTP-Aufrufe des `@supabase/supabase-js`-Clients an
 * (`POST /rest/v1/rpc/<funktion>`, JSON-Objekt mit benannten Argumenten) und
 * beantwortet sie mit der Nutzlast, die PostgREST aus dem jsonb-Ergebnis der
 * SQL-RPC macht. Die Regeln sind die der Migrationen:
 *
 * - `save_quick_note` legt an (`revision` 0) oder schreibt Titel/Inhalt mit
 *   Revisionsvergleich; ein veralteter Stand ist `PT409`/`NOTE_CONFLICT`.
 * - Jede Inhaltsänderung legt vorher den alten Stand als Version ab.
 * - Die Vorgangskennung ist eine Quittung: dieselbe `p_operation_id` liefert
 *   denselben Stand zurück, ohne eine zweite Revision zu erzeugen.
 * - `update_quick_note` prüft die Feld-Whitelist und denselben Revisionsstand.
 * - Fehler tragen den PostgREST-Umschlag `{code, message, details, hint}`.
 *
 * Damit prüft der Integrationstest den Clientpfad bis zur HTTP-Grenze; die
 * SQL-Seite derselben Regeln prüft `scripts/verify-quick-notes-db.mjs` gegen
 * eine echte PostgreSQL-Engine (PGlite).
 */
import { createServer, type ServerResponse } from "node:http";

export type NoteRow = {
  id: string;
  tenant_id: string;
  user_id: string;
  title: string | null;
  content: string;
  color: string | null;
  color_full_card: boolean;
  is_pinned: boolean;
  priority_level: number;
  is_archived: boolean;
  pending_for_jour_fixe: boolean;
  created_at: string;
  updated_at: string;
  revision: number;
};

export type RpcCall = {
  path: string;
  method: string;
  apikey: string | undefined;
  args: Record<string, unknown>;
};

export type PostgrestRpcDouble = {
  url: string;
  calls: RpcCall[];
  notes: () => NoteRow[];
  versions: () => NoteRow[];
  receiptCount: () => number;
  /** Lässt den nächsten `save_quick_note`-Aufruf nach dem Commit ohne Antwort enden. */
  failNextSaveResponse: () => void;
  /** Simuliert eine Änderung von einem anderen Gerät. */
  bumpRevision: (noteId: string) => void;
  reset: () => void;
  close: () => Promise<void>;
};

/** Felder, die `update_quick_note` laut Live-Schema annehmen darf. */
const UPDATE_FIELDS = new Set([
  "added_to_meeting_at", "archived_at", "case_item_id", "category", "color", "color_full_card",
  "decision_archived_info", "decision_id", "deleted_at", "follow_up_date", "is_archived", "is_pinned",
  "jour_fixe_reserved_meeting_id", "meeting_archived_info", "meeting_id", "meeting_result",
  "pending_for_jour_fixe", "permanent_delete_at", "priority_level", "tags", "task_archived_info",
  "task_id", "topic_backlog_id",
]);

const now = () => new Date().toISOString();
const text = (value: unknown): string => (typeof value === "string" ? value : "");
const nullableText = (value: unknown): string | null => (typeof value === "string" ? value : null);
const number = (value: unknown): number | null => (typeof value === "number" ? value : null);
const flag = (value: unknown): boolean => value === true;

type RpcResult = { status: number; body: unknown };

const failure = (status: number, code: string, message: string): RpcResult => ({
  status, body: { code, message, details: null, hint: null },
});

const listOrder = (a: NoteRow, b: NoteRow) =>
  Number(b.is_pinned) - Number(a.is_pinned)
  || b.created_at.localeCompare(a.created_at)
  || b.id.localeCompare(a.id);

export async function startPostgrestRpcDouble(): Promise<PostgrestRpcDouble> {
  const notes = new Map<string, NoteRow>();
  const versions: NoteRow[] = [];
  const receipts = new Map<string, NoteRow>();
  const calls: RpcCall[] = [];
  let failSave = false;

  const save = (args: Record<string, unknown>): RpcResult => {
    const operationId = text(args.p_operation_id);
    const noteId = text(args.p_note_id);
    const tenantId = text(args.p_tenant_id);
    const receipt = receipts.get(operationId);
    if (receipt) return { status: 200, body: receipt };
    if (flag(args.p_create)) {
      const created: NoteRow = {
        id: noteId, tenant_id: tenantId, user_id: text(args.p_actor_id),
        title: nullableText(args.p_title), content: text(args.p_content), color: nullableText(args.p_color),
        color_full_card: false, is_pinned: flag(args.p_is_pinned), priority_level: 0,
        is_archived: false, pending_for_jour_fixe: false,
        created_at: now(), updated_at: now(), revision: 0,
      };
      notes.set(created.id, created);
      receipts.set(operationId, { ...created });
      return { status: 200, body: created };
    }
    const existing = notes.get(noteId);
    if (!existing || existing.tenant_id !== tenantId) return failure(403, "42501", "Keine Bearbeitungsberechtigung");
    const baseRevision = number(args.p_base_revision);
    if (baseRevision === null || baseRevision !== existing.revision) {
      return failure(409, "PT409", "NOTE_CONFLICT: Die Notiz wurde inzwischen geändert");
    }
    const title = nullableText(args.p_title);
    const content = text(args.p_content);
    if (existing.title !== title || existing.content !== content) {
      versions.push({ ...existing });
      existing.title = title;
      existing.content = content;
      existing.revision += 1;
      existing.updated_at = now();
    }
    receipts.set(operationId, { ...existing });
    return { status: 200, body: existing };
  };

  const update = (args: Record<string, unknown>): RpcResult => {
    const operationId = text(args.p_operation_id);
    const noteId = text(args.p_note_id);
    const patch = args.p_patch;
    if (!patch || typeof patch !== "object" || Array.isArray(patch)) {
      return failure(400, "22023", "Änderung muss ein JSON-Objekt sein");
    }
    const rejected = Object.keys(patch).filter(key => !UPDATE_FIELDS.has(key));
    if (rejected.length > 0) {
      return failure(400, "22023", `Nicht erlaubte Felder: ${rejected.join(", ")} (Inhalt nur über save_quick_note)`);
    }
    const receipt = receipts.get(operationId);
    if (receipt) return { status: 200, body: receipt };
    const existing = notes.get(noteId);
    if (!existing || existing.tenant_id !== text(args.p_tenant_id)) {
      return failure(403, "42501", "Keine Bearbeitungsberechtigung");
    }
    const baseRevision = number(args.p_base_revision);
    if (baseRevision === null || baseRevision !== existing.revision) {
      return failure(409, "PT409", "NOTE_CONFLICT: Die Notiz wurde inzwischen geändert");
    }
    Object.assign(existing, patch, { revision: existing.revision + 1, updated_at: now() });
    receipts.set(operationId, { ...existing });
    return { status: 200, body: existing };
  };

  const list = (args: Record<string, unknown>): RpcResult => {
    const tenantId = text(args.p_tenant_id);
    const noteId = nullableText(args.p_note_id);
    const rows = [...notes.values()]
      .filter(row => row.tenant_id === tenantId && (!noteId || row.id === noteId))
      .sort(listOrder);
    return { status: 200, body: rows };
  };

  const page = (args: Record<string, unknown>): RpcResult => {
    const tenantId = text(args.p_tenant_id);
    const limit = Math.min(200, Math.max(1, number(args.p_limit) ?? 50));
    const cursor = args.p_cursor;
    const cursorId = cursor && typeof cursor === "object" && !Array.isArray(cursor)
      ? text((cursor as Record<string, unknown>).id) : "";
    const rows = [...notes.values()].filter(row => row.tenant_id === tenantId).sort(listOrder);
    const start = cursorId ? rows.findIndex(row => row.id === cursorId) + 1 : 0;
    const pageRows = rows.slice(start, start + limit);
    const last = pageRows[pageRows.length - 1];
    const nextCursor = last && start + limit < rows.length
      ? { id: last.id, is_pinned: last.is_pinned, created_at: last.created_at } : null;
    return { status: 200, body: { notes: pageRows, next_cursor: nextCursor } };
  };

  const handlers: Record<string, (args: Record<string, unknown>) => RpcResult> = {
    save_quick_note: save, update_quick_note: update, list_quick_notes: list, list_quick_notes_page: page,
  };

  const send = (response: ServerResponse, result: RpcResult) => {
    response.writeHead(result.status, { "Content-Type": "application/json" });
    response.end(JSON.stringify(result.body));
  };

  const server = createServer((request, response) => {
    void (async () => {
      const chunks: Buffer[] = [];
      for await (const chunk of request) chunks.push(Buffer.from(chunk));
      const raw = Buffer.concat(chunks).toString("utf8");
      const args = raw ? JSON.parse(raw) as Record<string, unknown> : {};
      const path = request.url ?? "";
      calls.push({
        path, method: request.method ?? "",
        apikey: typeof request.headers.apikey === "string" ? request.headers.apikey : undefined,
        args,
      });
      const name = path.match(/^\/rest\/v1\/rpc\/([a-z_]+)$/)?.[1];
      const handler = name ? handlers[name] : undefined;
      if (!handler) { send(response, failure(404, "PGRST202", `Unbekannte RPC ${path}`)); return; }
      const result = handler(args);
      // Die Antwort geht verloren, nachdem die RPC committet hat: PostgREST hat
      // geschrieben, der Client sieht nur einen Netzwerkfehler.
      if (failSave && name === "save_quick_note") {
        failSave = false;
        send(response, failure(503, "PGRST000", "fetch failed"));
        return;
      }
      send(response, result);
    })().catch((error: unknown) => {
      send(response, failure(500, "XX000", error instanceof Error ? error.message : String(error)));
    });
  });

  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("PostgREST-Doppel konnte nicht binden");
  const url = `http://127.0.0.1:${address.port}`;

  return {
    url,
    calls,
    notes: () => [...notes.values()],
    versions: () => [...versions],
    receiptCount: () => receipts.size,
    failNextSaveResponse: () => { failSave = true; },
    bumpRevision: noteId => {
      const row = notes.get(noteId);
      if (row) { row.revision += 1; row.updated_at = now(); }
    },
    reset: () => { notes.clear(); versions.length = 0; receipts.clear(); calls.length = 0; failSave = false; },
    close: () => new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())),
  };
}
