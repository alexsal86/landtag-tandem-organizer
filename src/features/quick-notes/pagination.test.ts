import { describe, expect, it, vi } from "vitest";
import {
  NotePagination,
  appendNotePage,
  noteCursorOf,
  parseNoteCursor,
  type NoteCursor,
  type NotePageSlice,
} from "./pagination";
import type { QuickNote } from "./types";

const note = (id: string, createdAt = "2026-11-04T10:00:00Z"): QuickNote => ({
  id,
  tenant_id: "tenant",
  user_id: "user",
  revision: 1,
  title: id,
  content: "",
  color: null,
  is_pinned: false,
  created_at: createdAt,
  updated_at: createdAt,
});

const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(res => { resolve = res; });
  return { promise, resolve };
};

describe("cursor helpers", () => {
  it("liest den Sortierschlüssel einer Zeile und weist ungültige Cursor ab", () => {
    expect(noteCursorOf({ id: "a", created_at: "2026-11-04T10:00:00Z", is_pinned: 1 })).toEqual({
      id: "a", created_at: "2026-11-04T10:00:00Z", is_pinned: true,
    });
    expect(parseNoteCursor({ id: "a", created_at: "2026-11-04T10:00:00Z", is_pinned: false }))
      .toEqual({ id: "a", created_at: "2026-11-04T10:00:00Z", is_pinned: false });
    expect(parseNoteCursor({ id: "a", created_at: "kein datum", is_pinned: false })).toBeNull();
    expect(parseNoteCursor({ id: 1, created_at: "2026-11-04T10:00:00Z", is_pinned: false })).toBeNull();
    expect(parseNoteCursor(null)).toBeNull();
  });

  it("hängt Seiten ohne doppelte IDs an", () => {
    expect(appendNotePage([note("a"), note("b")], [note("b"), note("c")]).map(item => item.id))
      .toEqual(["a", "b", "c"]);
  });
});

describe("NotePagination", () => {
  const cursor: NoteCursor = { is_pinned: false, created_at: "2026-11-04T09:00:00Z", id: "b" };

  it("lädt zuerst eine Seite und merkt sich Cursor und hasMore", async () => {
    const pager = new NotePagination();
    const fetchPage = vi.fn(async (): Promise<NotePageSlice> => ({ notes: [note("a"), note("b")], nextCursor: cursor }));

    const notes = await pager.reload(fetchPage);

    expect(fetchPage).toHaveBeenCalledWith(null, undefined);
    expect(notes.map(item => item.id)).toEqual(["a", "b"]);
    expect(pager).toMatchObject({ pages: 1, cursor, hasMore: true });
  });

  it("lädt die nächste Seite hinter dem Cursor und zählt die Seite", async () => {
    const pager = new NotePagination();
    pager.reload(vi.fn(async () => ({ notes: [note("a")], nextCursor: cursor })));
    await Promise.resolve();
    const fetchPage = vi.fn(async (): Promise<NotePageSlice> => ({ notes: [note("c")], nextCursor: null }));

    const page = await pager.advance(fetchPage);

    expect(fetchPage).toHaveBeenCalledWith(cursor, undefined);
    expect(page?.notes.map(item => item.id)).toEqual(["c"]);
    expect(pager).toMatchObject({ pages: 2, cursor: null, hasMore: false });
    await expect(pager.advance(fetchPage)).resolves.toBeNull();
    expect(fetchPage).toHaveBeenCalledTimes(1);
  });

  it("holt beim Neuladen so viele Seiten wie geladen und verliert keine Seite", async () => {
    const pager = new NotePagination();
    await pager.reload(vi.fn(async () => ({ notes: [note("a")], nextCursor: cursor })));
    await pager.advance(vi.fn(async () => ({ notes: [note("b")], nextCursor: null })));
    const fetchPage = vi.fn(async (current: NoteCursor | null): Promise<NotePageSlice> =>
      current
        ? { notes: [note("b")], nextCursor: null }
        : { notes: [note("a")], nextCursor: cursor });

    const notes = await pager.reload(fetchPage);

    expect(fetchPage.mock.calls.map(call => call[0])).toEqual([null, cursor]);
    expect(notes.map(item => item.id)).toEqual(["a", "b"]);
    expect(pager).toMatchObject({ pages: 2, hasMore: false });
  });

  it("lässt Nachladen auf ein laufendes Neuladen warten", async () => {
    const pager = new NotePagination();
    const loading = deferred<NotePageSlice>();
    const fetchPage = vi.fn()
      .mockReturnValueOnce(loading.promise)
      .mockResolvedValueOnce({ notes: [note("b")], nextCursor: null });
    const reading = pager.runExclusive(() => pager.reload(fetchPage));
    const more = pager.runExclusive(() => pager.advance(fetchPage));

    await vi.waitFor(() => expect(fetchPage).toHaveBeenCalledTimes(1));
    await Promise.resolve();
    expect(fetchPage).toHaveBeenCalledTimes(1);

    loading.resolve({ notes: [note("a")], nextCursor: cursor });
    await reading;
    await more;

    expect(fetchPage).toHaveBeenCalledTimes(2);
    expect(fetchPage.mock.calls[1][0]).toEqual(cursor);
  });

  it("behält nach einem abgebrochenen Neuladen den letzten guten Stand", async () => {
    const pager = new NotePagination();
    await pager.reload(vi.fn(async () => ({ notes: [note("a")], nextCursor: cursor })));
    await pager.advance(vi.fn(async () => ({ notes: [note("b")], nextCursor: null })));

    await expect(pager.reload(vi.fn(async () => { throw new TypeError("Failed to fetch"); })))
      .rejects.toThrow("Failed to fetch");

    expect(pager).toMatchObject({ pages: 2, cursor: null, hasMore: false });
  });
});
