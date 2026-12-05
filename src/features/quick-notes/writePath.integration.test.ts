/**
 * Integrationstest des Quick-Notes-Schreibpfads (Audit QN-01/QN-21).
 *
 * Der Test fährt den echten Pfad: `QuickNotesRepository.queue` → echter
 * IndexedDB-Ausgangskorb (`noteStorage`) → `sendWrite` → echter
 * `@supabase/supabase-js`-Client über HTTP → `POST /rest/v1/rpc/<funktion>`.
 * Auf der anderen Seite antwortet das PostgREST-Doppel aus
 * `src/test/postgrestRpcDouble.ts` mit den Regeln der SQL-RPCs (Revisionsstand,
 * `PT409`/`NOTE_CONFLICT`, Vorgangsquittungen, Versionen).
 *
 * Damit ist die HTTP-Grenze samt Argumentnamen und Fehlerumschlag geprüft; die
 * SQL-Seite derselben Regeln prüft `scripts/verify-quick-notes-db.mjs` gegen
 * eine echte PostgreSQL-Engine (PGlite). Ein echter PostgREST-Prozess und eine
 * echte Instanz sind in dieser Umgebung nicht verfügbar.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { installFakeIndexedDB } from "@/test/fakeIndexedDB";
import { startPostgrestRpcDouble, type PostgrestRpcDouble } from "@/test/postgrestRpcDouble";
import { unlockLocalWrites } from "@/features/privacy/localWriteLock";
import { resetSyncSessionStateForTests } from "@/features/privacy/syncSessionState";
import { QuickNotesRepository } from "./repository";
import { noteStorage, scopeKey } from "./storage";
import type { NoteScope } from "./storage";

const transport = vi.hoisted(() => ({ url: "http://127.0.0.1:1" }));

vi.mock("@/integrations/supabase/client", async () => {
  const { createClient } = await import("@supabase/supabase-js");
  let client: unknown;
  const get = () => (client ??= createClient(transport.url, "test-publishable-key", {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  }));
  const rpc = (name: string, args: Record<string, unknown>) =>
    (get() as { rpc: (fn: string, params: Record<string, unknown>) => unknown }).rpc(name, args);
  return {
    supabase: {
      rpc,
      channel: () => ({ on() { return this; }, subscribe() { return this; } }),
      removeChannel: () => {},
    },
  };
});

let double: PostgrestRpcDouble;
let scopeCounter = 0;

const nextScope = (): NoteScope => {
  scopeCounter += 1;
  return { userId: `user-${scopeCounter}`, tenantId: `tenant-${scopeCounter}` };
};

const makeRepository = () => {
  const scope = nextScope();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return { scope, repository: new QuickNotesRepository(scope, client) };
};

const outbox = (scope: NoteScope) => noteStorage.writes(scopeKey(scope));

beforeAll(async () => {
  installFakeIndexedDB();
  double = await startPostgrestRpcDouble();
  transport.url = double.url;
});

afterAll(async () => {
  await double.close();
});

beforeEach(() => {
  double.reset();
  unlockLocalWrites();
  resetSyncSessionStateForTests();
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
});

describe("Quick-Notes-Schreibpfad über PostgREST", () => {
  it("legt eine Notiz über queue und sync bis zum RPC an", async () => {
    const { scope, repository } = makeRepository();

    const { id } = await repository.queue({ title: "Unterwegs", content: "Im Funkloch", color: "#10b981", isPinned: true });
    await repository.sync();

    const call = double.calls.find(item => item.path === "/rest/v1/rpc/save_quick_note");
    expect(call).toBeDefined();
    expect(call?.method).toBe("POST");
    expect(call?.apikey).toBe("test-publishable-key");
    expect(Object.keys(call?.args ?? {}).sort()).toEqual([
      "p_actor_id", "p_base_revision", "p_color", "p_content", "p_create", "p_is_pinned",
      "p_note_id", "p_operation_id", "p_tenant_id", "p_title",
    ]);
    expect(call?.args).toMatchObject({
      p_tenant_id: scope.tenantId, p_actor_id: scope.userId, p_note_id: id,
      p_create: true, p_title: "Unterwegs", p_content: "Im Funkloch",
      p_color: "#10b981", p_is_pinned: true,
    });

    expect(double.notes()).toHaveLength(1);
    expect(double.notes()[0]).toMatchObject({ id, revision: 0, content: "Im Funkloch", color: "#10b981", is_pinned: true });
    expect(await outbox(scope)).toEqual([]);
    expect(repository.getSnapshot().writes).toEqual([]);
    expect(repository.getNotes().find(note => note.id === id)?.sync_status).toBeUndefined();
  });

  it("überträgt eine Bearbeitung mit Basisrevision und genau einer neuen Revision", async () => {
    const { scope, repository } = makeRepository();
    const { id } = await repository.queue({ title: "Titel", content: "Erster Stand" });
    await repository.sync();
    const note = repository.getNotes().find(item => item.id === id);
    expect(note?.revision).toBe(0);

    await repository.queue({ note, title: "Titel", content: "Zweiter Stand" });
    await repository.sync();

    expect(double.notes()[0]).toMatchObject({ revision: 1, content: "Zweiter Stand" });
    expect(double.versions()).toHaveLength(1);
    expect(double.versions()[0].content).toBe("Erster Stand");
    expect(await outbox(scope)).toEqual([]);
    expect(repository.getNotes().find(item => item.id === id)?.revision).toBe(1);
  });

  it("überträgt eine Checklistenänderung als Inhaltsänderung", async () => {
    const { scope, repository } = makeRepository();
    const { id } = await repository.queue({ title: "Liste", content: "[ ] Erste Aufgabe\n[ ] Zweite Aufgabe" });
    await repository.sync();

    await repository.toggleChecklist(id, 0);
    await repository.sync();

    expect(double.notes()[0].content).toBe("[x] Erste Aufgabe\n[ ] Zweite Aufgabe");
    expect(double.notes()[0].revision).toBe(1);
    expect(double.versions()).toHaveLength(1);
    expect(await outbox(scope)).toEqual([]);
    expect(repository.getNotes().find(item => item.id === id)?.content).toBe("[x] Erste Aufgabe\n[ ] Zweite Aufgabe");
  });

  it("meldet eine veraltete Basisrevision als NOTE_CONFLICT und behält den lokalen Text", async () => {
    const { repository } = makeRepository();
    const { id } = await repository.queue({ title: "Titel", content: "Serverstand" });
    await repository.sync();
    const note = repository.getNotes().find(item => item.id === id);
    // Ein anderes Gerät hat inzwischen geschrieben.
    double.bumpRevision(id);

    await repository.queue({ note, title: "Titel", content: "Mein Text" });
    await repository.sync();

    const [write] = repository.getSnapshot().writes;
    expect(write.status).toBe("conflict");
    expect(write.content).toBe("Mein Text");
    expect(double.notes()[0].content).toBe("Serverstand");
    expect(repository.getNotes().find(item => item.id === id)?.content).toBe("Mein Text");
  });

  it("wiederholt eine quittierte Operation ohne zweite Revision (Idempotenz)", async () => {
    const { scope, repository } = makeRepository();
    const { id } = await repository.queue({ title: "Einmal", content: "Text" });
    // PostgREST hat geschrieben, die Antwort geht verloren.
    double.failNextSaveResponse();
    await repository.sync();

    expect(await outbox(scope)).toHaveLength(1);
    expect(double.notes()).toHaveLength(1);
    expect(double.notes()[0].revision).toBe(0);

    await repository.sync();

    expect(double.notes()).toHaveLength(1);
    expect(double.notes()[0].revision).toBe(0);
    expect(double.versions()).toHaveLength(0);
    expect(await outbox(scope)).toEqual([]);
    expect(double.calls.filter(item => item.path === "/rest/v1/rpc/save_quick_note")).toHaveLength(2);
    const [first, retry] = double.calls.filter(item => item.path === "/rest/v1/rpc/save_quick_note");
    expect(retry.args.p_operation_id).toBe(first.args.p_operation_id);
    expect(repository.getNotes().find(item => item.id === id)?.revision).toBe(0);
  });

  it("überträgt eine Kette in Reihenfolge und leert die Outbox vollständig", async () => {
    const { scope, repository } = makeRepository();
    const { id } = await repository.queue({ title: "Kette", content: "Erster Stand" });
    const queued = repository.getNotes().find(item => item.id === id);
    await repository.queue({ note: queued, title: "Kette", content: "Zweiter Stand" });
    await repository.queue({ note: { ...queued, revision: 0 }, title: "Kette", content: "Dritter Stand" });

    await repository.sync();

    expect(double.notes()[0]).toMatchObject({ revision: 2, content: "Dritter Stand" });
    expect(double.versions().map(version => version.content)).toEqual(["Erster Stand", "Zweiter Stand"]);
    expect(await outbox(scope)).toEqual([]);
    expect(repository.getSnapshot().writes).toEqual([]);
    expect(repository.getSnapshot().error).toBeNull();
    const final = repository.getNotes().find(item => item.id === id);
    expect(final?.content).toBe("Dritter Stand");
    expect(final?.revision).toBe(2);
    expect(final?.sync_status).toBeUndefined();
  });
});
