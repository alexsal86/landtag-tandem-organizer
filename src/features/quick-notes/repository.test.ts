import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  QuickNotesRepository,
  getNotesRepository,
  noteCountsKey,
  notesKey,
  overlayWrites,
  releaseNotesRepositories,
} from "./repository";
import { MAX_KNOWN_NOTES, MAX_SCOPE_REPOSITORIES } from "./boundedCache";
import type { QuickNote } from "./types";
import type { NoteWrite } from "./storage";
import { chainWrite, noteStorage, normalizeNoteWrites, orderNoteWrites, releasedSuccessors } from "./storage";
import { fetchNotes, fetchNotesPage, searchNotes, sendWrite } from "./api";
import { NOTE_PAGE_SIZE, type NoteCursor } from "./pagination";
import { describeNoteWrite } from "./syncStatus";
import { SYNC_TELEMETRY_CHANNEL } from "./syncTelemetry";
import { debugConsole } from "@/utils/debugConsole";
import { LocalWritesLockedError, localWritesAllowed, lockLocalWrites, unlockLocalWrites } from "@/features/privacy/localWriteLock";
import { noteActiveSessionUser, resetSyncSessionStateForTests } from "@/features/privacy/syncSessionState";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), channel: vi.fn(), removeChannel: vi.fn() }));
vi.mock("./storage", async importOriginal => {
  const actual = await importOriginal<typeof import("./storage")>();
  return {
    ...actual,
    noteStorage: { writes: vi.fn(), enqueue: vi.fn(), rescueInto: vi.fn(), putWrite: vi.fn(), completeWrite: vi.fn(), deleteWrite: vi.fn(), readSnapshot: vi.fn(), writeSnapshot: vi.fn(), removeSnapshot: vi.fn() },
  };
});
vi.mock("./api", () => ({ fetchNotes: vi.fn(), fetchNotesPage: vi.fn(), searchNotes: vi.fn(), sendWrite: vi.fn(), parseNote: (value: unknown) => value, isNetworkError: (error: unknown) => error instanceof TypeError }));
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
  localStorage.clear();
  unlockLocalWrites();
  resetSyncSessionStateForTests();
  vi.spyOn(navigator, "onLine", "get").mockImplementation(() => connected);
  vi.mocked(noteStorage.writes).mockImplementation(async key => [...writes.values()].filter(write => write.scope === key));
  // Wie der echte Ausgangskorb: eine aktive Schreibsperre ist kein stiller Erfolg.
  vi.mocked(noteStorage.putWrite).mockImplementation(async write => {
    if (!localWritesAllowed()) throw new LocalWritesLockedError();
    writes.set(write.id, clone(write));
  });
  // Wie der echte Ausgangskorb: Vorgängerbestimmung und Einreihen sind atomar.
  vi.mocked(noteStorage.enqueue).mockImplementation(async write => {
    if (!localWritesAllowed()) throw new LocalWritesLockedError();
    const saved = chainWrite(write, [...writes.values()].filter(item => item.scope === write.scope));
    writes.set(saved.id, clone(saved));
    return saved;
  });
  vi.mocked(noteStorage.rescueInto).mockImplementation(async (copy, sourceNoteId) => {
    if (!localWritesAllowed()) throw new LocalWritesLockedError();
    const source = orderNoteWrites(normalizeNoteWrites([...writes.values()].filter(item => item.scope === copy.scope)))
      .filter(item => item.noteId === sourceNoteId);
    const latest = source[source.length - 1];
    const saved = {
      ...copy,
      title: latest?.title ?? copy.title,
      content: latest?.content ?? copy.content,
      color: latest?.color ?? copy.color,
      dependsOn: undefined,
      baseRevision: undefined,
    };
    writes.set(saved.id, clone(saved));
    for (const item of source) writes.delete(item.id);
    return saved;
  });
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
  vi.mocked(searchNotes).mockResolvedValue({ notes: [], nextCursor: null, total: 0 });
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
  it("rejects a new note without visible title and content before it reaches the outbox", async () => {
    await expect(repo.queue({ title: "   ", content: "<p>&nbsp;</p><p><br></p>" })).rejects.toThrow("Titel oder Inhalt");
    await expect(repo.queue({ title: null, content: "" })).rejects.toThrow("Titel oder Inhalt");
    expect(noteStorage.enqueue).not.toHaveBeenCalled();
    expect(writes.size).toBe(0);
    expect(sendWrite).not.toHaveBeenCalled();
    // Titel oder Inhalt allein bleiben gültige Neuanlagen.
    await repo.queue({ title: "Nur Titel", content: "" });
    await repo.queue({ title: null, content: "Nur Inhalt" });
    expect(writes.size).toBe(2);
  });
  it("sets the embedded meeting right after the confirmed link patch, without a server refresh", async () => {
    await repo.patch("note", { meeting_id: "meeting-1" });
    await repo.setMeetingPreview("note", { title: "Jour Fixe", meeting_date: "2026-12-10", status: "planned" });

    expect(repo.getNotes().find(note => note.id === "note")?.meetings)
      .toEqual({ title: "Jour Fixe", meeting_date: "2026-12-10", status: "planned" });
    expect(fetchNotes).not.toHaveBeenCalled();

    await repo.setMeetingPreview("note", null);
    expect(repo.getNotes().find(note => note.id === "note")?.meetings).toBeNull();
  });
  it("keeps the editor's draft when the durable local commit fails", async () => {
    vi.mocked(noteStorage.enqueue).mockRejectedValueOnce(new Error("QuotaExceeded"));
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
describe("orphaned editor drafts", () => {
  const draftKey = (noteId = "note", userId = "user", tenantId = "tenant") =>
    `quick-note-draft:${userId}:${tenantId}:edit:${noteId}`;
  const draft = (text = "<p>Entwurf</p>") => JSON.stringify({ title: "Titel", content: text, baseRevision: 4 });
  const deletionPatch = {
    deleted_at: "2026-12-05T10:00:00.000Z",
    permanent_delete_at: "2027-01-04T10:00:00.000Z",
  };

  it("behält den Entwurf einer nur lokal vorgemerkten Löschung", async () => {
    localStorage.setItem(draftKey(), draft());

    await repo.patch("note", deletionPatch);

    expect(localStorage.getItem(draftKey())).not.toBeNull();
  });

  it("entfernt den Entwurf nach der Serverquittung der Löschung", async () => {
    localStorage.setItem(draftKey(), draft());
    await repo.patch("note", deletionPatch);
    connected = true;
    vi.mocked(sendWrite).mockResolvedValueOnce({
      ...base, revision: 5, deleted_at: deletionPatch.deleted_at,
      permanent_delete_at: deletionPatch.permanent_delete_at,
    } as QuickNote);

    await repo.sync();

    expect(localStorage.getItem(draftKey())).toBeNull();
  });

  it("löscht keinen Entwurf, wenn die Notiz nur auf der geladenen Seite fehlt oder offline ist", async () => {
    localStorage.setItem(draftKey("not-on-page"), draft());

    connected = false;
    await repo.read();
    expect(localStorage.getItem(draftKey("not-on-page"))).not.toBeNull();

    connected = true;
    vi.mocked(fetchNotesPage).mockResolvedValueOnce({ notes: [base], nextCursor: null });
    await repo.read();
    expect(localStorage.getItem(draftKey("not-on-page"))).not.toBeNull();
  });

  it("entfernt bei bestätigtem Berechtigungsentzug nur den betroffenen Entwurf", async () => {
    localStorage.setItem(draftKey(), draft("Betroffen"));
    localStorage.setItem(draftKey("other"), draft("Andere Notiz"));
    localStorage.setItem("quick-note-draft:user:tenant:capture", draft("Erfassung"));
    await repo.queue({ note: base, title: base.title, content: "<p>Neu</p>" });
    connected = true;
    vi.mocked(sendWrite).mockRejectedValueOnce({ message: "42501 permission denied", code: "42501" });

    await repo.sync();

    expect(localStorage.getItem(draftKey())).toBeNull();
    expect(localStorage.getItem(draftKey("other"))).not.toBeNull();
    expect(localStorage.getItem("quick-note-draft:user:tenant:capture")).not.toBeNull();
  });

  it("behält den Entwurf bei einem Netzfehler", async () => {
    localStorage.setItem(draftKey(), draft());
    await repo.queue({ note: base, title: base.title, content: "<p>Offline</p>" });
    connected = true;
    vi.mocked(sendWrite).mockRejectedValueOnce(new TypeError("Failed to fetch"));

    await repo.sync();

    expect(localStorage.getItem(draftKey())).not.toBeNull();
  });

  it("behält bei der generischen Mandanten-Ablehnung der Liste alle Editor-Entwürfe", async () => {
    localStorage.setItem(draftKey("one"), draft("Eins"));
    localStorage.setItem(draftKey("two"), draft("Zwei"));
    localStorage.setItem("quick-note-draft:user:tenant:capture", draft("Erfassung"));
    localStorage.setItem(draftKey("one", "other", "tenant"), draft("Fremdes Konto"));
    connected = true;
    vi.mocked(fetchNotesPage).mockRejectedValueOnce({ message: "Kein Zugriff auf diesen Mandanten", code: "42501" });

    await expect(repo.read()).rejects.toMatchObject({ code: "42501" });

    expect(localStorage.getItem(draftKey("one"))).not.toBeNull();
    expect(localStorage.getItem(draftKey("two"))).not.toBeNull();
    expect(localStorage.getItem("quick-note-draft:user:tenant:capture")).not.toBeNull();
    expect(localStorage.getItem(draftKey("one", "other", "tenant"))).not.toBeNull();
  });

  it("behält bei einem abgelaufenen JWT der Liste alle Editor-Entwürfe", async () => {
    localStorage.setItem(draftKey("one"), draft("Eins"));
    localStorage.setItem(draftKey("two"), draft("Zwei"));
    localStorage.setItem("quick-note-draft:user:tenant:capture", draft("Erfassung"));
    connected = true;
    vi.mocked(fetchNotesPage).mockRejectedValueOnce({ message: "JWT expired", code: "PGRST301" });

    await expect(repo.read()).rejects.toMatchObject({ code: "PGRST301" });

    expect(localStorage.getItem(draftKey("one"))).not.toBeNull();
    expect(localStorage.getItem(draftKey("two"))).not.toBeNull();
    expect(localStorage.getItem("quick-note-draft:user:tenant:capture")).not.toBeNull();
  });

  it("leert nur bei ausdrücklicher Ablehnung des Arbeitsbereichs dessen Editor-Entwürfe", async () => {
    localStorage.setItem(draftKey("one"), draft("Eins"));
    localStorage.setItem(draftKey("two"), draft("Zwei"));
    localStorage.setItem("quick-note-draft:user:tenant:capture", draft("Erfassung"));
    localStorage.setItem(draftKey("one", "other", "tenant"), draft("Fremdes Konto"));
    connected = true;
    vi.mocked(fetchNotesPage).mockRejectedValueOnce({ message: "Arbeitsbereich gesperrt: Mitgliedschaft beendet", code: "42501" });

    await expect(repo.read()).rejects.toMatchObject({ code: "42501" });

    expect(localStorage.getItem(draftKey("one"))).toBeNull();
    expect(localStorage.getItem(draftKey("two"))).toBeNull();
    expect(localStorage.getItem("quick-note-draft:user:tenant:capture")).not.toBeNull();
    expect(localStorage.getItem(draftKey("one", "other", "tenant"))).not.toBeNull();
  });

  it("entfernt bei abgelaufenem JWT auch beim gezielten Laden keinen Entwurf", async () => {
    localStorage.setItem(draftKey(), draft("Betroffen"));
    connected = true;
    vi.mocked(fetchNotes).mockRejectedValueOnce(Object.assign(new Error("JWT expired"), { code: "PGRST301" }));

    await expect(repo.loadNote("note")).rejects.toMatchObject({ code: "PGRST301" });

    expect(localStorage.getItem(draftKey())).not.toBeNull();
  });

  it("behält den Entwurf, wenn ein Schreibversuch am abgelaufenen JWT scheitert", async () => {
    localStorage.setItem(draftKey(), draft());
    await repo.queue({ note: base, title: base.title, content: "<p>Neu</p>" });
    connected = true;
    vi.mocked(sendWrite).mockRejectedValueOnce({ message: "JWT expired", code: "PGRST301" });

    await repo.sync();

    expect(localStorage.getItem(draftKey())).not.toBeNull();
  });

  it("entfernt beim gezielten Laden ohne Berechtigung nur den Entwurf dieser Notiz", async () => {
    localStorage.setItem(draftKey(), draft("Betroffen"));
    localStorage.setItem(draftKey("other"), draft("Andere"));
    connected = true;
    vi.mocked(fetchNotes).mockRejectedValueOnce(Object.assign(new Error("Kein Zugriff"), { code: "42501" }));

    await expect(repo.loadNote("note")).rejects.toMatchObject({ code: "42501" });

    expect(localStorage.getItem(draftKey())).toBeNull();
    expect(localStorage.getItem(draftKey("other"))).not.toBeNull();
  });
});

describe("sign-out and account switch", () => {
  it("meldet während der Abmeldung keinen bestätigten Commit", async () => {
    lockLocalWrites("user", "Abmeldung läuft");

    await expect(repo.queue({ title: "Entwurf", content: "Bleibt im Editor" })).rejects.toThrow(/Abmeldung/);

    expect(writes.size).toBe(0);
    // Die Abmeldung gibt die Instanz frei; sie liefert keinen Cache mehr.
    expect(repo.isDisposed()).toBe(true);
    expect(repo.getNotes()).toEqual([]);
  });
  it("meldet ein Speichern, das die Sperre überholt, entweder dauerhaft oder als Fehler", async () => {
    const saving = repo.queue({ title: "Gleichzeitig", content: "Text" });
    lockLocalWrites("user", "Abmeldung läuft");

    const outcome = await saving.then(() => "committed", () => "rejected");

    // Nie „bestätigt“ ohne Eintrag: Entweder liegt der Vorgang im Ausgangskorb
    // oder der Aufrufer erhält einen Fehler und behält seinen Entwurf.
    if (outcome === "committed") expect([...writes.values()]).toHaveLength(1);
    else expect(writes.size).toBe(0);
  });
  it("schreibt nach einem Kontowechsel nicht in den Arbeitsbereich des neuen Kontos", async () => {
    lockLocalWrites("user", "Abmeldung läuft");
    const stale = repo.queue({ title: "Alt", content: "Altes Konto" });
    await expect(stale).rejects.toThrow(/Abmeldung/);

    // Nächste echte Anmeldung hebt die Sperre auf; der alte Lauf bleibt beendet.
    unlockLocalWrites();
    const other = new QuickNotesRepository({ userId: "other", tenantId: "tenant" }, client);
    const created = await other.queue({ title: "Neu", content: "Neues Konto" });

    expect([...writes.values()].map(item => [item.scope, item.noteId])).toEqual([["other:tenant", created.id]]);
    // Die freigegebene Instanz des alten Kontos liefert keinen Cache mehr.
    expect(repo.getNotes()).toEqual([]);
  });
});

describe("multiple tabs on one note", () => {
  it("verzweigt die Kette nicht, wenn zwei Tabs dieselbe Notiz gleichzeitig bearbeiten", async () => {
    const tabA = new QuickNotesRepository(scope, new QueryClient());
    const tabB = new QuickNotesRepository(scope, new QueryClient());

    await Promise.all([
      tabA.queue({ note: base, title: base.title, content: "Aus Tab A" }),
      tabB.queue({ note: base, title: base.title, content: "Aus Tab B" }),
    ]);

    const stored = [...writes.values()];
    const roots = stored.filter(item => item.baseRevision === 4);
    const chained = stored.filter(item => item.dependsOn);
    expect(stored).toHaveLength(2);
    expect(roots).toHaveLength(1);
    expect(chained).toHaveLength(1);
    expect(chained[0].dependsOn).toBe(roots[0].id);
    expect(chained[0].baseRevision).toBeUndefined();
    expect(stored.map(item => item.content).sort()).toEqual(["Aus Tab A", "Aus Tab B"]);
  });

  it("sichert beim Retten den Text, den ein anderer Tab gerade ergänzt hat", async () => {
    writes.set("failed", {
      id: "failed", scope: "user:tenant", noteId: "note", kind: "edit", title: base.title,
      content: "Alter Text", baseRevision: 4, createdAt: "2026-12-04T10:00:00.000Z", status: "conflict",
    });
    writes.set("appended", {
      id: "appended", scope: "user:tenant", noteId: "note", kind: "edit", title: base.title,
      content: "Neuester Text", dependsOn: "failed", createdAt: "2026-12-04T10:01:00.000Z", status: "pending",
    });

    await repo.rescue(writes.get("failed")!);

    const stored = [...writes.values()];
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ kind: "create", content: "Neuester Text" });
    expect(stored[0].noteId).not.toBe(base.id);
    expect(stored[0].dependsOn).toBeUndefined();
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
    expect(vi.mocked(debugConsole.info).mock.calls).toContainEqual([
      SYNC_TELEMETRY_CHANNEL,
      expect.objectContaining({ event: "quick_note.sync_failed", kind: "patch", errorClass: "permission" }),
    ]);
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

  it("reicht das AbortSignal bis zur Serverabfrage und zieht nach einem Kontowechsel nichts nach", async () => {
    writes.set("legacy", {
      id: "legacy", scope: "user:tenant", noteId: "note", kind: "patch", patch: { is_pinned: true },
      title: base.title, content: base.content, createdAt: "2026-12-04T09:00:00.000Z", status: "pending",
    });
    connected = true;
    let forwarded: AbortSignal | undefined;
    vi.mocked(fetchNotes).mockImplementationOnce(async (_tenant, _note, signal) => {
      forwarded = signal;
      // Mitten in der Abfrage meldet die App bereits die nächste Sitzung.
      noteActiveSessionUser("next-account");
      return [{ ...base, revision: 9, content: "Fremder Stand" }];
    });
    const controller = new AbortController();

    await repo.sync(controller.signal);

    // Das Signal erreicht die Supabase-Anfrage des Rebases.
    expect(forwarded).toBeInstanceOf(AbortSignal);
    expect(forwarded?.aborted).toBe(false);
    // Kein Nachziehen in Ausgangskorb, Cache oder Offline-Kopie.
    const stored = [...writes.values()][0];
    expect(stored).toMatchObject({ id: "legacy", status: "pending" });
    expect(stored.baseRevision).toBeUndefined();
    expect(stored.rebased).toBeUndefined();
    expect(repo.getNotes()).toEqual([base]);
    expect(snapshots.size).toBe(0);
    expect(sendWrite).not.toHaveBeenCalled();
  });

  it("verwirft einen Create und überträgt den Nachfolger als Create mit dem neuesten Text", async () => {
    writes.set("create", {
      id: "create", scope: "user:tenant", noteId: "neu", kind: "create", title: "Titel", content: "Erster Stand",
      createdAt: "2026-12-04T10:00:00.000Z", status: "pending",
    });
    writes.set("edit", {
      id: "edit", scope: "user:tenant", noteId: "neu", kind: "edit", title: "Titel", content: "Neuer Stand",
      createdAt: "2026-12-04T10:01:00.000Z", status: "pending", dependsOn: "create",
    });
    connected = true;
    vi.mocked(sendWrite).mockResolvedValueOnce({ ...base, id: "neu", revision: 1, content: "Neuer Stand" });

    await repo.discard(writes.get("create")!);
    await vi.waitFor(() => expect(writes.size).toBe(0));

    expect(vi.mocked(sendWrite).mock.calls).toHaveLength(1);
    expect(vi.mocked(sendWrite).mock.calls[0][1]).toMatchObject({ kind: "create", noteId: "neu", content: "Neuer Stand" });
    expect(vi.mocked(sendWrite).mock.calls[0][1].baseRevision).toBeUndefined();
  });

  it("überträgt einen Text ohne Basisstand nicht als Überschreiben, sondern als rettbaren Konflikt", async () => {
    writes.set("no-base", {
      id: "no-base", scope: "user:tenant", noteId: "note", kind: "edit", title: base.title, content: "Mein Text ohne Basis",
      createdAt: "2026-12-04T10:00:00.000Z", status: "pending",
    });
    connected = true;
    vi.mocked(sendWrite).mockRejectedValueOnce({ message: "NOTE_CONFLICT: Die Notiz wurde inzwischen geändert" });

    await repo.sync();

    const [failed] = repo.getSnapshot().writes;
    expect(failed).toMatchObject({ status: "conflict", content: "Mein Text ohne Basis" });
    expect(failed.baseRevision).toBeUndefined();
    expect(describeNoteWrite(failed).action).toBe("rescue");
    expect(repo.getNotes().find(note => note.id === "note")?.content).toBe("Mein Text ohne Basis");
    expect(vi.mocked(debugConsole.info).mock.calls).toContainEqual([
      SYNC_TELEMETRY_CHANNEL,
      expect.objectContaining({ event: "quick_note.sync_conflict", kind: "edit", errorClass: "conflict" }),
    ]);
  });

  it("lässt einen Schreibvorgang bei erschöpfter Serverquote wartend und überträgt ihn beim nächsten Abgleich", async () => {
    writes.set("quota", {
      id: "quota", scope: "user:tenant", noteId: "note", kind: "edit", title: base.title, content: "Mein Text",
      createdAt: "2026-12-04T10:00:00.000Z", status: "pending",
    });
    connected = true;
    vi.mocked(sendWrite).mockRejectedValueOnce({ message: "QUOTA_EXCEEDED: Schreiblimit erreicht – erneut in 12 s" });

    await repo.sync();

    const [waiting] = repo.getSnapshot().writes;
    expect(waiting).toMatchObject({ status: "pending", content: "Mein Text" });
    expect(repo.getSnapshot().error).toContain("QUOTA_EXCEEDED");
    expect(writes.size).toBe(1);

    vi.mocked(sendWrite).mockResolvedValueOnce({ ...base, revision: (base.revision ?? 0) + 1 });
    await repo.sync();

    expect(vi.mocked(sendWrite)).toHaveBeenCalledTimes(2);
    expect(writes.size).toBe(0);
  });

  it("überträgt eine Kette nach einem Neustart in Reihenfolge und ohne Textverlust", async () => {
    // Ausgangskorb eines früheren Laufs: Anlegen und Bearbeiten warten noch.
    writes.set("chain-create", {
      id: "chain-create", scope: "user:tenant", noteId: "frisch", kind: "create", title: "Neu", content: "Erster Stand",
      createdAt: "2026-12-04T10:00:00.000Z", status: "pending",
    });
    writes.set("chain-edit", {
      id: "chain-edit", scope: "user:tenant", noteId: "frisch", kind: "edit", title: "Neu", content: "Zweiter Stand",
      createdAt: "2026-12-04T10:01:00.000Z", status: "pending", dependsOn: "chain-create",
    });
    connected = true;
    vi.mocked(sendWrite).mockImplementation(async (_scope, write) => ({
      ...base, id: write.noteId, revision: (write.baseRevision ?? 0) + 1, title: write.title, content: write.content,
    }));
    // Neustart: neuer Cache, aber derselbe lokale Ausgangskorb.
    client.setQueryData(notesKey(scope), []);
    const restarted = new QuickNotesRepository(scope, client);

    await restarted.sync();

    expect(vi.mocked(sendWrite).mock.calls.map(call => [call[1].kind, call[1].content, call[1].baseRevision])).toEqual([
      ["create", "Erster Stand", undefined],
      ["edit", "Zweiter Stand", 1],
    ]);
    expect(writes.size).toBe(0);
    expect(restarted.getNotes().find(note => note.id === "frisch")?.content).toBe("Zweiter Stand");
  });

  it("meldet einen dauerhaft wartenden Ausgangskorb einmalig ohne Inhalte", async () => {
    writes.set("alt", {
      id: "alt-id", scope: "user:tenant", noteId: "alte-notiz", kind: "create",
      title: "Vertraulicher Titel", content: "Vertraulicher Inhalt",
      createdAt: "2026-11-01T10:00:00.000Z", status: "pending",
    });
    connected = false;
    await repo.read();
    await repo.sync();
    await repo.sync();

    const events = vi.mocked(debugConsole.info).mock.calls
      .filter(([label]) => label === SYNC_TELEMETRY_CHANNEL)
      .map(([, event]) => event);
    expect(events).toContainEqual(expect.objectContaining({
      event: "quick_note.outbox_stalled", waiting: 1, pending: 1, online: false,
    }));
    expect(events.filter(event => (event as { event?: string }).event === "quick_note.outbox_stalled")).toHaveLength(1);
    expect(JSON.stringify(events)).not.toContain("Vertraulich");
    expect(JSON.stringify(events)).not.toContain("alt-id");
    expect(JSON.stringify(events)).not.toContain("alte-notiz");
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

describe("bounded caches and repository lifecycle", () => {
  it("begrenzt den bekannten Notizstand, ohne die geladene Liste zu kürzen", () => {
    const many = Array.from({ length: MAX_KNOWN_NOTES + 20 }, (_, index) => ({ ...base, id: `n${index}` }));

    repo.setNotes(many);

    expect(repo.getNotes()).toHaveLength(many.length);
    expect(repo.cacheSize().knownNotes).toBe(MAX_KNOWN_NOTES);
  });

  it("gibt die Instanz bei der Abmeldung frei und liefert danach keinen Cache mehr", () => {
    const shared = getNotesRepository(client, scope);
    shared.setNotes([base]);
    expect(shared.getNotes()).toHaveLength(1);

    lockLocalWrites("user", "Abmeldung läuft");

    expect(shared.isDisposed()).toBe(true);
    expect(shared.getNotes()).toEqual([]);
    expect(shared.cacheSize()).toEqual({ knownNotes: 0, revisionNotes: 0 });
    // Die Registry liefert keine beendete Sitzung mehr aus.
    expect(getNotesRepository(client, scope)).not.toBe(shared);
    unlockLocalWrites();
  });

  it("schreibt nach der Freigabe nicht mehr in Cache oder Offline-Kopie und behält den Ausgangskorb", async () => {
    const shared = getNotesRepository(client, scope);
    const created = await shared.queue({ title: "Offline", content: "Bleibt erhalten" });
    expect(snapshots.get("user:tenant")).toBeDefined();

    lockLocalWrites("user", "Abmeldung läuft");
    await expect(shared.queue({ title: "Zu spät", content: "Verworfen" })).rejects.toThrow(/Abmeldung|Sitzung ist beendet/);
    shared.setNotes([base]);
    expect(shared.getNotes()).toEqual([]);
    // Der lokale Ausgangskorb gehört zur Sitzung, nicht zur Instanz.
    expect([...writes.values()].map(write => write.content)).toEqual(["Bleibt erhalten"]);

    unlockLocalWrites();
    const fresh = getNotesRepository(client, scope);
    const restored = await fresh.read();
    expect(restored.find(note => note.id === created.id)?.content).toBe("Bleibt erhalten");
  });

  it("begrenzt die Registry und gibt inaktive Arbeitsbereiche frei", () => {
    const scopes = Array.from({ length: MAX_SCOPE_REPOSITORIES + 3 }, (_, index) => ({
      userId: "user",
      tenantId: `tenant-${index}`,
    }));
    const oldest = getNotesRepository(client, scopes[0]);
    for (const entry of scopes.slice(1)) getNotesRepository(client, entry);

    expect(oldest.isDisposed()).toBe(true);
    expect(getNotesRepository(client, scopes[0])).not.toBe(oldest);
  });

  it("gibt beim Arbeitsbereichswechsel nur fremde Instanzen frei", () => {
    const other = { userId: "user", tenantId: "other" };
    const previous = getNotesRepository(client, scope);
    const active = getNotesRepository(client, other);

    expect(releaseNotesRepositories(client, other)).toBe(1);

    expect(previous.isDisposed()).toBe(true);
    expect(active.isDisposed()).toBe(false);
    expect(getNotesRepository(client, other)).toBe(active);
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

  it("invalidiert beim ersten Abonnieren nicht und erst nach einem Reconnect", () => {
    const stop = repo.acquire();
    const channel = mocks.channel.mock.results.at(-1)?.value as { subscribe: ReturnType<typeof vi.fn> } | undefined;
    const status = channel?.subscribe.mock.calls[0]?.[0] as ((status: string) => void) | undefined;
    expect(status).toBeTypeOf("function");
    const invalidate = vi.spyOn(client, "invalidateQueries");

    status?.("SUBSCRIBED");
    expect(invalidate).not.toHaveBeenCalled();

    status?.("SUBSCRIBED");
    expect(invalidate).toHaveBeenCalledWith({ queryKey: repo.key }, { cancelRefetch: false });
    stop();
  });
});

describe("pagination and refresh racing", () => {
  type Page = { notes: QuickNote[]; nextCursor: NoteCursor | null };
  const cursor: NoteCursor = { is_pinned: false, created_at: "2026-11-04T09:00:00Z", id: "page-1-end" };
  const note = (id: string, createdAt: string): QuickNote => ({ ...base, id, created_at: createdAt, updated_at: createdAt });
  const firstPage = () => [note("a", "2026-11-04T12:00:00Z"), note("b", "2026-11-04T11:00:00Z")];
  const secondPage = () => [note("c", "2026-11-04T10:00:00Z")];
  const deferred = <T,>() => {
    let resolve!: (value: T) => void;
    let reject!: (error: unknown) => void;
    const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
    return { promise, resolve, reject };
  };

  it("lässt ein Nachladen auf das laufende Neuladen warten und hängt an dessen Cursor an", async () => {
    connected = true;
    const loading = deferred<Page>();
    const next = deferred<Page>();
    vi.mocked(fetchNotesPage).mockReturnValueOnce(loading.promise).mockReturnValueOnce(next.promise);

    const reading = repo.read();
    const more = repo.loadMore();
    // Solange das Neuladen läuft, hat das Nachladen noch nicht angefragt.
    await vi.waitFor(() => expect(vi.mocked(fetchNotesPage)).toHaveBeenCalledTimes(1));
    expect(repo.getSnapshot().loadingMore).toBe(true);
    await Promise.resolve();
    expect(vi.mocked(fetchNotesPage)).toHaveBeenCalledTimes(1);

    loading.resolve({ notes: firstPage(), nextCursor: cursor });
    const loaded = await reading;
    client.setQueryData(notesKey(scope), loaded);

    await vi.waitFor(() => expect(vi.mocked(fetchNotesPage)).toHaveBeenCalledTimes(2));
    expect(vi.mocked(fetchNotesPage).mock.calls[1][1]).toEqual({ limit: NOTE_PAGE_SIZE, cursor });

    next.resolve({ notes: secondPage(), nextCursor: null });
    await expect(more).resolves.toBe(1);
    expect(repo.getNotes().map(item => item.id)).toEqual(["a", "b", "c"]);
    expect(repo.getSnapshot().hasMore).toBe(false);
    expect(repo.getSnapshot().loadingMore).toBe(false);
  });

  it("holt nach einem Nachladen beim Neuladen so viele Seiten wie geladen und verliert keine Seite", async () => {
    connected = true;
    vi.mocked(fetchNotesPage).mockResolvedValueOnce({ notes: firstPage(), nextCursor: cursor });
    client.setQueryData(notesKey(scope), await repo.read());

    const next = deferred<Page>();
    const refreshedFirst = deferred<Page>();
    const refreshedSecond = deferred<Page>();
    vi.mocked(fetchNotesPage).mockReturnValueOnce(next.promise)
      .mockReturnValueOnce(refreshedFirst.promise).mockReturnValueOnce(refreshedSecond.promise);

    const more = repo.loadMore();
    const reading = repo.read();
    // Das Neuladen darf erst nach dem laufenden Nachladen anfragen.
    await vi.waitFor(() => expect(vi.mocked(fetchNotesPage)).toHaveBeenCalledTimes(2));
    expect(vi.mocked(fetchNotesPage).mock.calls[1][1]).toEqual({ limit: NOTE_PAGE_SIZE, cursor });

    next.resolve({ notes: secondPage(), nextCursor: null });
    await expect(more).resolves.toBe(1);
    expect(repo.getNotes().map(item => item.id)).toEqual(["a", "b", "c"]);

    await vi.waitFor(() => expect(vi.mocked(fetchNotesPage)).toHaveBeenCalledTimes(3));
    // Das Neuladen beginnt wieder bei der ersten Seite und holt beide Seiten.
    expect(vi.mocked(fetchNotesPage).mock.calls[2][1]).toEqual({ limit: NOTE_PAGE_SIZE, cursor: null });
    refreshedFirst.resolve({ notes: firstPage(), nextCursor: cursor });
    await vi.waitFor(() => expect(vi.mocked(fetchNotesPage)).toHaveBeenCalledTimes(4));
    expect(vi.mocked(fetchNotesPage).mock.calls[3][1]).toEqual({ limit: NOTE_PAGE_SIZE, cursor });

    refreshedSecond.resolve({ notes: secondPage(), nextCursor: null });
    const refreshed = await reading;
    expect(refreshed.map(item => item.id)).toEqual(["a", "b", "c"]);
    expect(new Set(refreshed.map(item => item.id)).size).toBe(3);
    expect(repo.getSnapshot().hasMore).toBe(false);
    expect(repo.getSnapshot().loadingMore).toBe(false);
  });

  it("blockiert das Nachladen nicht, wenn ein Neuladen abbricht", async () => {
    connected = true;
    vi.mocked(fetchNotesPage).mockResolvedValueOnce({ notes: firstPage(), nextCursor: cursor });
    client.setQueryData(notesKey(scope), await repo.read());

    const failing = deferred<Page>();
    const next = deferred<Page>();
    vi.mocked(fetchNotesPage).mockReturnValueOnce(failing.promise).mockReturnValueOnce(next.promise);

    const reading = repo.read();
    const more = repo.loadMore();
    await vi.waitFor(() => expect(vi.mocked(fetchNotesPage)).toHaveBeenCalledTimes(2));

    failing.reject(new TypeError("Failed to fetch"));
    // Der Netzfehler fällt auf die zuletzt gesicherte Kopie zurück.
    await expect(reading).resolves.toEqual(firstPage());

    // Der Ausgangskorb des Nachladens bleibt der Cursor des letzten guten Stands.
    await vi.waitFor(() => expect(vi.mocked(fetchNotesPage)).toHaveBeenCalledTimes(3));
    expect(vi.mocked(fetchNotesPage).mock.calls[2][1]).toEqual({ limit: NOTE_PAGE_SIZE, cursor });
    next.resolve({ notes: secondPage(), nextCursor: null });
    await expect(more).resolves.toBe(1);
    expect(repo.getSnapshot().hasMore).toBe(false);
  });
});

describe("deep link lookup", () => {
  it("lädt eine Notiz außerhalb der geladenen Seiten nach und hängt sie an", async () => {
    connected = true;
    vi.mocked(fetchNotes).mockResolvedValue([{ ...base, id: "weit-weg", revision: 2, title: "Weit weg" }]);

    const found = await repo.loadNote("weit-weg");

    expect(found?.id).toBe("weit-weg");
    expect(vi.mocked(fetchNotes)).toHaveBeenCalledWith("tenant", "weit-weg");
    expect(repo.getNotes().map(note => note.id)).toEqual(["note", "weit-weg"]);
  });

  it("gibt eine fehlende Berechtigung weiter, statt eine Notiz zu erfinden", async () => {
    connected = true;
    vi.mocked(fetchNotes).mockRejectedValue(Object.assign(new Error("Kein Zugriff auf diesen Mandanten"), { code: "42501" }));

    await expect(repo.loadNote("fremd")).rejects.toMatchObject({ code: "42501" });
    expect(repo.getNotes().map(note => note.id)).toEqual(["note"]);
  });

  it("liefert null für Notizen, die die Lese-RPC nicht zurückgibt", async () => {
    connected = true;
    vi.mocked(fetchNotes).mockResolvedValue([]);

    await expect(repo.loadNote("archiviert")).resolves.toBeNull();
    expect(repo.getNotes().map(note => note.id)).toEqual(["note"]);
  });

  it("übernimmt keine ältere Serverfassung über eine neuere lokale", async () => {
    connected = true;
    client.setQueryData(notesKey(scope), [{ ...base, revision: 7, content: "Lokal neu" }]);
    vi.mocked(fetchNotes).mockResolvedValue([{ ...base, revision: 3, content: "Server alt" }]);

    const found = await repo.loadNote("note");

    expect(found?.content).toBe("Lokal neu");
    expect(repo.getNotes()[0].content).toBe("Lokal neu");
  });

  it("lädt offline nichts nach", async () => {
    connected = false;

    await expect(repo.loadNote("note")).resolves.toBeNull();
    expect(vi.mocked(fetchNotes)).not.toHaveBeenCalled();
  });
});

describe("filter counts", () => {
  it("holt die Zähler nach einer bestätigten Übertragung neu", async () => {
    connected = true;
    vi.mocked(sendWrite).mockResolvedValue({ ...base, id: "neu", revision: 0, content: "Text" });
    await repo.queue({ title: "Neu", content: "Text" });
    const spy = vi.spyOn(client, "invalidateQueries");

    await repo.sync();

    expect(spy).toHaveBeenCalledWith({ queryKey: noteCountsKey(scope), exact: true });
  });

  it("holt die Zähler nach einer Metadatenänderung neu", async () => {
    connected = true;
    const spy = vi.spyOn(client, "invalidateQueries");

    await repo.patch("note", { is_pinned: true });

    expect(spy).toHaveBeenCalledWith({ queryKey: noteCountsKey(scope), exact: true });
  });

  it("fordert offline keine Zähler an", async () => {
    connected = false;
    const spy = vi.spyOn(client, "invalidateQueries");

    await repo.patch("note", { is_pinned: true });

    expect(spy).not.toHaveBeenCalled();
  });
});

describe("serverseitige Volltextsuche", () => {
  const serverHit: QuickNote = {
    ...base, id: "server-hit", title: "Haushalt", content: "<p>Haushaltsplan</p>",
    search_snippet: "[[[Haushaltsplan]]]",
  };

  it("fragt die RPC und ergänzt passende lokale Notizen aus dem Ausgangskorb", async () => {
    connected = true;
    vi.mocked(searchNotes).mockResolvedValue({ notes: [serverHit], nextCursor: null, total: 1 });
    vi.mocked(sendWrite).mockResolvedValue({ ...base, id: "lokal", revision: 0, title: "Haushaltsnotiz", content: "offline" });
    const created = await repo.queue({ title: "Haushaltsnotiz", content: "offline" });

    const page = await repo.search("  Haushalt ");

    expect(searchNotes).toHaveBeenCalledWith("tenant", "Haushalt", { limit: 30, cursor: null }, undefined);
    expect(page.notes.map(note => note.id)).toEqual([created.id, "server-hit"]);
    expect(page.nextCursor).toBeNull();
    expect(page.total).toBe(2);
    expect(page.notes.find(note => note.id === created.id)?.sync_status).toBeDefined();
  });

  it("reicht den Cursor weiter und hängt lokale Treffer nur an die erste Seite", async () => {
    connected = true;
    const cursor = { version: 1 as const, q: "Haushalt", rank: 0.5, created_at: "2026-11-01T10:00:00Z", id: "server-hit" };
    vi.mocked(searchNotes).mockResolvedValue({ notes: [{ ...base, id: "seite-2" }], nextCursor: null, total: 5 });
    vi.mocked(sendWrite).mockResolvedValue({ ...base, id: "lokal", revision: 0, title: "Haushaltsnotiz", content: "offline" });
    await repo.queue({ title: "Haushaltsnotiz", content: "offline" });

    const page = await repo.search("Haushalt", cursor);

    expect(searchNotes).toHaveBeenCalledWith("tenant", "Haushalt", { limit: 30, cursor }, undefined);
    expect(page.notes.map(note => note.id)).toEqual(["seite-2"]);
    expect(page.total).toBe(5);
  });

  it("sucht offline lokal und ruft die RPC nicht auf", async () => {
    connected = false;
    await repo.queue({ title: "Haushaltsidee", content: "ohne Verbindung" });

    const page = await repo.search("Haushalt");

    expect(searchNotes).not.toHaveBeenCalled();
    expect(page.notes.map(note => note.title)).toContain("Haushaltsidee");
    expect(page.nextCursor).toBeNull();
    expect(page.total).toBe(page.notes.length);
  });

  it("fällt bei einem Netzfehler auf den lokalen Bestand zurück", async () => {
    connected = true;
    await repo.queue({ title: "Haushaltsidee", content: "ohne Verbindung" });
    vi.mocked(searchNotes).mockRejectedValue(new TypeError("Failed to fetch"));

    const page = await repo.search("Haushalt");

    expect(page.notes.map(note => note.title)).toContain("Haushaltsidee");
    expect(page.nextCursor).toBeNull();
  });

  it("gibt für einen leeren Begriff sofort ein leeres Ergebnis zurück", async () => {
    connected = true;

    await expect(repo.search("   ")).resolves.toEqual({ notes: [], nextCursor: null, total: 0 });
    expect(searchNotes).not.toHaveBeenCalled();
  });
});
