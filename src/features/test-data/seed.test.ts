import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEMO_AREAS, DEMO_PREFIX, demoAreaFromEntityId, isDemoEntityId, summarizeRuns } from "./catalog";

type Row = Record<string, any>;
type DbError = { message: string; code?: string } | null;
type Filter = { op: "eq" | "gte" | "lte"; column: string; value: unknown };
type Operation = {
  kind: "insert" | "update" | "delete" | "upload" | "remove" | "rpc";
  table?: string;
  id?: string;
  path?: string;
  name?: string;
  args?: Row;
  payload?: Row;
  failed?: boolean;
};

const fake = vi.hoisted(() => {
  const tables = new Map<string, Row[]>();
  const storage = new Map<string, { bucket: string; path: string }>();
  const operations: Operation[] = [];
  const insertFailures = new Map<string, string>();
  const deleteFailures = new Map<string, string>();
  const uploadFailures = new Map<string, string>();
  const removeFailures = new Map<string, string>();
  const rpcFailures = new Map<string, string>();
  let sequence = 0;
  let authUserId = "";
  // Simuliert eine Meldung, die die Nachkontrolle nach dem Löschen noch findet.
  let leftoverAfterPurge: number | null = null;
  let purgesDone = 0;
  const nextId = () => `00000000-0000-4000-8000-${String(++sequence).padStart(12, "0")}`;

  const table = (name: string): Row[] => {
    if (!tables.has(name)) tables.set(name, []);
    return tables.get(name)!;
  };
  const matches = (row: Row, filters: Filter[]): boolean => filters.every(({ op, column, value }) => {
    if (op === "eq") return row[column] === value;
    // UUID-Bereich wie in PostgREST: Der reservierte Demo-Bereich wird über
    // Textvergleich der UUID-Werte eingegrenzt.
    if (typeof row[column] !== "string") return false;
    return op === "gte" ? row[column] >= String(value) : row[column] <= String(value);
  });

  class Query {
    private filters: Filter[] = [];
    constructor(
      private readonly tableName: string,
      private readonly mode: "insert" | "select" | "update" | "delete",
      private readonly payload?: Row | Row[],
    ) {}

    eq(column: string, value: unknown): this {
      this.filters.push({ op: "eq", column, value });
      return this;
    }

    gte(column: string, value: unknown): this {
      this.filters.push({ op: "gte", column, value });
      return this;
    }

    lte(column: string, value: unknown): this {
      this.filters.push({ op: "lte", column, value });
      return this;
    }

    select(): this {
      return this;
    }

    single(): Promise<{ data: Row | null; error: DbError }> {
      return this.run(true);
    }

    maybeSingle(): Promise<{ data: Row | null; error: DbError }> {
      return this.run(true);
    }

    then(onFulfilled: any, onRejected: any) {
      return this.run(false).then(onFulfilled, onRejected);
    }

    private async run(single: boolean): Promise<{ data: Row | Row[] | null; error: DbError }> {
      if (this.mode === "insert") {
        const failure = insertFailures.get(this.tableName);
        if (failure) {
          operations.push({ kind: "insert", table: this.tableName, failed: true });
          return { data: null, error: { message: failure } };
        }
        const values = Array.isArray(this.payload) ? this.payload : [this.payload ?? {}];
        const inserted = values.map((value) => {
          const row = { id: nextId(), ...value };
          table(this.tableName).push(row);
          operations.push({ kind: "insert", table: this.tableName, id: row.id });
          return row;
        });
        return { data: single ? inserted[0] ?? null : inserted, error: null };
      }

      if (this.mode === "select") {
        const rows = table(this.tableName).filter((row) => matches(row, this.filters));
        return { data: single ? rows[0] ?? null : rows, error: null };
      }

      if (this.mode === "update") {
        const rows = table(this.tableName).filter((row) => matches(row, this.filters));
        for (const row of rows) {
          Object.assign(row, this.payload as Row);
          operations.push({ kind: "update", table: this.tableName, id: row.id, payload: this.payload as Row });
        }
        return { data: null, error: null };
      }

      const rows = table(this.tableName).filter((row) => matches(row, this.filters));
      const failed = rows.find((row) => deleteFailures.has(`${this.tableName}:${row.id}`));
      if (failed) {
        operations.push({ kind: "delete", table: this.tableName, id: failed.id, failed: true });
        return { data: null, error: { message: deleteFailures.get(`${this.tableName}:${failed.id}`)! } };
      }
      const remove = new Set(rows.map((row) => row.id));
      tables.set(this.tableName, table(this.tableName).filter((row) => !remove.has(row.id)));
      for (const row of rows) operations.push({ kind: "delete", table: this.tableName, id: row.id });
      return { data: null, error: null };
    }
  }

  const supabase = {
    from: (name: string) => ({
      insert: (values: Row | Row[]) => new Query(name, "insert", values),
      select: () => new Query(name, "select"),
      update: (values: Row) => new Query(name, "update", values),
      delete: () => new Query(name, "delete"),
    }),
    rpc: async (name: string, args: Row) => {
      const failure = rpcFailures.get(name);
      operations.push({ kind: "rpc", name, args, failed: Boolean(failure) });
      if (failure) return { data: null, error: { message: failure } };
      if (name === "purge_quick_note_with_links") {
        const id = args.p_note_id;
        tables.set("quick_notes", table("quick_notes").filter((row) => !(row.id === id && row.deleted_at)));
      }
      if (name === "withdraw_decision_response") {
        tables.set("task_decision_responses", table("task_decision_responses").filter((row) => !(
          row.decision_id === args._decision_id && row.participant_id === args._participant_id
        )));
      }
      const referencesEntity = (row: Row, entityIds: Set<string>) => Boolean(row.data)
        && typeof row.data === "object"
        && Object.values(row.data as Row).some((value) => typeof value === "string" && entityIds.has(value));
      if (name === "count_demo_notifications") {
        const officeWide = args.p_office_wide !== false;
        const entityIds = new Set((args.p_entity_ids as string[]) ?? []);
        // Nach dem ersten Löschen meldet die Nachkontrolle den simulierten Rest.
        if (leftoverAfterPurge !== null && purgesDone > 0) return { data: leftoverAfterPurge, error: null };
        const count = table("notifications").filter((row) => (officeWide || row.user_id === authUserId)
          && (row.tenant_id === args.p_tenant_id || row.tenant_id === null)
          && referencesEntity(row, entityIds)).length;
        return { data: count, error: null };
      }
      // Notizen laufen seit QN-14 über die Speicher-RPCs; der Doppelgänger legt
      // die Zeile mit der vorgegebenen Demo-ID an und patcht Metadaten nach.
      if (name === "save_quick_note") {
        const existing = table("quick_notes").find((row) => row.id === args.p_note_id);
        if (!args.p_create) {
          if (!existing) return { data: null, error: { message: "Notiz nicht gefunden" } };
          Object.assign(existing, {
            title: args.p_title, content: args.p_content, color: args.p_color,
            is_pinned: args.p_is_pinned, revision: (existing.revision ?? 1) + 1,
          });
          return { data: existing, error: null };
        }
        if (existing) return { data: null, error: { message: "duplicate key value violates unique constraint" } };
        const row = {
          id: args.p_note_id, user_id: authUserId, tenant_id: args.p_tenant_id,
          title: args.p_title, content: args.p_content, color: args.p_color,
          is_pinned: args.p_is_pinned, is_archived: false, priority_level: 0,
          category: "general", tags: [], revision: 1,
        };
        table("quick_notes").push(row);
        return { data: row, error: null };
      }
      if (name === "update_quick_note") {
        const row = table("quick_notes").find((entry) => entry.id === args.p_note_id);
        if (!row) return { data: null, error: { message: "Notiz nicht gefunden" } };
        Object.assign(row, args.p_patch as Row, { revision: (row.revision ?? 1) + 1 });
        return { data: row, error: null };
      }
      if (name === "purge_demo_notifications_office" || name === "purge_demo_notifications") {
        const officeWide = name === "purge_demo_notifications_office";
        const entityIds = new Set((args.p_entity_ids as string[]) ?? []);
        const before = table("notifications").length;
        tables.set("notifications", table("notifications").filter((row) => {
          if (!officeWide && row.user_id !== authUserId) return true;
          if (row.tenant_id !== args.p_tenant_id && row.tenant_id !== null) return true;
          return !referencesEntity(row, entityIds);
        }));
        purgesDone += 1;
        return { data: before - table("notifications").length, error: null };
      }
      return { data: null, error: null };
    },
    storage: {
      from: (bucket: string) => ({
        upload: async (path: string, _blob: Blob) => {
          const failure = uploadFailures.get(`${bucket}:${path}`);
          operations.push({ kind: "upload", path, failed: Boolean(failure) });
          if (failure) return { error: { message: failure } };
          storage.set(`${bucket}:${path}`, { bucket, path });
          return { error: null };
        },
        remove: async (paths: string[]) => {
          for (const path of paths) {
            const failure = removeFailures.get(`${bucket}:${path}`);
            operations.push({ kind: "remove", path, failed: Boolean(failure) });
            if (failure) return { error: { message: failure } };
            storage.delete(`${bucket}:${path}`);
          }
          return { error: null };
        },
      }),
    },
  };

  return {
    supabase,
    operations,
    reset(userId: string) {
      tables.clear();
      storage.clear();
      operations.length = 0;
      insertFailures.clear();
      deleteFailures.clear();
      uploadFailures.clear();
      removeFailures.clear();
      rpcFailures.clear();
      sequence = 0;
      authUserId = userId;
      leftoverAfterPurge = null;
      purgesDone = 0;
      tables.set("profiles", [{ id: "profile-1", user_id: userId }]);
      // Zwei aktive Rollenträger im Büro: das Zusammenspiel-Szenario braucht beide.
      tables.set("user_tenant_memberships", [
        { id: nextId(), tenant_id: "tenant-1", user_id: "deputy-1", role: "abgeordneter", is_active: true },
        { id: nextId(), tenant_id: "tenant-1", user_id: "employee-1", role: "mitarbeiter", is_active: true },
      ]);
    },
    setMemberships(rows: Row[]) {
      tables.set("user_tenant_memberships", rows.map((row) => ({ id: nextId(), is_active: true, tenant_id: "tenant-1", ...row })));
    },
    rows: (name: string) => [...table(name)],
    addRow(name: string, row: Row) {
      const stored = { id: nextId(), ...row };
      table(name).push(stored);
      return stored.id;
    },
    removeRow(name: string, id: string) {
      tables.set(name, table(name).filter((row) => row.id !== id));
    },
    totalRows: () => [...tables.entries()]
      .filter(([name]) => name !== "profiles" && name !== "user_tenant_memberships")
      .reduce((sum, [, rows]) => sum + rows.length, 0),
    storagePaths: () => [...storage.values()].map((entry) => `${entry.bucket}/${entry.path}`),
    failInsert: (tableName: string, message: string) => insertFailures.set(tableName, message),
    failDelete: (tableName: string, id: string, message: string) => deleteFailures.set(`${tableName}:${id}`, message),
    failUpload: (bucket: string, path: string, message: string) => uploadFailures.set(`${bucket}:${path}`, message),
    failRemove: (bucket: string, path: string, message: string) => removeFailures.set(`${bucket}:${path}`, message),
    failRpc: (name: string, message: string) => rpcFailures.set(name, message),
    leaveNotificationAfterPurge(count: number) {
      leftoverAfterPurge = count;
    },
    clearFailures() {
      insertFailures.clear();
      deleteFailures.clear();
      uploadFailures.clear();
      removeFailures.clear();
      rpcFailures.clear();
    },
  };
});

vi.mock("@/integrations/supabase/client", () => ({ supabase: fake.supabase }));

import {
  cleanupAllDemoData,
  cleanupDemoArea,
  cleanupDemoRun,
  readDemoDataState,
  seedDemoArea,
} from "./seed";
import { readDemoRuns } from "./runStore";

const TENANT = "tenant-1";
const USER = "user-1";

describe("Testdaten-Seeds und Aufräumen", () => {
  beforeEach(() => {
    localStorage.clear();
    fake.reset(USER);
  });

  it("legt alle 15 Bereiche an und zeichnet jede erzeugte Zeile auf", async () => {
    for (const area of DEMO_AREAS) await seedDemoArea(area.id, { tenantId: TENANT, userId: USER });

    const runs = readDemoRuns(TENANT, USER);
    expect(runs.map((run) => run.areaId).sort()).toEqual(DEMO_AREAS.map((area) => area.id).sort());
    expect(runs.every((run) => run.tenantId === TENANT && run.userId === USER)).toBe(true);
    expect(runs.every((run) => run.records.length > 0)).toBe(true);
    const tracked = runs.flatMap((run) => run.records);
    expect(new Set(tracked.map((record) => `${record.table}:${record.id}`)).size).toBe(tracked.length);
    expect(tracked).toHaveLength(fake.totalRows());
    // Jede Demo-Zeile trägt eine ID aus dem reservierten Bereich; nur daran
    // unterdrücken die Zustell-Trigger echte Push- und E-Mail-Zustellungen.
    expect(tracked.every((record) => isDemoEntityId(record.id))).toBe(true);
    expect(fake.rows("tasks").every((row) => isDemoEntityId(row.id))).toBe(true);
    expect(tracked.some((record) => record.table === "documents")).toBe(true);
    expect(fake.rows("contacts")).toHaveLength(6);
    expect(fake.rows("contact_activities")).toHaveLength(4);
    expect(fake.rows("tasks")).toHaveLength(9);
    expect(fake.rows("task_decisions")).toHaveLength(5);
    expect(fake.rows("quick_notes")).toHaveLength(6);
    expect(fake.rows("expenses")).toHaveLength(4);
    expect(fake.rows("social_content_items")).toHaveLength(2);
    expect(fake.rows("letters")).toHaveLength(4);
    expect(fake.rows("letter_collaborators")).toHaveLength(1);
    expect(fake.rows("appointment_requests")).toHaveLength(1);
    expect(fake.rows("task_decision_participants")).toHaveLength(5);
    expect(fake.rows("meetings")).toHaveLength(3);
    expect(fake.rows("meeting_participants")).toHaveLength(5);
    expect(fake.rows("appointments")).toHaveLength(9);
    expect(fake.rows("appointment_preparations")).toHaveLength(1);
    expect(fake.rows("case_items")).toHaveLength(6);
    // Jede Zeile des Zusammenspiel-Bereichs trägt dessen Bereichskennung, auch in
    // Tabellen, die sich mehrere Bereiche teilen.
    const collaborationRun = runs.find((run) => run.areaId === "collaboration")!;
    expect(collaborationRun.records.length).toBeGreaterThan(0);
    expect(collaborationRun.records.every((record) => demoAreaFromEntityId(record.id) === "collaboration")).toBe(true);
    const contacts = fake.rows("contacts");
    expect(contacts.some((row) => row.name === `${DEMO_PREFIX}Dr. Marlene Weber`)).toBe(true);
    expect(contacts.some((row) => row.category === "media")).toBe(true);
    expect(contacts.some((row) => row.category === "government")).toBe(true);
    expect(fake.rows("quick_notes").every((row) => row.category !== "press")).toBe(true);
    expect(fake.rows("team_announcements").every((row) => row.priority !== "important")).toBe(true);
    expect(fake.rows("social_content_items").every((row) => row.content_pillar === "informieren")).toBe(true);
  });

  it("verweigert das Zusammenspiel ohne passende zweite Rolle, ohne Zeilen anzulegen", async () => {
    fake.setMemberships([{ user_id: "deputy-1", role: "abgeordneter" }]);

    await expect(seedDemoArea("collaboration", { tenantId: TENANT, userId: USER }))
      .rejects.toThrow(/Zusammenarbeit Büro: Für dieses Szenario fehlt ein aktives Büromitglied mit Rolle „Mitarbeiter“\./);

    // Kein einseitiger Lauf: weder Zeilen noch eine als befüllt angezeigte Kachel.
    expect(fake.totalRows()).toBe(0);
    expect(readDemoRuns(TENANT, USER)).toEqual([]);
    expect(fake.rows("task_decisions")).toEqual([]);
    expect(fake.rows("letters")).toEqual([]);
  });

  it("legt als einziger Abgeordneter im gekennzeichneten Solomodus an", async () => {
    fake.setMemberships([
      { user_id: USER, role: "abgeordneter" },
      { user_id: "employee-1", role: "mitarbeiter" },
    ]);

    const run = await seedDemoArea("collaboration", { tenantId: TENANT, userId: USER });

    // Der Lauf nennt die Kacheln, die ohne zweites Abgeordneten-Konto leer bleiben,
    // und die Kennzeichnung übersteht das Speichern der Laufakte.
    expect(run.notes?.join(" ")).toContain("Beim Abgeordneten");
    expect(run.notes?.join(" ")).toContain("Selbstfreigabe");
    expect(readDemoRuns(TENANT, USER)[0].notes).toEqual(run.notes);

    // Die Entscheidung wartet auf das Büro, nicht auf den Ersteller.
    const decision = fake.rows("task_decisions")[0];
    expect(decision).toMatchObject({
      title: `${DEMO_PREFIX}Rückmeldung des Büros: Antwort an die Bürgerinitiative`,
      created_by: USER,
    });
    expect(fake.rows("task_decision_participants")).toEqual([
      expect.objectContaining({ decision_id: decision.id, user_id: "employee-1" }),
    ]);

    // Der Brief erscheint als Selbstfreigabe in der eigenen Unterschriftenmappe.
    const letter = fake.rows("letters")[0];
    expect(letter).toMatchObject({ status: "pending_approval", submitted_to_user: USER, created_by: USER });
    expect(letter.title).toBe(`${DEMO_PREFIX}Selbstfreigabe: Antwort an die Bürgerinitiative`);
    expect(fake.rows("letter_collaborators")).toEqual([
      expect.objectContaining({ letter_id: letter.id, user_id: USER, permission_type: "review" }),
    ]);

    // Keine doppelte Teilnehmerzeile: Das anlegende Konto ist bereits Organisator.
    const attendance = fake.rows("meeting_participants")
      .map((row) => `${row.user_id}:${row.status}`)
      .sort();
    expect(attendance).toEqual(["employee-1:declined", `${USER}:confirmed`]);

    expect(fake.rows("appointments")[0]).toMatchObject({ user_id: USER, briefing_assignee_id: "employee-1" });

    // Das zweite Briefing liegt mit Inhalt zur Freigabe vor.
    const reviewBriefing = fake.rows("appointments")
      .find((row) => row.title === `${DEMO_PREFIX}Hintergrundgespräch Schulinvestitionen`)!;
    expect(reviewBriefing).toMatchObject({
      briefing_status: "in_review",
      briefing_assignee_id: "employee-1",
      user_id: USER,
    });
    const preparation = fake.rows("appointment_preparations")
      .find((row) => row.appointment_id === reviewBriefing.id)!;
    expect(preparation).toMatchObject({ created_by: USER, tenant_id: TENANT, status: "completed" });
    expect((preparation.preparation_data as { qa_pairs: unknown[] }).qa_pairs.length).toBeGreaterThanOrEqual(2);

    expect(fake.rows("case_items")[0]).toMatchObject({ owner_user_id: USER, next_action_assignee_id: "employee-1" });

    const cleanup = await cleanupDemoArea("collaboration", { tenantId: TENANT, userId: USER });
    expect(cleanup).toMatchObject({ ok: true, remainingRecords: 0, remainingFiles: 0 });
    expect(fake.totalRows()).toBe(0);
  });

  it("füllt das Zusammenspiel aus Sicht beider Rollen und räumt es ohne Laufakte ab", async () => {
    const run = await seedDemoArea("collaboration", { tenantId: TENANT, userId: USER });
    expect(run.notes ?? []).toEqual([]);

    const letter = fake.rows("letters")
      .find((row) => row.title === `${DEMO_PREFIX}Antwort an die Bürgerinitiative – Freigabe`)!;
    expect(letter).toMatchObject({ status: "pending_approval", submitted_to_user: "deputy-1", created_by: USER });
    expect(fake.rows("letter_collaborators")).toEqual([
      expect.objectContaining({ letter_id: letter.id, user_id: "deputy-1", permission_type: "review" }),
    ]);

    // Die Freigabe-Entscheidung ist mit dem Brief verknüpft: Freigeben oder
    // Zurückgeben in der Unterschriftenmappe schreibt den Briefstatus mit.
    const decision = fake.rows("task_decisions")
      .find((row) => row.title === `Brief freigeben: ${DEMO_PREFIX}Antwort an die Bürgerinitiative`)!;
    expect(decision.created_by).toBe(USER);
    expect(decision.letter_id).toBe(letter.id);
    expect(decision.description).not.toContain("letter_approval_letter_id:");
    // Der Abgeordnete ist Teilnehmer ohne Antwort – Grundlage für „Beim Abgeordneten“.
    const participant = fake.rows("task_decision_participants").find((row) => row.decision_id === decision.id)!;
    expect(participant.user_id).toBe("deputy-1");
    expect(fake.rows("task_decision_responses")).toEqual([]);

    const briefing = fake.rows("appointments")
      .find((row) => row.title === `${DEMO_PREFIX}Pressegespräch zur Mobilität`)!;
    // Der Termin gehört dem Abgeordneten, die Zuarbeit dem Mitarbeiter.
    expect(briefing).toMatchObject({ user_id: "deputy-1", briefing_status: "assigned", briefing_assignee_id: "employee-1" });
    expect(typeof briefing.briefing_due_at).toBe("string");

    // Zweites Briefing: zur Freigabe vorgelegt, mit prüfbarem Inhalt.
    const reviewBriefing = fake.rows("appointments")
      .find((row) => row.title === `${DEMO_PREFIX}Hintergrundgespräch Schulinvestitionen`)!;
    expect(reviewBriefing).toMatchObject({
      briefing_status: "in_review",
      briefing_assignee_id: "employee-1",
      user_id: "deputy-1",
    });
    const preparation = fake.rows("appointment_preparations")
      .find((row) => row.appointment_id === reviewBriefing.id)!;
    expect(preparation).toMatchObject({ created_by: USER, tenant_id: TENANT, status: "completed" });
    const data = preparation.preparation_data as { qa_pairs: unknown[]; talking_point_items: unknown[]; materials_needed: string };
    expect(data.qa_pairs.length).toBeGreaterThanOrEqual(2);
    expect(data.talking_point_items.length).toBeGreaterThanOrEqual(3);
    expect(data.materials_needed.length).toBeGreaterThan(0);

    const request = fake.rows("appointment_requests")[0];
    expect(request).toMatchObject({
      title: `${DEMO_PREFIX}Interviewanfrage Badische Morgenpost`,
      created_by: USER,
      channel: "email",
      recommendation: "accept",
    });

    const meeting = fake.rows("meetings").find((row) => row.title === `${DEMO_PREFIX}Jour fixe Zusammenarbeit`)!;
    const attendance = fake.rows("meeting_participants")
      .filter((row) => row.meeting_id === meeting.id)
      .map((row) => `${row.user_id}:${row.status}`)
      .sort();
    expect(attendance).toEqual(["deputy-1:confirmed", "employee-1:declined", `${USER}:confirmed`]);

    const handover = fake.rows("case_items").find((row) => row.subject === `${DEMO_PREFIX}Übergabe: Anliegen Barrierefreiheit`)!;
    expect(handover).toMatchObject({ owner_user_id: "deputy-1", next_action_assignee_id: "employee-1" });

    // Auch ohne lokale Laufakte bleibt der Bereich über die Demo-IDs erkannt und löschbar.
    const collaborationRecords = readDemoRuns(TENANT, USER)
      .find((run) => run.areaId === "collaboration")!.records.length;
    localStorage.clear();
    const state = await readDemoDataState({ tenantId: TENANT, userId: USER });
    expect(summarizeRuns(state.runs).find((entry) => entry.area.id === "collaboration"))
      .toMatchObject({ populated: true, records: collaborationRecords });

    const cleanup = await cleanupDemoArea("collaboration", { tenantId: TENANT, userId: USER });
    expect(cleanup).toMatchObject({ ok: true, remainingRecords: 0, remainingFiles: 0 });
    for (const table of ["task_decisions", "task_decision_participants", "letters", "letter_collaborators", "appointments", "appointment_requests", "meetings", "meeting_participants", "meeting_agenda_items", "case_items"]) {
      expect(fake.rows(table), table).toEqual([]);
    }
  });

  it("entfernt nach einem vollständigen Lauf alle Zeilen, Dateien und die Laufakte", async () => {
    for (const area of DEMO_AREAS) await seedDemoArea(area.id, { tenantId: TENANT, userId: USER });
    const tracked = readDemoRuns(TENANT, USER).flatMap((run) => run.records);
    const tables = new Set(tracked.map((record) => record.table));

    const result = await cleanupAllDemoData({ tenantId: TENANT, userId: USER });

    expect(result).toMatchObject({ ok: true, remainingRecords: 0, remainingFiles: 0, errors: [] });
    expect(result.removedRecords).toBe(tracked.length);
    expect(readDemoRuns(TENANT, USER)).toEqual([]);
    expect(fake.storagePaths()).toEqual([]);
    for (const name of tables) expect(fake.rows(name), name).toEqual([]);
  });

  it("löscht Unteraufgaben in umgekehrter Anlage-Reihenfolge", async () => {
    await seedDemoArea("tasks", { tenantId: TENANT, userId: USER });
    const taskIds = readDemoRuns(TENANT, USER)[0].records
      .filter((record) => record.table === "tasks")
      .map((record) => record.id);

    await cleanupDemoArea("tasks", { tenantId: TENANT, userId: USER });

    const deleted = fake.operations
      .filter((operation) => operation.kind === "delete" && operation.table === "tasks" && !operation.failed)
      .map((operation) => operation.id);
    expect(deleted).toEqual([...taskIds].reverse());
  });

  it("legt Dokumentdateien im Benutzerordner ab und entfernt sie vor den Metadaten", async () => {
    await seedDemoArea("documents", { tenantId: TENANT, userId: USER });
    const run = readDemoRuns(TENANT, USER)[0];
    const uploads = fake.operations.filter((operation) => operation.kind === "upload" && !operation.failed);
    expect(uploads).toHaveLength(3);
    for (const upload of uploads) {
      expect(upload.path).toMatch(new RegExp(`^${USER}/demo-data/${run.runId}/`));
      expect(fake.storagePaths()).toContain(`documents/${upload.path}`);
    }

    await cleanupDemoArea("documents", { tenantId: TENANT, userId: USER });

    const removeIndexes = fake.operations
      .map((operation, index) => ({ operation, index }))
      .filter(({ operation }) => operation.kind === "remove");
    const deleteIndexes = fake.operations
      .map((operation, index) => ({ operation, index }))
      .filter(({ operation }) => operation.kind === "delete" && operation.table === "documents");
    expect(removeIndexes).toHaveLength(3);
    expect(deleteIndexes).toHaveLength(3);
    expect(Math.max(...removeIndexes.map(({ index }) => index))).toBeLessThan(Math.min(...deleteIndexes.map(({ index }) => index)));
    expect(fake.storagePaths()).toEqual([]);
  });

  it("nutzt für Notizen den Papierkorb und die Purge-RPC statt eines direkten DELETE", async () => {
    await seedDemoArea("notes", { tenantId: TENANT, userId: USER });
    const ids = readDemoRuns(TENANT, USER)[0].records.map((record) => record.id);

    const result = await cleanupDemoArea("notes", { tenantId: TENANT, userId: USER });

    expect(result.ok).toBe(true);
    expect(fake.operations.filter((operation) => operation.kind === "update" && operation.table === "quick_notes")).toHaveLength(ids.length);
    expect(fake.operations.filter((operation) => operation.kind === "rpc" && operation.name === "purge_quick_note_with_links")).toHaveLength(ids.length);
    expect(fake.operations.some((operation) => operation.kind === "delete" && operation.table === "quick_notes")).toBe(false);
    expect(fake.rows("quick_notes")).toEqual([]);
  });

  it("nimmt Entscheidungsstimmen über withdraw_decision_response zurück", async () => {
    await seedDemoArea("decisions", { tenantId: TENANT, userId: USER });
    const response = fake.rows("task_decision_responses")[0];
    expect(response).toBeTruthy();

    const result = await cleanupDemoArea("decisions", { tenantId: TENANT, userId: USER });

    expect(result.ok).toBe(true);
    const withdraw = fake.operations.filter((operation) => operation.kind === "rpc" && operation.name === "withdraw_decision_response");
    expect(withdraw).toHaveLength(1);
    expect(withdraw[0].args).toEqual({ _decision_id: response.decision_id, _participant_id: response.participant_id, _tenant_id: TENANT });
    expect(fake.operations.some((operation) => operation.kind === "delete" && operation.table === "task_decision_responses")).toBe(false);
    expect(fake.rows("task_decision_responses")).toEqual([]);
  });

  it("entfernt trigger-erzeugte Benachrichtigungen des Laufs vor den Fachzeilen", async () => {
    await seedDemoArea("tasks", { tenantId: TENANT, userId: USER });
    const run = readDemoRuns(TENANT, USER)[0];
    const taskIds = run.records.filter((record) => record.table === "tasks").map((record) => record.id);
    expect(taskIds).toHaveLength(9);

    const removedIds = [
      fake.addRow("notifications", { tenant_id: TENANT, user_id: USER, data: { task_id: taskIds[0] } }),
      fake.addRow("notifications", { tenant_id: TENANT, user_id: USER, data: { appointment_id: taskIds[1] } }),
      fake.addRow("notifications", { tenant_id: TENANT, user_id: USER, data: { related_id: taskIds[2], kind: "task_created" } }),
      // Legacy-Meldung ohne Büro-Stempel: bleibt über Konto und Lauf-ID erreichbar.
      fake.addRow("notifications", { tenant_id: null, user_id: USER, data: { task_id: taskIds[3] } }),
    ];
    // Kollegin im selben Büro: gehört zum büroweiten Aufräumweg.
    removedIds.push(fake.addRow("notifications", { tenant_id: TENANT, user_id: "user-2", data: { decision_id: taskIds[4] } }));
    const keptIds = [
      fake.addRow("notifications", { tenant_id: TENANT, user_id: USER, data: { task_id: "11111111-1111-4111-8111-111111111111" } }),
      fake.addRow("notifications", { tenant_id: "tenant-2", user_id: USER, data: { task_id: taskIds[0] } }),
    ];

    const result = await cleanupDemoArea("tasks", { tenantId: TENANT, userId: USER });

    expect(result).toMatchObject({ ok: true, foundNotifications: 5, removedNotifications: 5, remainingNotifications: 0, remainingRecords: 0 });
    const previews = fake.operations.filter((operation) => operation.kind === "rpc" && operation.name === "count_demo_notifications");
    expect(previews.map((preview) => preview.args?.p_office_wide)).toEqual([true, true]);
    const purge = fake.operations.find((operation) => operation.kind === "rpc" && operation.name === "purge_demo_notifications_office");
    expect(purge?.args).toEqual({ p_tenant_id: TENANT, p_entity_ids: taskIds });
    const previewIndex = fake.operations.findIndex((operation) => operation.kind === "rpc" && operation.name === "count_demo_notifications");
    expect(previewIndex).toBeGreaterThanOrEqual(0);
    expect(previewIndex).toBeLessThan(fake.operations.indexOf(purge!));
    const purgeIndex = fake.operations.findIndex((operation) => operation.kind === "rpc" && operation.name === "purge_demo_notifications_office");
    const firstTaskDelete = fake.operations.findIndex((operation) => operation.kind === "delete" && operation.table === "tasks");
    expect(purgeIndex).toBeGreaterThanOrEqual(0);
    expect(purgeIndex).toBeLessThan(firstTaskDelete);
    expect(fake.rows("notifications").map((row) => row.id)).toEqual(keptIds);
    expect(fake.rows("notifications").some((row) => removedIds.includes(row.id))).toBe(false);
    expect(fake.rows("tasks")).toEqual([]);
    expect(readDemoRuns(TENANT, USER)).toEqual([]);
  });

  it("lässt bei einer fehlgeschlagenen Benachrichtigungs-RPC den Lauf unangetastet", async () => {
    await seedDemoArea("tasks", { tenantId: TENANT, userId: USER });
    const taskIds = readDemoRuns(TENANT, USER)[0].records
      .filter((record) => record.table === "tasks")
      .map((record) => record.id);
    fake.addRow("notifications", { tenant_id: TENANT, user_id: USER, data: { task_id: taskIds[0] } });
    fake.failRpc("purge_demo_notifications_office", "RLS verweigert den Aufräumweg");

    const first = await cleanupDemoArea("tasks", { tenantId: TENANT, userId: USER });

    expect(first).toMatchObject({ ok: false, removedRecords: 0, removedFiles: 0, foundNotifications: 1, removedNotifications: 0, remainingRecords: 9 });
    expect(first.errors[0]).toContain("RLS verweigert den Aufräumweg");
    expect(fake.rows("tasks")).toHaveLength(9);
    expect(fake.rows("notifications")).toHaveLength(1);
    expect(fake.operations.some((operation) => operation.kind === "delete" && operation.table === "tasks")).toBe(false);
    expect(readDemoRuns(TENANT, USER)).toHaveLength(1);

    fake.clearFailures();
    const second = await cleanupDemoArea("tasks", { tenantId: TENANT, userId: USER });
    expect(second).toMatchObject({ ok: true, removedNotifications: 1, remainingRecords: 0 });
    expect(fake.rows("notifications")).toEqual([]);
    expect(fake.rows("tasks")).toEqual([]);
    expect(readDemoRuns(TENANT, USER)).toEqual([]);
  });

  it("teilt lange ID-Listen in begrenzte RPC-Aufrufe und summiert die Löschungen", async () => {
    const notificationIds = Array.from({ length: 501 }, (_, index) => `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`);
    fake.addRow("notifications", { tenant_id: TENANT, user_id: USER, data: { task_id: notificationIds[500] } });

    const result = await cleanupDemoRun({
      schemaVersion: 1,
      runId: "run-batch",
      tenantId: TENANT,
      userId: USER,
      areaId: "tasks",
      createdAt: 0,
      records: notificationIds.map((id) => ({ table: "tasks", id })),
      storageObjects: [],
    });

    const purges = fake.operations.filter((operation) => operation.kind === "rpc" && operation.name === "purge_demo_notifications_office");
    expect(purges.map((operation) => (operation.args?.p_entity_ids as string[]).length)).toEqual([500, 1]);
    expect(result).toMatchObject({ ok: true, removedNotifications: 1, remainingRecords: 0 });
    expect(fake.rows("notifications")).toEqual([]);
  });

  it("bricht ab, wenn die Nachkontrolle Meldungen findet, und lässt die Fachzeilen stehen", async () => {
    await seedDemoArea("tasks", { tenantId: TENANT, userId: USER });
    const taskIds = readDemoRuns(TENANT, USER)[0].records
      .filter((record) => record.table === "tasks")
      .map((record) => record.id);
    fake.addRow("notifications", { tenant_id: TENANT, user_id: USER, data: { task_id: taskIds[0] } });
    fake.leaveNotificationAfterPurge(1);

    const result = await cleanupDemoArea("tasks", { tenantId: TENANT, userId: USER });

    expect(result).toMatchObject({ ok: false, foundNotifications: 1, removedNotifications: 1, remainingNotifications: 1, remainingRecords: 9, remainingFiles: 0 });
    expect(result.errors[0]).toContain("blieben nach dem Aufräumen");
    expect(fake.rows("tasks")).toHaveLength(9);
    expect(fake.operations.some((operation) => operation.kind === "delete" && operation.table === "tasks")).toBe(false);
    expect(readDemoRuns(TENANT, USER)).toHaveLength(1);
  });

  it("behält bei einem Seed-Teilfehler die bereits aufgezeichneten Zeilen", async () => {
    fake.failInsert("contact_activities", "RLS verweigert die Aktivität");

    await expect(seedDemoArea("contacts", { tenantId: TENANT, userId: USER }))
      .rejects.toThrow(/Kontakte & Netzwerk: contact_activities: RLS verweigert die Aktivität/);

    const runs = readDemoRuns(TENANT, USER);
    expect(runs).toHaveLength(1);
    expect(runs[0].records).toHaveLength(6);
    expect(runs[0].records.every((record) => record.table === "contacts")).toBe(true);
    expect(fake.rows("contacts")).toHaveLength(6);
    expect(fake.rows("contact_activities")).toEqual([]);
    await expect(seedDemoArea("contacts", { tenantId: TENANT, userId: USER }))
      .rejects.toThrow(/bereits Testdaten aufgezeichnet/);

    const cleanup = await cleanupDemoArea("contacts", { tenantId: TENANT, userId: USER });
    expect(cleanup.ok).toBe(true);
    expect(fake.rows("contacts")).toEqual([]);
  });

  it("meldet einen blockierten Datensatz als Teilfehler und räumt ihn beim zweiten Lauf ab", async () => {
    await seedDemoArea("contacts", { tenantId: TENANT, userId: USER });
    const blocked = readDemoRuns(TENANT, USER)[0].records.find((record) => record.table === "contacts")!;
    fake.failDelete("contacts", blocked.id, "Zeile ist gesperrt");

    const first = await cleanupDemoArea("contacts", { tenantId: TENANT, userId: USER });

    expect(first.ok).toBe(false);
    expect(first.removedRecords).toBe(9);
    expect(first.remainingRecords).toBe(1);
    expect(first.errors[0]).toContain(`contacts/${blocked.id}`);
    expect(first.errors[0]).toContain("Zeile ist gesperrt");
    const remaining = readDemoRuns(TENANT, USER);
    expect(remaining).toHaveLength(1);
    expect(remaining[0].records).toEqual([blocked]);
    expect(fake.rows("contacts")).toHaveLength(1);

    fake.clearFailures();
    const second = await cleanupDemoArea("contacts", { tenantId: TENANT, userId: USER });
    expect(second).toMatchObject({ ok: true, removedRecords: 1, remainingRecords: 0 });
    expect(readDemoRuns(TENANT, USER)).toEqual([]);
  });

  it("behält eine nicht entfernbare Datei als Rest und versucht sie erneut", async () => {
    await seedDemoArea("documents", { tenantId: TENANT, userId: USER });
    const run = readDemoRuns(TENANT, USER)[0];
    const blocked = run.storageObjects[0];
    fake.failRemove(blocked.bucket, blocked.path, "Storage verweigert");

    const first = await cleanupDemoArea("documents", { tenantId: TENANT, userId: USER });

    expect(first).toMatchObject({ ok: false, removedFiles: 2, remainingFiles: 1, remainingRecords: 0 });
    expect(first.errors[0]).toContain(blocked.path);
    expect(first.errors[0]).toContain("Storage verweigert");
    expect(fake.storagePaths()).toEqual([`${blocked.bucket}/${blocked.path}`]);
    expect(readDemoRuns(TENANT, USER)[0].storageObjects).toEqual([blocked]);

    fake.clearFailures();
    const second = await cleanupDemoArea("documents", { tenantId: TENANT, userId: USER });
    expect(second).toMatchObject({ ok: true, removedFiles: 1, remainingFiles: 0 });
    expect(fake.storagePaths()).toEqual([]);
    expect(readDemoRuns(TENANT, USER)).toEqual([]);
  });

  it("überspringt eine bereits manuell entfernte Notiz", async () => {
    await seedDemoArea("notes", { tenantId: TENANT, userId: USER });
    const removedId = readDemoRuns(TENANT, USER)[0].records[0].id;
    fake.removeRow("quick_notes", removedId);

    const result = await cleanupDemoArea("notes", { tenantId: TENANT, userId: USER });

    expect(result.ok).toBe(true);
    expect(fake.rows("quick_notes")).toEqual([]);
    expect(readDemoRuns(TENANT, USER)).toEqual([]);
  });

  it("öffnet eine archivierte Demo-Entscheidung für den Stimmen-Rückzug wieder", async () => {
    await seedDemoArea("decisions", { tenantId: TENANT, userId: USER });
    const response = fake.rows("task_decision_responses")[0];
    const decision = fake.rows("task_decisions").find((row) => row.id === response.decision_id)!;
    decision.status = "archived";

    const result = await cleanupDemoArea("decisions", { tenantId: TENANT, userId: USER });

    expect(result.ok).toBe(true);
    const reopen = fake.operations.find((operation) => operation.kind === "update" && operation.table === "task_decisions");
    expect(reopen?.payload).toEqual({ status: "open" });
    expect(fake.operations.some((operation) => operation.kind === "rpc" && operation.name === "withdraw_decision_response")).toBe(true);
    expect(fake.rows("task_decisions")).toEqual([]);
  });

  it("lässt eine Notiz bei einer fehlgeschlagenen RPC im Papierkorb und räumt sie später ab", async () => {
    await seedDemoArea("notes", { tenantId: TENANT, userId: USER });
    const noteIds = readDemoRuns(TENANT, USER)[0].records.map((record) => record.id);
    fake.failRpc("purge_quick_note_with_links", "RPC nicht erreichbar");

    const first = await cleanupDemoArea("notes", { tenantId: TENANT, userId: USER });

    expect(first).toMatchObject({ ok: false, removedRecords: 0, remainingRecords: noteIds.length });
    expect(fake.rows("quick_notes").every((row) => row.deleted_at)).toBe(true);
    expect(readDemoRuns(TENANT, USER)).toHaveLength(1);

    fake.clearFailures();
    const second = await cleanupDemoArea("notes", { tenantId: TENANT, userId: USER });
    expect(second).toMatchObject({ ok: true, remainingRecords: 0 });
    expect(fake.rows("quick_notes")).toEqual([]);
    expect(readDemoRuns(TENANT, USER)).toEqual([]);
  });

  it("erkennt vorhandene Demo-Zeilen ohne lokale Laufakte und löscht sie", async () => {
    await seedDemoArea("tasks", { tenantId: TENANT, userId: USER });
    expect(fake.rows("tasks")).toHaveLength(9);
    // Browser-Speicher geleert, anderes Gerät oder gesperrte Vorschau.
    localStorage.clear();

    const state = await readDemoDataState({ tenantId: TENANT, userId: USER });
    expect(state.warnings).toEqual([]);
    expect(summarizeRuns(state.runs).find((entry) => entry.area.id === "tasks"))
      .toMatchObject({ populated: true, records: 9, files: 0 });
    expect(state.runs.every((run) => run.persisted === false)).toBe(true);

    const result = await cleanupDemoArea("tasks", { tenantId: TENANT, userId: USER });

    expect(result).toMatchObject({ ok: true, removedRecords: 9, remainingRecords: 0 });
    expect(fake.rows("tasks")).toEqual([]);
  });

  it("entfernt Dateien erkannter Dokumente ohne lokale Laufakte", async () => {
    await seedDemoArea("documents", { tenantId: TENANT, userId: USER });
    localStorage.clear();

    const result = await cleanupDemoArea("documents", { tenantId: TENANT, userId: USER });

    expect(result).toMatchObject({ ok: true, removedRecords: 3, removedFiles: 3, remainingFiles: 0 });
    expect(fake.storagePaths()).toEqual([]);
    expect(fake.rows("documents")).toEqual([]);
  });

  it("erkennt Demo-Zeilen nur im angegebenen Büro", async () => {
    fake.addRow("tasks", { id: "de000000-0000-4000-8000-000000000001", tenant_id: "tenant-2", title: "Demo · fremd" });
    fake.addRow("tasks", { id: "de000000-0000-4000-8000-000000000002", tenant_id: TENANT, title: "Demo · eigen" });
    fake.addRow("tasks", { id: "0e000000-0000-4000-8000-000000000003", tenant_id: TENANT, title: "Normale Aufgabe" });

    const state = await readDemoDataState({ tenantId: TENANT, userId: USER });

    expect(summarizeRuns(state.runs).find((entry) => entry.area.id === "tasks"))
      .toMatchObject({ populated: true, records: 1 });
  });

  it("legt Testdaten auch ohne schreibbaren Browser-Speicher an", async () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("Speicher gesperrt");
    });
    try {
      const run = await seedDemoArea("tasks", { tenantId: TENANT, userId: USER });
      expect(run.persisted).toBe(false);
      expect(run.records).toHaveLength(9);
    } finally {
      setItem.mockRestore();
    }
    expect(readDemoRuns(TENANT, USER)).toEqual([]);
    expect(fake.rows("tasks")).toHaveLength(9);

    const state = await readDemoDataState({ tenantId: TENANT, userId: USER });

    expect(summarizeRuns(state.runs).find((entry) => entry.area.id === "tasks"))
      .toMatchObject({ populated: true, records: 9 });
  });
});
