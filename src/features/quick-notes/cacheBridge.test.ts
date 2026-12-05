import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_KNOWN_NOTES } from "./boundedCache";
import { NotesCacheBridge, type NoteSnapshotStore } from "./cacheBridge";
import type { QuickNote } from "./types";

const note = (id: string): QuickNote => ({
  id,
  tenant_id: "tenant",
  user_id: "user",
  revision: 1,
  title: id,
  content: "",
  color: null,
  is_pinned: false,
  created_at: "2026-11-04T10:00:00Z",
  updated_at: "2026-11-04T10:00:00Z",
});

const key = ["quick-notes", "user", "tenant"] as const;

let client: QueryClient;
let store: NoteSnapshotStore;
let allowed: boolean;
let disposed: boolean;
let errors: string[];
let bridge: NotesCacheBridge;

beforeEach(() => {
  client = new QueryClient();
  allowed = true;
  disposed = false;
  errors = [];
  store = {
    writeSnapshot: vi.fn(async () => {}),
    readSnapshot: vi.fn(async () => undefined),
    removeSnapshot: vi.fn(async () => {}),
  };
  bridge = new NotesCacheBridge({
    client,
    key,
    scopeId: "user:tenant",
    store,
    canWrite: () => allowed,
    isDisposed: () => disposed,
    onError: message => errors.push(message),
  });
});

describe("NotesCacheBridge", () => {
  it("liest und schreibt den Query-Cache, solange die Sitzung lebt", () => {
    bridge.setNotes([note("a")]);

    expect(bridge.notes().map(item => item.id)).toEqual(["a"]);
    expect(bridge.known("a")?.id).toBe("a");

    disposed = true;
    expect(bridge.notes()).toEqual([]);
    bridge.setNotes([note("b")]);
    expect(client.getQueryData<QuickNote[]>(key)?.map(item => item.id)).toEqual(["a"]);
  });

  it("schreibt bei aktiver lokaler Sperre nicht in den Cache", () => {
    allowed = false;

    bridge.setNotes([note("a")]);

    expect(client.getQueryData(key)).toBeUndefined();
  });

  it("begrenzt bekannte Notizen, ohne die geladene Liste zu kürzen", () => {
    const many = Array.from({ length: MAX_KNOWN_NOTES + 5 }, (_, index) => note(`n${index}`));

    bridge.setNotes(many);

    expect(bridge.notes()).toHaveLength(many.length);
    expect(bridge.size().knownNotes).toBe(MAX_KNOWN_NOTES);
  });

  it("sichert den aktuellen Stand und meldet Fehler der Offline-Kopie", async () => {
    bridge.setNotes([note("a")]);
    await bridge.persist();
    expect(store.writeSnapshot).toHaveBeenCalledWith("user:tenant", [expect.objectContaining({ id: "a" })]);

    vi.mocked(store.writeSnapshot).mockRejectedValueOnce(new Error("QuotaExceeded"));
    await bridge.persist();
    expect(errors).toEqual(["Notiz-Cache nicht verfügbar: QuotaExceeded"]);

    await bridge.persist([note("b")], error => `Eigener Text: ${(error as Error).message}`);
    expect(store.writeSnapshot).toHaveBeenLastCalledWith("user:tenant", [expect.objectContaining({ id: "b" })]);
  });

  it("schreibt nach Freigabe oder Sperre keine Offline-Kopie", async () => {
    disposed = true;
    await bridge.persist();
    disposed = false;
    allowed = false;
    await bridge.persist();

    expect(store.writeSnapshot).not.toHaveBeenCalled();
  });

  it("reicht Snapshot-Zugriffe mit dem Arbeitsbereich weiter", async () => {
    await bridge.readSnapshot();
    await bridge.removeSnapshot();

    expect(store.readSnapshot).toHaveBeenCalledWith("user:tenant");
    expect(store.removeSnapshot).toHaveBeenCalledWith("user:tenant");
  });

  it("folgt bestätigten eigenen Revisionen und vergisst sie beim Freigeben", () => {
    bridge.recordRevision("note", 4, 5);
    bridge.recordRevision("note", 5, 6);

    expect(bridge.resolveBase("note", 4)).toBe(6);
    expect(bridge.resolveBase("note", 7)).toBe(7);
    expect(bridge.resolveBase("other", 4)).toBe(4);

    bridge.clear();
    expect(bridge.size()).toEqual({ knownNotes: 0, revisionNotes: 0 });
  });
});
