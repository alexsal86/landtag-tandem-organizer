import type { QuickNote } from "./types";
import { SNAPSHOT_MAX_AGE_MS, createSnapshot, isRetentionExpired, parseSnapshot } from "./localRetention";
import { localWritesAllowed } from "@/features/privacy/localWriteLock";

export type NoteScope = { userId: string; tenantId: string };
export const scopeKey = ({ userId, tenantId }: NoteScope) => `${userId}:${tenantId}`;
export type NoteWrite = {
  id: string;
  scope: string;
  noteId: string;
  kind: "create" | "edit" | "patch";
  /** Nur bei kind "patch": die lokal gesetzten Metadatenfelder. */
  patch?: Record<string, unknown>;
  /** Nach einem Revisionskonflikt einmalig auf den neuen Stand gehoben. */
  rebased?: boolean;
  title: string | null;
  content: string;
  color?: string | null;
  isPinned?: boolean;
  baseRevision?: number;
  dependsOn?: string;
  createdAt: string;
  status: "pending" | "conflict" | "error";
  error?: string;
};

/**
 * Kanonische Sicht auf die Outbox: Ein Nachfolger ohne vorhandenen Vorgänger
 * wartet nie mehr auf dessen Bestätigung (Altbestand und abgebrochene Ketten).
 * Metadatenkonflikte aus früheren Versionen sind keine Textkonflikte und werden
 * als wiederholbarer Fehler geführt.
 */
export function normalizeNoteWrites(writes: NoteWrite[]): NoteWrite[] {
  const ids = new Set(writes.map(write => write.id));
  return writes.map(write => {
    let next = write;
    if (next.dependsOn && !ids.has(next.dependsOn)) next = { ...next, dependsOn: undefined };
    if (next.kind === "patch" && next.status === "conflict") next = { ...next, status: "error" };
    return next;
  });
}

/**
 * Gibt die direkten Nachfolger eines verworfenen Vorgangs frei. Sie übernehmen
 * dessen Basisrevision, weil sie auf demselben Serverstand aufbauen; nur eine
 * erfolgreiche Bestätigung (`completeWrite`) darf sie auf eine neuere heben.
 */
export function releasedSuccessors(writes: NoteWrite[], discarded: NoteWrite): NoteWrite[] {
  return writes
    .filter(write => write.dependsOn === discarded.id)
    .map(write => ({ ...write, dependsOn: undefined, baseRevision: discarded.baseRevision ?? write.baseRevision }));
}

let database: Promise<IDBDatabase> | undefined;
function openDatabase() {
  if (!database) {
    database = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("landtagsos-quick-notes", 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore("snapshots");
        const outbox = request.result.createObjectStore("outbox", { keyPath: "id" });
        outbox.createIndex("scope", "scope");
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => { db.close(); database = undefined; };
        resolve(db);
      };
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error("Lokaler Notizspeicher wird von einem anderen Fenster blockiert"));
    }).catch(error => { database = undefined; throw error; });
  }
  return database;
}

async function transaction<T>(store: "snapshots" | "outbox", mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const request = action(tx.objectStore(store));
    // Resolve only after commit: clearing an editor before this loses offline data.
    tx.oncomplete = () => resolve(request.result);
    tx.onerror = () => reject(tx.error ?? request.error);
    tx.onabort = () => reject(tx.error ?? new Error("Lokales Speichern abgebrochen"));
  });
}
export const noteStorage = {
  async readSnapshot(scope: string): Promise<QuickNote[] | undefined> {
    const parsed = parseSnapshot(await transaction<unknown>("snapshots", "readonly", store => store.get(scope)));
    if (!parsed) return undefined;
    if (isRetentionExpired(parsed.storedAt, SNAPSHOT_MAX_AGE_MS)) {
      await noteStorage.removeSnapshot(scope);
      return undefined;
    }
    // Altbestand ohne Zeitstempel: ab jetzt altert die Kopie mit.
    if (parsed.storedAt === undefined) await noteStorage.writeSnapshot(scope, parsed.notes);
    return parsed.notes;
  },
  async writeSnapshot(scope: string, notes: QuickNote[]) {
    // Gesperrt während der Abmeldung: keine neue Offline-Kopie anlegen.
    if (!localWritesAllowed()) return;
    await transaction("snapshots", "readwrite", store => store.put(createSnapshot(notes), scope));
  },
  async snapshotScopes(): Promise<string[]> {
    const keys = await transaction<IDBValidKey[]>("snapshots", "readonly", store => store.getAllKeys());
    return keys.map(String);
  },
  async outboxScopes(): Promise<string[]> {
    const writes = await transaction<NoteWrite[]>("outbox", "readonly", store => store.getAll());
    return [...new Set(writes.map(write => write.scope))];
  },
  async allWrites(): Promise<NoteWrite[]> {
    return transaction<NoteWrite[]>("outbox", "readonly", store => store.getAll());
  },
  /** Entfernt Offline-Kopie und wartende Schreibvorgänge genau eines Scopes. */
  async deleteScope(scope: string): Promise<{ snapshot: boolean; writes: number }> {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(["snapshots", "outbox"], "readwrite");
      let snapshot = false;
      let writes = 0;
      const snapshots = tx.objectStore("snapshots");
      const existing = snapshots.get(scope);
      existing.onsuccess = () => {
        if (existing.result !== undefined) {
          snapshot = true;
          snapshots.delete(scope);
        }
      };
      const outbox = tx.objectStore("outbox");
      const keys = outbox.index("scope").getAllKeys(scope);
      keys.onsuccess = () => {
        for (const key of keys.result as IDBValidKey[]) {
          outbox.delete(key);
          writes += 1;
        }
      };
      tx.oncomplete = () => resolve({ snapshot, writes });
      tx.onerror = () => reject(tx.error ?? existing.error ?? keys.error);
      tx.onabort = () => reject(tx.error ?? new Error("Lokale Bereinigung abgebrochen"));
    });
  },
  async removeSnapshot(scope: string) {
    await transaction("snapshots", "readwrite", store => store.delete(scope));
  },
  async writes(scope: string): Promise<NoteWrite[]> {
    const writes = normalizeNoteWrites(await transaction<NoteWrite[]>("outbox", "readonly", store => store.index("scope").getAll(scope)));
    const ordered: NoteWrite[] = [];
    const seen = new Set<string>();
    const byId = new Map(writes.map(write => [write.id, write]));
    const visit = (write: NoteWrite) => {
      if (seen.has(write.id)) return;
      seen.add(write.id);
      const predecessor = write.dependsOn ? byId.get(write.dependsOn) : undefined;
      if (predecessor) visit(predecessor);
      ordered.push(write);
    };
    writes.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)).forEach(visit);
    return ordered;
  },
  async putWrite(write: NoteWrite) {
    // Gesperrt während der Abmeldung: keine neuen Einträge im Ausgangskorb.
    if (!localWritesAllowed()) return;
    await transaction("outbox", "readwrite", store => store.put(write));
  },
  async completeWrite(write: NoteWrite, revision: number) {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("outbox", "readwrite");
      const store = tx.objectStore("outbox");
      const request = store.index("scope").getAll(write.scope);
      request.onsuccess = () => {
        for (const successor of request.result as NoteWrite[]) {
          if (successor.dependsOn === write.id) store.put({ ...successor, dependsOn: undefined, baseRevision: revision });
        }
        store.delete(write.id);
      };
      tx.oncomplete = () => resolve();
      tx.onerror = tx.onabort = () => reject(tx.error ?? new Error("Synchronisierung konnte nicht lokal bestätigt werden"));
    });
  },
  async deleteWrite(id: string) {
    // Verwerfen darf keine Nachfolger dauerhaft blockieren: Sie werden im selben
    // Vorgang freigegeben, damit sie beim nächsten Abgleich übertragen werden.
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("outbox", "readwrite");
      const store = tx.objectStore("outbox");
      const request = store.get(id);
      request.onsuccess = () => {
        const discarded = request.result as NoteWrite | undefined;
        store.delete(id);
        if (!discarded) return;
        const siblings = store.index("scope").getAll(discarded.scope);
        siblings.onsuccess = () => {
          for (const successor of releasedSuccessors(siblings.result as NoteWrite[], discarded)) store.put(successor);
        };
      };
      tx.oncomplete = () => resolve();
      tx.onerror = tx.onabort = () => reject(tx.error ?? new Error("Lokales Speichern abgebrochen"));
    });
  },
};
