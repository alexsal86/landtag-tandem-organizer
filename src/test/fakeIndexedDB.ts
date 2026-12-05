/**
 * Schlanker In-Memory-Ersatz für die IndexedDB-Operationen, die der lokale
 * Notiz-Ausgangskorb nutzt. jsdom bringt keine IndexedDB mit; der Doppelgänger
 * bildet deshalb nur `open`, Transaktionen, `objectStore`, Schlüsselpfade und
 * den Scope-Index ab – nicht das vollständige IDB-API.
 *
 * Transaktionen laufen nacheinander in der Reihenfolge ihrer Erstellung. Genau
 * das macht konkurrierende Tabs prüfbar: Eine zweite Transaktion sieht erst den
 * Stand nach der ersten, wie bei überlappenden Stores in IndexedDB. Ohne diese
 * Serialisierung würde ein Test „zwei Tabs schreiben gleichzeitig“ nur das
 * Ineinandergreifen des Doppelgängers abbilden.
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
  /** Anfragen in Reihenfolge; `onsuccess` darf weitere anhängen. */
  readonly queue: (() => void)[] = [];
  done = false;

  constructor(private readonly database: FakeDatabase) {}

  objectStore(name: string) {
    const data = this.database.stores.get(name);
    if (!data) throw new Error(`Object store ${name} fehlt`);
    return new FakeStore(this, data, this.database.keyPaths.get(name));
  }

  run<T>(action: () => T): FakeRequest<T> {
    const request = new FakeRequest<T>();
    this.queue.push(() => {
      request.result = action();
      request.onsuccess?.();
    });
    this.database.schedule(this);
    return request;
  }

  complete() {
    if (this.done) return;
    this.done = true;
    this.oncomplete?.();
  }

  fail(error: unknown) {
    if (this.done) return;
    this.done = true;
    this.error = error;
    this.onerror?.();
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
  private chain: Promise<void> = Promise.resolve();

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

  /** Hängt die Transaktion hinter alle bisherigen; jede läuft vollständig. */
  schedule(transaction: FakeTransaction) {
    this.chain = this.chain.then(() => this.drain(transaction)).catch(() => undefined);
  }

  private async drain(transaction: FakeTransaction) {
    while (!transaction.done && transaction.queue.length > 0) {
      const action = transaction.queue.shift()!;
      try {
        action();
      } catch (error) {
        transaction.fail(error);
        return;
      }
      // `onsuccess` darf weitere Anfragen stellen; die gehören derselben
      // Transaktion, bevor die nächste an die Reihe kommt.
      await Promise.resolve();
    }
    transaction.complete();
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
