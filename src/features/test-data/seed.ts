import { supabase } from "@/integrations/supabase/client";
import type { Database, Json } from "@/integrations/supabase/types";
import {
  DEMO_AREA_BY_ID,
  DEMO_ID_RANGE_END,
  DEMO_ID_RANGE_START,
  COLLABORATION_REVIEW_BRIEFING,
  DEMO_MARKER,
  DEMO_TABLES_WITHOUT_TENANT,
  cleanupSequence,
  demoAreaForTable,
  demoAreaFromEntityId,
  demoLabel,
  demoStoragePath,
  demoTableNames,
  newDemoEntityId,
  notificationPurgeBatches,
  pickCollaborationMembers,
  type CollaborationMode,
  type DemoAreaId,
} from "./catalog";
import {
  newDemoRun,
  readDemoRuns,
  removeDemoRun,
  saveDemoRun,
  type DemoRecord,
  type DemoRun,
  type DemoStorageObject,
} from "./runStore";

type Row = Record<string, unknown>;
type DbError = { message: string; code?: string } | null;
// Notizen entstehen seit QN-14 ausschließlich über die Speicher-RPCs; die
// generierten Typen halten die Argumentnamen exakt fest.
type SaveQuickNoteArgs = Database["public"]["Functions"]["save_quick_note"]["Args"];
type UpdateQuickNoteArgs = Database["public"]["Functions"]["update_quick_note"]["Args"];
type DbResult<T> = PromiseLike<{ data: T; error: DbError }>;

interface DemoFilter<T> extends DbResult<T> {
  eq(column: string, value: unknown): DemoFilter<T>;
  gte(column: string, value: unknown): DemoFilter<T>;
  lte(column: string, value: unknown): DemoFilter<T>;
  maybeSingle(): DbResult<Row | null>;
  single(): DbResult<Row | null>;
}

interface DemoInsert extends DbResult<Row | Row[] | null> {
  select(columns: string): DemoFilter<Row | Row[] | null>;
}

interface DemoTable {
  insert(values: Row | Row[]): DemoInsert;
  select(columns: string): DemoFilter<Row[] | null>;
  update(values: Row): DemoFilter<null>;
  delete(): DemoFilter<null>;
}

interface DemoDatabase {
  from(table: string): DemoTable;
  rpc(name: string, args: Row): PromiseLike<{ data: unknown; error: DbError }>;
}

interface DemoStorageBucket {
  upload(path: string, blob: Blob): PromiseLike<{ error: DbError }>;
  remove(paths: string[]): PromiseLike<{ error: DbError }>;
}

interface DemoStorage {
  from(bucket: string): DemoStorageBucket;
}

const db = supabase as unknown as DemoDatabase;
const storage = supabase.storage as unknown as DemoStorage;

interface SeedContext {
  run: DemoRun;
  userId: string;
  tenantId: string;
  runId: string;
  /** Ergebnis der Vorprüfung des Bereichs, z. B. die gewählten Rollenträger. */
  prepared?: unknown;
}

function errorMessage(error: DbError): string {
  return error?.message || "Unbekannter Datenbankfehler";
}

/** Einschränkungen aus der Vorprüfung, die am Lauf gespeichert und angezeigt werden. */
function preparationNotes(prepared: unknown): string[] {
  if (!prepared || typeof prepared !== "object" || !("notes" in prepared)) return [];
  const notes = (prepared as { notes?: unknown }).notes;
  return Array.isArray(notes) ? notes.filter((note): note is string => typeof note === "string" && note.length > 0) : [];
}

function problemText(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === "object" && "message" in error && typeof error.message === "string") return error.message;
  return String(error);
}

/**
 * Hält eine erzeugte Zeile in der Laufakte fest. Die Laufakte ist nur eine
 * Zugabe: Ist der Browser-Speicher gesperrt oder voll, laufen die Seeds weiter,
 * denn die Seite findet die Zeilen über ihre reservierte Demo-ID in der
 * Datenbank wieder (`discoverDemoRuns`) und kann sie dort auch löschen.
 */
function track(ctx: SeedContext, table: string, id: string): void {
  ctx.run.records.push({ table, id });
  ctx.run.persisted = saveDemoRun(ctx.run);
}

async function insertOne(ctx: SeedContext, table: string, values: Row): Promise<string> {
  // Demo-Zeilen bekommen ihre ID aus dem reservierten Demo-Bereich, damit die
  // Zustell-Trigger daran erkennen, dass keine echte Push-/E-Mail-Zustellung
  // eingereiht werden darf (siehe 20261130140000_demo_notification_delivery_suppression.sql).
  const { data, error } = await db.from(table).insert({ id: newDemoEntityId(ctx.run.areaId), ...values }).select("id").single();
  if (error || !data || typeof data.id !== "string") {
    throw new Error(`${table}: ${errorMessage(error)}`);
  }
  track(ctx, table, data.id);
  return data.id;
}

async function insertMany(ctx: SeedContext, table: string, rows: Row[]): Promise<string[]> {
  const ids: string[] = [];
  for (const row of rows) ids.push(await insertOne(ctx, table, row));
  return ids;
}

function trackStorage(ctx: SeedContext, bucket: string, path: string): void {
  ctx.run.storageObjects.push({ bucket, path });
  ctx.run.persisted = saveDemoRun(ctx.run);
}

function dayOffset(offset: number): Date {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  return date;
}

function dateOnly(offset: number): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(dayOffset(offset));
}

function at(offset: number, hour: number, minute = 0): string {
  const date = dayOffset(offset);
  date.setHours(hour, minute, 0, 0);
  return date.toISOString();
}

function futureIso(offset: number): string {
  const date = dayOffset(offset);
  date.setHours(12, 0, 0, 0);
  return date.toISOString();
}

const decisionOptions = [
  { key: "yes", label: "Ja", color: "green", icon: "check" },
  { key: "no", label: "Nein", color: "red", icon: "x" },
  { key: "question", label: "Rückfrage", color: "orange", icon: "message-circle", requires_comment: true },
];

async function seedContacts(ctx: SeedContext): Promise<void> {
  const contacts = [
    {
      name: demoLabel("Dr. Marlene Weber"),
      contact_type: "person",
      category: "citizen",
      organization: "Bürgerinitiative Lärmschutz Südstadt",
      position: "Vorsitzende",
      email: "marlene.weber@example.org",
      phone: "+49 721 120 340",
      address: "Südendstraße 18\n76135 Karlsruhe",
      priority: "high",
      tags: ["demo", "lärmschutz", "südstadt"],
      notes: `${DEMO_MARKER} Ansprechpartnerin für den Antrag zur Nachtruhe.`,
    },
    {
      name: demoLabel("Thomas Kern"),
      contact_type: "person",
      category: "business",
      organization: "Handwerkskammer Karlsruhe",
      position: "Referent für Betriebsförderung",
      email: "thomas.kern@example.org",
      phone: "+49 721 540 220",
      tags: ["demo", "wirtschaft"],
      notes: `${DEMO_MARKER} Zuständig für den Austausch zu Förderprogrammen.`,
    },
    {
      name: demoLabel("Aylin Demir"),
      contact_type: "person",
      category: "organization",
      organization: "Kulturnetz Südstadt",
      position: "Geschäftsführung",
      email: "aylin.demir@example.org",
      phone: "+49 721 880 412",
      tags: ["demo", "kultur"],
      notes: `${DEMO_MARKER} Kooperation für das Stadtteilfest.`,
    },
    {
      name: demoLabel("Bürgerbüro Oststadt"),
      contact_type: "organization",
      category: "citizen",
      organization: "Bürgerbüro Oststadt",
      email: "kontakt@buergerbuero-oststadt.example.org",
      phone: "+49 721 330 910",
      tags: ["demo", "büro"],
      notes: `${DEMO_MARKER} Sammelansprechpartner für Anliegen aus der Oststadt.`,
    },
    {
      name: demoLabel("Jonas Ritter"),
      contact_type: "person",
      category: "media",
      organization: "Badische Morgenpost",
      position: "Landespolitik",
      email: "jonas.ritter@example.org",
      phone: "+49 721 770 125",
      tags: ["demo", "presse"],
      notes: `${DEMO_MARKER} Redaktionskontakt für lokale Themen.`,
    },
    {
      name: demoLabel("Petra Lang"),
      contact_type: "person",
      category: "government",
      organization: "Kreisverband",
      position: "Geschäftsstelle",
      email: "petra.lang@example.org",
      phone: "+49 721 990 310",
      tags: ["demo", "kreisverband"],
      notes: `${DEMO_MARKER} Abstimmung zu gemeinsamen Terminen.`,
    },
  ];
  const ids = await insertMany(ctx, "contacts", contacts.map((contact) => ({
    ...contact,
    user_id: ctx.userId,
    tenant_id: ctx.tenantId,
    last_contact: dateOnly(-2),
    retention_status: "active",
  })));

  const activities = [
    { contact_id: ids[0], activity_type: "call", title: demoLabel("Telefonat Nachtruhe"), description: `${DEMO_MARKER} Rückruf zugesagt.` },
    { contact_id: ids[1], activity_type: "meeting", title: demoLabel("Gespräch Förderprogramm"), description: `${DEMO_MARKER} Unterlagen per Mail erhalten.` },
    { contact_id: ids[2], activity_type: "email", title: demoLabel("Absprache Stadtteilfest"), description: `${DEMO_MARKER} Termin für Ortsbegehung vorgeschlagen.` },
    { contact_id: ids[4], activity_type: "note", title: demoLabel("Presseanfrage"), description: `${DEMO_MARKER} Statement bis Freitag.` },
  ];
  await insertMany(ctx, "contact_activities", activities.map((activity) => ({
    ...activity,
    tenant_id: ctx.tenantId,
    created_by: ctx.userId,
  })));
}

async function seedTasks(ctx: SeedContext): Promise<void> {
  const base = {
    user_id: ctx.userId,
    tenant_id: ctx.tenantId,
    description: `${DEMO_MARKER} Beispielaufgabe für die Testdaten-Ansicht.`,
    category: "personal",
    ball_owner: "office",
  };
  const tasks: Row[] = [
    { ...base, title: demoLabel("Stellungnahme zum Lärmschutz vorbereiten"), status: "todo", priority: "high", due_date: at(2, 12), assigned_to: ctx.userId, next_action: "Entwurf an die Büroleitung", next_action_due: at(1, 12), timeline: [{ text: "Von Bürgerinitiative eingegangen", at: at(-2, 9) }] },
    { ...base, title: demoLabel("Rückruf Handwerkskammer"), status: "in_progress", priority: "high", due_date: at(-1, 15), assigned_to: ctx.userId, next_action: "Telefonischen Rückruf erledigen", next_action_due: at(0, 15), progress: 40 },
    { ...base, title: demoLabel("Sprechstunde auswerten"), status: "todo", priority: "medium", due_date: at(5, 17), assigned_to: ctx.userId, progress: 10 },
    { ...base, title: demoLabel("Presseanfrage beantworten"), status: "todo", priority: "high", due_date: at(0, 16), assigned_to: ctx.userId, next_action: "Zitat freigeben", next_action_due: at(0, 14) },
    { ...base, title: demoLabel("Förderbescheid prüfen"), status: "completed", priority: "medium", due_date: at(-4, 12), completed_at: at(-3, 10), progress: 100 },
    { ...base, title: demoLabel("Ortstermin nachbereiten"), status: "in_progress", priority: "medium", due_date: at(4, 12), assigned_to: ctx.userId, progress: 60 },
    { ...base, title: demoLabel("Ausschuss vorbereiten"), status: "in_progress", priority: "high", due_date: at(6, 9), assigned_to: ctx.userId, progress: 25 },
  ];
  const ids = await insertMany(ctx, "tasks", tasks);
  await insertMany(ctx, "tasks", [
    { ...base, title: demoLabel("Unterlage Verkehr prüfen"), status: "completed", priority: "medium", due_date: at(2, 12), completed_at: at(-1, 9), parent_task_id: ids[6], progress: 100 },
    { ...base, title: demoLabel("Fragen an die Verwaltung senden"), status: "todo", priority: "medium", due_date: at(3, 12), parent_task_id: ids[6], progress: 0 },
  ]);
}

async function seedAppointments(ctx: SeedContext): Promise<void> {
  const appointments: Row[] = [
    { title: demoLabel("Bürgersprechstunde Südstadt"), description: `${DEMO_MARKER} Anliegen zu Lärm, Verkehr und Stadtteilfest.`, start_time: at(0, 14), end_time: at(0, 16), location: "Bürgerhaus Südstadt", category: "buergersprechstunde", priority: "high", status: "planned" },
    { title: demoLabel("Ortstermin Lärmschutz"), description: `${DEMO_MARKER} Begehung mit der Bürgerinitiative.`, start_time: at(3, 10), end_time: at(3, 11, 30), location: "Südendstraße 18", category: "ortstermin", priority: "medium", status: "planned" },
    { title: demoLabel("Redaktionsgespräch Morgenpost"), description: `${DEMO_MARKER} Hintergrundgespräch zur Verkehrspolitik.`, start_time: at(1, 9, 30), end_time: at(1, 10, 30), location: "Telefon", category: "presse", priority: "high", status: "planned" },
    { title: demoLabel("Podiumsdiskussion Mobilität"), description: `${DEMO_MARKER} Vorbereitung und Teilnahme.`, start_time: at(7, 18), end_time: at(7, 20), location: "Stadthalle Karlsruhe", category: "veranstaltung", priority: "medium", status: "planned" },
    { title: demoLabel("Teambesprechung Wochenplan"), description: `${DEMO_MARKER} Kurze Abstimmung im Büro.`, start_time: at(-2, 9), end_time: at(-2, 9, 45), location: "Büro", category: "meeting", priority: "low", status: "completed" },
    { title: demoLabel("Studienfahrt Landtag"), description: `${DEMO_MARKER} Ganztägige Veranstaltung mit Besuchergruppe.`, start_time: at(10, 8), end_time: at(10, 18), location: "Landtag Stuttgart", category: "veranstaltung", priority: "medium", status: "planned", is_all_day: true },
  ];
  await insertMany(ctx, "appointments", appointments.map((appointment) => ({
    ...appointment,
    user_id: ctx.userId,
    tenant_id: ctx.tenantId,
    reminder_minutes: 30,
  })));
}

async function seedDecisions(ctx: SeedContext): Promise<void> {
  const decisions = [
    { title: demoLabel("Förderung des Kulturvereins unterstützen"), description: `${DEMO_MARKER} Position für die nächste Sitzung.`, status: "open", priority: 1, response_deadline: futureIso(4) },
    { title: demoLabel("Verkehrsberuhigung in der Oststadt"), description: `${DEMO_MARKER} Stellungnahme gegenüber der Verwaltung.`, status: "open", priority: 1, response_deadline: futureIso(7) },
    { title: demoLabel("Haushaltsumschichtung prüfen"), description: `${DEMO_MARKER} Interne Vorabstimmung mit der Büroleitung.`, status: "open", priority: 0, response_deadline: futureIso(2) },
    { title: demoLabel("Unterstützung der Bürgerinitiative"), description: `${DEMO_MARKER} Rückmeldung an die Initiative.`, status: "archived", priority: 0, response_deadline: futureIso(-3) },
  ];
  for (const decision of decisions) {
    const decisionId = await insertOne(ctx, "task_decisions", {
      ...decision,
      created_by: ctx.userId,
      tenant_id: ctx.tenantId,
      response_options: decisionOptions,
      visible_to_all: true,
    });
    const participantId = await insertOne(ctx, "task_decision_participants", {
      decision_id: decisionId,
      user_id: ctx.userId,
    });
    if (decision.title === demoLabel("Förderung des Kulturvereins unterstützen")) {
      await insertOne(ctx, "task_decision_responses", {
        decision_id: decisionId,
        participant_id: participantId,
        response_type: "yes",
        creator_response: null,
        comment: `${DEMO_MARKER} Zustimmung für den Beschluss.`,
      });
    }
  }
}

async function seedMeetings(ctx: SeedContext): Promise<void> {
  const meetingId = await insertOne(ctx, "meetings", {
    title: demoLabel("Jour fixe Büroteam"),
    description: `${DEMO_MARKER} Wochenabstimmung mit offenen Themen.`,
    meeting_date: dateOnly(1),
    meeting_time: "10:00",
    location: "Besprechungsraum 1",
    status: "planned",
    user_id: ctx.userId,
    tenant_id: ctx.tenantId,
    is_public: false,
  });
  await insertOne(ctx, "meeting_participants", {
    meeting_id: meetingId,
    user_id: ctx.userId,
    role: "organizer",
    status: "confirmed",
  });
  await insertOne(ctx, "appointments", {
    title: demoLabel("Jour fixe Büroteam"),
    description: `${DEMO_MARKER} Kalendertermin zur Sitzung.`,
    start_time: at(1, 10),
    end_time: at(1, 11),
    category: "meeting",
    status: "planned",
    user_id: ctx.userId,
    tenant_id: ctx.tenantId,
    meeting_id: meetingId,
  });
  await insertMany(ctx, "meeting_agenda_items", [
    { meeting_id: meetingId, title: demoLabel("Rückblick auf die Woche"), description: DEMO_MARKER, order_index: 0, is_completed: true, is_recurring: false },
    { meeting_id: meetingId, title: demoLabel("Anliegen aus der Sprechstunde"), description: DEMO_MARKER, order_index: 1, is_completed: false, is_recurring: false },
    { meeting_id: meetingId, title: demoLabel("Presse und Kommunikation"), description: DEMO_MARKER, order_index: 2, is_completed: false, is_recurring: false },
    { meeting_id: meetingId, title: demoLabel("Nächste Schritte"), description: DEMO_MARKER, order_index: 3, is_completed: false, is_recurring: false },
  ]);

  const secondMeetingId = await insertOne(ctx, "meetings", {
    title: demoLabel("Arbeitskreis Mobilität"),
    description: `${DEMO_MARKER} Abstimmung mit externen Teilnehmenden.`,
    meeting_date: dateOnly(8),
    meeting_time: "17:30",
    location: "Stadthalle, Raum 3",
    status: "planned",
    user_id: ctx.userId,
    tenant_id: ctx.tenantId,
    is_public: true,
  });
  await insertOne(ctx, "meeting_participants", {
    meeting_id: secondMeetingId,
    user_id: ctx.userId,
    role: "organizer",
    status: "confirmed",
  });
  await insertMany(ctx, "meeting_agenda_items", [
    { meeting_id: secondMeetingId, title: demoLabel("Begrüßung"), description: DEMO_MARKER, order_index: 0, is_completed: false, is_recurring: false },
    { meeting_id: secondMeetingId, title: demoLabel("Sachstand Verkehrsversuch"), description: DEMO_MARKER, order_index: 1, is_completed: false, is_recurring: false },
    { meeting_id: secondMeetingId, title: demoLabel("Bürgerbeteiligung"), description: DEMO_MARKER, order_index: 2, is_completed: false, is_recurring: false },
    { meeting_id: secondMeetingId, title: demoLabel("Verabredungen"), description: DEMO_MARKER, order_index: 3, is_completed: false, is_recurring: false },
  ]);
}

async function seedCases(ctx: SeedContext): Promise<void> {
  const fileId = await insertOne(ctx, "case_files", {
    title: demoLabel("Lärmschutz Südstadt"),
    description: `${DEMO_MARKER} Fallakte zum Anliegen der Bürgerinitiative.`,
    case_type: "buergeranliegen",
    status: "active",
    priority: "high",
    reference_number: "DEMO-2026-014",
    start_date: dateOnly(-14),
    target_date: dateOnly(21),
    tags: ["demo", "lärmschutz"],
    visibility: "team",
    user_id: ctx.userId,
    tenant_id: ctx.tenantId,
  });
  const secondFileId = await insertOne(ctx, "case_files", {
    title: demoLabel("Förderung Kulturnetz"),
    description: `${DEMO_MARKER} Fallakte zur Kooperation beim Stadtteilfest.`,
    case_type: "foerderung",
    status: "active",
    priority: "medium",
    reference_number: "DEMO-2026-015",
    start_date: dateOnly(-6),
    target_date: dateOnly(30),
    tags: ["demo", "kultur"],
    visibility: "team",
    user_id: ctx.userId,
    tenant_id: ctx.tenantId,
  });

  const items: Row[] = [
    { case_file_id: fileId, subject: demoLabel("Antrag auf Nachtruhe prüfen"), summary: `${DEMO_MARKER} Schreiben der Initiative mit Unterschriftenliste.`, priority: "high", ball_owner: "office", next_action_label: "Stellungnahme entwerfen", next_action_due_at: at(2, 12), due_at: at(3, 12), status: "neu" },
    { case_file_id: fileId, subject: demoLabel("Ortstermin vorbereiten"), summary: `${DEMO_MARKER} Begehung mit Anwohnenden und Verwaltung.`, priority: "medium", ball_owner: "office", next_action_label: "Teilnehmende einladen", next_action_due_at: at(1, 12), status: "in_klaerung" },
    { case_file_id: secondFileId, subject: demoLabel("Kooperationsvereinbarung"), summary: `${DEMO_MARKER} Entwurf mit dem Kulturnetz abstimmen.`, priority: "medium", ball_owner: "office", next_action_label: "Rückmeldung einholen", next_action_due_at: at(5, 12), due_at: at(9, 12), status: "neu" },
    { case_file_id: secondFileId, subject: demoLabel("Kostenrahmen Stadtteilfest"), summary: `${DEMO_MARKER} Budget und Sachkosten zusammenstellen.`, priority: "low", ball_owner: "office", status: "neu" },
    { subject: demoLabel("Anfrage zur Barrierefreiheit"), summary: `${DEMO_MARKER} Einzelanliegen ohne Fallakte.`, priority: "medium", ball_owner: "office", next_action_label: "Zuständige Stelle klären", next_action_due_at: at(4, 12), status: "neu" },
  ];
  await insertMany(ctx, "case_items", items.map((item) => ({
    ...item,
    user_id: ctx.userId,
    tenant_id: ctx.tenantId,
  })));
}

async function seedLetters(ctx: SeedContext): Promise<void> {
  const letters: Row[] = [
    {
      title: demoLabel("Antwort an die Bürgerinitiative"),
      subject: "Ihr Antrag zur Nachtruhe in der Südstadt",
      content: "Sehr geehrte Frau Dr. Weber,\n\nvielen Dank für Ihren Antrag und die Unterschriften. Ich prüfe derzeit die Zuständigkeit und melde mich bis Ende der Woche mit einem Gesprächsangebot.\n\nMit freundlichen Grüßen",
      content_html: "<p>Sehr geehrte Frau Dr. Weber,</p><p>vielen Dank für Ihren Antrag und die Unterschriften. Ich prüfe derzeit die Zuständigkeit und melde mich bis Ende der Woche mit einem Gesprächsangebot.</p><p>Mit freundlichen Grüßen</p>",
      status: "draft",
      recipient_name: "Dr. Marlene Weber",
      recipient_address: "Bürgerinitiative Lärmschutz Südstadt\nSüdendstraße 18\n76135 Karlsruhe",
      letter_date: dateOnly(0),
    },
    {
      title: demoLabel("Einladung zum Ortstermin"),
      subject: "Einladung zur Begehung Südendstraße",
      content: "Sehr geehrte Damen und Herren,\n\nhiermit lade ich Sie zum Ortstermin am kommenden Donnerstag ein. Treffpunkt ist um 10 Uhr vor dem Bürgerhaus.\n\nMit freundlichen Grüßen",
      content_html: "<p>Sehr geehrte Damen und Herren,</p><p>hiermit lade ich Sie zum Ortstermin am kommenden Donnerstag ein. Treffpunkt ist um 10 Uhr vor dem Bürgerhaus.</p><p>Mit freundlichen Grüßen</p>",
      status: "review",
      recipient_name: "Anwohnerinitiative Südstadt",
      recipient_address: "c/o Bürgerhaus Südstadt\n76135 Karlsruhe",
      letter_date: dateOnly(-2),
    },
    {
      title: demoLabel("Dank an das Kulturnetz"),
      subject: "Dank für die Kooperation beim Stadtteilfest",
      content: "Sehr geehrte Frau Demir,\n\nvielen Dank für die gute Zusammenarbeit. Ich freue mich auf die gemeinsame Veranstaltung.\n\nMit freundlichen Grüßen",
      content_html: "<p>Sehr geehrte Frau Demir,</p><p>vielen Dank für die gute Zusammenarbeit. Ich freue mich auf die gemeinsame Veranstaltung.</p><p>Mit freundlichen Grüßen</p>",
      status: "approved",
      recipient_name: "Aylin Demir",
      recipient_address: "Kulturnetz Südstadt\n76135 Karlsruhe",
      letter_date: dateOnly(-5),
      approved_at: futureIso(-4),
      approved_by: ctx.userId,
    },
  ];
  await insertMany(ctx, "letters", letters.map((letter) => ({
    ...letter,
    created_by: ctx.userId,
    tenant_id: ctx.tenantId,
  })));
}

async function seedDocuments(ctx: SeedContext): Promise<void> {
  const documents = [
    { title: demoLabel("Sprechzettel Lärmschutz"), file: "sprechzettel-laermschutz.txt", description: `${DEMO_MARKER} Gesprächsleitfaden für den Ortstermin.`, category: "notizen", tags: ["demo", "lärmschutz"] },
    { title: demoLabel("Auswertung Sprechstunde"), file: "auswertung-sprechstunde.txt", description: `${DEMO_MARKER} Zusammenfassung der Anliegen aus der Sprechstunde.`, category: "berichte", tags: ["demo", "sprechstunde"] },
    { title: demoLabel("Entwurf Pressemitteilung"), file: "presse-mobilitaet.txt", description: `${DEMO_MARKER} Textentwurf für die lokale Presse.`, category: "presse", tags: ["demo", "presse"] },
  ];
  for (const document of documents) {
    const path = demoStoragePath(ctx.userId, ctx.runId, document.file);
    trackStorage(ctx, "documents", path);
    const upload = await storage.from("documents").upload(path, new Blob([document.description], { type: "text/plain;charset=utf-8" }));
    if (upload.error) throw new Error(`Dokumentdatei ${document.file}: ${upload.error.message}`);
    await insertOne(ctx, "documents", {
      title: document.title,
      description: document.description,
      file_name: document.file,
      file_path: path,
      file_type: "text/plain",
      file_size: document.description.length,
      category: document.category,
      tags: document.tags,
      status: "active",
      user_id: ctx.userId,
      tenant_id: ctx.tenantId,
    });
  }
}

async function seedNotes(ctx: SeedContext): Promise<void> {
  const notes: Row[] = [
    { title: demoLabel("Rückruf Frau Weber"), content: `<p>${DEMO_MARKER} Bitte bis Donnerstag zurückrufen und Termin für Ortstermin abstimmen.</p>`, category: "general", color: "#f59e0b", priority_level: 2, is_pinned: true, tags: ["demo", "lärmschutz"] },
    { title: demoLabel("Statement Presse"), content: `<p>${DEMO_MARKER} Zwei Sätze zur Verkehrsberuhigung vorbereiten.</p>`, category: "issue", color: "#3b82f6", priority_level: 3, follow_up_date: dateOnly(1), tags: ["demo", "presse"] },
    { title: demoLabel("Ideen Stadtteilfest"), content: `<p>${DEMO_MARKER} Stand, Bühne und Kinderprogramm besprechen.</p>`, category: "general", color: "#10b981", priority_level: 1, tags: ["demo", "kultur"] },
    { title: demoLabel("Unterlagen Ausschuss"), content: `<p>${DEMO_MARKER} Verkehrsgutachten und Stellungnahme der Verwaltung zusammenstellen.</p>`, category: "general", color: "#8b5cf6", priority_level: 2, follow_up_date: dateOnly(4), tags: ["demo", "ausschuss"] },
    { title: demoLabel("Dank an das Team"), content: `<p>${DEMO_MARKER} Kurze Anerkennung für die Unterstützung in der Sprechstunde.</p>`, category: "general", color: "#ec4899", priority_level: 1, tags: ["demo", "team"] },
    { title: demoLabel("Frage an die Verwaltung"), content: `<p>${DEMO_MARKER} Sachstand zur Beleuchtung in der Oststadt erfragen.</p>`, category: "general", color: "#64748b", priority_level: 2, tags: ["demo", "oststadt"] },
  ];
  // Clients haben seit dem Entzug des direkten INSERT-Rechts (Audit QN-14) nur
  // noch save_quick_note; Kategorie, Priorität, Tags und Wiedervorlage setzt
  // update_quick_note als Metadaten-Patch auf denselben Datensatz.
  for (const note of notes) {
    const noteId = newDemoEntityId(ctx.run.areaId);
    const created = await db.rpc("save_quick_note", {
      p_tenant_id: ctx.tenantId,
      p_note_id: noteId,
      p_operation_id: crypto.randomUUID(),
      p_actor_id: ctx.userId,
      // @ts-expect-error Generated RPC types omit SQL nullability; NULL titles are supported.
      p_title: (note.title as string | null) ?? null,
      p_content: String(note.content ?? ""),
      // @ts-expect-error Generated RPC types omit SQL nullability; creates have no base revision.
      p_base_revision: null,
      p_create: true,
      // @ts-expect-error Generated RPC types omit SQL nullability; NULL means default color.
      p_color: (note.color as string | null) ?? null,
      p_is_pinned: Boolean(note.is_pinned),
    } satisfies SaveQuickNoteArgs);
    if (created.error) throw new Error(`quick_notes: ${errorMessage(created.error)}`);
    track(ctx, "quick_notes", noteId);

    const metadata: Row = {};
    for (const field of ["category", "priority_level", "tags", "follow_up_date"] as const) {
      if (note[field] !== undefined) metadata[field] = note[field];
    }
    const revision = (created.data as { revision?: number } | null)?.revision ?? 1;
    const patched = await db.rpc("update_quick_note", {
      p_tenant_id: ctx.tenantId,
      p_note_id: noteId,
      p_operation_id: crypto.randomUUID(),
      p_actor_id: ctx.userId,
      p_base_revision: revision,
      p_patch: metadata as Json,
    } satisfies UpdateQuickNoteArgs);
    if (patched.error) throw new Error(`quick_notes: ${errorMessage(patched.error)}`);
  }
}

async function seedEventPlanning(ctx: SeedContext): Promise<void> {
  const planningId = await insertOne(ctx, "event_plannings", {
    title: demoLabel("Bürgerforum Mobilität"),
    description: `${DEMO_MARKER} Offene Veranstaltung mit Podium und Publikumsfragen.`,
    location: "Stadthalle Karlsruhe, Großer Saal",
    background_info: `${DEMO_MARKER} Anlass ist der Verkehrsversuch in der Oststadt.`,
    is_private: false,
    is_digital: false,
    user_id: ctx.userId,
    tenant_id: ctx.tenantId,
  });
  await insertMany(ctx, "event_planning_dates", [
    { event_planning_id: planningId, date_time: at(14, 18), is_confirmed: false },
    { event_planning_id: planningId, date_time: at(21, 18), is_confirmed: true },
  ]);
  await insertMany(ctx, "event_planning_speakers", [
    { event_planning_id: planningId, name: "Prof. Dr. Lena Hartmann", bio: "Verkehrsplanerin", topic: "Mobilität der Zukunft", order_index: 0 },
    { event_planning_id: planningId, name: "Murat Yilmaz", bio: "Einzelhandelsverband", topic: "Erreichbarkeit der Innenstadt", order_index: 1 },
  ]);
  await insertOne(ctx, "event_planning_contacts", {
    event_planning_id: planningId,
    name: "Aylin Demir",
    email: "aylin.demir@example.org",
    phone: "+49 721 880 412",
    role: "Hauptansprechpartnerin",
  });
  await insertMany(ctx, "event_planning_checklist_items", [
    { event_planning_id: planningId, title: demoLabel("Saal reservieren"), is_completed: true, order_index: 0, type: "default" },
    { event_planning_id: planningId, title: demoLabel("Moderation anfragen"), is_completed: true, order_index: 1, type: "default" },
    { event_planning_id: planningId, title: demoLabel("Social-Media-Ankündigung"), is_completed: false, order_index: 2, type: "social_media" },
    { event_planning_id: planningId, title: demoLabel("Anmeldung veröffentlichen"), is_completed: false, order_index: 3, type: "rsvp" },
  ]);

  const secondId = await insertOne(ctx, "event_plannings", {
    title: demoLabel("Sommerempfang des Büros"),
    description: `${DEMO_MARKER} Interner Empfang für Team, Weggefährten und Presse.`,
    location: "Innenhof des Büros",
    background_info: `${DEMO_MARKER} Dank an Unterstützerinnen und Unterstützer.`,
    is_private: true,
    is_digital: false,
    user_id: ctx.userId,
    tenant_id: ctx.tenantId,
  });
  await insertOne(ctx, "event_planning_dates", {
    event_planning_id: secondId,
    date_time: at(35, 17),
    is_confirmed: true,
  });
  await insertOne(ctx, "event_planning_speakers", {
    event_planning_id: secondId,
    name: "Team des Büros",
    bio: "Gastgeber",
    topic: "Dank und Ausblick",
    order_index: 0,
  });
  await insertMany(ctx, "event_planning_checklist_items", [
    { event_planning_id: secondId, title: demoLabel("Catering abstimmen"), is_completed: false, order_index: 0, type: "default" },
    { event_planning_id: secondId, title: demoLabel("Einladungen versenden"), is_completed: false, order_index: 1, type: "default" },
    { event_planning_id: secondId, title: demoLabel("Fotos freigeben"), is_completed: false, order_index: 2, type: "social_media" },
  ]);
}

async function seedTeam(ctx: SeedContext): Promise<void> {
  await insertMany(ctx, "team_announcements", [
    {
      tenant_id: ctx.tenantId,
      author_id: ctx.userId,
      title: demoLabel("Wochenstart im Büro"),
      message: `${DEMO_MARKER} Bitte die offenen Presseanfragen bis Mittwoch abstimmen.`,
      priority: "info",
      starts_at: futureIso(-1),
      expires_at: futureIso(14),
      is_active: true,
    },
    {
      tenant_id: ctx.tenantId,
      author_id: ctx.userId,
      title: demoLabel("Ortstermin am Donnerstag"),
      message: `${DEMO_MARKER} Treffpunkt 9:45 Uhr vor dem Bürgerhaus. Festes Schuhwerk.`,
      priority: "warning",
      starts_at: futureIso(0),
      expires_at: futureIso(7),
      is_active: true,
    },
  ]);
}

async function seedExpenses(ctx: SeedContext): Promise<void> {
  const categoryId = await insertOne(ctx, "expense_categories", {
    name: demoLabel("Büro und Veranstaltungen"),
    description: `${DEMO_MARKER} Sammelkategorie für die Demo-Ausgaben.`,
    color: "#3b82f6",
    order_index: 99,
    tenant_id: ctx.tenantId,
  });
  await insertMany(ctx, "expenses", [
    { amount: 42.9, expense_date: dateOnly(-12), description: demoLabel("Catering Ortstermin"), notes: `${DEMO_MARKER} Beleg liegt im Büro.`, category_id: categoryId },
    { amount: 18.5, expense_date: dateOnly(-8), description: demoLabel("Parkgebühr Stadthalle"), notes: `${DEMO_MARKER} Dienstreise.`, category_id: categoryId },
    { amount: 129.0, expense_date: dateOnly(-4), description: demoLabel("Druck von Einladungen"), notes: `${DEMO_MARKER} 250 Exemplare.`, category_id: categoryId },
    { amount: 76.4, expense_date: dateOnly(-1), description: demoLabel("Fahrtkosten Landtag"), notes: `${DEMO_MARKER} Bahn, 2. Klasse.`, category_id: categoryId },
  ].map((expense) => ({
    ...expense,
    user_id: ctx.userId,
    tenant_id: ctx.tenantId,
    recurring_type: "none",
  })));
}

async function seedTime(ctx: SeedContext): Promise<void> {
  const entries = [
    { work_date: dateOnly(-7), start: at(-7, 8, 30), end: at(-7, 16, 30), pause: 30, minutes: 450, notes: "Sprechstunde und Rückrufe" },
    { work_date: dateOnly(-6), start: at(-6, 9), end: at(-6, 17), pause: 45, minutes: 435, notes: "Ausschussvorbereitung" },
    { work_date: dateOnly(-5), start: at(-5, 8, 45), end: at(-5, 15, 45), pause: 30, minutes: 390, notes: "Ortstermin und Presse" },
    { work_date: dateOnly(-4), start: at(-4, 9, 15), end: at(-4, 18), pause: 45, minutes: 480, notes: "Sitzungen und Nachbereitung" },
    { work_date: dateOnly(-3), start: at(-3, 8), end: at(-3, 13), pause: 0, minutes: 300, notes: "Vormittag im Büro" },
  ];
  await insertMany(ctx, "time_entries", entries.map((entry) => ({
    user_id: ctx.userId,
    tenant_id: ctx.tenantId,
    work_date: entry.work_date,
    started_at: entry.start,
    ended_at: entry.end,
    minutes: entry.minutes,
    pause_minutes: entry.pause,
    arbzg_pause_minutes: 0,
    notes: `${DEMO_MARKER} ${entry.notes}`,
  })));
}

async function seedRedaktion(ctx: SeedContext): Promise<void> {
  const profile = await db.from("profiles").select("id").eq("user_id", ctx.userId).maybeSingle();
  if (profile.error) throw new Error(`Eigenes Profil: ${errorMessage(profile.error)}`);
  const profileId = profile.data?.id;
  if (typeof profileId !== "string") throw new Error("Für die Redaktion fehlt ein Büro-Profil.");

  const topicId = await insertOne(ctx, "topic_backlog", {
    tenant_id: ctx.tenantId,
    topic: demoLabel("Mobilität in der Oststadt"),
    short_description: `${DEMO_MARKER} Verkehrsversuch, Anwohnende und Einzelhandel.`,
    status: "ready",
    priority: 1,
    tags: ["demo", "mobilität"],
    created_by: profileId,
  });
  const channelId = await insertOne(ctx, "social_content_channels", {
    tenant_id: ctx.tenantId,
    name: demoLabel("Instagram"),
    slug: `demo-instagram-${ctx.runId.slice(0, 8)}`,
    is_active: true,
    sort_order: 99,
  });
  const itemId = await insertOne(ctx, "social_content_items", {
    tenant_id: ctx.tenantId,
    topic_backlog_id: topicId,
    created_by: profileId,
    responsible_user_id: profileId,
    format: "instagram_post",
    content_goal: "information",
    content_pillar: "informieren",
    hook: "Was ändert sich in der Oststadt?",
    core_message: "Der Verkehrsversuch wird wissenschaftlich begleitet.",
    draft_text: "Wir haben die wichtigsten Fragen und Antworten zum Verkehrsversuch zusammengefasst.",
    cta: "Fragen an das Büro schicken",
    hashtags: ["#Karlsruhe", "#Oststadt", "#Mobilität"],
    approval_required: true,
    workflow_status: "draft",
    approval_state: "draft",
    scheduled_for: futureIso(9),
  });
  await insertOne(ctx, "social_content_item_channels", {
    content_item_id: itemId,
    channel_id: channelId,
    tenant_id: ctx.tenantId,
    created_by: profileId,
    is_primary: true,
  });
  await insertOne(ctx, "social_content_variants", {
    tenant_id: ctx.tenantId,
    content_item_id: itemId,
    channel_id: channelId,
    created_by: profileId,
    caption: "Was ändert sich in der Oststadt? Die wichtigsten Fragen und Antworten zum Verkehrsversuch.",
    first_comment: "#Karlsruhe #Oststadt #Mobilität",
    media_type: "image",
    asset_ids: [],
    platform_status: "draft",
  });

  const secondItemId = await insertOne(ctx, "social_content_items", {
    tenant_id: ctx.tenantId,
    topic_backlog_id: topicId,
    created_by: profileId,
    responsible_user_id: profileId,
    format: "linkedin_post",
    content_goal: "position",
    content_pillar: "informieren",
    hook: "Gute Mobilität braucht verlässliche Daten.",
    core_message: "Wir setzen uns für eine sachliche Auswertung des Verkehrsversuchs ein.",
    draft_text: "Der Verkehrsversuch wird wissenschaftlich begleitet. Unsere Position: erst auswerten, dann entscheiden.",
    cta: "Mehr Informationen im Büro",
    hashtags: ["#Mobilität", "#Karlsruhe"],
    approval_required: true,
    workflow_status: "draft",
    approval_state: "draft",
    scheduled_for: futureIso(12),
  });
  await insertOne(ctx, "social_content_item_channels", {
    content_item_id: secondItemId,
    channel_id: channelId,
    tenant_id: ctx.tenantId,
    created_by: profileId,
    is_primary: true,
  });
}

interface CollaborationMembers {
  deputyId: string;
  employeeId: string;
  mode: CollaborationMode;
  notes: string[];
}

/**
 * Vorprüfung des Bereichs: Es braucht ein aktives Büromitglied mit Rolle
 * „Mitarbeiter“ und einen Abgeordneten. Ist das anlegende Konto der einzige
 * Abgeordnete, arbeitet der Bereich im gekennzeichneten Solomodus weiter; eine
 * Sperre gibt es nur, wenn eine der beiden Rollen ganz fehlt. Die Vorprüfung läuft
 * vor dem Anlegen des Laufs, damit ein fehlender Rollenträger keinen leeren, aber
 * als befüllt angezeigten Lauf hinterlässt.
 */
async function loadCollaborationMembers(tenantId: string, userId: string): Promise<CollaborationMembers> {
  const result = await db.from("user_tenant_memberships")
    .select("user_id, role")
    .eq("tenant_id", tenantId)
    .eq("is_active", true);
  if (result.error) throw new Error(`Büromitglieder konnten nicht geladen werden: ${errorMessage(result.error)}`);

  const rows = Array.isArray(result.data) ? result.data : [];
  const pick = pickCollaborationMembers(rows.map((row) => ({
    user_id: typeof row.user_id === "string" ? row.user_id : "",
    role: typeof row.role === "string" ? row.role : null,
  })), userId);
  if (!pick.ok || !pick.deputyId || !pick.employeeId || !pick.mode) {
    throw new Error(
      `Für dieses Szenario fehlt ${pick.missing.join(" und ")}. Bitte eine passende Person einladen bzw. die Rolle im Büro zuweisen; es werden keine einseitigen Testdaten angelegt.`,
    );
  }
  return { deputyId: pick.deputyId, employeeId: pick.employeeId, mode: pick.mode, notes: pick.notes };
}

/**
 * Ein durchgehendes Zusammenspiel zwischen Abgeordnetem und Mitarbeiter. Alle Zeilen
 * werden vom angemeldeten Konto angelegt (die Datenbankpolitik verlangt das für
 * Ersteller und Anforderung); die Gegenrolle kommt über Teilnahme, Prüferzuweisung,
 * `submitted_to_user`, Briefing-Zuweisung und den nächsten Schritt im Vorgang hinein.
 */
async function seedCollaboration(ctx: SeedContext): Promise<void> {
  const members = ctx.prepared as CollaborationMembers | undefined;
  if (!members?.deputyId || !members?.employeeId) {
    throw new Error("Die Rollenträger für „Abgeordneter“ und „Mitarbeiter“ fehlen.");
  }
  const { deputyId, employeeId } = members;
  const soloDeputy = members.mode === "solo-deputy";

  // 1) Freigabebrief mit der Gegenrolle als Prüfer. Die Prüferzuweisung ist nötig,
  // damit der Abgeordnete den Brief in seiner Unterschriftenmappe sieht und
  // freigeben oder zurückgeben darf; angelegt bleibt er beim angemeldeten Konto.
  // Ist dieses Konto der einzige Abgeordnete, wird der Brief als Selbstfreigabe
  // gekennzeichnet: Die Mappe zeigt ihn, die Freigabe läuft über den Briefeditor.
  const letterId = await insertOne(ctx, "letters", {
    title: demoLabel(soloDeputy
      ? "Selbstfreigabe: Antwort an die Bürgerinitiative"
      : "Antwort an die Bürgerinitiative – Freigabe"),
    subject: "Nachtruhe in der Südstadt: Antwort des Büros",
    content: "Sehr geehrte Frau Dr. Weber,\n\nvielen Dank für Ihren Antrag und die Unterschriften. Die Verwaltung prüft derzeit die Zuständigkeit; wir melden uns mit einem Gesprächsangebot.\n\nMit freundlichen Grüßen",
    content_html: "<p>Sehr geehrte Frau Dr. Weber,</p><p>vielen Dank für Ihren Antrag und die Unterschriften. Die Verwaltung prüft derzeit die Zuständigkeit; wir melden uns mit einem Gesprächsangebot.</p><p>Mit freundlichen Grüßen</p>",
    status: "pending_approval",
    recipient_name: "Dr. Marlene Weber",
    recipient_address: "Bürgerinitiative Lärmschutz Südstadt\nSüdendstraße 18\n76135 Karlsruhe",
    letter_date: dateOnly(0),
    created_by: ctx.userId,
    tenant_id: ctx.tenantId,
    submitted_to_user: deputyId,
    submitted_for_review_at: new Date().toISOString(),
    submitted_for_review_by: ctx.userId,
  });
  await insertOne(ctx, "letter_collaborators", {
    letter_id: letterId,
    user_id: deputyId,
    permission_type: "review",
    assigned_by: ctx.userId,
  });

  // 2) Freigabe-Entscheidung. Im Normalfall ist sie über `letter_approval_letter_id`
  // mit dem Brief verknüpft: Freigeben oder Zurückgeben in der Unterschriftenmappe
  // schreibt den Briefstatus mit, und der Abgeordnete als Teilnehmer ohne Antwort
  // erzeugt den Eintrag „Beim Abgeordneten“. Ohne zweiten Abgeordneten wartet die
  // Entscheidung auf die Rückmeldung des Mitarbeiters; die Warteschlange verlangt
  // ausdrücklich einen Abgeordneten, der nicht Ersteller ist.
  const decisionId = await insertOne(ctx, "task_decisions", soloDeputy ? {
    title: demoLabel("Rückmeldung des Büros: Antwort an die Bürgerinitiative"),
    description: `${DEMO_MARKER} Das Büro stimmt über die Antwort ab, bevor sie herausgeht.`,
    status: "open",
    priority: 2,
    response_deadline: futureIso(3),
    created_by: ctx.userId,
    tenant_id: ctx.tenantId,
    visible_to_all: true,
    response_options: decisionOptions,
  } : {
    title: `Brief freigeben: ${demoLabel("Antwort an die Bürgerinitiative")}`,
    description: `${DEMO_MARKER} Das Büro bittet um Freigabe, bevor der Brief herausgeht.`,
    letter_id: letterId,
    status: "open",
    priority: 2,
    response_deadline: futureIso(3),
    created_by: ctx.userId,
    tenant_id: ctx.tenantId,
    visible_to_all: true,
    response_options: decisionOptions,
  });
  await insertOne(ctx, "task_decision_participants", {
    decision_id: decisionId,
    user_id: soloDeputy ? employeeId : deputyId,
  });

  // 3) Briefing-Zuarbeit: Der Abgeordnete hat den Termin, der Mitarbeiter schreibt
  // die Kurzposition. Die Zuweisung erscheint als „Briefing fehlt“ beim Mitarbeiter
  // und als Briefing-Zustand beim Termin des Abgeordneten.
  await insertOne(ctx, "appointments", {
    title: demoLabel("Pressegespräch zur Mobilität"),
    description: `${DEMO_MARKER} Briefing-Zuarbeit für den Abgeordneten.`,
    start_time: at(4, 11),
    end_time: at(4, 12),
    location: "Büro",
    category: "presse",
    priority: "high",
    status: "planned",
    briefing_status: "assigned",
    briefing_assignee_id: employeeId,
    briefing_due_at: at(1, 12),
    briefing_depth: "compact",
    briefing_instructions: "Kurzposition mit zwei Kernbotschaften und möglichen kritischen Fragen.",
    // Der Termin gehört dem Abgeordneten, die Zuarbeit dem Mitarbeiter; beide
    // sehen ihre jeweilige Kachel (Termin-Briefing bzw. „Briefing fehlt“).
    user_id: deputyId,
    tenant_id: ctx.tenantId,
    reminder_minutes: 30,
  });

  // 4) Briefing zur Freigabe: Der Mitarbeiter hat die Kurzposition fertiggestellt,
  // der Abgeordnete prüft den Inhalt. Der Inhalt liegt als Preparation-Datensatz
  // vor, damit „Briefing zur Freigabe“ nicht auf einen leeren Zustand führt.
  const reviewAppointmentId = await insertOne(ctx, "appointments", {
    title: demoLabel(COLLABORATION_REVIEW_BRIEFING.title),
    description: `${DEMO_MARKER} Briefing liegt zur Freigabe vor: Ziel, Kernaussagen, Fragen und Unterlagen.`,
    start_time: at(2, 9),
    end_time: at(2, 10),
    location: "Büro",
    priority: "high",
    status: "planned",
    briefing_status: "in_review",
    briefing_assignee_id: employeeId,
    briefing_due_at: at(0, 12),
    briefing_depth: "compact",
    briefing_instructions: COLLABORATION_REVIEW_BRIEFING.instructions,
    user_id: deputyId,
    tenant_id: ctx.tenantId,
    reminder_minutes: 30,
  });
  await insertOne(ctx, "appointment_preparations", {
    appointment_id: reviewAppointmentId,
    tenant_id: ctx.tenantId,
    created_by: ctx.userId,
    title: demoLabel("Briefing zur Freigabe: Schulinvestitionen"),
    status: "completed",
    preparation_data: COLLABORATION_REVIEW_BRIEFING.preparationData,
    checklist_items: [
      { id: "check-1", label: "Kernaussagen prüfen", completed: false },
      { id: "check-2", label: "Unterlagen zusammenstellen", completed: true },
      { id: "check-3", label: "Freigabe durch Abgeordneten", completed: false },
    ],
    notes: `${DEMO_MARKER} Kurzposition zur Freigabe vorgelegt.`,
  });

  // 5) Offene Terminanfrage: Das Büro hat sie erfasst, entschieden wird sie durch
  // den Abgeordneten (Rolle entscheidungsberechtigt).
  await insertOne(ctx, "appointment_requests", {
    tenant_id: ctx.tenantId,
    created_by: ctx.userId,
    title: demoLabel("Interviewanfrage Badische Morgenpost"),
    requester: "Jonas Ritter, Badische Morgenpost",
    channel: "email",
    requested_date: dateOnly(1),
    requested_time: "11:00",
    duration_minutes: 45,
    location: "Telefon",
    response_deadline: dateOnly(0),
    notes: `${DEMO_MARKER} Bitte um kurze Stellungnahme zum Verkehrsversuch.`,
    recommendation: "accept",
    recommendation_note: "Thema passt zum vorbereiteten Pressegespräch.",
  });

  // 6) Jour fixe mit gemischten Rückmeldungen: Der Abgeordnete sagt zu, der
  // Mitarbeiter kann nicht – so sind Teilnahme- und Absagestatus sichtbar.
  const meetingId = await insertOne(ctx, "meetings", {
    title: demoLabel("Jour fixe Zusammenarbeit"),
    description: `${DEMO_MARKER} Wochenabstimmung zwischen Abgeordnetem und Büro.`,
    meeting_date: dateOnly(2),
    meeting_time: "10:00",
    location: "Besprechungsraum 1",
    status: "planned",
    user_id: ctx.userId,
    tenant_id: ctx.tenantId,
    is_public: false,
  });
  await insertMany(ctx, "meeting_participants", [
    { meeting_id: meetingId, user_id: ctx.userId, role: "organizer", status: "confirmed" },
    // Im Solomodus ist das anlegende Konto bereits Organisator; eine zweite Zeile
    // für dieselbe Person würde nur eine doppelte Teilnahme vortäuschen.
    ...(soloDeputy ? [] : [{ meeting_id: meetingId, user_id: deputyId, role: "participant", status: "confirmed" }]),
    { meeting_id: meetingId, user_id: employeeId, role: "participant", status: "declined" },
  ]);
  await insertOne(ctx, "meeting_agenda_items", {
    meeting_id: meetingId,
    title: demoLabel("Offene Freigaben und Übergaben"),
    description: `${DEMO_MARKER} Brief, Terminanfrage und Vorgangsübergabe durchgehen.`,
    order_index: 0,
    is_completed: false,
    is_recurring: false,
  });

  // 7) Vorgangs-Übergabe: Der Vorgang liegt beim Abgeordneten, der nächste Schritt
  // beim Mitarbeiter. Damit erscheint er in „Mein Ball“ des Mitarbeiters und im
  // Verlauf beim Abgeordneten.
  await insertOne(ctx, "case_items", {
    subject: demoLabel("Übergabe: Anliegen Barrierefreiheit"),
    summary: `${DEMO_MARKER} Der Abgeordnete gibt die Vorbereitung an das Büro.`,
    priority: "high",
    status: "neu",
    ball_owner: "office",
    owner_user_id: deputyId,
    next_action_assignee_id: employeeId,
    next_action_label: "Rückruf vorbereiten und Termin abstimmen",
    next_action_due_at: at(2, 12),
    visible_to_all: true,
    user_id: ctx.userId,
    tenant_id: ctx.tenantId,
  });
}

const seeders: Record<DemoAreaId, (ctx: SeedContext) => Promise<void>> = {
  contacts: seedContacts,
  tasks: seedTasks,
  appointments: seedAppointments,
  decisions: seedDecisions,
  meetings: seedMeetings,
  cases: seedCases,
  letters: seedLetters,
  documents: seedDocuments,
  notes: seedNotes,
  eventplanning: seedEventPlanning,
  team: seedTeam,
  expenses: seedExpenses,
  time: seedTime,
  redaktion: seedRedaktion,
  collaboration: seedCollaboration,
};

/**
 * Vorprüfungen je Bereich. Sie laufen vor dem Anlegen des Laufs: Fehlt eine
 * Voraussetzung, entsteht weder ein Lauf noch eine einzelne Zeile.
 */
const areaPreparations: Partial<Record<DemoAreaId, (tenantId: string, userId: string) => Promise<unknown>>> = {
  collaboration: loadCollaborationMembers,
};

export interface DemoCleanupResult {
  ok: boolean;
  removedRecords: number;
  removedFiles: number;
  /** Trockenlauf vor dem Löschen: Meldungen im Büro, die auf den Lauf verweisen. */
  foundNotifications: number;
  removedNotifications: number;
  /** Nachkontrolle: Meldungen, die trotz Aufräumen zurückblieben (dann bricht der Lauf ab). */
  remainingNotifications: number;
  remainingRecords: number;
  remainingFiles: number;
  errors: string[];
  message: string;
}

export async function seedDemoArea(areaId: DemoAreaId, input: { tenantId: string; userId: string }): Promise<DemoRun> {
  const area = DEMO_AREA_BY_ID.get(areaId);
  if (!area) throw new Error("Unbekannter Testdaten-Bereich.");
  if (!input.tenantId || !input.userId) throw new Error("Büro und Anmeldung erforderlich.");

  const existing = readDemoRuns(input.tenantId, input.userId).filter((run) => run.areaId === areaId);
  if (existing.length > 0) {
    throw new Error(`Für „${area.title}“ sind bereits Testdaten aufgezeichnet. Bitte zuerst löschen.`);
  }

  let prepared: unknown;
  try {
    prepared = await areaPreparations[areaId]?.(input.tenantId, input.userId);
  } catch (error) {
    throw new Error(`${area.title}: ${problemText(error)}`);
  }

  const run = newDemoRun({ tenantId: input.tenantId, userId: input.userId, areaId });
  const notes = preparationNotes(prepared);
  if (notes.length > 0) run.notes = notes;
  run.persisted = saveDemoRun(run);
  const ctx: SeedContext = { run, tenantId: input.tenantId, userId: input.userId, runId: run.runId, prepared };
  try {
    await seeders[areaId](ctx);
    return run;
  } catch (error) {
    const reason = problemText(error);
    throw new Error(`${area.title}: ${reason} Bereits angelegte Testdaten bleiben zur Reinigung aufgezeichnet.`);
  }
}

async function cleanupStorageObject(object: DemoStorageObject): Promise<string | null> {
  try {
    const { error } = await storage.from(object.bucket).remove([object.path]);
    if (error) throw error;
    return null;
  } catch (error) {
    return problemText(error);
  }
}

/** Notizen haben kein direktes DELETE-Recht; der Papierkorb und die RPC sind der offizielle Weg. */
async function removeQuickNote(id: string): Promise<void> {
  const existing = await db.from("quick_notes").select("id").eq("id", id).maybeSingle();
  if (existing.error) throw existing.error;
  // Wurde die Demo-Notiz bereits manuell endgültig gelöscht, ist nichts zu tun.
  if (!existing.data) return;
  const now = new Date().toISOString();
  const trash = await db.from("quick_notes")
    .update({ deleted_at: now, permanent_delete_at: now })
    .eq("id", id);
  if (trash.error) throw trash.error;
  const purge = await db.rpc("purge_quick_note_with_links", { p_note_id: id });
  if (purge.error) throw purge.error;
}

/** Voten werden nur über die RPC zurückgenommen; eine archivierte Demo-Entscheidung wird dafür kurz geöffnet. */
async function withdrawDemoResponse(id: string): Promise<void> {
  const response = await db.from("task_decision_responses")
    .select("decision_id, participant_id")
    .eq("id", id)
    .maybeSingle();
  if (response.error) throw response.error;
  if (!response.data) return;
  const decisionId = response.data.decision_id as string;
  const decision = await db.from("task_decisions").select("status, tenant_id").eq("id", decisionId).maybeSingle();
  if (decision.error) throw decision.error;
  if (decision.data?.status === "archived") {
    const reopen = await db.from("task_decisions").update({ status: "open" }).eq("id", decisionId);
    if (reopen.error) throw reopen.error;
  }
  const withdraw = await db.rpc("withdraw_decision_response", {
    _decision_id: decisionId,
    _participant_id: response.data.participant_id,
    _tenant_id: decision.data?.tenant_id,
  });
  if (withdraw.error) throw withdraw.error;
}

async function cleanupRecord(record: DemoRecord): Promise<string | null> {
  try {
    if (record.table === "quick_notes") await removeQuickNote(record.id);
    else if (record.table === "task_decision_responses") await withdrawDemoResponse(record.id);
    else {
      const { error } = await db.from(record.table).delete().eq("id", record.id);
      if (error) throw error;
    }
    const check = await db.from(record.table).select("id").eq("id", record.id).maybeSingle();
    if (check.error) throw check.error;
    if (check.data) throw new Error("Datensatz ist nach dem DELETE noch vorhanden.");
    return null;
  } catch (error) {
    return problemText(error);
  }
}

/**
 * Die RPC nimmt höchstens 2.000 IDs je Aufruf an; 500 je Stapel halten jeden
 * Aufruf klein und begrenzen die Wartezeit je Trockenlauf und Nachkontrolle.
 */
const NOTIFICATION_PURGE_BATCH = 500;

function countOf(value: unknown): number {
  return typeof value === "number" ? value : Number(value) || 0;
}

interface NotificationPurgeResult {
  found: number;
  removed: number;
  remaining: number;
  error: string | null;
}

/**
 * Entfernt die trigger-erzeugten Meldungen eines Laufs – auch die der
 * Kolleginnen und Kollegen im selben Büro, denn Demo-Entscheidungen mit
 * `visible_to_all` legen dort Meldungen an. Je Stapel: Trockenlauf, Löschen,
 * Nachkontrolle mit derselben Prüfung. Bleibt etwas zurück, bricht der Lauf ab,
 * damit kein Verweis auf gelöschte Zeilen entsteht und ein neuer Versuch möglich
 * bleibt. Der Aufruf läuft vor den Fachzeilen, weil er deren IDs benötigt.
 */
async function purgeDemoNotifications(run: DemoRun): Promise<NotificationPurgeResult> {
  let found = 0;
  let removed = 0;
  for (const entityIds of notificationPurgeBatches(run.records, NOTIFICATION_PURGE_BATCH)) {
    const scope = { p_tenant_id: run.tenantId, p_entity_ids: entityIds };

    const preview = await db.rpc("count_demo_notifications", { ...scope, p_office_wide: true });
    if (preview.error) return { found, removed, remaining: 0, error: errorMessage(preview.error) };
    found += countOf(preview.data);

    const purge = await db.rpc("purge_demo_notifications_office", scope);
    if (purge.error) return { found, removed, remaining: 0, error: errorMessage(purge.error) };
    removed += countOf(purge.data);

    const check = await db.rpc("count_demo_notifications", { ...scope, p_office_wide: true });
    if (check.error) return { found, removed, remaining: 0, error: errorMessage(check.error) };
    const remaining = countOf(check.data);
    if (remaining > 0) {
      return {
        found,
        removed,
        remaining,
        error: `${remaining} Benachrichtigungen blieben nach dem Aufräumen im Büro zurück.`,
      };
    }
  }
  return { found, removed, remaining: 0, error: null };
}

export async function cleanupDemoRun(run: DemoRun): Promise<DemoCleanupResult> {
  const errors: string[] = [];
  const remainingRecords: DemoRecord[] = [];
  const remainingFiles: DemoStorageObject[] = [];
  let removedFiles = 0;

  const purge = await purgeDemoNotifications(run);
  if (purge.error) {
    // Die Fachzeilen und Dateien bleiben unangetastet: Sonst zeigten
    // zurückgebliebene Meldungen auf gelöschte Zeilen, und der Lauf wäre nicht
    // mehr vollständig löschbar.
    return {
      ok: false,
      removedRecords: 0,
      removedFiles: 0,
      foundNotifications: purge.found,
      removedNotifications: purge.removed,
      remainingNotifications: purge.remaining,
      remainingRecords: run.records.length,
      remainingFiles: run.storageObjects.length,
      errors: [`Benachrichtigungen konnten nicht entfernt werden: ${purge.error}`],
      message: "Die Fachzeilen und Dateien des Laufs wurden nicht verändert, weil die zugehörigen Benachrichtigungen nicht vollständig entfernt werden konnten.",
    };
  }
  const foundNotifications = purge.found;
  const removedNotifications = purge.removed;

  for (const object of cleanupSequence(run.storageObjects)) {
    const problem = await cleanupStorageObject(object);
    if (!problem) removedFiles += 1;
    else {
      remainingFiles.push(object);
      errors.push(`Datei ${object.bucket}/${object.path} konnte nicht entfernt werden: ${problem}`);
    }
  }

  let removedRecords = 0;
  for (const record of cleanupSequence(run.records)) {
    const problem = await cleanupRecord(record);
    if (!problem) removedRecords += 1;
    else {
      remainingRecords.push(record);
      errors.push(`${record.table}/${record.id} konnte nicht entfernt werden: ${problem}`);
    }
  }

  const updated: DemoRun = { ...run, records: remainingRecords.reverse(), storageObjects: remainingFiles.reverse() };
  // Erkennungsläufe aus der Datenbank werden nie im Browser gespeichert: Die
  // nächste Erkennung liefert offene Zeilen erneut, egal was hier passiert.
  if (run.persisted !== false) {
    if (remainingRecords.length === 0 && remainingFiles.length === 0) removeDemoRun(updated);
    else saveDemoRun(updated);
  }

  const ok = remainingRecords.length === 0 && remainingFiles.length === 0;
  return {
    ok,
    removedRecords,
    removedFiles,
    foundNotifications,
    removedNotifications,
    remainingNotifications: 0,
    remainingRecords: remainingRecords.length,
    remainingFiles: remainingFiles.length,
    errors,
    message: ok
      ? `${removedRecords} Datensätze, ${removedFiles} Dateien und ${removedNotifications} Benachrichtigungen im Büro entfernt (Trockenlauf: ${foundNotifications}; Nachkontrolle: keine Meldung mehr).`
      : `${removedRecords} Datensätze und ${removedFiles} Dateien entfernt, ${removedNotifications} von ${foundNotifications} Benachrichtigungen gelöscht; ${remainingRecords.length} Datensätze und ${remainingFiles.length} Dateien bleiben offen.`,
  };
}

interface DiscoveredRow {
  id: string;
  file_path?: string | null;
}

function syntheticRun(tenantId: string, areaId: DemoAreaId): DemoRun {
  return {
    schemaVersion: 1,
    runId: `server:${areaId}`,
    tenantId,
    userId: "",
    areaId,
    createdAt: 0,
    records: [],
    storageObjects: [],
    persisted: false,
  };
}

/** Liest die Demo-Zeilen einer Tabelle über den reservierten UUID-Bereich. */
async function demoRowsInTable(tenantId: string, table: string): Promise<DiscoveredRow[]> {
  let query = db.from(table)
    .select(table === "documents" ? "id, file_path" : "id")
    .gte("id", DEMO_ID_RANGE_START)
    .lte("id", DEMO_ID_RANGE_END);
  if (!DEMO_TABLES_WITHOUT_TENANT.has(table)) query = query.eq("tenant_id", tenantId);

  const { data, error } = await query;
  if (error) throw new Error(`${table}: ${errorMessage(error)}`);
  if (!Array.isArray(data)) return [];
  return data.flatMap((row) => (typeof row.id === "string"
    ? [{ id: row.id, file_path: typeof row.file_path === "string" ? row.file_path : null }]
    : []));
}

export interface DemoDiscovery {
  /** Aus der Datenbank erkannte Läufe, je Fachbereich zusammengefasst. */
  runs: DemoRun[];
  /** Tabellen, die nicht gelesen werden konnten; ihre Zeilen bleiben unberücksichtigt. */
  warnings: string[];
}

/**
 * Erkennt vorhandene Demo-Daten allein an ihren reservierten IDs. Das ist der
 * maßgebliche Weg: Die Anzeige und das Löschen hängen dadurch nicht mehr davon
 * ab, ob dieser Browser die Laufakte noch besitzt (anderes Gerät, geleerter
 * Speicher, eingebettete Vorschau ohne schreibbaren Browser-Speicher).
 */
export async function discoverDemoRuns(tenantId: string): Promise<DemoDiscovery> {
  const warnings: string[] = [];
  const runs = new Map<DemoAreaId, DemoRun>();
  if (!tenantId) return { runs: [], warnings };

  for (const table of demoTableNames()) {
    if (!demoAreaForTable(table)) continue;
    let rows: DiscoveredRow[];
    try {
      rows = await demoRowsInTable(tenantId, table);
    } catch (error) {
      warnings.push(problemText(error));
      continue;
    }

    for (const row of rows) {
      // Gemeinsame Tabellen (etwa `appointments`) gehören sonst nur ihrem ersten
      // Bereich. Die Bereichskennung in der Demo-ID hält neu angelegte Zeilen auch
      // nach einem Browserwechsel beim richtigen Bereich; ältere IDs fallen auf die
      // Tabellenzuordnung zurück.
      const areaId = demoAreaFromEntityId(row.id) ?? demoAreaForTable(table);
      if (!areaId) continue;
      const run = runs.get(areaId) ?? syntheticRun(tenantId, areaId);
      run.records.push({ table, id: row.id });
      if (table === "documents" && typeof row.file_path === "string" && row.file_path.length > 0) {
        run.storageObjects.push({ bucket: "documents", path: row.file_path });
      }
      runs.set(areaId, run);
    }
  }
  return { runs: [...runs.values()], warnings };
}

/** Ergänzt die lokale Laufakte um Zeilen, die nur die Datenbank kennt. */
function mergeDemoRuns(local: DemoRun[], discovered: DemoRun[]): DemoRun[] {
  const knownRecords = new Set(local.flatMap((run) => run.records.map((record) => `${record.table}:${record.id}`)));
  const knownFiles = new Set(local.flatMap((run) => run.storageObjects.map((object) => `${object.bucket}:${object.path}`)));
  const extra = discovered
    .map((run) => ({
      ...run,
      records: run.records.filter((record) => !knownRecords.has(`${record.table}:${record.id}`)),
      storageObjects: run.storageObjects.filter((object) => !knownFiles.has(`${object.bucket}:${object.path}`)),
    }))
    .filter((run) => run.records.length > 0 || run.storageObjects.length > 0);
  return [...local, ...extra];
}

export interface DemoDataState {
  runs: DemoRun[];
  warnings: string[];
}

/** Anzeigezustand der Testdaten-Seite: Laufakte plus Datenbank-Erkennung. */
export async function readDemoDataState(input: { tenantId: string; userId: string }): Promise<DemoDataState> {
  const local = readDemoRuns(input.tenantId, input.userId);
  const discovery = await discoverDemoRuns(input.tenantId);
  return { runs: mergeDemoRuns(local, discovery.runs), warnings: discovery.warnings };
}

async function runsForCleanup(
  input: { tenantId: string; userId: string },
  areaId?: DemoAreaId,
): Promise<{ runs: DemoRun[]; warnings: string[] }> {
  const discovery = await discoverDemoRuns(input.tenantId);
  const merged = mergeDemoRuns(readDemoRuns(input.tenantId, input.userId), discovery.runs);
  return {
    runs: areaId ? merged.filter((run) => run.areaId === areaId) : merged,
    warnings: discovery.warnings,
  };
}

export async function cleanupDemoArea(areaId: DemoAreaId, input: { tenantId: string; userId: string }): Promise<DemoCleanupResult> {
  const { runs, warnings } = await runsForCleanup(input, areaId);
  return cleanupRuns(runs, warnings);
}

export async function cleanupAllDemoData(input: { tenantId: string; userId: string }): Promise<DemoCleanupResult> {
  const { runs, warnings } = await runsForCleanup(input);
  return cleanupRuns(runs, warnings);
}

async function cleanupRuns(runs: DemoRun[], warnings: string[] = []): Promise<DemoCleanupResult> {
  if (runs.length === 0) {
    return {
      ok: warnings.length === 0,
      removedRecords: 0, removedFiles: 0, foundNotifications: 0, removedNotifications: 0,
      remainingNotifications: 0, remainingRecords: 0, remainingFiles: 0,
      errors: warnings,
      message: warnings.length === 0
        ? "Keine aufgezeichneten Testdaten vorhanden."
        : "Keine Testdaten erkannt; einige Tabellen konnten nicht geprüft werden.",
    };
  }
  const totals = { records: 0, files: 0, foundNotifications: 0, notifications: 0, remainingNotifications: 0, remainingRecords: 0, remainingFiles: 0 };
  const errors: string[] = [...warnings];
  for (const run of runs) {
    const result = await cleanupDemoRun(run);
    totals.records += result.removedRecords;
    totals.files += result.removedFiles;
    totals.foundNotifications += result.foundNotifications;
    totals.notifications += result.removedNotifications;
    totals.remainingNotifications += result.remainingNotifications;
    totals.remainingRecords += result.remainingRecords;
    totals.remainingFiles += result.remainingFiles;
    errors.push(...result.errors);
  }
  const ok = totals.remainingRecords === 0 && totals.remainingFiles === 0 && totals.remainingNotifications === 0;
  return {
    ok,
    removedRecords: totals.records,
    removedFiles: totals.files,
    foundNotifications: totals.foundNotifications,
    removedNotifications: totals.notifications,
    remainingNotifications: totals.remainingNotifications,
    remainingRecords: totals.remainingRecords,
    remainingFiles: totals.remainingFiles,
    errors,
    message: ok
      ? `${totals.records} Datensätze, ${totals.files} Dateien und ${totals.notifications} Benachrichtigungen im Büro entfernt (Trockenlauf: ${totals.foundNotifications}; Nachkontrolle: keine Meldung mehr).`
      : `${totals.records} Datensätze und ${totals.files} Dateien entfernt, ${totals.notifications} von ${totals.foundNotifications} Benachrichtigungen gelöscht; ${totals.remainingRecords} Datensätze und ${totals.remainingFiles} Dateien bleiben offen.`,
  };
}


