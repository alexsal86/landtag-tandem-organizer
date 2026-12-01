// In-memory Supabase boundary for the persistence and lifecycle regression tests.
export function createBackend() {
  const tables = new Map<string, Record<string, unknown>[]>();
  const writes: Array<{ table: string; rows: Record<string, unknown>[] }> = [];
  const failures = new Map<string, { message: string; code?: string }>();
  const lostResponses = new Set<string>();
  const listeners: Array<{ table: string; event: string; callback: (payload: { new: Record<string, unknown>; old?: Record<string, unknown>; eventType: string }) => void }> = [];
  let gate: Promise<void> | undefined;
  // auth.uid() der Datenbank: Die Schreibfunktion prüft die Zeile des angemeldeten Kontos.
  let signedInAs = "user-a";

  const pause = async () => { if (gate) { const wait = gate; gate = undefined; await wait; } };

  const api = {
    tables, writes, failures, lostResponses,
    get signedInAs() { return signedInAs; },
    set signedInAs(value: string) { signedInAs = value; },
    pauseNextWrite: (promise: Promise<void>) => { gate = promise; },
    from(table: string) {
      let operation = "select";
      let payload: Record<string, unknown>[] = [];
      let patch: Record<string, unknown> = {};
      let single = false;
      const filters: Array<[string, unknown]> = [];
      const execute = async () => {
        await pause();
        const fail = failures.get(`${table}:${operation}`);
        if (fail) return { data: null, error: fail };
        const existing = tables.get(table) ?? [];
        if (operation === "select") {
          const rows = existing.filter(row => filters.every(([key, value]) => row[key] === value));
          return { data: single ? rows[0] ?? null : rows, error: null };
        }
        if (operation === "update") {
          const matched = existing.filter(row => filters.every(([key, value]) => row[key] === value));
          matched.forEach(row => Object.assign(row, structuredClone(patch)));
          tables.set(table, existing);
          writes.push({ table, rows: structuredClone(matched) });
          if (lostResponses.delete(table)) return { data: null, error: { message: "response lost" } };
          return { data: single ? matched[0] ?? null : matched, error: null };
        }
        writes.push({ table, rows: structuredClone(payload) });
        for (const row of payload) {
          const index = existing.findIndex(old => table === "day_slips" ? old.user_id === row.user_id && old.tenant_id === row.tenant_id && old.day_key === row.day_key : table === "user_preferences" ? old.user_id === row.user_id && old.tenant_id === row.tenant_id && old.key === row.key : old.id === row.id);
          if (operation === "insert" && index >= 0) return { data: null, error: { code: "23505", message: "duplicate" } };
          if (index >= 0) existing[index] = structuredClone(row); else existing.push(structuredClone(row));
        }
        tables.set(table, existing);
        if (lostResponses.delete(table)) return { data: null, error: { message: "response lost" } };
        return { data: null, error: null };
      };
      const builder = {
        select: () => builder,
        eq: (key: string, value: unknown) => { filters.push([key, value]); return builder; },
        in: () => builder, or: () => builder, is: () => builder, neq: () => builder, gte: () => builder, lt: () => builder,
        update: (values: Record<string, unknown>) => { operation = "update"; patch = values; return builder; },
        upsert: (rows: Record<string, unknown> | Record<string, unknown>[]) => { operation = "upsert"; payload = Array.isArray(rows) ? rows : [rows]; return builder; },
        insert: (rows: Record<string, unknown> | Record<string, unknown>[]) => { operation = "insert"; payload = Array.isArray(rows) ? rows : [rows]; return builder; },
        maybeSingle: () => { single = true; return execute(); },
        abortSignal: () => execute(),
        then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) => execute().then(resolve, reject),
      };
      return builder;
    },
    /** Spiegelt public.save_day_slip: nur schreiben, wenn die gelesene Revision noch gilt. */
    rpc(name: string, params: Record<string, unknown> = {}) {
      const run = async () => {
        await pause();
        const fail = failures.get("day_slips:upsert");
        if (fail) return { data: null, error: fail };
        if (name !== "save_day_slip") return { data: null, error: { message: `unbekannte RPC ${name}` } };
        const rows = tables.get("day_slips") ?? [];
        const dayKey = String(params.p_day_key ?? "");
        const tenantId = params.p_tenant_id ?? null;
        const base = params.p_base_revision === null || params.p_base_revision === undefined ? null : Number(params.p_base_revision);
        const index = rows.findIndex(row => row.user_id === signedInAs && row.tenant_id === tenantId && row.day_key === dayKey);
        // Wie die Datenbank: eine fehlende Grundlage bedeutet Revision 0.
        const expected = base ?? 0;
        if (index >= 0) {
          const current = rows[index];
          const revision = Number(current.revision ?? 0);
          if (expected !== revision) {
            return { data: { status: "conflict", revision, data: structuredClone(current.data) }, error: null };
          }
          const next = { ...current, data: structuredClone(params.p_data), revision: revision + 1, updated_at: new Date().toISOString() };
          rows[index] = next;
          tables.set("day_slips", rows);
          writes.push({ table: "day_slips", rows: [structuredClone(next)] });
          if (lostResponses.delete("day_slips")) return { data: null, error: { message: "response lost" } };
          return { data: { status: "saved", revision: next.revision }, error: null };
        }
        if (expected !== 0) return { data: { status: "conflict", revision: 0, data: null }, error: null };
        const created = { id: `day-slip-${tenantId}-${dayKey}`, user_id: signedInAs, tenant_id: tenantId, day_key: dayKey, data: structuredClone(params.p_data), revision: 1 };
        rows.push(created);
        tables.set("day_slips", rows);
        writes.push({ table: "day_slips", rows: [structuredClone(created)] });
        if (lostResponses.delete("day_slips")) return { data: null, error: { message: "response lost" } };
        return { data: { status: "saved", revision: 1 }, error: null };
      };
      return { abortSignal: () => run(), then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) => run().then(resolve, reject) };
    },
    emit: (table: string, row: Record<string, unknown>, event = "UPDATE") => {
      const matched = listeners.filter(listener => listener.table === table && listener.event === event);
      matched.forEach(listener => listener.callback({ new: row, old: event === "DELETE" ? row : undefined, eventType: event }));
      return matched.length;
    },
    channel: () => {
      const channel = {
        // Supabase liefert den Ereignistyp im Filter, nicht im ersten Argument.
        on: (_type: string, filter: { table: string; event?: string }, callback: (payload: { new: Record<string, unknown>; old?: Record<string, unknown>; eventType: string }) => void) => { listeners.push({ table: filter.table, event: filter.event ?? "UPDATE", callback }); return channel; },
        subscribe: () => channel,
      };
      return channel;
    },
    removeChannel: async () => {},
    reset() { tables.clear(); writes.length = 0; failures.clear(); lostResponses.clear(); listeners.length = 0; gate = undefined; signedInAs = "user-a"; },
  };
  return api;
}
