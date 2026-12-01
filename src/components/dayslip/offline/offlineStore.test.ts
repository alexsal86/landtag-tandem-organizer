import { beforeEach, describe, expect, it } from "vitest";
import { clearDaySlipOfflineCopies, createDaySlipOfflineStore, type OfflineSnapshot } from "./offlineStore";

const snapshot = (): OfflineSnapshot => ({
  store: { "2026-12-01": { html: "<p data-line-id=\"a\">Test</p>", plainText: "Test" } },
  settings: { recurringItems: [], dayTemplates: [], weekdayTemplates: {}, weekPlan: null },
  queue: [{ key: "2026-12-01", version: 2, enqueuedAt: 1, attempts: 1, lastError: "offline" }],
  savedAt: 42,
});

/** Kleiner IndexedDB-Ersatz: nur die Aufrufe, die die Ablage tatsächlich nutzt. */
function fakeIndexedDb() {
  const data = new Map<string, Map<string, unknown>>();
  const factory = {
    open() {
      const db = {
        objectStoreNames: { contains: (name: string) => data.has(name) },
        createObjectStore: (name: string) => { data.set(name, new Map()); },
        transaction: (name: string) => ({
          objectStore: () => {
            const rows = data.get(name) ?? new Map<string, unknown>();
            data.set(name, rows);
            const done = (request: Record<string, unknown>) => queueMicrotask(() => (request.onsuccess as (() => void) | null)?.());
            return {
              put: (value: unknown, key: string) => { rows.set(key, structuredClone(value)); const request = { onsuccess: null, onerror: null }; done(request); return request; },
              get: (key: string) => { const request: Record<string, unknown> = { onsuccess: null, onerror: null }; queueMicrotask(() => (request.onsuccess as ((event: { target: { result: unknown } }) => void) | null)?.({ target: { result: rows.get(key) } })); return request; },
              delete: (key: string) => { rows.delete(key); const request = { onsuccess: null, onerror: null }; done(request); return request; },
              getAllKeys: () => { const request: Record<string, unknown> = { onsuccess: null, onerror: null }; queueMicrotask(() => (request.onsuccess as ((event: { target: { result: string[] } }) => void) | null)?.({ target: { result: [...rows.keys()] } })); return request; },
            };
          },
        }),
        close: () => undefined,
      };
      const request: Record<string, unknown> = { onsuccess: null, onerror: null, onupgradeneeded: null, result: db };
      queueMicrotask(() => {
        if (!data.has("snapshots")) (request.onupgradeneeded as ((event: { target: { result: typeof db } }) => void) | null)?.({ target: { result: db } });
        (request.onsuccess as ((event: { target: { result: typeof db } }) => void) | null)?.({ target: { result: db } });
      });
      return request;
    },
  };
  return { factory, data };
}

beforeEach(() => localStorage.clear());

describe("dauerhafte Tageszettel-Ablage", () => {
  it("schreibt und liest den vollständigen Stand samt Warteschlange in IndexedDB", async () => {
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
