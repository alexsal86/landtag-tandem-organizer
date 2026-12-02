/**
 * Kleiner IndexedDB-Ersatz für die Offline-Ablage: Er führt genau die Anfragen
 * aus, die der Store nutzt, und kann Transaktionsabschluss, Schreib- und
 * Löschfehler gezielt steuern.
 */
export type FakeIndexedDbOperation = "put" | "get" | "getAllKeys" | "delete";

export function fakeIndexedDb() {
  const data = new Map<string, Map<string, unknown>>();
  const failures = new Map<FakeIndexedDbOperation, Error>();
  let hold = false;
  let waiting: Array<() => void> = [];

  const factory = {
    open() {
      const db = {
        objectStoreNames: { contains: (name: string) => data.has(name) },
        createObjectStore: (name: string) => { data.set(name, new Map()); },
        transaction: (name: string) => {
          const rows = data.get(name) ?? new Map<string, unknown>();
          data.set(name, rows);
          let pending = 0;
          let done = false;
          let failed = false;
          const transaction: Record<string, unknown> = { oncomplete: null, onerror: null, onabort: null };
          const finish = () => {
            if (failed || done || pending > 0) return;
            done = true;
            const complete = () => queueMicrotask(() => (transaction.oncomplete as ((event: unknown) => void) | null)?.({}));
            if (hold) waiting.push(complete);
            else complete();
          };
          const run = (operation: FakeIndexedDbOperation, apply: () => unknown) => {
            const request: Record<string, unknown> = { onsuccess: null, onerror: null };
            pending += 1;
            queueMicrotask(() => {
              if (failed) return;
              const failure = failures.get(operation);
              failures.delete(operation);
              if (failure) {
                failed = true;
                (request.onerror as ((event: unknown) => void) | null)?.({ target: { error: failure } });
                (transaction.onerror as ((event: unknown) => void) | null)?.({ target: { error: failure } });
                (transaction.onabort as ((event: unknown) => void) | null)?.({ target: { error: failure } });
                return;
              }
              const value = apply();
              (request.onsuccess as ((event: { target: { result: unknown } }) => void) | null)?.({ target: { result: value } });
              pending -= 1;
              finish();
            });
            return request;
          };
          transaction.objectStore = () => ({
            put: (value: unknown, key: string) => run("put", () => { rows.set(key, structuredClone(value)); }),
            get: (key: string) => run("get", () => rows.get(key)),
            getAllKeys: () => run("getAllKeys", () => [...rows.keys()]),
            delete: (key: string) => run("delete", () => { rows.delete(key); }),
          });
          return transaction;
        },
        close: () => undefined,
      };
      const request: Record<string, unknown> = { onsuccess: null, onerror: null, onupgradeneeded: null, result: db };
      queueMicrotask(() => {
        if (!data.has("snapshots")) {
          (request.onupgradeneeded as ((event: { target: { result: typeof db } }) => void) | null)?.({ target: { result: db } });
        }
        (request.onsuccess as ((event: { target: { result: typeof db } }) => void) | null)?.({ target: { result: db } });
      });
      return request;
    },
  };

  return {
    factory,
    data,
    failNext(operation: FakeIndexedDbOperation, message = `${operation} failed`) {
      failures.set(operation, new Error(message));
    },
    holdCompletion() {
      hold = true;
    },
    releaseCompletion() {
      hold = false;
      const pending = waiting;
      waiting = [];
      pending.forEach(complete => complete());
    },
  };
}
