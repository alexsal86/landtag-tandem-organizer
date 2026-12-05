import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { QuickNotesRepository, notesKey, overlayWrites } from "./repository";
import type { QuickNote } from "./types";
import type { NoteWrite } from "./storage";
import { noteStorage, releasedSuccessors } from "./storage";
import { fetchNotes, fetchNotesPage, sendWrite } from "./api";
import { describeNoteWrite } from "./syncStatus";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), channel: vi.fn(), removeChannel: vi.fn() }));
vi.mock("./storage", async importOriginal => {
  const actual = await importOriginal<typeof import("./storage")>();
  return {
    ...actual,
    noteStorage: { writes: vi.fn(), putWrite: vi.fn(), completeWrite: vi.fn(), deleteWrite: vi.fn(), readSnapshot: vi.fn(), writeSnapshot: vi.fn(), removeSnapshot: vi.fn() },
  };
});
vi.mock("./api", () => ({ fetchNotes: vi.fn(), fetchNotesPage: vi.fn(), sendWrite: vi.fn(), parseNote: (value: unknown) => value, isNetworkError: (error: unknown) => error instanceof TypeError }));
vi.mock("@/integrations/supabase/client", () => {
  const query = { update: () => query, eq: () => query, select: () => query, single: mocks.single };
  return { supabase: { from: () => query, rpc: mocks.rpc, channel: mocks.channel, removeChannel: mocks.removeChannel } };
});
const scope = { userId: "user", tenantId: "tenant" };
const base: QuickNote = { id: "note", tenant_id: "tenant", user_id: "user", revision: 4, title: "Titel", content: "Original", color: null, is_pinned: false, created_at: "2026-11-04T10:00:00Z", updated_at: "2026-11-04T10:00:00Z" };
let writes: Map<string, NoteWrite>;
let snapshots: Map<string, QuickNote[]>;
let connected: boolean;
let client: QueryClient;
let repo: QuickNotesRepository;
const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value));
beforeEach(() => {
  vi.clearAllMocks(); connected = false; writes = new Map(); snapshots = new Map();
  vi.spyOn(navigator, "onLine", "get").mockImplementation(() => connected);
  vi.mocked(noteStorage.writes).mockImplementation(async key => [...writes.values()].filter(write => write.scope === key));
  vi.mocked(noteStorage.putWrite).mockImplementation(async write => { writes.set(write.id, clone(write)); });
  vi.mocked(noteStorage.deleteWrite).mockImplementation(async id => {
    const discarded = writes.get(id);
    writes.delete(id);
    if (discarded) for (const successor of releasedSuccessors([...writes.values()], discarded)) writes.set(successor.id, successor);
  });
  vi.mocked(noteStorage.completeWrite).mockImplementation(async (write, revision) => {
    for (const next of writes.values()) if (next.dependsOn === write.id) writes.set(next.id, { ...next, dependsOn: undefined, baseRevision: revision });
    writes.delete(write.id);
  });
  vi.mocked(noteStorage.readSnapshot).mockImplementation(async key => snapshots.get(key));
  vi.mocked(noteStorage.writeSnapshot).mockImplementation(async (key, notes) => { snapshots.set(key, clone(notes)); });
  vi.mocked(noteStorage.removeSnapshot).mockImplementation(async key => { snapshots.delete(key); });
  vi.mocked(fetchNotes).mockResolvedValue([base]);
  vi.mocked(fetchNotesPage).mockResolvedValue({ notes: [base], nextCursor: null });
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(notesKey(scope), [base]);
  repo = new QuickNotesRepository(scope, client);
  const channel = { on: vi.fn().mockReturnThis(), subscribe: vi.fn().mockReturnThis() };
  mocks.channel.mockReturnValue(channel);
});

describe("offline notes and sync", () => {
  it("commits a new note locally before returning and restores it after a fresh repository mounts", async () => {
    const created = await repo.queue({ title: "Unterwegs", content: "Im Funkloch" });
    await repo.sync();
    expect(sendWrite).not.toHaveBeenCalled();
    expect(writes.size).toBe(1);
    expect(repo.getNotes().find(note => note.id === created.id)?.sync_status).toBe("pending");
    const fresh = new QuickNotesRepository(scope, new QueryClient());
    expect((await fresh.read()).find(note => note.id === created.id)?.content).toBe("Im Funkloch");
  });
  it("keeps the editor's draft when the durable local commit fails", async () => {
    vi.mocked(noteStorage.putWrite).mockRejectedValueOnce(new Error("QuotaExceeded"));
    await expect(repo.queue({ title: "Entwurf", content: "Nicht verlieren" })).rejects.toThrow("QuotaExceeded");
    expect(repo.getNotes()).toEqual([base]); expect(sendWrite).not.toHaveBeenCalled();
  });
  it("reuses operation and note IDs after an uncertain transport failure", async () => {
    const created = await repo.queue({ title: "Einmal", content: "Text" }); await repo.sync();
    connected = true;
    vi.mocked(sendWrite).mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await repo.sync();
    expect(writes.size).toBe(1);
    const operation = [...writes.values()][0];
    vi.mocked(sendWrite).mockResolvedValueOnce({ ...base, id: created.id, revision: 0, content: "Text" });
    await repo.sync();
    expect(vi.mocked(sendWrite).mock.calls[0][1].id).toBe(operation.id);
    expect(vi.mocked(sendWrite).mock.calls[1][1].id).toBe(operation.id);
    expect(writes.size).toBe(0);
    expect(repo.getNotes().filter(note => note.id === created.id)).toHaveLength(1);
  });
  it("rebases consecutive offline edits only after their predecessor is acknowledged", async () => {
    await repo.queue({ note: base, title: base.title, content: "Erster Stand" }); await repo.sync();
    await repo.queue({ note: repo.getNotes()[0], title: base.title, content: "Zweiter Stand" }); await repo.sync();
    expect(repo.getNotes()[0].content).toBe("Zweiter Stand");
    connected = true;
    vi.mocked(sendWrite).mockImplementation(async (_scope, write) => ({ ...base, content: write.content, revision: (write.baseRevision ?? -1) + 1 }));
    await repo.sync();
    expect(vi.mocked(sendWrite).mock.calls.map(call => call[1].baseRevision)).toEqual([4,5]);
    expect(repo.getNotes()[0].revision).toBe(6); expect(writes.size).toBe(0);
  });
  it("rebases through this device's acknowledged saves, but never through unrelated remote revisions", async () => {
    await repo.queue({ note: base, title: base.title, content: "Own edit" }); await repo.sync();
    connected = true;
    vi.mocked(sendWrite).mockImplementation(async (_scope, write) => ({ ...base, content: write.content, revision: (write.baseRevision ?? -1) + 1 }));
    await repo.sync();
    connected = false;
    await repo.queue({ note: base, title: base.title, content: "Own next edit" }); await repo.sync();
    expect([...writes.values()][0].baseRevision).toBe(5);
    connected = true; await repo.sync();
    client.setQueryData(notesKey(scope), [{ ...base, revision: 20, content: "Unrelated remote edit" }]);
    connected = false;
    await repo.queue({ note: base, title: base.title, content: "Stale editor" }); await repo.sync();
    expect([...writes.values()][0].baseRevision).toBe(6);
  });
  it("preserves conflicting text and offers a durable copy instead of overwriting the server", async () => {
    await repo.queue({ note: base, title: base.title, content: "Mein lokaler Text" }); await repo.sync();
    connected = true;
    vi.mocked(sendWrite).mockRejectedValue({ message: "NOTE_CONFLICT: Die Notiz wurde inzwischen geändert" });
    await repo.sync();
    expect(repo.getSnapshot().writes[0].status).toBe("conflict");
    expect(repo.getNotes()[0].content).toBe("Mein lokaler Text");
    connected = false;
    await repo.rescue(repo.getSnapshot().writes[0]);
    expect([...writes.values()]).toHaveLength(1);
    expect([...writes.values()][0].kind).toBe("create");
    expect([...writes.values()][0].noteId).not.toBe(base.id);
    expect([...writes.values()][0].content).toBe("Mein lokaler Text");
  });
  it("reads the server snapshot without applying it over the local conflict", async () => {
    connected = true;
    vi.mocked(fetchNotes).mockResolvedValueOnce([{ ...base, revision: 8, content: "Serverstand" }]);

    const snapshot = await repo.serverSnapshot(base.id);

    expect(snapshot?.content).toBe("Serverstand");
    expect(repo.getNotes()[0].content).toBe("Original");
  });

  it("loads the server state when a conflict is discarded", async () => {
    await repo.queue({ note: base, title: base.title, content: "Mein lokaler Text" });
    await repo.sync();
    connected = true;
    vi.mocked(sendWrite).mockRejectedValue({ message: "NOTE_CONFLICT: Die Notiz wurde inzwischen geändert" });
    await repo.sync();
    expect(repo.getSnapshot().writes[0].status).toBe("conflict");

    vi.mocked(fetchNotes).mockResolvedValue([{ ...base, revision: 9, content: "Serverstand" }]);
    await repo.discard(repo.getSnapshot().writes[0]);

    expect(writes.size).toBe(0);
    expect(repo.getNotes().find(note => note.id === base.id)?.content).toBe("Serverstand");
  });

  it("isolates caches and operations by both user and tenant", async () => {
    await repo.queue({ title: "Privat", content: "Tenant A" }); await repo.sync();
    const other = new QuickNotesRepository({ userId: "other", tenantId: "tenant" }, client);
    expect(await other.read()).toEqual([]);
    expect(overlayWrites([], [...writes.values()], { userId: "user", tenantId: "other" })).toEqual([]);
    await expect(repo.queue({ note: { ...base, tenant_id: "other" }, title: "x", content: "x" })).rejects.toThrow("anderen Arbeitsbereich");
  });
  it("discards cached server content after a confirmed authorization error", async () => {
    snapshots.set("user:tenant", [base]); connected = true;
    vi.mocked(fetchNotesPage).mockRejectedValueOnce({ message: "Kein Zugriff", code: "42501" });
    await expect(repo.read()).rejects.toMatchObject({ code: "42501" });
    expect(repo.getNotes()).toEqual([]); expect(snapshots.has("user:tenant")).toBe(false);
  });
});
describe("offline metadata", () => {
  it("queues a metadata change offline and restores it after a fresh repository mounts", async () => {
    await repo.patch("note", { is_pinned: true, priority_level: 3 });
    expect(sendWrite).not.toHaveBeenCalled();
    expect(writes.size).toBe(1);
    expect(repo.getNotes().find(note => note.id === "note")?.is_pinned).toBe(true);
    const fresh = new QuickNotesRepository(scope, new QueryClient());
    const restored = (await fresh.read()).find(note => note.id === "note");
    expect(restored?.is_pinned).toBe(true);
    expect(restored?.priority_level).toBe(3);
    expect(restored?.content).toBe("Original");
  });
  it("sends a queued metadata change with its operation id and clears the outbox", async () => {
    await repo.patch("note", { is_pinned: true });
    connected = true;
    vi.mocked(sendWrite).mockResolvedValueOnce({ ...base, is_pinned: true, revision: 5 });
    await repo.sync();
    expect(vi.mocked(sendWrite).mock.calls[0][1].kind).toBe("patch");
    expect(writes.size).toBe(0);
    expect(repo.getNotes()[0].is_pinned).toBe(true);
  });
  it("reapplies metadata onto a newer revision instead of reporting a conflict", async () => {
    await repo.patch("note", { color: "#ffffff" });
    connected = true;
    vi.mocked(sendWrite).mockRejectedValueOnce({ message: "NOTE_CONFLICT: Die Notiz wurde inzwischen geändert" });
    vi.mocked(fetchNotes).mockResolvedValueOnce([{ ...base, revision: 9, content: "Fremder Stand" }]);
    vi.mocked(sendWrite).mockImplementationOnce(async (_scopeArg, write) => ({
      ...base, revision: (write.baseRevision ?? 0) + 1, color: "#ffffff", content: "Fremder Stand",
    }));
    await repo.sync();
    expect(vi.mocked(sendWrite).mock.calls[1][1].baseRevision).toBe(9);
    expect(writes.size).toBe(0);
    expect(repo.getNotes()[0].color).toBe("#ffffff");
  });
  it("keeps an archived note restorable while the archive is still queued", async () => {
    await repo.patch("note", { is_archived: true, archived_at: "2026-11-28T10:00:00.000Z" });
    expect(repo.getNotes().find(note => note.id === "note")).toBeUndefined();
    await repo.patch("note", { is_archived: false, archived_at: null });
    expect(repo.getNotes().find(note => note.id === "note")?.is_archived).toBe(false);
    expect(repo.getSnapshot().writes).toHaveLength(2);
  });
  it("releases waiting successors when a failed metadata change is discarded", async () => {
    await repo.patch("note", { is_pinned: true });
    await repo.queue({ note: repo.getNotes()[0], title: base.title, content: "Text nach Metadaten" });
    connected = true;
    vi.mocked(sendWrite).mockRejectedValueOnce({ message: "Keine Berechtigung" });
    await repo.sync();
    const [failed, waiting] = repo.getSnapshot().writes;
    expect(failed.kind).toBe("patch");
    expect(failed.status).toBe("error");
    expect(waiting.dependsOn).toBe(failed.id);

    vi.mocked(sendWrite).mockResolvedValueOnce({ ...base, content: "Text nach Metadaten", revision: 5 });
    await repo.discard(failed);
    // discard stößt den Abgleich selbst an; der Nachfolger muss ohne weiteren Aufruf rausgehen.
    await vi.waitFor(() => expect(writes.size).toBe(0));

    expect(vi.mocked(sendWrite).mock.calls.at(-1)?.[1]).toMatchObject({ kind: "edit", content: "Text nach Metadaten", baseRevision: 4 });
  });
  it("reports a failed metadata change as error and allows discarding it", async () => {
    await repo.patch("note", { is_pinned: true });
    connected = true;
    vi.mocked(sendWrite).mockRejectedValueOnce({ message: "Keine Berechtigung" });
    await repo.sync();
    expect(repo.getSnapshot().writes[0].status).toBe("error");
    await repo.discard(repo.getSnapshot().writes[0]);
    expect(repo.getSnapshot().writes).toHaveLength(0);
  });
});
describe("metadata conflicts", () => {
  it("keeps a metadata conflict retryable and refuses to rescue it as a copy", async () => {
    await repo.patch("note", { color: "#ffffff" });
    connected = true;
    vi.mocked(sendWrite).mockRejectedValueOnce({ message: "NOTE_CONFLICT: Die Notiz wurde inzwischen geändert" });
    vi.mocked(fetchNotes).mockRejectedValueOnce(new Error("Serverstand nicht erreichbar"));
    await repo.sync();

    const [failed] = repo.getSnapshot().writes;
    expect(failed.kind).toBe("patch");
    expect(failed.status).toBe("error");
    expect(describeNoteWrite(failed)).toMatchObject({ action: "retry", discardable: true });

    await expect(repo.rescue(failed)).rejects.toThrow("nicht als neue Notiz");
    expect(repo.getSnapshot().writes).toHaveLength(1);
    expect(repo.getNotes().map(note => note.id)).toEqual(["note"]);
  });

  it("holt für einen freigegebenen Metadatenvorgang ohne Basisstand die Serverrevision", async () => {
    writes.set("legacy", {
      id: "legacy", scope: "user:tenant", noteId: "note", kind: "patch", patch: { is_pinned: true },
      title: base.title, content: base.content, createdAt: "2026-12-04T09:00:00.000Z", status: "pending",
    });
    connected = true;
    vi.mocked(sendWrite).mockResolvedValueOnce({ ...base, is_pinned: true, revision: 5 });

    await repo.sync();

    expect(vi.mocked(sendWrite).mock.calls[0][1]).toMatchObject({ kind: "patch", baseRevision: 4, rebased: true });
    expect(writes.size).toBe(0);
  });

  it("meldet einen freigegebenen Metadatenvorgang ohne erreichbaren Serverstand als wiederholbaren Fehler", async () => {
    writes.set("legacy", {
      id: "legacy", scope: "user:tenant", noteId: "note", kind: "patch", patch: { is_pinned: true },
      title: base.title, content: base.content, createdAt: "2026-12-04T09:00:00.000Z", status: "pending",
    });
    connected = true;
    vi.mocked(fetchNotes).mockRejectedValueOnce(new Error("Netz weg"));

    await repo.sync();

    const [failed] = repo.getSnapshot().writes;
    expect(failed).toMatchObject({ kind: "patch", status: "error" });
    expect(failed.error).toContain("nicht erreichbar");
    expect(sendWrite).not.toHaveBeenCalled();
  });

  it("reads a fresh server revision when a retried metadata conflict conflicts again", async () => {
    await repo.patch("note", { color: "#ffffff" });
    connected = true;
    vi.mocked(sendWrite).mockRejectedValue({ message: "NOTE_CONFLICT: Die Notiz wurde inzwischen geändert" });
    vi.mocked(fetchNotes).mockResolvedValue([{ ...base, revision: 9, content: "Erst fremd" }]);
    await repo.sync();
    const [failed] = repo.getSnapshot().writes;
    expect(failed).toMatchObject({ kind: "patch", status: "error", rebased: true, baseRevision: 9 });

    vi.mocked(fetchNotes).mockResolvedValue([{ ...base, revision: 10, content: "Dann fremd" }]);
    vi.mocked(sendWrite).mockRejectedValueOnce({ message: "NOTE_CONFLICT: Die Notiz wurde inzwischen geändert" });
    vi.mocked(sendWrite).mockResolvedValueOnce({ ...base, revision: 11, content: "Dann fremd", color: "#ffffff" });
    await repo.retry(failed);

    expect(vi.mocked(sendWrite).mock.calls.at(-1)?.[1].baseRevision).toBe(10);
    expect(repo.getSnapshot().writes).toHaveLength(0);
    expect(repo.getNotes()[0]).toMatchObject({ revision: 11, color: "#ffffff", content: "Dann fremd" });
  });
});

describe("shared cache and mutations", () => {
  it("shares one realtime channel across consumers and closes it after the last consumer", async () => {
    const stop1 = repo.acquire(); const stop2 = repo.acquire();
    expect(mocks.channel).toHaveBeenCalledTimes(1);
    expect(mocks.channel).toHaveBeenCalledWith("quick-notes:user:tenant");
    stop1(); expect(mocks.removeChannel).not.toHaveBeenCalled();
    stop2(); expect(mocks.removeChannel).toHaveBeenCalledOnce();
    await repo.sync();
  });
});
