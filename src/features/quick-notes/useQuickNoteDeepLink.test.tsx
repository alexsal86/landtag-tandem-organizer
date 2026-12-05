import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useQuickNoteDeepLink } from "./useQuickNoteDeepLink";
import type { QuickNote } from "./types";

const note = (id: string, revision = 1): QuickNote => ({
  id, tenant_id: "tenant", user_id: "user", revision,
  title: "Titel", content: "Inhalt", color: null, is_pinned: false,
  created_at: "2026-12-01T10:00:00Z", updated_at: "2026-12-01T10:00:00Z",
});

const flush = () => act(async () => { await Promise.resolve(); });

describe("useQuickNoteDeepLink", () => {
  it("lädt eine Notiz außerhalb der geladenen Seiten gezielt über ihre ID", async () => {
    const loadNote = vi.fn().mockResolvedValue(note("n1"));
    renderHook(() => useQuickNoteDeepLink({
      highlightId: "n1", notes: [note("n2")], loadNote, onMissing: vi.fn(),
    }));

    await flush();

    expect(loadNote).toHaveBeenCalledTimes(1);
    expect(loadNote).toHaveBeenCalledWith("n1");
  });

  it("lädt nicht, wenn die Notiz bereits in den Seiten liegt", async () => {
    const loadNote = vi.fn();
    renderHook(() => useQuickNoteDeepLink({
      highlightId: "n1", notes: [note("n1")], loadNote, onMissing: vi.fn(),
    }));

    await flush();

    expect(loadNote).not.toHaveBeenCalled();
  });

  it("lädt ein Ziel nur einmal, auch wenn sich die Liste neu rendert", async () => {
    const loadNote = vi.fn().mockResolvedValue(note("n1"));
    const { rerender } = renderHook(
      ({ notes }) => useQuickNoteDeepLink({ highlightId: "n1", notes, loadNote, onMissing: vi.fn() }),
      { initialProps: { notes: [] as QuickNote[] } },
    );

    await flush();
    rerender({ notes: [note("n2"), note("n3")] });
    await flush();

    expect(loadNote).toHaveBeenCalledTimes(1);
  });

  it("meldet ein fehlendes Ziel einmal, wenn die Berechtigung fehlt", async () => {
    const onMissing = vi.fn();
    renderHook(() => useQuickNoteDeepLink({
      highlightId: "fremd",
      notes: [],
      // Die Lese-RPC liefert für fremde Mandanten keinen Treffer (oder 42501).
      loadNote: vi.fn().mockResolvedValue(null),
      onMissing,
    }));

    await flush();

    expect(onMissing).toHaveBeenCalledTimes(1);
  });

  it("meldet auch einen abgewiesenen Lesezugriff, statt ewig zu warten", async () => {
    const onMissing = vi.fn();
    renderHook(() => useQuickNoteDeepLink({
      highlightId: "fremd",
      notes: [],
      loadNote: vi.fn().mockRejectedValue(Object.assign(new Error("Kein Zugriff auf diesen Mandanten"), { code: "42501" })),
      onMissing,
    }));

    await flush();

    expect(onMissing).toHaveBeenCalledTimes(1);
  });

  it("wartet bei langsamer Verbindung mit der Entscheidung auf die Antwort", async () => {
    let resolve: (value: QuickNote | null) => void = () => {};
    const pending = new Promise<QuickNote | null>(done => { resolve = done; });
    const onMissing = vi.fn();
    renderHook(() => useQuickNoteDeepLink({
      highlightId: "n1", notes: [], loadNote: vi.fn().mockReturnValue(pending), onMissing,
    }));

    await flush();
    expect(onMissing).not.toHaveBeenCalled();

    await act(async () => { resolve(note("n1")); await pending; });

    expect(onMissing).not.toHaveBeenCalled();
  });
});
