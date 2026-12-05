import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { User } from "@supabase/supabase-js";
import type { Tenant } from "@/hooks/useTenant";
import { useQuickNoteLinks } from "./useQuickNoteLinks";
import { createQuickNoteGateway } from "./gateway";
import { supabase } from "@/integrations/supabase/client";
import { notify } from "@/lib/notify";
import type { useQuickNotesData } from "./useQuickNotesData";
import type { useQuickNoteDialogs } from "./useQuickNoteDialogs";
import type { QuickNote } from "./types";

vi.mock("@/lib/notify", () => ({
  notify: { info: vi.fn(), error: vi.fn(), success: vi.fn(), actionError: vi.fn() },
}));

const note: QuickNote = {
  id: "note", user_id: "user", tenant_id: "tenant", revision: 3,
  title: "Titel", content: "<p>Text</p>", color: null, is_pinned: false,
  task_id: "task-1", decision_id: "decision-1", case_item_id: "case-1",
  created_at: "", updated_at: "",
};

let patch: ReturnType<typeof vi.fn>;
let sync: ReturnType<typeof vi.fn>;
let refreshNote: ReturnType<typeof vi.fn>;
let setMeetingPreview: ReturnType<typeof vi.fn>;
let writes: Array<{ noteId: string }>;
const dialogs = {
  setConfirmRemoveDecision: vi.fn(), setConfirmDeleteTaskNote: vi.fn(),
  setMeetingSelectorOpen: vi.fn(), setNoteForMeeting: vi.fn(), setConfirmRemoveCaseItem: vi.fn(),
};

function render() {
  const repository = {
    scope: { userId: "user", tenantId: "tenant" },
    patch, sync, refreshNote, setMeetingPreview, getNotes: () => [note],
    getSnapshot: () => ({ writes }),
  };
  const data = {
    repository,
    gateway: createQuickNoteGateway(repository as never),
  } as unknown as ReturnType<typeof useQuickNotesData>;
  return renderHook(() => useQuickNoteLinks(
    data,
    dialogs as unknown as ReturnType<typeof useQuickNoteDialogs>,
    { id: "user" } as User,
    { id: "tenant" } as Tenant,
  ));
}

beforeEach(() => {
  vi.clearAllMocks();
  writes = [];
  patch = vi.fn().mockResolvedValue(undefined);
  sync = vi.fn().mockResolvedValue(undefined);
  refreshNote = vi.fn().mockResolvedValue(undefined);
  setMeetingPreview = vi.fn().mockResolvedValue(undefined);
  vi.mocked(supabase.rpc).mockResolvedValue({ data: null, error: null } as never);
});

describe("note link metadata through repository.patch", () => {
  it("entfernt die Aufgabenverknüpfung über den Schreibpfad und meldet erst danach Erfolg", async () => {
    const { result } = render();

    await act(async () => { await result.current.removeTaskFromNote(note); });

    expect(patch).toHaveBeenCalledWith("note", { task_id: null });
    expect(notify.success).toHaveBeenCalledOnce();
    expect(dialogs.setConfirmDeleteTaskNote).toHaveBeenCalledWith(null);
    expect(supabase.from).not.toHaveBeenCalled();
    // refreshNote ist kein Teil des lokalen Commits mehr.
    expect(refreshNote).not.toHaveBeenCalled();
  });

  it("entfernt Beschluss- und Vorgangsverknüpfung über den Schreibpfad", async () => {
    const { result } = render();

    await act(async () => { await result.current.removeDecisionFromNote(note); });
    await act(async () => { await result.current.removeCaseItemFromNote(note); });

    expect(patch.mock.calls).toEqual([
      ["note", { decision_id: null }],
      ["note", { case_item_id: null }],
    ]);
    expect(dialogs.setConfirmRemoveDecision).toHaveBeenCalledWith(null);
    expect(dialogs.setConfirmRemoveCaseItem).toHaveBeenCalledWith(null);
  });

  it("pflegt Jour-fixe-Vormerkung und Sitzungsverknüpfung über den Schreibpfad", async () => {
    const { result } = render();

    await act(async () => { await result.current.markForNextJourFixe("note"); });
    await act(async () => { await result.current.removeFromJourFixeQueue("note"); });
    await act(async () => { await result.current.removeNoteFromMeeting("note"); });

    expect(patch.mock.calls).toEqual([
      ["note", { pending_for_jour_fixe: true }],
      ["note", { pending_for_jour_fixe: false }],
      ["note", { meeting_id: null, added_to_meeting_at: null }],
    ]);
    expect(supabase.from).not.toHaveBeenCalled();
  });

  it("weist eine Notiz dem Jour Fixe zu und schließt die Auswahl nur nach dem Commit", async () => {
    const { result } = render();

    await act(async () => { await result.current.addNoteToMeeting("note", "meeting-1", "Jour Fixe"); });

    expect(patch).toHaveBeenCalledOnce();
    const [, applied] = patch.mock.calls[0] as [string, Record<string, unknown>];
    expect(applied).toMatchObject({ meeting_id: "meeting-1", pending_for_jour_fixe: false });
    expect(typeof applied.added_to_meeting_at).toBe("string");
    expect(Number.isNaN(Date.parse(String(applied.added_to_meeting_at)))).toBe(false);
    expect(dialogs.setMeetingSelectorOpen).toHaveBeenCalledWith(false);
    expect(dialogs.setNoteForMeeting).toHaveBeenCalledWith(null);
  });

  it("setzt die eingebettete Sitzung sofort nach dem lokalen Commit, nicht erst nach dem Server-Sync", async () => {
    const { result } = render();

    await act(async () => { await result.current.addNoteToMeeting("note", "meeting-1", "Jour Fixe", "2026-12-10"); });

    // Die Erfolgsmeldung hängt nur am lokalen Patch …
    expect(notify.success).toHaveBeenCalledOnce();
    expect(sync).not.toHaveBeenCalled();
    // … und der Karten-Badge kennt Titel und Datum ohne Listenabruf.
    expect(setMeetingPreview).toHaveBeenCalledWith("note", { title: "Jour Fixe", meeting_date: "2026-12-10" });
    expect(refreshNote).not.toHaveBeenCalled();
  });

  it("entfernt die eingebettete Sitzung zusammen mit der Verknüpfung", async () => {
    const { result } = render();

    await act(async () => { await result.current.removeNoteFromMeeting("note"); });

    expect(setMeetingPreview).toHaveBeenCalledWith("note", null);
  });

  it("setzt keine eingebettete Sitzung, wenn der lokale Patch scheitert", async () => {
    patch.mockRejectedValueOnce(new Error("Notiz nicht gefunden"));
    const { result } = render();

    await act(async () => { await result.current.addNoteToMeeting("note", "meeting-1", "Jour Fixe", "2026-12-10"); });

    expect(setMeetingPreview).not.toHaveBeenCalled();
    expect(notify.success).not.toHaveBeenCalled();
  });

  it("meldet einen Fehler statt Erfolg, wenn der lokale Commit scheitert", async () => {
    patch.mockRejectedValueOnce(new Error("Notiz nicht gefunden"));
    const { result } = render();

    await act(async () => { await result.current.removeTaskFromNote(note); });

    expect(notify.success).not.toHaveBeenCalled();
    expect(notify.actionError).toHaveBeenCalledOnce();
    expect(dialogs.setConfirmDeleteTaskNote).not.toHaveBeenCalled();
  });

  it("lässt Aufgaben- und Vorgangserzeugung atomar über create_note_work laufen", async () => {
    const { result } = render();

    await act(async () => { await result.current.createTaskFromNote(note); });
    await act(async () => { await result.current.createCaseItemFromNote(note); });

    expect(vi.mocked(supabase.rpc).mock.calls).toEqual([
      ["create_note_work", { p_note_id: "note", p_kind: "task" }],
      ["create_note_work", { p_note_id: "note", p_kind: "case" }],
    ]);
    expect(patch).not.toHaveBeenCalled();
    expect(notify.success).toHaveBeenCalledTimes(2);
  });

  it("erzeugt nichts und meldet keinen Erfolg, solange die Notiz ungesendete Änderungen hat", async () => {
    writes = [{ noteId: "note" }];
    const { result } = render();

    await act(async () => { await result.current.createTaskFromNote(note); });

    expect(vi.mocked(supabase.rpc)).not.toHaveBeenCalled();
    expect(notify.success).not.toHaveBeenCalled();
    expect(notify.error).toHaveBeenCalledOnce();
  });
});
