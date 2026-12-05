import { describe, expect, it } from "vitest";
import { installFakeIndexedDB } from "@/test/fakeIndexedDB";
import { normalizeNoteWrites, noteStorage, releasedSuccessors, type NoteWrite } from "./storage";

installFakeIndexedDB();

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

  it("gibt Nachfolger beim Verwerfen auch im gespeicherten Ausgangskorb frei", async () => {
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
});
