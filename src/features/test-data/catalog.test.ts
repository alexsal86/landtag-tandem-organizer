import { describe, expect, it } from "vitest";
import {
  COLLABORATION_REVIEW_BRIEFING,
  DEMO_AREAS,
  DEMO_ENTITY_ID_PREFIX,
  DEMO_ID_RANGE_END,
  DEMO_ID_RANGE_START,
  DEMO_MARKER,
  DEMO_PREFIX,
  DEMO_TABLES_WITHOUT_TENANT,
  cleanupSequence,
  demoAreaForTable,
  demoAreaFromEntityId,
  demoLabel,
  demoStoragePath,
  demoTableNames,
  isDemoAreaId,
  isDemoEntityId,
  missingAreaIds,
  newDemoEntityId,
  notificationPurgeBatches,
  pickCollaborationMembers,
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
    const collaboration = DEMO_AREAS.find((area) => area.id === "collaboration")!;
    expect(collaboration.tables).toContain("appointment_preparations");
    expect(collaboration.contents).toContain("Briefing zur Freigabe");
  });

  it("hält für das Briefing zur Freigabe prüfbaren Inhalt bereit", () => {
    const { title, instructions, preparationData } = COLLABORATION_REVIEW_BRIEFING;
    expect(title.trim().length).toBeGreaterThan(0);
    expect(instructions.trim().length).toBeGreaterThan(0);
    expect(preparationData.conversation_partners.length).toBeGreaterThan(0);
    expect(preparationData.key_topic_items.length + preparationData.talking_point_items.length).toBeGreaterThanOrEqual(3);
    expect(preparationData.qa_pairs.length).toBeGreaterThanOrEqual(2);
    for (const text of [
      preparationData.visit_reason_details,
      preparationData.position_statements,
      preparationData.facts_figures,
      preparationData.materials_needed,
      preparationData.briefing_notes,
    ]) {
      expect(text.trim().length).toBeGreaterThan(0);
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

  it("reicht die Einschränkungen eines Laufs an die Kachel weiter", () => {
    const summary = summarizeRuns([
      { areaId: "collaboration", records: [], storageObjects: [], notes: ["„Beim Abgeordneten“ bleibt leer."] },
      { areaId: "collaboration", records: [], storageObjects: [], notes: ["„Beim Abgeordneten“ bleibt leer.", "Selbstfreigabe"] },
    ]);
    expect(summary.find((entry) => entry.area.id === "collaboration")?.notes)
      .toEqual(["„Beim Abgeordneten“ bleibt leer.", "Selbstfreigabe"]);
    expect(summary.find((entry) => entry.area.id === "contacts")?.notes).toEqual([]);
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

  it("hält Zeilen gemeinsamer Tabellen über die Bereichskennung beim richtigen Bereich", () => {
    for (const area of DEMO_AREAS) {
      const id = newDemoEntityId(area.id);
      expect(isDemoEntityId(id)).toBe(true);
      expect(id >= DEMO_ID_RANGE_START && id <= DEMO_ID_RANGE_END).toBe(true);
      expect(demoAreaFromEntityId(id)).toBe(area.id);
    }
    // Ältere Demo-IDs ohne Kennung und fremde IDs bleiben der Tabellenzuordnung vorbehalten.
    expect(demoAreaFromEntityId(newDemoEntityId())).toBeUndefined();
    expect(demoAreaFromEntityId("4c1f8b2e-9f52-4a1d-8a3b-2f0c5d6e7f80")).toBeUndefined();
  });

  it("wählt für das Zusammenspiel nur zwei verschiedene passende Rollenträger", () => {
    const both = pickCollaborationMembers([
      { user_id: "mitarbeiter-1", role: "mitarbeiter" },
      { user_id: "abgeordneter-1", role: "abgeordneter" },
      { user_id: "praktikant-1", role: "praktikant" },
    ]);
    expect(both).toEqual({ ok: true, mode: "paired", deputyId: "abgeordneter-1", employeeId: "mitarbeiter-1", missing: [], notes: [] });

    const onlyDeputy = pickCollaborationMembers([{ user_id: "abgeordneter-1", role: "abgeordneter" }]);
    expect(onlyDeputy.ok).toBe(false);
    expect(onlyDeputy.employeeId).toBeNull();
    expect(onlyDeputy.missing.join(" ")).toContain("Mitarbeiter");

    const onlyEmployee = pickCollaborationMembers([{ user_id: "mitarbeiter-1", role: "mitarbeiter" }]);
    expect(onlyEmployee.ok).toBe(false);
    expect(onlyEmployee.deputyId).toBeNull();
    expect(onlyEmployee.missing.join(" ")).toContain("Abgeordneter");

    // Eine Person mit beiden Rollen ist kein Zusammenspiel zwischen zwei Konten.
    const onePerson = pickCollaborationMembers([
      { user_id: "doppelrolle", role: "abgeordneter" },
      { user_id: "doppelrolle", role: "mitarbeiter" },
    ]);
    expect(onePerson.ok).toBe(false);
    expect(onePerson.employeeId).toBeNull();

    // Ein anderes Abgeordneten-Konto hat Vorrang vor dem anlegenden Konto.
    const memberships = [
      { user_id: "abgeordneter-1", role: "abgeordneter" },
      { user_id: "abgeordneter-2", role: "abgeordneter" },
      { user_id: "mitarbeiter-1", role: "mitarbeiter" },
    ];
    const paired = pickCollaborationMembers(memberships, "abgeordneter-1");
    expect(paired).toMatchObject({ ok: true, mode: "paired", deputyId: "abgeordneter-2", employeeId: "mitarbeiter-1" });
    expect(paired.notes).toEqual([]);

    // Häufigster Fall im Büro eines Abgeordneten: Das anlegende Konto ist der einzige
    // Abgeordnete. Der Bereich legt im gekennzeichneten Solomodus an und nennt die
    // Kacheln, die dabei leer bleiben.
    const solo = pickCollaborationMembers(
      memberships.filter((membership) => membership.user_id !== "abgeordneter-2"),
      "abgeordneter-1",
    );
    expect(solo).toMatchObject({ ok: true, mode: "solo-deputy", deputyId: "abgeordneter-1", employeeId: "mitarbeiter-1" });
    expect(solo.notes.join(" ")).toContain("Beim Abgeordneten");
    expect(solo.notes.join(" ")).toContain("Selbstfreigabe");
  });

  it("erkennt fehlende Bereiche und weist unbekannte IDs ab", () => {
    const missing = missingAreaIds([{ areaId: "contacts", records: [{}], storageObjects: [] }]);
    expect(missing).not.toContain("contacts");
    expect(missing).toContain("tasks");
    expect(isDemoAreaId("contacts")).toBe(true);
    expect(isDemoAreaId("chat")).toBe(false);
  });
});
