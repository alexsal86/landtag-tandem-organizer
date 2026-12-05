import { webcrypto } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { supabase } from "@/integrations/supabase/client";
import { CORE_TASK_STATUS_KEYS } from "@/components/tasks/types";
import { createExportTarget } from "../daySlipExport";
import { exportId, legacyExportId } from "../daySlipState";
import type { createBackend } from "./backend";

vi.mock("@/integrations/supabase/client", async () => {
  const { createBackend } = await import("./backend");
  return { supabase: createBackend() };
});
const db = supabase as unknown as ReturnType<typeof createBackend>;

beforeEach(() => {
  db.reset();
  Object.defineProperty(crypto, "subtle", { configurable: true, value: webcrypto.subtle });
});

describe("Tageszettel-Export in eine Notiz", () => {
  const base = {
    userId: "user-a", tenantId: "tenant", dayKey: "2026-11-27", lineId: "line-1",
    text: "! Rückruf Klärung", target: "note" as const,
  };

  it("legt die Notiz über den zentralen Schreibpfad mit fester ID an und schreibt nicht direkt", async () => {
    const createNow = vi.fn().mockResolvedValue(undefined);

    const id = await createExportTarget({ ...base, notes: { createNow } });

    expect(createNow).toHaveBeenCalledTimes(1);
    expect(createNow).toHaveBeenCalledWith(id, { title: "Rückruf Klärung", content: "Aus Tageszettel (2026-11-27)" });
    expect(db.tables.get("quick_notes") ?? []).toEqual([]);
    expect(db.writes).toEqual([]);
  });

  it("toleriert eine bereits angelegte Notiz mit derselben ID", async () => {
    const id = await exportId("user-a", "tenant", "2026-11-27", "line-1", "note");
    db.tables.set("quick_notes", [{ id, user_id: "user-a", tenant_id: "tenant", title: "Rückruf Klärung" }]);
    const createNow = vi.fn().mockRejectedValue(Object.assign(new Error("duplicate key"), { code: "23505" }));

    expect(await createExportTarget({ ...base, notes: { createNow } })).toBe(id);
    expect(db.tables.get("quick_notes")).toHaveLength(1);
  });

  it("verlangt für ein Notiz-Ziel den zentralen Schreibpfad", async () => {
    await expect(createExportTarget(base)).rejects.toThrow("zentrale Notiz-Schreibpfad");
    expect(db.writes).toEqual([]);
  });
});

describe("Tageszettel-Export in eine Aufgabe", () => {
  it("schreibt einen registrierten Kernstatus, den enforce_task_status akzeptiert", async () => {
    await createExportTarget({
      userId: "user-a",
      tenantId: "tenant",
      dayKey: "2026-11-27",
      lineId: "line-1",
      text: "! Rückruf Klärung",
      target: "task",
      taskOptions: { assignedTo: "user-a" },
    });

    const write = db.writes.find(entry => entry.table === "tasks");
    expect(write).toBeTruthy();
    expect(CORE_TASK_STATUS_KEYS).toContain(write?.rows[0]?.status);
    expect(write?.rows[0]?.status).toBe("todo");
  });

  it("legt dasselbe Ziel in zwei Mandanten getrennt an und findet es dort wieder", async () => {
    const input = { userId: "user-a", dayKey: "2026-11-27", lineId: "line-1", text: "Rückruf", target: "task" as const };
    const first = await createExportTarget({ ...input, tenantId: "tenant-a" });
    const second = await createExportTarget({ ...input, tenantId: "tenant-b" });

    expect(second).not.toBe(first);
    expect(db.tables.get("tasks")).toHaveLength(2);
    expect(db.tables.get("tasks")!.map(row => row.tenant_id)).toEqual(["tenant-a", "tenant-b"]);

    // Ein Wiederholungslauf findet das eigene Ziel und nie das des anderen Büros.
    expect(await createExportTarget({ ...input, tenantId: "tenant-b" })).toBe(second);
    expect(db.tables.get("tasks")).toHaveLength(2);
  });

  it("verknüpft eine Zeile nur mit einem Ziel desselben Mandanten", async () => {
    db.tables.set("tasks", [
      { id: "own-task", user_id: "user-a", tenant_id: "tenant", title: "Eigene Aufgabe", status: "todo" },
      { id: "foreign-task", user_id: "user-a", tenant_id: "tenant-b", title: "Fremde Aufgabe", status: "todo" },
    ]);
    const input = { userId: "user-a", tenantId: "tenant", dayKey: "2026-11-27", lineId: "line-1", text: "Rückruf", target: "task" as const };

    // Die eigene Verknüpfung bleibt das Ziel, ohne dass eine neue Aufgabe entsteht.
    expect(await createExportTarget({ ...input, existingSource: { type: "task", id: "own-task" } })).toBe("own-task");
    expect(db.writes.filter(write => write.table === "tasks")).toEqual([]);

    // Eine Verknüpfung aus einem fremden Büro wird nie zum Ziel; es entsteht eine eigene.
    const target = await createExportTarget({ ...input, existingSource: { type: "task", id: "foreign-task" } });
    expect(target).not.toBe("foreign-task");
    expect(db.writes.find(write => write.table === "tasks")?.rows[0]).toMatchObject({ id: target, tenant_id: "tenant" });
  });

  it("findet ein Ziel, das noch unter dem alten, mandantenlosen Schlüssel liegt", async () => {
    const input = { userId: "user-a", tenantId: "tenant", dayKey: "2026-11-27", lineId: "line-1", text: "Rückruf", target: "task" as const };
    const legacy = await legacyExportId("user-a", "2026-11-27", "line-1", "task");
    db.tables.set("tasks", [{ id: legacy, user_id: "user-a", tenant_id: "tenant", title: "Rückruf", status: "todo" }]);

    expect(await createExportTarget(input)).toBe(legacy);
    expect(db.tables.get("tasks")).toHaveLength(1);
  });
});
