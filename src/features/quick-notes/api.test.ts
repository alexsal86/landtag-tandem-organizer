import { describe, expect, it } from "vitest";
import { mockSupabaseClient } from "@/test/mockSupabaseClient";
import { sendWrite } from "./api";
import type { NoteWrite } from "./storage";

const row = {
  id: "11111111-1111-4111-8111-111111111111",
  tenant_id: "22222222-2222-4222-8222-222222222222",
  user_id: "33333333-3333-4333-8333-333333333333",
  revision: 5,
  title: "Titel",
  content: "Text",
  color: null,
  is_pinned: true,
  created_at: "2026-12-04T10:00:00Z",
  updated_at: "2026-12-04T10:00:00Z",
};

const write: NoteWrite = {
  id: "44444444-4444-4444-8444-444444444444",
  scope: `${row.user_id}:${row.tenant_id}`,
  noteId: row.id,
  kind: "create",
  title: "Titel",
  content: "Text",
  color: null,
  isPinned: true,
  createdAt: "2026-12-04T10:00:00Z",
  status: "pending",
};

const scope = { tenantId: row.tenant_id, userId: row.user_id };
const paramsOf = (index = 0) => mockSupabaseClient.rpcCalls[index].params as Record<string, unknown>;

describe("save_quick_note RPC-Nutzlast", () => {
  it("sendet p_is_pinned in der Schreibweise der Datenbankfunktion", async () => {
    mockSupabaseClient.setRpcResult("save_quick_note", { data: row, error: null });

    await sendWrite(scope, write);

    expect(mockSupabaseClient.rpcCalls).toHaveLength(1);
    expect(mockSupabaseClient.rpcCalls[0].fn).toBe("save_quick_note");
    const params = paramsOf();
    expect(params.p_is_pinned).toBe(true);
    expect(params.p_create).toBe(true);
    expect(params.p_base_revision).toBeNull();
    expect(params).not.toHaveProperty("p_isPinned");
  });

  it("überträgt beim Bearbeiten den geladenen Basisstand als Revisionsnummer", async () => {
    mockSupabaseClient.setRpcResult("save_quick_note", { data: row, error: null });

    await sendWrite(scope, { ...write, kind: "edit", baseRevision: 4, color: "#ffffff" });

    const params = paramsOf();
    expect(params.p_create).toBe(false);
    expect(params.p_base_revision).toBe(4);
    expect(params.p_color).toBe("#ffffff");
  });

  it("überträgt NULL-Titel und NULL-Farbe als null, nicht als leeren String", async () => {
    mockSupabaseClient.setRpcResult("save_quick_note", { data: { ...row, title: null, color: null }, error: null });

    await sendWrite(scope, { ...write, title: null, color: null });

    const params = paramsOf();
    expect(params.p_title).toBeNull();
    expect(params.p_color).toBeNull();
  });

  it("füllt fehlende Angaben mit den Standardwerten der Datenbankfunktion", async () => {
    mockSupabaseClient.setRpcResult("save_quick_note", { data: { ...row, is_pinned: false }, error: null });

    await sendWrite(scope, { ...write, isPinned: undefined, color: undefined });

    const params = paramsOf();
    expect(params.p_is_pinned).toBe(false);
    expect(params.p_color).toBeNull();
    expect(params.p_base_revision).toBeNull();
  });
});
