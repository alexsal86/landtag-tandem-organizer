import { describe, expect, it } from "vitest";
import { METADATA_CONFLICT_MESSAGE, classifyWriteFailure } from "./conflict";
import type { NoteWrite } from "./storage";

const write = (patch: Partial<NoteWrite> = {}): NoteWrite => ({
  id: "op",
  scope: "user:tenant",
  noteId: "note",
  kind: "edit",
  title: "Titel",
  content: "Text",
  baseRevision: 4,
  createdAt: "2026-12-04T10:00:00.000Z",
  status: "pending",
  ...patch,
});

describe("classifyWriteFailure", () => {
  it("lässt einen Textkonflikt als Entscheidung stehen", () => {
    expect(classifyWriteFailure(write(), "NOTE_CONFLICT: Die Notiz wurde inzwischen geändert")).toEqual({
      rebase: false,
      status: "conflict",
      message: "NOTE_CONFLICT: Die Notiz wurde inzwischen geändert",
    });
  });

  it("hebt einen Metadatenkonflikt einmalig und meldet ihn danach wiederholbar", () => {
    expect(classifyWriteFailure(write({ kind: "patch" }), "NOTE_CONFLICT")).toEqual({
      rebase: true,
      status: "error",
      message: METADATA_CONFLICT_MESSAGE,
    });
    expect(classifyWriteFailure(write({ kind: "patch", rebased: true }), "NOTE_CONFLICT")).toEqual({
      rebase: false,
      status: "error",
      message: METADATA_CONFLICT_MESSAGE,
    });
  });

  it("erkennt die Konfliktmeldung unabhängig von Groß- und Kleinschreibung", () => {
    expect(classifyWriteFailure(write(), "Die Notiz wurde Inzwischen Geändert").status).toBe("conflict");
  });

  it("gibt andere Fehler unverändert als Fehler zurück", () => {
    expect(classifyWriteFailure(write(), "Keine Berechtigung")).toEqual({
      rebase: false,
      status: "error",
      message: "Keine Berechtigung",
    });
  });
});
