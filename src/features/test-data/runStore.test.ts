import { beforeEach, describe, expect, it } from "vitest";
import {
  demoStorageKey,
  newDemoRun,
  readDemoRuns,
  removeDemoRun,
  saveDemoRun,
  writeDemoRuns,
} from "./runStore";

describe("Testdaten-Laufakte", () => {
  beforeEach(() => localStorage.clear());

  it("speichert Läufe getrennt nach Büro und Benutzer", () => {
    const run = newDemoRun({ tenantId: "tenant-a", userId: "user-a", areaId: "contacts", runId: "run-1", createdAt: 1 });
    run.records.push({ table: "contacts", id: "contact-1" });
    expect(saveDemoRun(run)).toBe(true);
    expect(readDemoRuns("tenant-a", "user-a")).toHaveLength(1);
    expect(readDemoRuns("tenant-b", "user-a")).toEqual([]);
    expect(readDemoRuns("tenant-a", "user-b")).toEqual([]);
  });

  it("ersetzt einen Lauf mit derselben ID statt ihn zu duplizieren", () => {
    const run = newDemoRun({ tenantId: "tenant", userId: "user", areaId: "tasks", runId: "run-1" });
    saveDemoRun(run);
    saveDemoRun({ ...run, records: [{ table: "tasks", id: "task-1" }] });
    const stored = readDemoRuns("tenant", "user");
    expect(stored).toHaveLength(1);
    expect(stored[0].records).toEqual([{ table: "tasks", id: "task-1" }]);
  });

  it("ignoriert beschädigte oder fremde Einträge", () => {
    localStorage.setItem(demoStorageKey("tenant", "user"), JSON.stringify([
      { schemaVersion: 1, runId: "ok", tenantId: "tenant", userId: "user", areaId: "contacts", createdAt: 1, records: [], storageObjects: [] },
      { schemaVersion: 1, runId: "fremd", tenantId: "other", userId: "user", areaId: "contacts", createdAt: 1, records: [], storageObjects: [] },
      { schemaVersion: 2, runId: "alt", tenantId: "tenant", userId: "user", areaId: "contacts", createdAt: 1, records: [], storageObjects: [] },
      { schemaVersion: 1, runId: "unbekannt", tenantId: "tenant", userId: "user", areaId: "chat", createdAt: 1, records: [], storageObjects: [] },
      { nonsense: true },
    ]));
    expect(readDemoRuns("tenant", "user").map((run) => run.runId)).toEqual(["ok"]);
  });

  it("entfernt nur den gewählten Lauf", () => {
    saveDemoRun(newDemoRun({ tenantId: "tenant", userId: "user", areaId: "contacts", runId: "run-1" }));
    saveDemoRun(newDemoRun({ tenantId: "tenant", userId: "user", areaId: "tasks", runId: "run-2" }));
    expect(removeDemoRun({ tenantId: "tenant", userId: "user", runId: "run-1" })).toBe(true);
    expect(readDemoRuns("tenant", "user").map((run) => run.runId)).toEqual(["run-2"]);
  });

  it("meldet einen nicht schreibbaren Speicher", () => {
    expect(writeDemoRuns("", "user", [])).toBe(false);
    expect(writeDemoRuns("tenant", "", [])).toBe(false);
  });
});
