import { describe, expect, it } from "vitest";
import { applyCountDelta, pendingNoteCountDelta } from "./filterCounts";
import type { NoteWrite } from "./storage";
import type { NoteCounts } from "./api";

const scope = { userId: "user", tenantId: "tenant" };

const write = (overrides: Partial<NoteWrite> = {}): NoteWrite => ({
  id: crypto.randomUUID(),
  scope: "user:tenant",
  noteId: "n1",
  kind: "create",
  title: "Neu",
  content: "<p>Text</p>",
  createdAt: "2026-12-05T09:00:00Z",
  status: "pending",
  ...overrides,
});

const serverCounts = (overrides: Partial<NoteCounts> = {}): NoteCounts => ({
  total: 10,
  byFilter: { all: 10, pinned: 2, due: 1, shared: 3, open: 4, linked: 6, stale: 2 },
  ...overrides,
});

describe("pendingNoteCountDelta", () => {
  it("zählt ohne wartende Vorgänge nichts dazu", () => {
    const delta = pendingNoteCountDelta([], scope);

    expect(delta.total).toBe(0);
    expect(delta.byFilter).toMatchObject({ all: 0, pinned: 0, open: 0 });
  });

  it("zählt eine offline angelegte Notiz genau einmal", () => {
    const delta = pendingNoteCountDelta([write()], scope);

    expect(delta.total).toBe(1);
    expect(delta.byFilter).toMatchObject({ all: 1, open: 1, pinned: 0, due: 0, shared: 0 });
  });

  it("zählt eine Kette aus Anlage und Bearbeitung nicht doppelt", () => {
    const create = write();
    const edit = write({
      kind: "edit", dependsOn: create.id, baseRevision: 0,
      title: "Neu", content: "<p>Bearbeitet</p>", createdAt: "2026-12-05T09:01:00Z",
    });

    const delta = pendingNoteCountDelta([create, edit], scope);

    expect(delta.total).toBe(1);
    expect(delta.byFilter.all).toBe(1);
  });

  it("übernimmt Metadaten der Kette in die Filter", () => {
    const create = write();
    const pin = write({
      kind: "patch", dependsOn: create.id, baseRevision: 0,
      patch: { is_pinned: true }, createdAt: "2026-12-05T09:01:00Z",
    });

    const delta = pendingNoteCountDelta([create, pin], scope);

    expect(delta.total).toBe(1);
    expect(delta.byFilter).toMatchObject({ all: 1, pinned: 1, open: 1 });
  });

  it("zählt eine offline angelegte, aber schon archivierte Notiz nicht", () => {
    const create = write();
    const archive = write({
      kind: "patch", dependsOn: create.id, baseRevision: 0,
      patch: { is_archived: true }, createdAt: "2026-12-05T09:01:00Z",
    });

    const delta = pendingNoteCountDelta([create, archive], scope);

    expect(delta.total).toBe(0);
    expect(delta.byFilter.all).toBe(0);
  });

  it("zählt Metadatenänderungen an bereits übertragenen Notizen nicht dazu", () => {
    // Die Zeile kennt der Server schon; sein Zähler enthält sie bereits.
    const delta = pendingNoteCountDelta([write({ kind: "patch", patch: { is_pinned: true } })], scope);

    expect(delta.total).toBe(0);
    expect(delta.byFilter.pinned).toBe(0);
  });

  it("ignoriert Vorgänge eines anderen Kontos oder Mandanten", () => {
    const delta = pendingNoteCountDelta([write({ scope: "other:tenant" })], scope);

    expect(delta.total).toBe(0);
  });
});

describe("applyCountDelta", () => {
  it("addiert den Ausgleich auf die Serverzähler", () => {
    const counts = applyCountDelta(serverCounts(), pendingNoteCountDelta([write()], scope));

    expect(counts.total).toBe(11);
    expect(counts.byFilter).toMatchObject({ all: 11, open: 5, linked: 6, pinned: 2 });
  });

  it("fällt nie unter null", () => {
    const counts = applyCountDelta(
      serverCounts({ total: 0, byFilter: { all: 0 } }),
      { total: -2, byFilter: { all: -3 } },
    );

    expect(counts.total).toBe(0);
    expect(counts.byFilter.all).toBe(0);
  });
});
