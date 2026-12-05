import { afterEach, describe, expect, it } from "vitest";
import { installFakeIndexedDB } from "@/test/fakeIndexedDB";
import { LocalWritesLockedError, lockLocalWrites, unlockLocalWrites } from "@/features/privacy/localWriteLock";
import { normalizeNoteWrites, noteStorage, releasedSuccessors, type NoteWrite } from "./storage";

installFakeIndexedDB();
afterEach(() => unlockLocalWrites());

const write = (overrides: Partial<NoteWrite>): NoteWrite => ({
  id: "write",
  scope: "user:tenant",
  noteId: "note",
  kind: "edit",
  title: "Titel",
  content: "Text",
  createdAt: "2026-12-04T10:00:00Z",
  status: "pending",
  ...overrides,
});

describe("Outbox-Reparaturen", () => {
  it("gibt alle direkten Nachfolger eines verworfenen Vorgangs mit dessen Basisrevision frei", () => {
    const discarded = write({ id: "patch", kind: "patch", baseRevision: 4, status: "error" });
    const successor = write({ id: "edit", dependsOn: "patch" });
    const later = write({ id: "later", dependsOn: "patch", createdAt: "2026-12-04T11:00:00Z" });
    const unrelated = write({ id: "other", noteId: "other" });

    expect(releasedSuccessors([discarded, successor, later, unrelated], discarded)).toEqual([
      { ...successor, dependsOn: undefined, baseRevision: 4 },
      { ...later, dependsOn: undefined, baseRevision: 4 },
    ]);
  });

  it("löst verwaiste Ketten und führt Alt-Metadatenkonflikte als wiederholbaren Fehler", () => {
    const orphan = write({ id: "edit", dependsOn: "gone" });
    const legacy = write({ id: "legacy", kind: "patch", status: "conflict", error: "NOTE_CONFLICT" });
    const chained = write({ id: "second", dependsOn: "edit" });

    const normalized = normalizeNoteWrites([orphan, legacy, chained]);

    expect(normalized[0]).toMatchObject({ dependsOn: undefined });
    expect(normalized[1]).toMatchObject({ kind: "patch", status: "error", error: "NOTE_CONFLICT" });
    expect(normalized[2]).toMatchObject({ dependsOn: "edit" });
  });

  it("macht den Textnachfolger eines verworfenen Create selbst zum Create", () => {
    const created = write({ id: "create", kind: "create", content: "Erster Stand", color: "#3b82f6", isPinned: true });
    const edit = write({ id: "edit", kind: "edit", dependsOn: "create", title: "Titel", content: "Neuer Stand" });

    const [released] = releasedSuccessors([created, edit], created);

    expect(released).toMatchObject({
      id: "edit", kind: "create", dependsOn: undefined, title: "Titel", content: "Neuer Stand",
      color: "#3b82f6", isPinned: true,
    });
    expect(released.baseRevision).toBeUndefined();
  });

  it("hebt eine eigene Basisrevision nie auf den Stand des verworfenen Vorgangs", () => {
    const discarded = write({ id: "patch", kind: "patch", baseRevision: 9, status: "error" });
    const ownBase = write({ id: "own", kind: "edit", dependsOn: "patch", baseRevision: 5 });
    const inherited = write({ id: "inherited", kind: "edit", dependsOn: "patch" });

    const released = releasedSuccessors([discarded, ownBase, inherited], discarded);

    expect(released.map(item => [item.id, item.baseRevision])).toEqual([["own", 5], ["inherited", 9]]);
  });

  it("gibt beim Verwerfen auch im gespeicherten Ausgangskorb frei", async () => {
    const scope = "u1:t1";
    const patch = write({ id: "patch", scope, kind: "patch", baseRevision: 4, status: "error", patch: { is_pinned: true } });
    const edit = write({ id: "edit", scope, dependsOn: "patch" });
    await noteStorage.deleteScope(scope);
    await noteStorage.putWrite(patch);
    await noteStorage.putWrite(edit);

    await noteStorage.deleteWrite(patch.id);

    // Bewusst roh gelesen: normalizeNoteWrites würde einen nicht freigegebenen
    // Nachfolger beim Lesen verdecken. Der gespeicherte Satz muss stimmen.
    const stored = (await noteStorage.allWrites()).filter(item => item.scope === scope);
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ id: "edit", dependsOn: undefined, baseRevision: 4 });
    expect((await noteStorage.writes(scope)).map(item => item.id)).toEqual(["edit"]);

    await noteStorage.deleteScope(scope);
  });

  it("gibt mehrere Nachfolger frei, behält die Kette und verwirft keinen lokalen Text", async () => {
    const scope = "u-multi:t1";
    const patch = write({ id: "patch", scope, kind: "patch", patch: { is_pinned: true }, baseRevision: 4, status: "error" });
    const first = write({ id: "first", scope, dependsOn: "patch", content: "Erster Nachfolger", createdAt: "2026-12-04T10:01:00Z" });
    const second = write({ id: "second", scope, dependsOn: "patch", content: "Zweiter Nachfolger", createdAt: "2026-12-04T10:02:00Z" });
    const chained = write({ id: "chained", scope, dependsOn: "first", content: "Dritter Stand", createdAt: "2026-12-04T10:03:00Z" });
    await noteStorage.deleteScope(scope);
    for (const item of [patch, first, second, chained]) await noteStorage.putWrite(item);

    await noteStorage.deleteWrite(patch.id);

    const stored = (await noteStorage.allWrites()).filter(item => item.scope === scope);
    expect(stored.map(item => [item.id, item.dependsOn, item.baseRevision, item.content]).sort()).toEqual([
      ["chained", "first", undefined, "Dritter Stand"],
      ["first", undefined, 4, "Erster Nachfolger"],
      ["second", undefined, 4, "Zweiter Nachfolger"],
    ]);
    await noteStorage.deleteScope(scope);
  });

  it("legt einen verworfenen Create als Create mit dem neuesten Text wieder an", async () => {
    const scope = "u-create:t1";
    const created = write({ id: "create", scope, noteId: "n-neu", kind: "create", content: "Erster Stand" });
    const edit = write({ id: "edit", scope, noteId: "n-neu", kind: "edit", dependsOn: "create", content: "Neuer Stand", createdAt: "2026-12-04T10:05:00Z" });
    await noteStorage.deleteScope(scope);
    await noteStorage.putWrite(created);
    await noteStorage.putWrite(edit);

    await noteStorage.deleteWrite(created.id);

    const stored = (await noteStorage.allWrites()).filter(item => item.scope === scope);
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ id: "edit", noteId: "n-neu", kind: "create", content: "Neuer Stand", dependsOn: undefined });
    expect(stored[0].baseRevision).toBeUndefined();
    await noteStorage.deleteScope(scope);
  });
});

describe("Mehrere Tabs auf derselben Notiz", () => {
  it("reiht zwei gleichzeitige Vorgänge in einer Kette statt in zwei Zweigen ein", async () => {
    const scope = "u-tabs:t1";
    await noteStorage.deleteScope(scope);
    await noteStorage.putWrite(write({ id: "base", scope, noteId: "note", baseRevision: 4 }));

    await Promise.all([
      noteStorage.enqueue(write({ id: "tab-a", scope, noteId: "note", baseRevision: 4, content: "Aus Tab A", createdAt: "2026-12-04T10:01:00Z" })),
      noteStorage.enqueue(write({ id: "tab-b", scope, noteId: "note", baseRevision: 4, content: "Aus Tab B", createdAt: "2026-12-04T10:02:00Z" })),
    ]);

    const created = (await noteStorage.allWrites()).filter(item => item.scope === scope && item.id !== "base");
    const onBase = created.filter(item => item.dependsOn === "base");
    const chained = created.filter(item => item.dependsOn && item.dependsOn !== "base");
    expect(onBase).toHaveLength(1);
    expect(chained).toHaveLength(1);
    expect(chained[0].dependsOn).toBe(onBase[0].id);
    // Ein Nachfolger trägt nie eine eigene Basis; er erbt sie erst bei der Quittung.
    expect(created.every(item => item.baseRevision === undefined)).toBe(true);
    expect(created.map(item => item.content).sort()).toEqual(["Aus Tab A", "Aus Tab B"]);
    // Die Kette ist linear: Vorgänger stehen vor ihren Nachfolgern.
    expect((await noteStorage.writes(scope)).map(item => item.id)).toEqual(["base", onBase[0].id, chained[0].id]);

    await noteStorage.deleteScope(scope);
  });

  it("reiht nicht ein, solange ein Vorgang der Notiz einen Konflikt hat", async () => {
    const scope = "u-conflict:t1";
    await noteStorage.deleteScope(scope);
    await noteStorage.putWrite(write({ id: "conflict", scope, noteId: "note", baseRevision: 4, status: "conflict" }));

    await expect(noteStorage.enqueue(write({ id: "next", scope, noteId: "note", baseRevision: 4 })))
      .rejects.toThrow("Synchronisierungskonflikt");

    expect((await noteStorage.allWrites()).some(item => item.id === "next")).toBe(false);
    await noteStorage.deleteScope(scope);
  });

  it("sichert den neuesten Text als Kopie und entfernt die Kette in einem Vorgang", async () => {
    const scope = "u-rescue:t1";
    await noteStorage.deleteScope(scope);
    await noteStorage.putWrite(write({ id: "failed", scope, noteId: "alt", baseRevision: 4, status: "conflict", content: "Alter Text" }));
    await noteStorage.putWrite(write({ id: "appended", scope, noteId: "alt", dependsOn: "failed", content: "Neuester Text", createdAt: "2026-12-04T10:09:00Z" }));
    await noteStorage.putWrite(write({ id: "other", scope, noteId: "andere", content: "Bleibt" }));

    const copy = await noteStorage.rescueInto(write({
      id: "copy", scope, noteId: "neu", kind: "create", title: "Titel", content: "Vorlage", createdAt: "2026-12-04T10:10:00Z",
    }), "alt");

    expect(copy).toMatchObject({ id: "copy", noteId: "neu", kind: "create", content: "Neuester Text" });
    expect(copy.dependsOn).toBeUndefined();
    expect(copy.baseRevision).toBeUndefined();
    const stored = (await noteStorage.allWrites()).filter(item => item.scope === scope);
    expect(stored.map(item => item.id).sort()).toEqual(["copy", "other"]);
    await noteStorage.deleteScope(scope);
  });

  it("hinterlässt beim gleichzeitigen Verwerfen und Einreihen keine Waise", async () => {
    const scope = "u-race:t1";
    await noteStorage.deleteScope(scope);
    await noteStorage.putWrite(write({ id: "tip", scope, noteId: "note", baseRevision: 4 }));

    await Promise.all([
      noteStorage.deleteWrite("tip"),
      noteStorage.enqueue(write({ id: "next", scope, noteId: "note", baseRevision: 4, content: "Parallel", createdAt: "2026-12-04T10:01:00Z" })),
    ]);

    const stored = (await noteStorage.allWrites()).filter(item => item.scope === scope);
    const ids = new Set(stored.map(item => item.id));
    expect(stored.every(item => !item.dependsOn || ids.has(item.dependsOn))).toBe(true);
    expect(stored.some(item => item.content === "Parallel")).toBe(true);
    await noteStorage.deleteScope(scope);
  });
});

describe("Schreibsperre während der Abmeldung", () => {
  it("lehnt einen Schreibvorgang ab, statt ihn still zu verwerfen, und schreibt nach der Anmeldung", async () => {
    const scope = "u-lock:t1";
    await noteStorage.deleteScope(scope);

    lockLocalWrites("u-lock", "Abmeldung läuft");
    const blocked = noteStorage.putWrite(write({ id: "blocked", scope }));

    await expect(blocked).rejects.toBeInstanceOf(LocalWritesLockedError);
    await expect(blocked).rejects.toThrow(/Abmeldung/);
    expect((await noteStorage.allWrites()).filter(item => item.scope === scope)).toEqual([]);

    // Die nächste echte Anmeldung hebt die Sperre auf; derselbe Vorgang darf dann.
    unlockLocalWrites();
    await noteStorage.putWrite(write({ id: "after-login", scope }));
    expect((await noteStorage.writes(scope)).map(item => item.id)).toEqual(["after-login"]);

    await noteStorage.deleteScope(scope);
  });
});
