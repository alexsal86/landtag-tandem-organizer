import type { DaySlipSettings, DaySlipStore } from "../dayslipTypes";
import { STORAGE_KEY } from "../dayslipTypes";
import type { PendingWrite } from "./changeQueue";

/**
 * Dauerhafter lokaler Stand des Tageszettels.
 *
 * Primär IndexedDB (große Zettel, überlebt das Leeren des localStorage), mit
 * localStorage als Rückfallebene, wenn IndexedDB nicht verfügbar ist (privater
 * Modus, ältere Browser, Testumgebung). Der Schnappschuss enthält Zettel,
 * Einstellungen, bestätigte Revisionen und die wartende Änderungswarteschlange
 * samt Basisrevision und Ausgangsstand; damit startet die App offline mit genau
 * dem Stand, der zuletzt bestätigt oder vorgemerkt wurde.
 *
 * IndexedDB-Schreib- und Löschvorgänge gelten erst als erfolgreich, wenn die
 * Transaktion abgeschlossen ist. Request-, Transaktions- und Abbruchfehler werden
 * als Fehler weitergereicht, statt einen nicht dauerhaften Stand vorzutäuschen.
 */

export type DaySlipLinkStateSnapshot = Record<string, {
  state: string;
  dueDay?: string | null;
  nextActionLabel?: string | null;
  checkedAt: number;
}>;

export type OfflineSnapshot = {
  store: DaySlipStore;
  settings: DaySlipSettings;
  queue: PendingWrite[];
  /** Zuletzt bestätigte Serverrevision je Tag; ungespeicherte Tage tragen ihre Basis im Queue-Eintrag. */
  revisions?: Record<string, number>;
  /**
   * Letzter bekannter Stand verknüpfter Objekte samt Abgleichzeitpunkt. Offline nur
   * zur Anzeige („Stand von …“) – nie Grundlage, um eine Verknüpfung zu lösen.
   */
  linkStates?: DaySlipLinkStateSnapshot;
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

type IdbRequestLike<T> = {
  onsuccess: ((event: { target: { result: T } }) => void) | null;
  onerror: ((event: unknown) => void) | null;
};

type IdbObjectStoreLike = {
  put(value: unknown, key: string): IdbRequestLike<unknown>;
  get(key: string): IdbRequestLike<unknown>;
  getAllKeys(): IdbRequestLike<unknown>;
  delete(key: string): IdbRequestLike<unknown>;
};

type IdbTransactionLike = {
  objectStore(name: string): IdbObjectStoreLike;
  oncomplete: ((event: unknown) => void) | null;
  onerror: ((event: unknown) => void) | null;
  onabort: ((event: unknown) => void) | null;
};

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
  transaction(name: string, mode: "readonly" | "readwrite"): IdbTransactionLike;
  close(): void;
};

function idbError(event: unknown, fallback: string): Error {
  if (event instanceof Error) return event;
  const target = (event as { target?: { error?: unknown } } | null)?.target;
  const error = target?.error;
  if (error instanceof Error) return error;
  if (error && typeof error === "object" && "message" in error) {
    return new Error(String((error as { message: unknown }).message));
  }
  return new Error(fallback);
}

/**
 * Führt genau eine Anfrage aus und löst erst auf, wenn die Transaktion
 * abgeschlossen ist. Ein Request-Erfolg allein garantiert noch keine dauerhafte
 * Speicherung; ein Fehler oder Abbruch darf nie als Erfolg gelten.
 */
function runTransaction<T>(
  db: IdbDatabase,
  mode: "readonly" | "readwrite",
  action: (store: IdbObjectStoreLike) => IdbRequestLike<T>,
  fallback: string,
): Promise<T> {
  return new Promise((resolve, reject) => {
    let result: T | undefined;
    let settled = false;
    const fail = (event: unknown) => {
      if (settled) return;
      settled = true;
      reject(idbError(event, fallback));
    };
    const transaction = db.transaction(STORE_NAME, mode);
    transaction.oncomplete = () => {
      if (settled) return;
      settled = true;
      resolve(result as T);
    };
    transaction.onerror = event => fail(event);
    transaction.onabort = event => fail(event);
    const request = action(transaction.objectStore(STORE_NAME));
    request.onerror = event => fail(event);
    request.onsuccess = event => { result = event.target.result as T; };
  });
}

const openDatabase = (factory: IdbLike): Promise<IdbDatabase> => new Promise((resolve, reject) => {
  const request = factory.open(DB_NAME, DB_VERSION);
  request.onupgradeneeded = event => {
    const db = event.target.result as IdbDatabase;
    if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
  };
  request.onerror = event => reject(idbError(event, "IndexedDB konnte nicht geöffnet werden."));
  request.onsuccess = () => resolve(requestTarget(request));
});

const requestTarget = (request: unknown): IdbDatabase => (request as { result: IdbDatabase }).result;

const emptySettings = (): DaySlipSettings => ({ recurringItems: [], dayTemplates: [], weekdayTemplates: {}, weekPlan: null });

const emptySnapshot = (): OfflineSnapshot => ({ store: {}, settings: emptySettings(), queue: [], revisions: {}, linkStates: {}, savedAt: 0 });

function normalizeLinkStates(value: unknown): DaySlipLinkStateSnapshot {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const entries = Object.entries(value as Record<string, unknown>).filter(([, entry]) => {
    if (!entry || typeof entry !== "object") return false;
    const checkedAt = Number((entry as { checkedAt?: unknown }).checkedAt);
    return Number.isFinite(checkedAt) && checkedAt > 0;
  });
  return Object.fromEntries(entries) as DaySlipLinkStateSnapshot;
}

function normalizeRevisions(value: unknown): Record<string, number> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .filter(([, revision]) => Number.isFinite(Number(revision)))
      .map(([key, revision]) => [key, Number(revision)]),
  );
}

function normalizeSnapshot(value: unknown): OfflineSnapshot | null {
  if (!value || typeof value !== "object") return null;
  const candidate = value as Partial<OfflineSnapshot>;
  if (!candidate.store || typeof candidate.store !== "object") return null;
  return {
    store: candidate.store as DaySlipStore,
    settings: (candidate.settings ?? emptySettings()) as DaySlipSettings,
    queue: Array.isArray(candidate.queue) ? candidate.queue.filter(entry => entry && typeof entry.key === "string") as PendingWrite[] : [],
    revisions: normalizeRevisions(candidate.revisions),
    linkStates: normalizeLinkStates(candidate.linkStates),
    savedAt: typeof candidate.savedAt === "number" ? candidate.savedAt : 0,
  };
}

function createIndexedDbStore(db: IdbDatabase, key: string): DaySlipOfflineStore {
  // Tippen erzeugt viele Schnappschüsse. Sie werden gebündelt und nacheinander
  // geschrieben: Es läuft höchstens eine Transaktion, und der jeweils neueste Stand
  // gewinnt, statt dass ältere Schreibvorgänge einen neueren überholen.
  let chain: Promise<unknown> = Promise.resolve();
  let latest: OfflineSnapshot | null = null;
  const commit = (snapshot: OfflineSnapshot) => runTransaction(
    db,
    "readwrite",
    store => store.put(snapshot, key),
    "Tageszettel konnte nicht dauerhaft gespeichert werden.",
  ).then(() => undefined);
  const write = (snapshot: OfflineSnapshot): Promise<void> => {
    latest = snapshot;
    const run = chain.then(async () => {
      const current = latest;
      latest = null;
      if (current) await commit(current);
    });
    chain = run.catch(() => undefined);
    return run;
  };
  return {
    backing: "indexeddb",
    read: () => runTransaction(db, "readonly", store => store.get(key), "IndexedDB konnte nicht gelesen werden.")
      .then(value => normalizeSnapshot(value)),
    write,
    clear: async () => {
      // Ein noch wartender Schnappschuss darf die gerade gelöschte Kopie nicht wieder anlegen.
      latest = null;
      await chain.catch(() => undefined);
      await runTransaction(
        db,
        "readwrite",
        store => store.delete(key),
        "Dauerhafte Tageszettel-Kopie konnte nicht gelöscht werden.",
      );
    },
  };
}

/**
 * Rückfallebene ohne IndexedDB. Sie bleibt best effort: Wenn der Browser hier
 * keinen Platz mehr hat, gibt es keine tiefere Ablage mehr, und der flüchtige
 * Stand bleibt erhalten. IndexedDB meldet seine Fehler dagegen explizit.
 */
function createLocalStorageStore(storage: Storage, key: string, backing: "localstorage" | "memory"): DaySlipOfflineStore {
  return {
    backing,
    read: async () => {
      try { return normalizeSnapshot(JSON.parse(storage.getItem(key) ?? "null")); } catch { return null; }
    },
    write: async snapshot => {
      try { storage.setItem(key, JSON.stringify(snapshot)); } catch { /* Quota oder gesperrter Speicher. */ }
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
 * Entfernt die dauerhaften Tageszettel-Kopien genau dieses Kontos – in IndexedDB
 * und in der Rückfallablage. Wird von der Abmeldung und von „Lokale Kopie löschen“
 * mit den übrigen lokalen Beständen aufgerufen; fremde Konten im selben Browser
 * bleiben unangetastet. Ein IndexedDB-Löschfehler wird weitergereicht, statt eine
 * vollständige Bereinigung vorzutäuschen.
 */
export async function clearDaySlipOfflineCopies(
  userId: string,
  options: { indexedDB?: IdbLike | null; storage?: Storage | null } = {},
): Promise<number> {
  const prefix = `${LOCAL_PREFIX}:${STORAGE_KEY}:${userId}:`;
  const storage = options.storage === undefined ? (typeof localStorage === "undefined" ? null : localStorage) : options.storage;
  const factory = options.indexedDB === undefined ? (typeof indexedDB === "undefined" ? null : indexedDB as unknown as IdbLike) : options.indexedDB;
  let removed = 0;
  // Ein Fehler der localStorage-Rückfallebene darf die tiefere IndexedDB-Bereinigung
  // nicht verhindern. Beide Ablagen werden versucht; der Fehler wird danach gemeldet.
  let localError: unknown;
  if (storage) {
    try {
      for (let index = storage.length - 1; index >= 0; index -= 1) {
        const key = storage.key(index);
        if (!key || !key.startsWith(prefix)) continue;
        storage.removeItem(key);
        removed += 1;
      }
    } catch (error) {
      localError = error;
    }
  }
  if (!factory) {
    if (localError) throw localError;
    return removed;
  }
  const db = await openDatabase(factory);
  try {
    const keys = await runTransaction(
      db,
      "readonly",
      store => store.getAllKeys(),
      "Dauerhafte Tageszettel-Kopien konnten nicht gelesen werden.",
    );
    const matches = (Array.isArray(keys) ? keys as string[] : []).filter(key => key.startsWith(prefix));
    if (matches.length) await new Promise<void>((resolve, reject) => {
      let settled = false;
      const fail = (event: unknown) => {
        if (settled) return;
        settled = true;
        reject(idbError(event, "Dauerhafte Tageszettel-Kopien konnten nicht gelöscht werden."));
      };
      const transaction = db.transaction(STORE_NAME, "readwrite");
      transaction.oncomplete = () => {
        if (settled) return;
        settled = true;
        resolve();
      };
      transaction.onerror = event => fail(event);
      transaction.onabort = event => fail(event);
      const store = transaction.objectStore(STORE_NAME);
      for (const key of matches) {
        const request = store.delete(key);
        request.onerror = event => fail(event);
      }
    });
    removed += matches.length;
  } finally {
    db.close();
  }
  if (localError) throw localError;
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
