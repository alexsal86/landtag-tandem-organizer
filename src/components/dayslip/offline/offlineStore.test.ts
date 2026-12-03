import { beforeEach, describe, expect, it } from "vitest";
import { clearDaySlipOfflineCopies, createDaySlipOfflineStore, type OfflineSnapshot } from "./offlineStore";
import { fakeIndexedDb } from "./__tests__/fakeIndexedDb";

const snapshot = (): OfflineSnapshot => ({
  store: { "2026-12-01": { html: "<p data-line-id=\"a\">Test</p>", plainText: "Test" } },
  settings: {
    recurringItems: [{ id: "r", text: "Postfach leeren", weekday: "all" }],
    dayTemplates: [],
    weekdayTemplates: {},
    weekPlan: null,
  },
  queue: [{
    key: "2026-12-01",
    version: 2,
    enqueuedAt: 1,
    attempts: 1,
    lastError: "offline",
    baseRevision: 4,
    baseData: { html: "<p data-line-id=\"a\">Ausgang</p>", plainText: "Ausgang" },
  }],
  revisions: { "2026-12-01": 4 },
  linkStates: {},
  savedAt: 42,
});

beforeEach(() => localStorage.clear());

describe("dauerhafte Tageszettel-Ablage", () => {
  it("schreibt und liest Zettel, Einstellungen, Revisionen und Basisstände aus IndexedDB", async () => {
    const { factory, data } = fakeIndexedDb();
    const store = await createDaySlipOfflineStore("user-a:tenant", { indexedDB: factory as never, storage: null });

    expect(store.backing).toBe("indexeddb");
    expect(await store.read()).toBeNull();
    await store.write(snapshot());
    expect(await store.read()).toEqual(snapshot());
    expect(data.get("snapshots")?.size).toBe(1);

    await store.clear();
    expect(await store.read()).toBeNull();
  });

  it("löst erst auf, wenn die Transaktion abgeschlossen ist", async () => {
    const { factory, holdCompletion, releaseCompletion } = fakeIndexedDb();
    const store = await createDaySlipOfflineStore("user-a:tenant", { indexedDB: factory as never, storage: null });

    holdCompletion();
    const writing = store.write(snapshot());
    await new Promise(resolve => setTimeout(resolve, 0));
    let settled = false;
    void writing.then(() => { settled = true; });
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(settled).toBe(false);

    releaseCompletion();
    await expect(writing).resolves.toBeUndefined();
    expect(await store.read()).toEqual(snapshot());
  });

  it("meldet Schreibfehler und behält den letzten erfolgreichen Stand", async () => {
    const { factory, failNext } = fakeIndexedDb();
    const store = await createDaySlipOfflineStore("user-a:tenant", { indexedDB: factory as never, storage: null });
    await store.write(snapshot());

    failNext("put", "Quota im IndexedDB");
    await expect(store.write({ ...snapshot(), savedAt: 99 })).rejects.toThrow("Quota im IndexedDB");
    expect((await store.read())?.savedAt).toBe(42);
  });

  it("meldet Löschfehler, statt eine vollständige Bereinigung vorzutäuschen", async () => {
    const { factory, failNext } = fakeIndexedDb();
    const store = await createDaySlipOfflineStore("user-a:tenant", { indexedDB: factory as never, storage: null });
    await store.write(snapshot());

    failNext("delete", "Löschen blockiert");
    await expect(store.clear()).rejects.toThrow("Löschen blockiert");
    expect(await store.read()).toEqual(snapshot());
  });

  it("reinigt IndexedDB auch dann, wenn die localStorage-Rückfallebene nicht löschen kann", async () => {
    const { factory } = fakeIndexedDb();
    const own = await createDaySlipOfflineStore("day-slip-v2:user-a:tenant", { indexedDB: factory as never, storage: null });
    await own.write(snapshot());
    const blockedStorage = {
      length: 1,
      key: () => "day-slip-offline-v1:day-slip-v2:user-a:tenant",
      getItem: () => null,
      setItem: () => undefined,
      removeItem: () => { throw new Error("localStorage blockiert"); },
      clear: () => undefined,
    } as Storage;

    await expect(clearDaySlipOfflineCopies("user-a", { indexedDB: factory as never, storage: blockedStorage }))
      .rejects.toThrow("localStorage blockiert");
    // Der Fehler wird gemeldet, aber die tiefere Ablage wurde trotzdem bereinigt.
    expect(await own.read()).toBeNull();
  });

  it("meldet auch Fehler beim Löschen der Kontokopien", async () => {
    const { factory, failNext } = fakeIndexedDb();
    const own = await createDaySlipOfflineStore("day-slip-v2:user-a:tenant", { indexedDB: factory as never, storage: null });
    await own.write(snapshot());

    failNext("delete", "Kontokopie blockiert");
    await expect(clearDaySlipOfflineCopies("user-a", { indexedDB: factory as never, storage: null }))
      .rejects.toThrow("Kontokopie blockiert");
    expect((await own.read())?.savedAt).toBe(42);
  });

  it("fällt auf localStorage zurück, wenn IndexedDB fehlt", async () => {
    const store = await createDaySlipOfflineStore("user-a:tenant", { indexedDB: null, storage: localStorage });
    expect(store.backing).toBe("localstorage");

    await store.write(snapshot());
    expect(await store.read()).toEqual(snapshot());
    await store.clear();
    expect(await store.read()).toBeNull();
  });

  it("fällt auch bei einem Fehler beim Öffnen zurück und blockiert nicht", async () => {
    const broken = { open: () => { const request: Record<string, unknown> = { onerror: null }; queueMicrotask(() => (request.onerror as ((error: unknown) => void) | null)?.(new Error("denied"))); return request; } };
    const store = await createDaySlipOfflineStore("user-a:tenant", { indexedDB: broken as never, storage: localStorage });

    expect(store.backing).toBe("localstorage");
    await store.write(snapshot());
    expect((await store.read())?.store["2026-12-01"].plainText).toBe("Test");
  });

  it("entfernt beim Bereinigen nur die Kopien des eigenen Kontos", async () => {
    const own = "day-slip-offline-v1:day-slip-v2:user-a:tenant";
    const foreign = "day-slip-offline-v1:day-slip-v2:user-b:tenant";
    localStorage.setItem(own, "{}");
    localStorage.setItem(foreign, "{}");

    expect(await clearDaySlipOfflineCopies("user-a", { indexedDB: null, storage: localStorage })).toBe(1);
    expect(localStorage.getItem(own)).toBeNull();
    expect(localStorage.getItem(foreign)).not.toBeNull();
  });

  it("entfernt die Kopien auch aus IndexedDB und lässt fremde Konten stehen", async () => {
    const { factory } = fakeIndexedDb();
    const own = await createDaySlipOfflineStore("day-slip-v2:user-a:tenant", { indexedDB: factory as never, storage: null });
    const foreign = await createDaySlipOfflineStore("day-slip-v2:user-b:tenant", { indexedDB: factory as never, storage: null });
    await own.write(snapshot());
    await foreign.write(snapshot());

    expect(await clearDaySlipOfflineCopies("user-a", { indexedDB: factory as never, storage: null })).toBe(1);
    expect(await own.read()).toBeNull();
    expect((await foreign.read())?.savedAt).toBe(42);
  });

  it("liefert ohne jede Ablage null statt zu werfen", async () => {
    const store = await createDaySlipOfflineStore("user-a:tenant", { indexedDB: null, storage: null });
    expect(store.backing).toBe("memory");
    expect(await store.read()).toBeNull();
    await store.write(snapshot());
    expect((await store.read())?.savedAt).toBe(42);
  });
});
