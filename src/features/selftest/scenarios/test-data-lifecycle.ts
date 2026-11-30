import { canAdvanceBriefing, dashboardBriefingState, needsBriefingApproval } from "@/features/appointments/briefing";
import { COLLABORATION_REVIEW_BRIEFING, DEMO_AREAS, DEMO_ENTITY_ID_PREFIX, DEMO_ID_RANGE_END, DEMO_ID_RANGE_START, DEMO_TABLES_WITHOUT_TENANT, cleanupSequence, demoAreaForTable, demoAreaFromEntityId, demoNotificationEntityIds, demoStoragePath, demoTableNames, isDemoAreaId, isDemoEntityId, missingAreaIds, newDemoEntityId, notificationPurgeBatches, pickCollaborationMembers, summarizeRuns } from "@/features/test-data/catalog";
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
    "Das Zusammenspiel-Szenario legt im Normalfall mit zwei Rollenträgern und als einziger Abgeordneter im gekennzeichneten Solomodus an; verweigert wird nur ohne eine der Rollen",
    "Das Zusammenspiel enthält ein inhaltlich gefülltes Briefing zur Freigabe, das nur Entscheidungsberechtigte freigeben oder zurückgeben können",
    "Demo-IDs tragen eine Bereichskennung, damit Zeilen gemeinsamer Tabellen auch ohne lokale Laufakte beim richtigen Bereich bleiben",
  ],
  limitations: [
    "Der Schritt prüft die Katalog- und Aufräumregeln ohne Datenbankzugriff. Das tatsächliche Anlegen und Löschen benötigt die Admin-Seite und ein berechtigtes Büro.",
    "Das Briefing zur Freigabe wird als Zustand samt Inhalt geprüft; die Freigabe selbst läuft über advance_appointment_briefing und wird im Selbsttest nicht ausgeführt.",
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
      id: "collaboration-prerequisites",
      label: "Zusammenspiel kennt Normalfall und gekennzeichneten Solomodus",
      kind: "logic",
      run: async () => {
        const memberships = [
          { user_id: "abgeordneter-1", role: "abgeordneter" },
          { user_id: "abgeordneter-2", role: "abgeordneter" },
          { user_id: "mitarbeiter-1", role: "mitarbeiter" },
        ];
        const paired = pickCollaborationMembers(memberships, "abgeordneter-1");
        // Häufigster Fall im Büro eines Abgeordneten: Das anlegende Konto ist der
        // einzige Abgeordnete. Der Bereich legt dann im Solomodus an.
        const solo = pickCollaborationMembers(memberships.slice(0, 1).concat(memberships[2]), "abgeordneter-1");
        const noEmployee = pickCollaborationMembers([{ user_id: "abgeordneter-1", role: "abgeordneter" }], "abgeordneter-1");
        const doubleRole = pickCollaborationMembers([
          { user_id: "doppelrolle", role: "abgeordneter" },
          { user_id: "doppelrolle", role: "mitarbeiter" },
        ]);
        const notes = solo.notes.join(" ");
        const ok = paired.ok && paired.mode === "paired" && paired.deputyId === "abgeordneter-2"
          && paired.employeeId === "mitarbeiter-1" && paired.notes.length === 0
          && solo.ok && solo.mode === "solo-deputy" && solo.deputyId === "abgeordneter-1"
          && solo.employeeId === "mitarbeiter-1" && solo.notes.length === 2
          && notes.includes("Beim Abgeordneten") && notes.includes("Selbstfreigabe")
          && !noEmployee.ok && noEmployee.employeeId === null
          && !doubleRole.ok && doubleRole.employeeId === null;
        return {
          ok,
          message: ok
            ? "Das Szenario wählt getrennte Rollenträger, weicht einem anderen Abgeordneten den Vortritt, legt als einziger Abgeordneter im gekennzeichneten Solomodus an und verweigert nur, wenn eine Rolle ganz fehlt."
            : "Die Rollenprüfung des Zusammenspiel-Szenarios ist nicht eindeutig.",
          details: ok ? undefined : { paired, solo, noEmployee, doubleRole },
        };
      },
    },
    {
      id: "collaboration-briefing-review",
      label: "Briefing zur Freigabe enthält prüfbaren Inhalt",
      kind: "logic",
      run: async () => {
        const briefing = COLLABORATION_REVIEW_BRIEFING;
        const data = briefing.preparationData;
        const content = {
          partners: data.conversation_partners.length,
          topics: data.key_topic_items.length + data.talking_point_items.length,
          questions: data.qa_pairs.length,
        };
        const complete = briefing.title.trim().length > 0
          && briefing.instructions.trim().length > 0
          && content.partners > 0 && content.topics >= 3 && content.questions >= 2
          && data.visit_reason_details.trim().length > 0
          && data.position_statements.trim().length > 0
          && data.facts_figures.trim().length > 0
          && data.materials_needed.trim().length > 0
          && data.briefing_notes.trim().length > 0;
        const review = {
          briefing_status: "in_review",
          start_time: new Date(Date.now() + 2 * 86400_000).toISOString(),
        };
        const visibleForDecider = needsBriefingApproval(review)
          && dashboardBriefingState("in_review", true)?.label === "Briefing zur Freigabe";
        const deciderCanDecide = canAdvanceBriefing("in_review", "approve", { isDecider: true, isAssignee: false })
          && canAdvanceBriefing("in_review", "return", { isDecider: true, isAssignee: true })
          && !canAdvanceBriefing("in_review", "approve", { isDecider: false, isAssignee: true });
        const ok = complete && visibleForDecider && deciderCanDecide;
        return {
          ok,
          message: ok
            ? "Das zweite Briefing liegt mit Ziel, Partnern, Kernaussagen, Fragen, Fakten und Unterlagen zur Freigabe vor und ist nur für entscheidungsberechtigte Personen freigebbar."
            : "Das Briefing zur Freigabe ist unvollständig oder nicht korrekt zugeordnet.",
          details: ok ? undefined : { complete, visibleForDecider, deciderCanDecide, content },
        };
      },
    },
    {
      id: "area-tagged-demo-ids",
      label: "Demo-IDs bleiben beim richtigen Bereich",
      kind: "logic",
      run: async () => {
        const tagged = DEMO_AREAS.map((area) => ({ area: area.id, id: newDemoEntityId(area.id) }));
        const roundTrip = tagged.every(({ area, id }) => isDemoEntityId(id)
          && id >= DEMO_ID_RANGE_START && id <= DEMO_ID_RANGE_END
          && demoAreaFromEntityId(id) === area);
        const untagged = demoAreaFromEntityId(newDemoEntityId()) === undefined;
        const ok = roundTrip && untagged;
        return {
          ok,
          message: ok
            ? "Jede bereichsbezogene Demo-ID bleibt im reservierten Bereich und wird ihrem Fachbereich zugeordnet; ältere IDs ohne Kennung bleiben der Tabellenzuordnung vorbehalten."
            : "Die Bereichskennung der Demo-IDs weicht ab.",
          details: ok ? undefined : { roundTrip, untagged, sample: tagged.slice(0, 3) },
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
