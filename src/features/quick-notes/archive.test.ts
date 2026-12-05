import { beforeEach, describe, expect, it } from "vitest";
import { mockSupabaseClient } from "@/test/mockSupabaseClient";
import {
  fetchNoteArchivePage,
  normalizeNoteArchiveQuery,
  parseNoteArchiveCursor,
  type NoteArchiveCursor,
} from "./archive";

const tenantId = "22222222-2222-4222-8222-222222222222";
const cursor: NoteArchiveCursor = {
  version: 1,
  bucket: "archive",
  q: "Plan",
  filter: "pinned",
  at: "2026-12-04T10:00:00Z",
  id: "11111111-1111-4111-8111-111111111111",
};
const item = {
  id: cursor.id,
  title: "Haushaltsplan",
  content: "<p>Archivierter <b>Plan</b></p>",
  color: null,
  is_pinned: true,
  revision: 7,
  user_id: "33333333-3333-4333-8333-333333333333",
  tenant_id: tenantId,
  created_at: "2026-11-01T10:00:00Z",
  updated_at: "2026-11-02T10:00:00Z",
  archived_at: "2026-11-03T10:00:00Z",
  deleted_at: null,
  permanent_delete_at: null,
};
const page = (bucket: "archive" | "trash" = "archive", next: unknown = null) => ({
  data: { items: [item], next_cursor: next, limit: 50, bucket },
  error: null,
});

describe("Archiv- und Papierkorb-Seiten", () => {
  beforeEach(() => mockSupabaseClient.reset());

  it("normalisiert den Suchbegriff wie die RPC", () => {
    expect(normalizeNoteArchiveQuery("  Plan  ")).toBe("Plan");
    expect(normalizeNoteArchiveQuery("   ")).toBe("");
  });

  it("fragt das Archiv mit Suche, Filter und ohne leeren Cursor ab", async () => {
    mockSupabaseClient.setRpcResult("list_quick_notes_archive", page());

    const result = await fetchNoteArchivePage("archive", tenantId, {
      query: "  Plan  ",
      filter: "pinned",
    });

    expect(mockSupabaseClient.rpcCalls).toHaveLength(1);
    expect(mockSupabaseClient.rpcCalls[0].fn).toBe("list_quick_notes_archive");
    expect(mockSupabaseClient.rpcCalls[0].params).toEqual({
      p_tenant_id: tenantId,
      p_query: "Plan",
      p_filter: "pinned",
      p_limit: 50,
    });
    expect(result.items[0]).toMatchObject({ id: item.id, is_pinned: true });
    expect(result.nextCursor).toBeNull();
  });

  it("fragt den Papierkorb mit gebundenem Cursor ab und übernimmt die nächste Seite", async () => {
    mockSupabaseClient.setRpcResult("list_quick_notes_trash", page("trash", { ...cursor, bucket: "trash", filter: "all", q: "" }));

    const result = await fetchNoteArchivePage("trash", tenantId, {
      filter: "all",
      cursor: { ...cursor, bucket: "trash", filter: "all", q: "" },
    });

    expect(mockSupabaseClient.rpcCalls[0].fn).toBe("list_quick_notes_trash");
    expect(mockSupabaseClient.rpcCalls[0].params).toMatchObject({
      p_tenant_id: tenantId,
      p_query: null,
      p_filter: "all",
      p_cursor: { ...cursor, bucket: "trash", filter: "all", q: "" },
    });
    expect(result.nextCursor).toMatchObject({ bucket: "trash", filter: "all", q: "" });
  });

  it("verwirft beschädigte oder an eine andere Abfrage gebundene Cursor", () => {
    expect(parseNoteArchiveCursor(cursor, { bucket: "archive", query: "Plan", filter: "pinned" })).toEqual(cursor);
    expect(parseNoteArchiveCursor({ ...cursor, filter: "all" }, { bucket: "archive", query: "Plan", filter: "pinned" })).toBeNull();
    expect(parseNoteArchiveCursor({ ...cursor, bucket: "trash" }, { bucket: "archive", query: "Plan", filter: "pinned" })).toBeNull();
    expect(parseNoteArchiveCursor({ ...cursor, q: "Schule" }, { bucket: "archive", query: "Plan", filter: "pinned" })).toBeNull();
    expect(parseNoteArchiveCursor({ ...cursor, at: "kein Datum" }, { bucket: "archive", query: "Plan", filter: "pinned" })).toBeNull();
    expect(parseNoteArchiveCursor({ ...cursor, id: "" }, { bucket: "archive", query: "Plan", filter: "pinned" })).toBeNull();
    expect(parseNoteArchiveCursor({ ...cursor, version: 2 }, { bucket: "archive", query: "Plan", filter: "pinned" })).toBeNull();
    expect(parseNoteArchiveCursor(null, { bucket: "archive", query: "Plan", filter: "pinned" })).toBeNull();
  });

  it("meldet RPC-Fehler weiter, statt eine leere Seite vorzutäuschen", async () => {
    mockSupabaseClient.setRpcResult("list_quick_notes_archive", { data: null, error: new Error("Kein Zugriff") });

    await expect(fetchNoteArchivePage("archive", tenantId)).rejects.toThrow("Kein Zugriff");
  });
});
