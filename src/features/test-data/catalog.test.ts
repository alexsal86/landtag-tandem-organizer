import { describe, expect, it } from "vitest";
import {
  DEMO_AREAS,
  DEMO_ENTITY_ID_PREFIX,
  DEMO_ID_RANGE_END,
  DEMO_ID_RANGE_START,
  DEMO_MARKER,
  DEMO_PREFIX,
  DEMO_TABLES_WITHOUT_TENANT,
  cleanupSequence,
  demoAreaForTable,
  demoLabel,
  demoStoragePath,
  demoTableNames,
  isDemoAreaId,
  isDemoEntityId,
  missingAreaIds,
  newDemoEntityId,
  notificationPurgeBatches,
  summarizeRuns,
} from "./catalog";

describe("Testdaten-Katalog", () => {
  it("führt jeden Bereich genau einmal mit Route und Tabellen", () => {
    const ids = DEMO_AREAS.map((area) => area.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const area of DEMO_AREAS) {
      expect(area.route.startsWith("/")).toBe(true);
      expect(area.tables.length).toBeGreaterThan(0);
      expect(area.contents.trim().length).toBeGreaterThan(0);
    }
  });

  it("kennzeichnet Demo-Titel eindeutig", () => {
    expect(demoLabel("Bürgersprechstunde")).toBe(`${DEMO_PREFIX}Bürgersprechstunde`);
    expect(DEMO_MARKER).toContain("DEMO");
  });

  it("erzeugt Demo-IDs ausschließlich im reservierten Bereich", () => {
    const ids = Array.from({ length: 200 }, () => newDemoEntityId());
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every((id) => id.startsWith(DEMO_ENTITY_ID_PREFIX) && isDemoEntityId(id))).toBe(true);
    // Echte IDs bleiben unberührt – nur der reservierte Bereich wird unterdrückt.
    expect(isDemoEntityId("4c1f8b2e-9f52-4a1d-8a3b-2f0c5d6e7f80")).toBe(false);
    expect(isDemoEntityId("de000000-0000-4000-8000-12345")).toBe(false);
  });

  it("stapelt die aufzuräumenden IDs in begrenzten Aufrufen", () => {
    const records = Array.from({ length: 501 }, (_, index) => ({ id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}` }));
    expect(notificationPurgeBatches(records).map((batch) => batch.length)).toEqual([500, 1]);
    expect(notificationPurgeBatches([{ id: "keine-uuid" }])).toEqual([]);
    expect(notificationPurgeBatches(records, 0).every((batch) => batch.length === 1)).toBe(true);
  });

  it("legt Storage-Pfade unter der eigenen Benutzer-ID ab", () => {
    expect(demoStoragePath("user-1", "run-1", "demo.txt")).toBe("user-1/demo-data/run-1/demo.txt");
  });

  it("entfernt abhängige Datensätze in umgekehrter Anlage-Reihenfolge", () => {
    const records = ["parent", "child", "grandchild"];
    expect(cleanupSequence(records)).toEqual(["grandchild", "child", "parent"]);
    expect(records).toEqual(["parent", "child", "grandchild"]);
  });

  it("summiert nur die Datensätze des jeweiligen Bereichs", () => {
    const summary = summarizeRuns([
      { areaId: "contacts", records: [{}, {}], storageObjects: [] },
      { areaId: "documents", records: [{}], storageObjects: [{}, {}] },
    ]);
    expect(summary.find((entry) => entry.area.id === "contacts")).toMatchObject({ runs: 1, records: 2, files: 0, populated: true });
    expect(summary.find((entry) => entry.area.id === "documents")).toMatchObject({ runs: 1, records: 1, files: 2, populated: true });
    expect(summary.find((entry) => entry.area.id === "tasks")).toMatchObject({ runs: 0, records: 0, files: 0, populated: false });
  });

  it("hält einen abgebrochenen Lauf ohne Datensätze löschbar", () => {
    const summary = summarizeRuns([{ areaId: "contacts", records: [], storageObjects: [] }]);
    expect(summary.find((entry) => entry.area.id === "contacts")).toMatchObject({ runs: 1, records: 0, populated: true });
  });

  it("grenzt die Server-Erkennung auf den reservierten Bereich und die Bereichstabellen ein", () => {
    const demoId = newDemoEntityId();
    expect(demoId >= DEMO_ID_RANGE_START && demoId <= DEMO_ID_RANGE_END).toBe(true);
    expect(DEMO_ID_RANGE_START < DEMO_ID_RANGE_END).toBe(true);
    expect(demoAreaForTable("appointments")).toBe("appointments");
    expect(demoAreaForTable("meeting_agenda_items")).toBe("meetings");
    expect(demoAreaForTable("unbekannt")).toBeUndefined();

    const tables = demoTableNames();
    expect(new Set(tables).size).toBe(tables.length);
    expect(tables).toEqual(expect.arrayContaining(DEMO_AREAS.flatMap((area) => area.tables)));
    for (const table of DEMO_TABLES_WITHOUT_TENANT) expect(tables).toContain(table);
  });

  it("erkennt fehlende Bereiche und weist unbekannte IDs ab", () => {
    const missing = missingAreaIds([{ areaId: "contacts", records: [{}], storageObjects: [] }]);
    expect(missing).not.toContain("contacts");
    expect(missing).toContain("tasks");
    expect(isDemoAreaId("contacts")).toBe(true);
    expect(isDemoAreaId("chat")).toBe(false);
  });
});
