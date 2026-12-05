import { beforeEach, describe, expect, it, vi } from "vitest";
import { supabase } from "@/integrations/supabase/client";
import { createQuickNoteGateway } from "./gateway";
import type { QuickNotesRepository } from "./repository";
import type { QuickNote } from "./types";

type Call = { method: string; args: unknown[] };
let calls: Call[];

function builder(result: { data: unknown; error: unknown }) {
  const chain: Record<string, unknown> = {};
  for (const method of ["update", "eq", "is", "select", "order", "not"]) {
    chain[method] = (...args: unknown[]) => { calls.push({ method, args }); return chain; };
  }
  chain.then = (resolve: (value: unknown) => unknown) => resolve(result);
  return chain;
}

const note: QuickNote = {
  id: "note", user_id: "user", tenant_id: "tenant", revision: 7,
  title: "Alt", content: "<p>Alt</p>", color: null, is_pinned: false,
  is_archived: true, created_at: "", updated_at: "",
};
const scope = { userId: "user", tenantId: "tenant" };

function gateway() {
  const repository = {
    queue: vi.fn().mockResolvedValue({ id: "note" }),
    patch: vi.fn().mockResolvedValue(undefined),
    forgetEditorDraft: vi.fn(),
  };
  return { repository, gateway: createQuickNoteGateway(repository as unknown as QuickNotesRepository) };
}

beforeEach(() => { calls = []; vi.clearAllMocks(); });

describe("quick note gateway", () => {

  it("schreibt Text über den lokalen Ausgangskorb", async () => {
    const { repository, gateway: gw } = gateway();

    await gw.saveText({ title: "Titel", content: "<p>Text</p>" });

    expect(repository.queue).toHaveBeenCalledWith({ title: "Titel", content: "<p>Text</p>" });
  });

  it("ändert Metadaten über den Schreibpfad und reicht die Revision mit", async () => {
    const { repository, gateway: gw } = gateway();

    await gw.patchMetadata("note", { is_pinned: true }, note);

    expect(repository.patch).toHaveBeenCalledWith("note", { is_pinned: true }, note);
  });

  it("stellt eine archivierte Notiz über den zentralen Schreibpfad wieder her", async () => {
    const { repository, gateway: gw } = gateway();

    await gw.restoreArchived(note);

    expect(repository.patch).toHaveBeenCalledWith("note", { is_archived: false, archived_at: null }, note);
    expect(supabase.from).not.toHaveBeenCalled();
  });

  it("reicht Fehler des Schreibpfads weiter, statt Erfolg zu melden", async () => {
    const { repository, gateway: gw } = gateway();
    repository.patch.mockRejectedValueOnce(new Error("Notiz nicht gefunden"));

    await expect(gw.restoreArchived(note)).rejects.toThrow("Notiz nicht gefunden");
  });

  it("erzeugt Aufgabe oder Vorgang atomar über create_note_work", async () => {
    vi.mocked(supabase.rpc).mockResolvedValue({ data: null, error: null } as never);
    const { gateway: gw } = gateway();

    await gw.createWork("note", "task");
    await gw.createWork("note", "case");

    expect(vi.mocked(supabase.rpc).mock.calls).toEqual([
      ["create_note_work", { p_note_id: "note", p_kind: "task" }],
      ["create_note_work", { p_note_id: "note", p_kind: "case" }],
    ]);

    vi.mocked(supabase.rpc).mockResolvedValue({ data: null, error: { message: "Bitte synchronisieren" } } as never);
    await expect(gw.createWork("note", "task")).rejects.toEqual({ message: "Bitte synchronisieren" });
  });

  it("löscht mit Verknüpfungen über die atomare RPC", async () => {
    vi.mocked(supabase.rpc).mockResolvedValue({ data: null, error: null } as never);
    const { gateway: gw } = gateway();

    await gw.deleteWithLinks("note", {
      deleteTask: true, deleteDecision: false, archiveCaseItem: true, removeMeeting: false,
    });

    expect(vi.mocked(supabase.rpc)).toHaveBeenCalledWith("delete_quick_note_with_links", {
      p_note_id: "note", p_delete_task: true, p_delete_decision: false,
      p_archive_case_item: true, p_remove_meeting: false,
    });

    vi.mocked(supabase.rpc).mockResolvedValue({ data: null, error: { message: "Kein Zugriff" } } as never);
    await expect(gw.deleteWithLinks("note", {
      deleteTask: false, deleteDecision: false, archiveCaseItem: false, removeMeeting: false,
    })).rejects.toEqual({ message: "Kein Zugriff" });
  });

  it("löscht endgültig nur über die Purge-RPC und reicht Fehler weiter", async () => {
    vi.mocked(supabase.rpc).mockResolvedValue({ data: null, error: null } as never);
    const { repository, gateway: gw } = gateway();

    await gw.purge("note");
    expect(vi.mocked(supabase.rpc)).toHaveBeenCalledWith("purge_quick_note_with_links", { p_note_id: "note" });
    // Die lokale Entwurfsentwertung folgt erst der bestätigten RPC.
    expect(repository.forgetEditorDraft).toHaveBeenCalledWith("note");

    vi.mocked(supabase.rpc).mockResolvedValue({ data: null, error: { message: "Nur eigene Notizen" } } as never);
    await expect(gw.purge("note")).rejects.toEqual({ message: "Nur eigene Notizen" });
    expect(repository.forgetEditorDraft).toHaveBeenCalledTimes(1);
  });

  it("entwertet den Editor-Entwurf erst nach bestätigter Löschung mit Verknüpfungen", async () => {
    vi.mocked(supabase.rpc).mockResolvedValue({ data: null, error: null } as never);
    const { repository, gateway: gw } = gateway();

    await gw.deleteWithLinks("note", {
      deleteTask: false, deleteDecision: false, archiveCaseItem: false, removeMeeting: false,
    });
    expect(repository.forgetEditorDraft).toHaveBeenCalledWith("note");

    vi.mocked(supabase.rpc).mockResolvedValue({ data: null, error: { message: "Kein Zugriff" } } as never);
    await expect(gw.deleteWithLinks("note", {
      deleteTask: false, deleteDecision: false, archiveCaseItem: false, removeMeeting: false,
    })).rejects.toEqual({ message: "Kein Zugriff" });
    expect(repository.forgetEditorDraft).toHaveBeenCalledTimes(1);
  });

  it("stellt eine Papierkorb-Notiz mit Eigentümer- und Mandantenfilter wieder her", async () => {
    vi.mocked(supabase.from).mockReturnValue(builder({ data: [{ id: "note" }], error: null }) as never);
    const { gateway: gw } = gateway();

    await expect(gw.restoreTrashed("note", scope)).resolves.toBe(true);

    const update = calls.find(call => call.method === "update");
    expect(update?.args[0]).toEqual({ deleted_at: null, permanent_delete_at: null });
    expect(calls.filter(call => call.method === "eq").map(call => call.args)).toEqual([
      ["id", "note"], ["user_id", "user"], ["tenant_id", "tenant"],
    ]);
    expect(calls.filter(call => call.method === "select").map(call => call.args)).toEqual([["id"]]);
  });

  it("meldet keinen Erfolg, wenn keine Zeile wiederhergestellt wurde", async () => {
    vi.mocked(supabase.from).mockReturnValue(builder({ data: [], error: null }) as never);
    const { gateway: gw } = gateway();

    await expect(gw.restoreTrashed("note", scope)).resolves.toBe(false);
  });

  it("ändert die Löschfrist nur für eigene Notizen im Mandanten und prüft die Zeile", async () => {
    vi.mocked(supabase.from).mockReturnValue(builder({ data: [{ id: "note" }], error: null }) as never);
    const { gateway: gw } = gateway();

    await expect(gw.changeDeleteDeadline("note", new Date("2026-12-24T10:00:00.000Z"), scope)).resolves.toBe(true);

    const update = calls.find(call => call.method === "update");
    expect(update?.args[0]).toEqual({ permanent_delete_at: "2026-12-24T10:00:00.000Z" });
    expect(calls.filter(call => call.method === "eq").map(call => call.args)).toEqual([
      ["id", "note"], ["user_id", "user"], ["tenant_id", "tenant"],
    ]);
  });

  it("meldet keinen Erfolg, wenn die Löschfrist keine Zeile getroffen hat", async () => {
    vi.mocked(supabase.from).mockReturnValue(builder({ data: [], error: null }) as never);
    const { gateway: gw } = gateway();

    await expect(gw.changeDeleteDeadline("note", new Date("2026-12-24T10:00:00.000Z"), scope)).resolves.toBe(false);
  });

  it("wirft den Datenbankfehler beim Ändern der Löschfrist weiter", async () => {
    vi.mocked(supabase.from).mockReturnValue(builder({ data: null, error: { message: "Kein Zugriff" } }) as never);
    const { gateway: gw } = gateway();

    await expect(gw.changeDeleteDeadline("note", new Date(), scope)).rejects.toEqual({ message: "Kein Zugriff" });
  });
});
