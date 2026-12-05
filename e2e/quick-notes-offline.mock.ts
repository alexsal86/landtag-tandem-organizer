import type { BrowserContext } from "@playwright/test";

/**
 * Backend-Doppel für die Quick-Notes-Browsertests (Audit QN-21).
 *
 * Der Testlauf braucht keine echte Instanz: Alle Anfragen an das Supabase-Projekt
 * werden im Browser abgefangen, die Anmeldung ist synthetisch. Das Doppel bildet
 * die Regeln der SQL-Funktionen nach, die für den Offline-Lebenszyklus zählen:
 * `save_quick_note` (Anlage/Revision/Quittung), `update_quick_note`,
 * `list_quick_notes`, `list_quick_notes_page` und `count_quick_notes`.
 *
 * Offline wird auf zwei Wegen simuliert: `flags.offline` bricht die Anfragen ab,
 * und `navigator.onLine` folgt dem localStorage-Schalter, damit auch ein
 * Browserneustart offline startet (die App liest dann ihre lokale Kopie).
 */

export const SUPABASE_HOST = "https://wawofclbehbkebjivdte.supabase.co";
const AUTH_STORAGE_KEY = "sb-wawofclbehbkebjivdte-auth-token";
const OFFLINE_FLAG = "e2e-offline";

export const E2E_USER = {
  id: "33333333-3333-4333-8333-333333333333",
  email: "offline@example.test",
  aud: "authenticated",
  role: "authenticated",
  app_metadata: { provider: "email" },
  user_metadata: { display_name: "Test Offline" },
};

export const E2E_TENANT = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Testbüro",
  settings: {},
  is_active: true,
  created_at: "2026-01-01T00:00:00Z",
};

export type MockNote = {
  id: string;
  user_id: string;
  tenant_id: string;
  revision: number;
  title: string | null;
  content: string;
  color: string | null;
  is_pinned: boolean;
  is_archived: boolean;
  created_at: string;
  updated_at: string;
  task_id: string | null;
  decision_id: string | null;
  case_item_id: string | null;
  meeting_id: string | null;
  topic_backlog_id: string | null;
  follow_up_date: string | null;
  priority_level: number;
  pending_for_jour_fixe: boolean;
};

export type QuickNotesMock = {
  /** Serverstand; enthält nur übertragene Notizen. */
  notes: Map<string, MockNote>;
  /** Vorgangsquittungen wie quick_note_write_receipts. */
  receipts: Map<string, MockNote>;
  requests: string[];
  flags: {
    offline: boolean;
    /** Der nächste Schreibversuch scheitert mit 500, danach wieder normal. */
    failSave: number;
    /** Der nächste Metadaten-Patch scheitert mit 500. */
    failPatch: number;
    /** Der Serverstand wird vor der Bearbeitung angehoben (anderes Gerät). */
    conflictOnNextEdit: boolean;
  };
  seedNote(patch?: Partial<MockNote>): MockNote;
  setOffline(context: BrowserContext): Promise<void>;
  setOnline(context: BrowserContext): Promise<void>;
};

const now = () => new Date().toISOString();

const makeNote = (patch: Partial<MockNote> = {}): MockNote => ({
  id: crypto.randomUUID(),
  user_id: E2E_USER.id,
  tenant_id: E2E_TENANT.id,
  revision: 0,
  title: "Notiz",
  content: "<p>Inhalt</p>",
  color: "#3b82f6",
  is_pinned: false,
  is_archived: false,
  created_at: now(),
  updated_at: now(),
  task_id: null,
  decision_id: null,
  case_item_id: null,
  meeting_id: null,
  topic_backlog_id: null,
  follow_up_date: null,
  priority_level: 0,
  pending_for_jour_fixe: false,
  ...patch,
});

/** Zeilenform für parseNote: alle Pflichtfelder, keine lokalen Zusätze. */
const row = (note: MockNote) => ({
  ...note,
  color_full_card: false,
  is_shared: false,
  share_count: 0,
  owner: { display_name: "Test Offline", avatar_url: null },
  shared_with_users: [],
  meetings: null,
});

const visible = (notes: Map<string, MockNote>) =>
  [...notes.values()]
    .filter(note => !note.is_archived && note.tenant_id === E2E_TENANT.id)
    .sort((a, b) => Number(b.is_pinned) - Number(a.is_pinned) || b.created_at.localeCompare(a.created_at));

export async function installQuickNotesMock(context: BrowserContext): Promise<QuickNotesMock> {
  const notes = new Map<string, MockNote>();
  const receipts = new Map<string, MockNote>();

  const mock: QuickNotesMock = {
    notes,
    receipts,
    requests: [],
    flags: { offline: false, failSave: 0, failPatch: 0, conflictOnNextEdit: false },
    seedNote: patch => {
      const note = makeNote(patch);
      notes.set(note.id, note);
      return note;
    },
    setOffline: async ctx => {
      mock.flags.offline = true;
      await ctx.addInitScript(() => { try { localStorage.setItem("e2e-offline", "1"); } catch { /* egal */ } });
      for (const page of ctx.pages()) {
        await page.evaluate(() => {
          localStorage.setItem("e2e-offline", "1");
          window.dispatchEvent(new Event("offline"));
        }).catch(() => undefined);
      }
    },
    setOnline: async ctx => {
      mock.flags.offline = false;
      for (const page of ctx.pages()) {
        await page.evaluate(() => {
          localStorage.removeItem("e2e-offline");
          window.dispatchEvent(new Event("online"));
        }).catch(() => undefined);
      }
    },
  };

  // Der Schalter muss jeden Reload überleben: additive Init-Skripte laufen vor der App.
  await context.addInitScript(({ authKey, offlineFlag, user }) => {
    try {
      const payload = btoa(JSON.stringify({
        sub: user.id, aud: "authenticated", role: "authenticated",
        exp: Math.floor(Date.now() / 1000) + 3600, iss: "https://wawofclbehbkebjivdte.supabase.co/auth/v1",
      }));
      localStorage.setItem(authKey, JSON.stringify({
        access_token: `eyJhbGciOiJIUzI1NiJ9.${payload}.synthetic`,
        refresh_token: "synthetic", token_type: "bearer", expires_in: 3600,
        expires_at: Math.floor(Date.now() / 1000) + 3600, user,
      }));
    } catch { /* Speicher gesperrt: die Anmeldung fehlt dann sichtbar */ }
    Object.defineProperty(Navigator.prototype, "onLine", {
      configurable: true,
      get: () => localStorage.getItem(offlineFlag) !== "1",
    });
  }, { authKey: AUTH_STORAGE_KEY, offlineFlag: OFFLINE_FLAG, user: E2E_USER });

  const json = (body: unknown, status = 200) => ({ status, contentType: "application/json", body: JSON.stringify(body) });

  await context.route(`${SUPABASE_HOST}/**`, async route => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    mock.requests.push(path);
    if (mock.flags.offline) return route.abort("internetdisconnected");
    const single = request.headers()["accept"]?.includes("object+json") ?? false;

    if (path.endsWith("/auth/v1/user")) return route.fulfill(json(E2E_USER));

    if (path.includes("/rest/v1/rpc/")) {
      const name = path.split("/").pop() ?? "";
      const args = (request.postDataJSON() ?? {}) as Record<string, unknown>;
      switch (name) {
        case "list_quick_notes_page":
          return route.fulfill(json({ notes: visible(notes).map(row), next_cursor: null }));
        case "list_quick_notes":
          return route.fulfill(json(visible(notes).map(row)));
        case "count_quick_notes": {
          const list = visible(notes);
          return route.fulfill(json({
            total: list.length,
            by_filter: {
              all: list.length,
              pinned: list.filter(note => note.is_pinned).length,
              due: 0, shared: 0,
              open: list.filter(note => !note.task_id && !note.decision_id && !note.case_item_id && !note.meeting_id && !note.topic_backlog_id && !note.pending_for_jour_fixe).length,
              linked: list.filter(note => note.task_id || note.decision_id || note.case_item_id || note.meeting_id || note.topic_backlog_id || note.pending_for_jour_fixe).length,
              stale: 0,
            },
          }));
        }
        case "save_quick_note": {
          if (mock.flags.failSave > 0) {
            mock.flags.failSave -= 1;
            return route.fulfill(json({ message: "Testfehler beim Speichern" }, 500));
          }
          const noteId = String(args.p_note_id ?? "");
          const operationId = String(args.p_operation_id ?? "");
          const create = args.p_create === true;
          if (receipts.has(operationId)) return route.fulfill(json(row(receipts.get(operationId)!)));
          const existing = notes.get(noteId);
          const base = args.p_base_revision === null || args.p_base_revision === undefined ? null : Number(args.p_base_revision);
          if (create) {
            if (existing) return route.fulfill(json({ message: "duplicate key value violates unique constraint" }, 409));
            const note = makeNote({
              id: noteId, revision: 0,
              title: (args.p_title as string | null) ?? null,
              content: String(args.p_content ?? ""),
              color: (args.p_color as string | null) ?? null,
              is_pinned: args.p_is_pinned === true,
            });
            notes.set(noteId, note);
            receipts.set(operationId, note);
            return route.fulfill(json(row(note)));
          }
          if (!existing) return route.fulfill(json({ message: "Notiz nicht gefunden" }, 404));
          const bumped = mock.flags.conflictOnNextEdit;
          if (bumped) mock.flags.conflictOnNextEdit = false;
          if (bumped || base !== existing.revision) {
            if (bumped) notes.set(noteId, { ...existing, revision: existing.revision + 1, content: "<p>Fassung eines anderen Geräts</p>", updated_at: now() });
            return route.fulfill(json({ code: "PT409", message: "NOTE_CONFLICT: Die Notiz wurde inzwischen geändert" }, 409));
          }
          const updated: MockNote = {
            ...existing,
            title: (args.p_title as string | null) ?? null,
            content: String(args.p_content ?? ""),
            revision: existing.revision + 1,
            updated_at: now(),
          };
          notes.set(noteId, updated);
          receipts.set(operationId, updated);
          return route.fulfill(json(row(updated)));
        }
        case "update_quick_note": {
          if (mock.flags.failPatch > 0) {
            mock.flags.failPatch -= 1;
            return route.fulfill(json({ message: "Testfehler beim Ändern der Eigenschaften" }, 500));
          }
          const noteId = String(args.p_note_id ?? "");
          const operationId = String(args.p_operation_id ?? "");
          if (receipts.has(operationId)) return route.fulfill(json(row(receipts.get(operationId)!)));
          const existing = notes.get(noteId);
          if (!existing) return route.fulfill(json({ message: "Notiz nicht gefunden" }, 404));
          if (Number(args.p_base_revision) !== existing.revision) {
            return route.fulfill(json({ code: "PT409", message: "NOTE_CONFLICT: Die Notiz wurde inzwischen geändert" }, 409));
          }
          const patch = (args.p_patch ?? {}) as Partial<MockNote>;
          const updated: MockNote = { ...existing, ...patch, revision: existing.revision + 1, updated_at: now() };
          notes.set(noteId, updated);
          receipts.set(operationId, updated);
          return route.fulfill(json(row(updated)));
        }
        default:
          return route.fulfill(json([]));
      }
    }

    // Tabellenlesungen der App (Mitgliedschaft, Mandant, Profil …): leere Liste
    // bzw. die synthetische Identität, damit der Notizbereich lädt.
    if (path.endsWith("/user_tenant_memberships")) {
      const membership = { id: "membership", user_id: E2E_USER.id, tenant_id: E2E_TENANT.id, role: "abgeordneter", is_active: true, tenant: E2E_TENANT };
      return route.fulfill(json(single ? membership : [membership]));
    }
    if (path.endsWith("/tenants")) return route.fulfill(json(single ? E2E_TENANT : [E2E_TENANT]));
    if (path.endsWith("/profiles")) {
      const profile = { id: "profile", user_id: E2E_USER.id, display_name: "Test Offline", tenant_id: E2E_TENANT.id, avatar_url: null };
      return route.fulfill(json(single ? profile : [profile]));
    }
    if (path.endsWith("/user_onboarding_state")) return route.fulfill(json(single ? { completed_at: "2026-01-01T00:00:00Z" } : []));
    return route.fulfill(json(single ? null : []));
  });

  // Alles außerhalb des Projekts wird abgewiesen: kein Test darf echte Dienste erreichen.
  await context.route("https://**/*", async route => {
    if (route.request().url().startsWith(SUPABASE_HOST)) return route.fallback();
    return route.abort();
  });

  return mock;
}
