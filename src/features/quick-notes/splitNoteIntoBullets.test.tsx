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
  id: "source", user_id: "user", tenant_id: "tenant", revision: 2,
  title: "Liste", content: "<ul><li>Punkt eins</li><li>Punkt zwei</li></ul>",
  color: "#fff", is_pinned: false, priority_level: 2, created_at: "", updated_at: "",
};

let queue: ReturnType<typeof vi.fn>;
let patch: ReturnType<typeof vi.fn>;

function render() {
  const dialogs = {
    setConfirmRemoveDecision: vi.fn(), setConfirmDeleteTaskNote: vi.fn(),
    setMeetingSelectorOpen: vi.fn(), setNoteForMeeting: vi.fn(), setConfirmRemoveCaseItem: vi.fn(),
  } as unknown as ReturnType<typeof useQuickNoteDialogs>;
  const repository = {
    scope: { userId: "user", tenantId: "tenant" },
    queue, patch, getNotes: () => [],
  };
  const data = {
    repository,
    gateway: createQuickNoteGateway(repository as never),
  } as unknown as ReturnType<typeof useQuickNotesData>;
  return renderHook(() => useQuickNoteLinks(data, dialogs, { id: "user" } as User, { id: "tenant" } as Tenant));
}

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  queue = vi.fn()
    .mockResolvedValueOnce({ id: "new-1" })
    .mockResolvedValueOnce({ id: "new-2" });
  patch = vi.fn().mockResolvedValue(undefined);
});

describe("splitNoteIntoBullets", () => {
  it("legt jeden Punkt offline über den Ausgangskorb an, ohne direkten Tabellen-INSERT", async () => {
    const from = vi.spyOn(supabase, "from");
    const { result } = render();

    await act(async () => { await result.current.splitNoteIntoBullets(note); });

    expect(queue).toHaveBeenCalledTimes(2);
    expect(queue.mock.calls[0][0]).toEqual({ title: "Punkt eins", content: "Punkt eins", color: "#fff" });
    expect(queue.mock.calls[1][0]).toEqual({ title: "Punkt zwei", content: "Punkt zwei", color: "#fff" });
    // Neuanlage je Punkt, kein Bearbeitungsvorgang der Ausgangsnotiz.
    expect(queue.mock.calls.every(call => call[0].note === undefined)).toBe(true);
    expect(from).not.toHaveBeenCalled();
    expect(notify.success).toHaveBeenCalledOnce();
  });

  it("übernimmt die Prioritätsstufe als verkettete Metadatenänderung", async () => {
    const { result } = render();

    await act(async () => { await result.current.splitNoteIntoBullets(note); });

    expect(patch.mock.calls).toEqual([
      ["new-1", { priority_level: 2 }],
      ["new-2", { priority_level: 2 }],
    ]);
  });

  it("meldet ohne Aufzählung nur einen Hinweis und schreibt nichts", async () => {
    const { result } = render();

    await act(async () => {
      await result.current.splitNoteIntoBullets({ ...note, content: "<p>Nur ein Satz</p>" });
    });

    expect(queue).not.toHaveBeenCalled();
    expect(patch).not.toHaveBeenCalled();
    expect(notify.info).toHaveBeenCalledOnce();
  });

  it("nennt bei einem lokalen Fehler, wie viele Punkte bereits angelegt wurden", async () => {
    queue.mockReset();
    queue.mockResolvedValueOnce({ id: "new-1" }).mockRejectedValueOnce(new Error("Speicher voll"));
    const { result } = render();

    await act(async () => { await result.current.splitNoteIntoBullets(note); });

    expect(notify.error).toHaveBeenCalledWith("Aufteilen unvollständig: 1 von 2 Notizen wurden angelegt");
    expect(notify.success).not.toHaveBeenCalled();
    expect(patch).not.toHaveBeenCalled();
  });
});
