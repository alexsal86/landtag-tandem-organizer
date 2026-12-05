import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useQuickNotes } from "./useQuickNotes";
import { createQuickNoteGateway } from "@/features/quick-notes/gateway";
import type { QuickNotesRepository } from "@/features/quick-notes/repository";
import type { QuickNote } from "@/components/shared/QuickNotesList";

const mocks = vi.hoisted(() => ({
  user: { id: "owner" }, rpc: vi.fn(), error: vi.fn(), success: vi.fn(), forgetDraft: vi.fn(),
}));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: mocks.user }) }));
vi.mock("@/hooks/useTenant", () => ({ useTenant: () => ({ currentTenant: { id: "tenant" } }) }));
vi.mock("@/lib/notify", () => ({ notify: { error: mocks.error, actionError: mocks.error, success: mocks.success } }));
vi.mock("@/utils/debugConsole", () => ({ debugConsole: { error: vi.fn() } }));
vi.mock("@/integrations/supabase/client", () => {
  const query = {
    select: () => query, eq: () => query, is: () => query, order: () => query,
    then: (resolve: (value: { data: never[]; error: null }) => unknown) => Promise.resolve(resolve({ data: [], error: null })),
  };
  const channel = { on: () => channel, subscribe: () => channel };
  return { supabase: { from: () => query, channel: () => channel, removeChannel: vi.fn(), rpc: mocks.rpc } };
});
vi.mock("@/features/quick-notes/useQuickNotesData", () => ({
  useQuickNotesData: () => {
    const repository = {
      scope: { userId: "owner", tenantId: "tenant" },
      getSnapshot: () => ({ writes: [] }), removeCachedNote: vi.fn(), forgetEditorDraft: mocks.forgetDraft, getNotes: () => [],
    };
    return {
      notes: [], loading: false, loadNotes: vi.fn(), patchNote: vi.fn(), loadNote: vi.fn(),
      repository,
      // Löschen läuft seit QN-11 durch das Gateway.
      gateway: createQuickNoteGateway(repository as unknown as QuickNotesRepository),
    };
  },
}));
const note: QuickNote = {
  id: "note", user_id: "owner", title: "Titel", content: "Inhalt", color: null,
  created_at: "", updated_at: "", is_pinned: false,
  task_id: "task", decision_id: "decision", case_item_id: "case", meeting_id: "meeting",
};
// useQuickNoteSearch nutzt den Query-Client auch ohne Suchbegriff (enabled:false).
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
);
beforeEach(() => { vi.clearAllMocks(); localStorage.clear(); });

describe("deleting linked notes", () => {
  it("resets all linked-object choices each time a deletion dialog opens", async () => {
    const { result } = renderHook(() => useQuickNotes(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    act(() => {
      result.current.setDeleteLinkedTask(true);
      result.current.setDeleteLinkedDecision(true);
      result.current.setDeleteLinkedCaseItem(true);
      result.current.setDeleteLinkedMeeting(true);
    });
    act(() => result.current.handleDeleteWithConfirmation(note));
    expect(result.current.deleteLinkedTask).toBe(false);
    expect(result.current.deleteLinkedDecision).toBe(false);
    expect(result.current.deleteLinkedCaseItem).toBe(false);
    expect(result.current.deleteLinkedMeeting).toBe(false);
  });

  it("keeps the dialog and selection on database failure and reports the actual error", async () => {
    mocks.rpc.mockResolvedValue({ error: { message: "Keine Berechtigung für Aufgabe" } });
    const { result } = renderHook(() => useQuickNotes(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    act(() => result.current.handleDeleteWithConfirmation(note));
    act(() => result.current.setDeleteLinkedTask(true));
    await act(() => result.current.handleDeleteNoteWithLinks());
    expect(result.current.confirmDeleteLinkedNote).toEqual(note);
    expect(result.current.deleteLinkedTask).toBe(true);
    expect(result.current.deletingLinkedNote).toBe(false);
    expect(mocks.error).toHaveBeenCalledWith(expect.stringContaining("Keine Berechtigung für Aufgabe"));
    expect(mocks.success).not.toHaveBeenCalled();
  });

  it("blocks duplicate submits while awaiting confirmation and closes only after success", async () => {
    let finish!: (value: { error: null }) => void;
    mocks.rpc.mockReturnValue(new Promise(resolve => { finish = resolve; }));
    const { result } = renderHook(() => useQuickNotes(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    act(() => result.current.handleDeleteWithConfirmation(note));
    let request!: Promise<void>;
    act(() => { request = result.current.handleDeleteNoteWithLinks(); });
    expect(result.current.deletingLinkedNote).toBe(true);
    await act(() => result.current.handleDeleteNoteWithLinks());
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
    expect(result.current.confirmDeleteLinkedNote).toEqual(note);
    await act(async () => { finish({ error: null }); await request; });
    expect(result.current.confirmDeleteLinkedNote).toBeNull();
    expect(result.current.deletingLinkedNote).toBe(false);
    expect(mocks.success).toHaveBeenCalledOnce();
    expect(mocks.forgetDraft).toHaveBeenCalledWith(note.id);
  });
});
