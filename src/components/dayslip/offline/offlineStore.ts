import type { DaySlipSettings, DaySlipStore } from "../dayslipTypes";
import { STORAGE_KEY } from "../dayslipTypes";
import type { PendingWrite } from "./changeQueue";

/**
 * Dauerhafter lokaler Stand des Tageszettels.
 *
 * Primär IndexedDB (große Zettel, überlebt das Leeren des localStorage), mit
 * localStorage als Rückfallebene, wenn IndexedDB nicht verfügbar ist (privater
 * Modus, ältere Browser, Testumgebung). Der Schnappschuss enthält Zettel,
 * Einstellungen und die wartende Änderungswarteschlange; damit startet die App
 * offline mit genau dem Stand, der zuletzt bestätigt oder vorgemerkt wurde.
 */

export type OfflineSnapshot = {
  store: DaySlipStore;
  settings: DaySlipSettings;
  queue: PendingWrite[];
  savedAt: number;
};

export type DaySlipOfflineStore = {
  read(): Promise<OfflineSnapshot | null>;
  write(snapshot: OfflineSnapshot): Promise<void>;
  clear(): Promise<void>;
  /** Für Anzeige und Tests: welche Ablage tatsächlich verwendet wird. */
  readonly backing: "indexeddb" | "localstorage" | "memory";
};

const DB_NAME = "landtag-dayslip";
const DB_VERSION = 1;
const STORE_NAME = "snapshots";
const LOCAL_PREFIX = "day-slip-offline-v1";

type IdbLike = {
  open(name: string, version: number): {
    onsuccess: ((event: { target: { result: unknown } }) => void) | null;
    onerror: ((event: unknown) => void) | null;
    onupgradeneeded: ((event: { target: { result: unknown } }) => void) | null;
  };
};

type IdbDatabase = {
  objectStoreNames: { contains(name: string): boolean };
  createObjectStore(name: string): unknown;
  transaction(name: string, mode: "readonly" | "readwrite"): {
    objectStore(name: string): {
      put(value: unknown, key: string): { onsuccess: (() => void) | null; onerror: ((event: unknown) => void) | null };
      get(key: string): { onsuccess: ((event: { target: { result: unknown } }) => void) | null; onerror: ((event: unknown) => void) | null };
      getAllKeys(): { onsuccess: ((event: { target: { result: unknown } }) => void) | null; onerror: ((event: unknown) => void) | null };
      delete(key: string): { onsuccess: (() => void) | null; onerror: ((event: unknown) => void) | null };
    };
  };
  close(): void;
};

const openDatabase = (factory: IdbLike): Promise<IdbDatabase> => new Promise((resolve, reject) => {
  const request = factory.open(DB_NAME, DB_VERSION);
  request.onupgradeneeded = event => {
    const db = event.target.result as IdbDatabase;
    if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
  };
  request.onerror = reject;
  request.onsuccess = () => resolve(requestTarget(request));
});

const requestTarget = (request: unknown): IdbDatabase => (request as { result: IdbDatabase }).result;

const emptySnapshot = (): OfflineSnapshot => ({ store: {}, settings: { recurringItems: [], dayTemplates: [], weekdayTemplates: {}, weekPlan: null }, queue: [], savedAt: 0 });

function normalizeSnapshot(value: unknown): OfflineSnapshot | null {
  if (!value || typeof value !== "object") return null;
  const candidate = value as Partial<OfflineSnapshot>;
  if (!candidate.store || typeof candidate.store !== "object") return null;
  return {
    store: candidate.store as DaySlipStore,
    settings: (candidate.settings ?? emptySnapshot().settings) as DaySlipSettings,
    queue: Array.isArray(candidate.queue) ? candidate.queue.filter(entry => entry && typeof entry.key === "string") as PendingWrite[] : [],
    savedAt: typeof candidate.savedAt === "number" ? candidate.savedAt : 0,
  };
}

function createIndexedDbStore(db: IdbDatabase, key: string): DaySlipOfflineStore {
  const store = () => db.transaction(STORE_NAME, "readwrite").objectStore(STORE_NAME);
  return {
    backing: "indexeddb",
    read: () => new Promise(resolve => {
      const request = store().get(key);
      request.onerror = () => resolve(null);
      request.onsuccess = event => resolve(normalizeSnapshot(event.target.result));
    }),
    write: snapshot => new Promise(resolve => {
      const request = store().put(snapshot, key);
      request.onerror = () => resolve();
      request.onsuccess = () => resolve();
    }),
    clear: () => new Promise(resolve => {
      const request = store().delete(key);
      request.onerror = () => resolve();
      request.onsuccess = () => resolve();
    }),
  };
}

function createLocalStorageStore(storage: Storage, key: string, backing: "localstorage" | "memory"): DaySlipOfflineStore {
  return {
    backing,
    read: async () => {
      try { return normalizeSnapshot(JSON.parse(storage.getItem(key) ?? "null")); } catch { return null; }
    },
    write: async snapshot => {
      try { storage.setItem(key, JSON.stringify(snapshot)); } catch { /* Quota oder gesperrter Speicher: der flüchtige Stand bleibt. */ }
    },
    clear: async () => {
      try { storage.removeItem(key); } catch { /* siehe write */ }
    },
  };
}

function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() { return map.size; },
    clear: () => map.clear(),
    getItem: key => map.get(key) ?? null,
    key: index => [...map.keys()][index] ?? null,
    removeItem: key => { map.delete(key); },
    setItem: (key, value) => { map.set(key, String(value)); },
  } as Storage;
}

/**
 * Wählt die beste verfügbare Ablage. IndexedDB wird nur verwendet, wenn die
 * Datenbank tatsächlich geöffnet werden kann; jeder Fehler fällt dauerhaft auf
 * localStorage (bzw. Speicher) zurück, statt den Zettel zu blockieren.
 */
/**
 * Entfernt die dauerhaften Tageszettel-Kopien genau dieses Kontos – in IndexedDB
 * und in der Rückfallablage. Wird von der Abmeldung und von „Lokale Kopie löschen“
 * mit den übrigen lokalen Beständen aufgerufen; fremde Konten im selben Browser
 * bleiben unangetastet.
 */
export async function clearDaySlipOfflineCopies(
  userId: string,
  options: { indexedDB?: IdbLike | null; storage?: Storage | null } = {},
): Promise<number> {
  const prefix = `${LOCAL_PREFIX}:${STORAGE_KEY}:${userId}:`;
  const storage = options.storage === undefined ? (typeof localStorage === "undefined" ? null : localStorage) : options.storage;
  const factory = options.indexedDB === undefined ? (typeof indexedDB === "undefined" ? null : indexedDB as unknown as IdbLike) : options.indexedDB;
  let removed = 0;
  if (storage) {
    for (let index = storage.length - 1; index >= 0; index -= 1) {
      const key = storage.key(index);
      if (!key || !key.startsWith(prefix)) continue;
      storage.removeItem(key);
      removed += 1;
    }
  }
  if (!factory) return removed;
  try {
    const db = await openDatabase(factory);
    const keys = await new Promise<string[]>(resolve => {
      const request = db.transaction(STORE_NAME, "readwrite").objectStore(STORE_NAME).getAllKeys();
      request.onerror = () => resolve([]);
      request.onsuccess = event => resolve(Array.isArray(event.target.result) ? event.target.result as string[] : []);
    });
    for (const key of keys.filter(item => item.startsWith(prefix))) {
      await new Promise<void>(resolve => {
        const request = db.transaction(STORE_NAME, "readwrite").objectStore(STORE_NAME).delete(key);
        request.onerror = () => resolve();
        request.onsuccess = () => resolve();
      });
      removed += 1;
    }
    db.close();
  } catch { /* Rückfallschlüssel wurden bereits entfernt. */ }
  return removed;
}

export function createDaySlipOfflineStore(
  userAndTenantKey: string,
  options: { indexedDB?: IdbLike | null; storage?: Storage | null } = {},
): Promise<DaySlipOfflineStore> {
  const key = `${LOCAL_PREFIX}:${userAndTenantKey}`;
  const storage = options.storage === undefined ? (typeof localStorage === "undefined" ? null : localStorage) : options.storage;
  const factory = options.indexedDB === undefined ? (typeof indexedDB === "undefined" ? null : indexedDB as unknown as IdbLike) : options.indexedDB;
  if (factory) {
    return openDatabase(factory)
      .then(db => createIndexedDbStore(db, key))
      .catch(() => createLocalStorageStore(storage ?? memoryStorage(), key, storage ? "localstorage" : "memory"));
  }
  return Promise.resolve(createLocalStorageStore(storage ?? memoryStorage(), key, storage ? "localstorage" : "memory"));
}
