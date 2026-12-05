import { describe, expect, it } from "vitest";
import { buildQueuedWrite, canRetryWrite, isWriteSendable } from "./outbox";
import type { NoteWrite } from "./storage";

const write = (patch: Partial<NoteWrite> = {}): NoteWrite => ({
  id: "op",
  scope: "user:tenant",
  noteId: "note",
  kind: "edit",
  title: "Titel",
  content: "Text",
  createdAt: "2026-12-04T10:00:00.000Z",
  status: "pending",
  ...patch,
});

describe("buildQueuedWrite", () => {
  it("baut einen lokalen Anlegevorgang mit stabilen Feldern", () => {
    expect(buildQueuedWrite({
      input: { title: "Neu", content: "Text", color: "#ffffff", isPinned: true },
      noteId: "neu",
      scopeId: "user:tenant",
      operationId: "op",
      createdAt: "2026-12-04T10:00:00.000Z",
    })).toEqual({
      id: "op", scope: "user:tenant", noteId: "neu", kind: "create",
      title: "Neu", content: "Text", color: "#ffffff", isPinned: true,
      baseRevision: undefined, createdAt: "2026-12-04T10:00:00.000Z", status: "pending",
    });
  });

  it("übernimmt bei einer Bearbeitung Basisstand und Text", () => {
    const queued = buildQueuedWrite({
      input: { note: { id: "note", title: "Alt", content: "Stand", revision: 4 }, title: "Alt", content: "Neu" },
      noteId: "note",
      scopeId: "user:tenant",
      operationId: "op",
      baseRevision: 4,
      createdAt: "2026-12-04T10:00:00.000Z",
    });

    expect(queued).toMatchObject({ kind: "edit", title: "Alt", content: "Neu", baseRevision: 4 });
  });

  it("entnimmt Titel und Text einer Metadatenänderung dem bekannten Stand", () => {
    const queued = buildQueuedWrite({
      input: {
        note: { id: "note", title: "Bekannt", content: "Bleibt", revision: 7 },
        patch: { is_pinned: true },
        color: "#000000",
        isPinned: false,
      },
      noteId: "note",
      scopeId: "user:tenant",
      operationId: "op",
      baseRevision: 7,
      createdAt: "2026-12-04T10:00:00.000Z",
    });

    expect(queued).toMatchObject({ kind: "patch", title: "Bekannt", content: "Bleibt", patch: { is_pinned: true } });
    expect(queued.color).toBeUndefined();
    expect(queued.isPinned).toBeUndefined();
  });
});

describe("isWriteSendable", () => {
  it("sendet nur wartende Vorgänge ohne Vorgänger und ohne blockierte Zeile", () => {
    const running = write({ id: "running", noteId: "other" });

    expect(isWriteSendable(write(), [running])).toBe(true);
    expect(isWriteSendable(write({ status: "error" }), [])).toBe(false);
    expect(isWriteSendable(write({ dependsOn: "previous" }), [])).toBe(false);
    expect(isWriteSendable(write(), [write({ status: "conflict" })])).toBe(false);
    expect(isWriteSendable(write(), [write({ id: "successor", dependsOn: "op" })])).toBe(true);
  });
});

describe("canRetryWrite", () => {
  it("erlaubt nur eigene Vorgänge und keine Textkonflikte", () => {
    expect(canRetryWrite(write({ status: "error" }), "user:tenant")).toBe(true);
    expect(canRetryWrite(write({ kind: "patch", status: "conflict" }), "user:tenant")).toBe(true);
    expect(canRetryWrite(write({ kind: "edit", status: "conflict" }), "user:tenant")).toBe(false);
    expect(canRetryWrite(write({ status: "error" }), "other:tenant")).toBe(false);
  });
});
