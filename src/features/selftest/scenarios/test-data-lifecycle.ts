import { DEMO_AREAS, DEMO_ENTITY_ID_PREFIX, DEMO_ID_RANGE_END, DEMO_ID_RANGE_START, DEMO_TABLES_WITHOUT_TENANT, cleanupSequence, demoAreaForTable, demoNotificationEntityIds, demoStoragePath, demoTableNames, isDemoAreaId, isDemoEntityId, missingAreaIds, newDemoEntityId, notificationPurgeBatches, summarizeRuns } from "@/features/test-data/catalog";
import type { TestScenario } from "../types";

export const testDataLifecycleScenario: TestScenario = {
  id: "test-data-lifecycle",
  title: "Testdaten: bereichsweise anlegen und vollständig löschen",
  description: "Prüft den Testdaten-Katalog, die Aufräum-Reihenfolge und die Zuordnung aufgezeichneter Datensätze zu genau einem Fachbereich. Es werden keine Daten geschrieben.",
  touches: [],
  features: ["test-data", "administration"],
  checks: [
    "Jeder Fachbereich hat eine eindeutige ID, Route und mindestens eine Tabelle",
    "Elternzeilen werden vor Kindern angelegt und beim Löschen in umgekehrter Reihenfolge entfernt",
    "Aufgezeichnete Datensätze und Dateien werden nur ihrem eigenen Bereich zugeordnet",
    "Dokumentdateien liegen im Storage unter der eigenen Benutzer-ID und der Lauf-ID",
    "Benachrichtigungs-IDs werden je Lauf dedupliziert und beschädigte IDs nicht an die Server-RPC gegeben",
    "Demo-Zeilen tragen IDs aus dem reservierten Demo-Bereich; nur daran unterdrücken die Zustell-Trigger echte Push- und E-Mail-Zustellungen",
    "Die Seite erkennt vorhandene Demo-Zeilen über den reservierten UUID-Bereich in der Datenbank, unabhängig von der lokalen Laufakte",
    "Benachrichtigungen werden je Stapel von höchstens 500 IDs erst gezählt (Trockenlauf), dann büroweit gelöscht und anschließend nachgezählt",
    "Nicht befüllte Bereiche werden für die Sammelaktion korrekt erkannt",
    "Unbekannte Bereichs-IDs werden abgewiesen",
  ],
  limitations: [
    "Der Schritt prüft die Katalog- und Aufräumregeln ohne Datenbankzugriff. Das tatsächliche Anlegen und Löschen benötigt die Admin-Seite und ein berechtigtes Büro.",
  ],
  steps: [
    {
      id: "catalog-shape",
      label: "Bereiche, Routen und Tabellen sind vollständig und eindeutig",
      kind: "logic",
      run: async () => {
        const ids = DEMO_AREAS.map((area) => area.id);
        const unique = new Set(ids).size === ids.length;
        const valid = DEMO_AREAS.every((area) => area.title.trim().length > 0
          && area.route.startsWith("/")
          && area.tables.length > 0
          && area.contents.trim().length > 0);
        return {
          ok: unique && valid,
          message: unique && valid
            ? `${DEMO_AREAS.length} Fachbereiche sind eindeutig beschrieben und verlinkt.`
            : "Mindestens ein Fachbereich ist doppelt oder unvollständig beschrieben.",
          details: unique && valid ? undefined : { ids, unique, valid },
        };
      },
    },
    {
      id: "cleanup-order",
      label: "Kinder werden vor ihren Eltern entfernt",
      kind: "logic",
      run: async () => {
        const records = [
          { table: "contacts", id: "parent" },
          { table: "contact_activities", id: "child" },
          { table: "tasks", id: "grandchild" },
        ];
        const reversed = cleanupSequence(records).map((record) => record.id).join(",");
        return {
          ok: reversed === "grandchild,child,parent",
          message: reversed === "grandchild,child,parent"
            ? "Der Aufräumplan kehrt die Anlage-Reihenfolge um; abhängige Zeilen verschwinden zuerst."
            : `Unerwartete Aufräum-Reihenfolge: ${reversed}`,
        };
      },
    },
    {
      id: "storage-scope",
      label: "Storage-Pfad beginnt mit der Benutzer-ID",
      kind: "logic",
      run: async () => {
        const path = demoStoragePath("user-1", "run-1", "datei.txt");
        const ok = path === "user-1/demo-data/run-1/datei.txt"
          && path.startsWith("user-1/")
          && !path.startsWith("demo-data/");
        return {
          ok,
          message: ok
            ? "Der Storage-Pfad beginnt mit der Benutzer-ID und bleibt je Lauf getrennt."
            : `Der Storage-Pfad verletzt die Bucket-Policy: ${path}`,
        };
      },
    },
    {
      id: "notification-scope",
      label: "Benachrichtigungen werden nur über gültige IDs des eigenen Laufs aufgeräumt",
      kind: "logic",
      run: async () => {
        const first = "11111111-1111-4111-8111-111111111111";
        const second = "22222222-2222-4222-8222-222222222222";
        const ids = demoNotificationEntityIds([
          { id: first },
          { id: second },
          { id: first },
          { id: "keine-uuid" },
        ]);
        const ok = ids.length === 2 && ids[0] === first && ids[1] === second;
        return {
          ok,
          message: ok
            ? "Die Server-RPC erhält jede gültige Datensatz-ID genau einmal; beschädigte IDs werden nicht übergeben."
            : `Die Benachrichtigungs-IDs sind nicht korrekt begrenzt: ${ids.join(", ")}`,
          details: ok ? undefined : { ids },
        };
      },
    },
    {
      id: "delivery-suppression",
      label: "Demo-IDs liegen im reservierten Bereich und lassen echte Meldungen unberührt",
      kind: "logic",
      run: async () => {
        const ids = Array.from({ length: 100 }, () => newDemoEntityId());
        const unique = new Set(ids).size === ids.length;
        const reserved = ids.every((id) => id.startsWith(DEMO_ENTITY_ID_PREFIX) && isDemoEntityId(id));
        // Eine reale Zeile liegt außerhalb des Bereichs und bleibt zustellbar.
        const realUntouched = !isDemoEntityId("2f8c1a4e-6b7d-4f3a-9c2e-1d0b3a5c7e9f");
        const ok = unique && reserved && realUntouched;
        return {
          ok,
          message: ok
            ? "Demo-Zeilen tragen nur reservierte IDs; echte Meldungen bleiben von der Zustellunterdrückung unberührt."
            : "Die Demo-IDs liegen außerhalb des reservierten Bereichs oder sind nicht eindeutig.",
          details: ok ? undefined : { unique, reserved, realUntouched, sample: ids.slice(0, 3) },
        };
      },
    },
    {
      id: "server-discovery",
      label: "Demo-Zeilen werden in der Datenbank über ihren reservierten ID-Bereich erkannt",
      kind: "logic",
      run: async () => {
        const demoId = newDemoEntityId();
        const inRange = demoId >= DEMO_ID_RANGE_START && demoId <= DEMO_ID_RANGE_END;
        const tables = demoTableNames();
        const unique = new Set(tables).size === tables.length;
        const coversAreas = DEMO_AREAS.every((area) => area.tables.every((table) => tables.includes(table)));
        const sharedTableCountsOnce = demoAreaForTable("appointments") === "appointments" && demoAreaForTable("unbekannt") === undefined;
        const childTables = [...DEMO_TABLES_WITHOUT_TENANT].every((table) => tables.includes(table));
        const ok = inRange && unique && coversAreas && sharedTableCountsOnce && childTables;
        return {
          ok,
          message: ok
            ? "Die Erkennung liest je Tabelle den reservierten UUID-Bereich, zählt gemeinsame Tabellen einmal und überspringt den Büro-Filter nur bei Kindtabellen."
            : "Der Erkennungsbereich oder die Tabellenzuordnung weicht ab.",
          details: ok ? undefined : { demoId, inRange, unique, coversAreas, sharedTableCountsOnce, childTables },
        };
      },
    },
    {
      id: "notification-purge-batches",
      label: "Trockenlauf, Löschen und Nachkontrolle laufen in begrenzten Stapeln",
      kind: "logic",
      run: async () => {
        const records = Array.from({ length: 601 }, (_, index) => ({ id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}` }));
        const sizes = notificationPurgeBatches(records).map((batch) => batch.length);
        const ok = sizes.length === 2 && sizes[0] === 500 && sizes[1] === 101;
        return {
          ok,
          message: ok
            ? "Je Stapel von höchstens 500 IDs werden Trockenlauf, Löschen und Nachkontrolle ausgeführt."
            : `Die Stapelung weicht ab: ${sizes.join(", ")}`,
          details: ok ? undefined : { sizes },
        };
      },
    },
    {
      id: "scoped-summary",
      label: "Zusammenfassung trennt Bereiche und zählt nur eigene Datensätze",
      kind: "logic",
      run: async () => {
        const summary = summarizeRuns([
          { areaId: "contacts", records: [{}, {}], storageObjects: [] },
          { areaId: "documents", records: [{}], storageObjects: [{}, {}] },
        ]);
        const contacts = summary.find((entry) => entry.area.id === "contacts");
        const documents = summary.find((entry) => entry.area.id === "documents");
        const empty = summary.find((entry) => entry.area.id === "tasks");
        const ok = contacts?.records === 2 && contacts.files === 0 && contacts.populated
          && documents?.records === 1 && documents.files === 2 && documents.populated
          && empty?.records === 0 && empty.files === 0 && !empty.populated
          && missingAreaIds([{ areaId: "contacts", records: [{}], storageObjects: [] }]).includes("tasks")
          && !missingAreaIds([{ areaId: "contacts", records: [{}], storageObjects: [] }]).includes("contacts")
          && isDemoAreaId("contacts") && !isDemoAreaId("chat");
        return {
          ok,
          message: ok
            ? "Bereichszahlen, Dateien und offene Bereiche werden korrekt getrennt; unbekannte IDs bleiben gesperrt."
            : "Die Bereichszuordnung oder Erkennung offener Bereiche weicht ab.",
          details: ok ? undefined : { contacts, documents, empty },
        };
      },
    },
  ],
};
