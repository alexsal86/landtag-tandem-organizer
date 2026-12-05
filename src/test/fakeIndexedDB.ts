/**
 * Schlanker In-Memory-Ersatz für die IndexedDB-Operationen, die der lokale
 * Notiz-Ausgangskorb nutzt. jsdom bringt keine IndexedDB mit; der Doppelgänger
 * bildet deshalb nur `open`, Transaktionen, `objectStore`, Schlüsselpfade und
 * den Scope-Index ab – nicht das vollständige IDB-API.
 */
type Handler = (() => void) | null;
type Row = Record<string, unknown>;

class FakeRequest<T> {
  result!: T;
  error: unknown = null;
  onupgradeneeded: Handler = null;
  onsuccess: Handler = null;
  onerror: Handler = null;
  onblocked: Handler = null;
}

class FakeTransaction {
  oncomplete: Handler = null;
  onerror: Handler = null;
  onabort: Handler = null;
  error: unknown = null;
  private pending = 0;
  private finished = false;

  constructor(private readonly database: FakeDatabase) {}

  objectStore(name: string) {
    const data = this.database.stores.get(name);
    if (!data) throw new Error(`Object store ${name} fehlt`);
    return new FakeStore(this, data, this.database.keyPaths.get(name));
  }

  run<T>(action: () => T): FakeRequest<T> {
    const request = new FakeRequest<T>();
    this.pending += 1;
    queueMicrotask(() => {
      request.result = action();
      request.onsuccess?.();
      this.pending -= 1;
      if (this.pending === 0) setTimeout(() => this.complete(), 0);
    });
    return request;
  }

  private complete() {
    if (this.finished || this.pending > 0) return;
    this.finished = true;
    this.oncomplete?.();
  }
}

class FakeStore {
  constructor(
    private readonly transaction: FakeTransaction,
    private readonly data: Map<unknown, Row>,
    private readonly keyPath?: string,
  ) {}

  get(key: unknown) {
    return this.transaction.run(() => this.data.get(key));
  }

  getAll() {
    return this.transaction.run(() => [...this.data.values()]);
  }

  getAllKeys() {
    return this.transaction.run(() => [...this.data.keys()]);
  }

  put(value: Row, key?: unknown) {
    return this.transaction.run(() => {
      const id = key ?? value[this.keyPath ?? "id"];
      this.data.set(id, value);
      return id;
    });
  }

  delete(key: unknown) {
    return this.transaction.run(() => {
      this.data.delete(key);
      return undefined;
    });
  }

  index(property: string) {
    return {
      getAll: (value: unknown) => this.transaction.run(() => [...this.data.values()].filter(row => row[property] === value)),
      getAllKeys: (value: unknown) => this.transaction.run(() => [...this.data.entries()]
        .filter(([, row]) => row[property] === value)
        .map(([key]) => key)),
    };
  }
}

class FakeDatabase {
  readonly stores = new Map<string, Map<unknown, Row>>();
  readonly keyPaths = new Map<string, string | undefined>();
  onversionchange: Handler = null;

  createObjectStore(name: string, options?: { keyPath?: string }) {
    this.stores.set(name, new Map());
    this.keyPaths.set(name, options?.keyPath);
    return { createIndex: () => {} };
  }

  transaction(names: string | string[]) {
    for (const name of Array.isArray(names) ? names : [names]) {
      if (!this.stores.has(name)) throw new Error(`Object store ${name} fehlt`);
    }
    return new FakeTransaction(this);
  }

  close() {}
}

/** Installiert den Doppelgänger als globales `indexedDB` (vor dem ersten Zugriff aufrufen). */
export function installFakeIndexedDB() {
  const databases = new Map<string, FakeDatabase>();
  Object.defineProperty(globalThis, "indexedDB", {
    configurable: true,
    writable: true,
    value: {
      open(name: string) {
        const request = new FakeRequest<FakeDatabase>();
        const upgrade = !databases.has(name);
        const database = databases.get(name) ?? new FakeDatabase();
        if (upgrade) databases.set(name, database);
        queueMicrotask(() => {
          request.result = database;
          if (upgrade) request.onupgradeneeded?.();
          queueMicrotask(() => request.onsuccess?.());
        });
        return request;
      },
    },
  });
}
