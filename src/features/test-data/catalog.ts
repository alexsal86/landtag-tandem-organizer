/**
 * Fachliche Bereiche, für die die Testdaten-Seite Demo-Datensätze anlegt.
 *
 * Der Katalog ist bewusst frei von Datenbankzugriffen: Er beschreibt nur, was
 * erzeugt wird, wohin der Bereich verlinkt und welche Tabellen betroffen sind.
 * Die tatsächlichen Seeds und der Aufräumpfad liegen in `seed.ts`.
 */
export const DEMO_PREFIX = "Demo · ";
export const DEMO_MARKER = "__OFFICE_DEMO__";

export type DemoAreaId =
  | "contacts"
  | "tasks"
  | "appointments"
  | "decisions"
  | "meetings"
  | "cases"
  | "letters"
  | "documents"
  | "notes"
  | "eventplanning"
  | "team"
  | "expenses"
  | "time"
  | "redaktion"
  | "collaboration";

export interface DemoArea {
  id: DemoAreaId;
  title: string;
  description: string;
  route: string;
  /** Tabellen, die dieser Bereich befüllt. */
  tables: string[];
  /** Kurztext für die Kachel, z. B. „6 Kontakte · 4 Aktivitäten“. */
  contents: string;
  icon:
    | "contacts"
    | "tasks"
    | "calendar"
    | "decisions"
    | "meetings"
    | "cases"
    | "letters"
    | "documents"
    | "notes"
    | "eventplanning"
    | "team"
    | "expenses"
    | "time"
    | "redaktion"
    | "collaboration";
}

export const DEMO_AREAS: DemoArea[] = [
  {
    id: "contacts",
    title: "Kontakte & Netzwerk",
    description: "Ansprechpartner aus Bürgerschaft, Wirtschaft, Kultur, Presse und Politik mit Aktivitäten.",
    route: "/contacts",
    tables: ["contacts", "contact_activities"],
    contents: "6 Kontakte · 4 Aktivitäten",
    icon: "contacts",
  },
  {
    id: "tasks",
    title: "Aufgaben & Fristen",
    description: "Offene, überfällige und erledigte Aufgaben, eine Hauptaufgabe mit Unteraufgaben und Stafette-Feldern.",
    route: "/tasks",
    tables: ["tasks"],
    contents: "9 Aufgaben · 2 Unteraufgaben",
    icon: "tasks",
  },
  {
    id: "appointments",
    title: "Kalender & Termine",
    description: "Bürgersprechstunde, Ortstermin, Pressegespräch und eine ganztägige Veranstaltung.",
    route: "/calendar",
    tables: ["appointments"],
    contents: "6 Termine",
    icon: "calendar",
  },
  {
    id: "decisions",
    title: "Entscheidungen",
    description: "Offene und abgeschlossene Entscheidungen mit Antwortoptionen und einer abgegebenen Stimme.",
    route: "/decisions",
    tables: ["task_decisions", "task_decision_participants", "task_decision_responses"],
    contents: "4 Entscheidungen · 4 Beteiligungen",
    icon: "decisions",
  },
  {
    id: "meetings",
    title: "Jour fixe & Sitzungen",
    description: "Zwei Sitzungen mit Agenda, Teilnahme und verknüpftem Kalendertermin.",
    route: "/meetings",
    tables: ["meetings", "meeting_participants", "meeting_agenda_items", "appointments"],
    contents: "2 Sitzungen · 8 Agenda-Punkte",
    icon: "meetings",
  },
  {
    id: "cases",
    title: "Fallakten & Vorgänge",
    description: "Zwei Fallakten mit mehreren Vorgängen, Fristen und nächsten Schritten.",
    route: "/casefiles",
    tables: ["case_files", "case_items"],
    contents: "2 Fallakten · 5 Vorgänge",
    icon: "cases",
  },
  {
    id: "letters",
    title: "Briefe",
    description: "Entwurf, Freigabe und versandfertiger Brief mit Empfänger und Betreff.",
    route: "/documents?tab=letters",
    tables: ["letters"],
    contents: "3 Briefe",
    icon: "letters",
  },
  {
    id: "documents",
    title: "Dokumente",
    description: "Drei kleine Textdokumente mit echten Dateien, Kategorien und Schlagworten.",
    route: "/documents",
    tables: ["documents"],
    contents: "3 Dokumente · 3 Dateien",
    icon: "documents",
  },
  {
    id: "notes",
    title: "Notizen",
    description: "Angeheftete, farbige und mit Frist versehene Notizen für den Arbeitsalltag.",
    route: "/notes",
    tables: ["quick_notes"],
    contents: "6 Notizen",
    icon: "notes",
  },
  {
    id: "eventplanning",
    title: "Planungen & Veranstaltungen",
    description: "Zwei Veranstaltungen mit Terminoptionen, Speakern, Ansprechpartnern und Checklisten.",
    route: "/eventplanning",
    tables: [
      "event_plannings",
      "event_planning_dates",
      "event_planning_speakers",
      "event_planning_contacts",
      "event_planning_checklist_items",
    ],
    contents: "2 Planungen · 3 Termine · 3 Speaker",
    icon: "eventplanning",
  },
  {
    id: "team",
    title: "Team-Mitteilungen",
    description: "Zwei aktive Büro-Mitteilungen, die als Banner im Arbeitsbereich erscheinen.",
    route: "/mywork",
    tables: ["team_announcements"],
    contents: "2 Mitteilungen",
    icon: "team",
  },
  {
    id: "expenses",
    title: "Kosten & Budget",
    description: "Eine Demo-Kostenkategorie mit vier Ausgaben im laufenden Monat.",
    route: "/administration?adminSection=finance&adminSubSection=expense",
    tables: ["expense_categories", "expenses"],
    contents: "1 Kategorie · 4 Ausgaben",
    icon: "expenses",
  },
  {
    id: "time",
    title: "Zeiterfassung",
    description: "Fünf Arbeitstage mit Start, Ende, Pause und Notiz.",
    route: "/mywork?tab=time",
    tables: ["time_entries"],
    contents: "5 Zeiteinträge",
    icon: "time",
  },
  {
    id: "redaktion",
    title: "Redaktion & Social Media",
    description: "Ein Thema im Themenspeicher, zwei Beiträge, ein Kanal und eine Kanalvariante.",
    route: "/redaktion",
    tables: [
      "topic_backlog",
      "social_content_channels",
      "social_content_items",
      "social_content_item_channels",
      "social_content_variants",
    ],
    contents: "1 Thema · 2 Beiträge · 1 Kanal",
    icon: "redaktion",
  },
  {
    id: "collaboration",
    title: "Zusammenarbeit Büro",
    description: "Abgeordneter und Mitarbeiter im Zusammenspiel: offene Freigabe, Brief zur Unterschrift, Briefing-Zuarbeit, inhaltlich gefülltes Briefing zur Freigabe, Terminanfrage, Jour-fixe-Rückmeldungen und eine Vorgangs-Übergabe. Braucht ein aktives Büromitglied mit Rolle „Mitarbeiter“; ist das anlegende Konto der einzige Abgeordnete, kennzeichnet der Bereich die Kachel, die dann leer bleibt.",
    route: "/mywork",
    tables: [
      "task_decisions",
      "task_decision_participants",
      "letters",
      "letter_collaborators",
      "appointments",
      "appointment_preparations",
      "appointment_requests",
      "meetings",
      "meeting_participants",
      "meeting_agenda_items",
      "case_items",
    ],
    contents: "1 Entscheidung · 1 Freigabebrief · 1 Briefing · 1 Briefing zur Freigabe · 1 Terminanfrage · 1 Sitzung · 1 Übergabe",
    icon: "collaboration",
  },
];

export const DEMO_AREA_BY_ID = new Map(DEMO_AREAS.map((area) => [area.id, area]));

/**
 * Rollen, die das Zusammenspiel-Szenario braucht. Bewusst getrennte Personen:
 * Ein Konto mit beiden Rollen belegt keine Zusammenarbeit zwischen zwei Rollen.
 */
export const COLLABORATION_ROLE_DEPUTY = "abgeordneter";
export const COLLABORATION_ROLE_EMPLOYEE = "mitarbeiter";

export interface DemoMembership {
  user_id: string;
  role: string | null;
}

/**
 * `paired`: zwei getrennte Rollenträger. `solo-deputy`: Das anlegende Konto ist der
 * einzige Abgeordnete; der Bereich legt dann im gekennzeichneten Solomodus an.
 */
export type CollaborationMode = "paired" | "solo-deputy";

export interface CollaborationMemberPick {
  ok: boolean;
  mode: CollaborationMode | null;
  deputyId: string | null;
  employeeId: string | null;
  /** Fehlende harte Voraussetzungen in Anzeigetexten, z. B. „ein aktives Büromitglied mit Rolle „Mitarbeiter““. */
  missing: string[];
  /** Weiche Einschränkungen des gewählten Modus: Kacheln, die dadurch leer bleiben. */
  notes: string[];
}

/**
 * Kennzeichnung des Solomodus. Sie wird am Lauf gespeichert und auf der Kachel
 * angezeigt, damit niemand die leeren Stellen für einen Fehler hält.
 */
export const COLLABORATION_SOLO_NOTES = {
  deputyQueue: "„Beim Abgeordneten“ bleibt leer: Die Warteschlange verlangt einen Abgeordneten, der nicht Ersteller ist.",
  signatureFolder: "Die Unterschriftenmappe zeigt eine als Selbstfreigabe gekennzeichnete Freigabe ohne Mappen-Aktionen; freigeben oder zurückgeben lässt sie sich im Briefeditor.",
} as const;

/**
 * Briefing, das zur Freigabe vorliegt (`briefing_status = 'in_review'`). Der Inhalt
 * ist so gefüllt, dass die entscheidungsberechtigte Person Ziel, Gesprächspartner,
 * Kernaussagen, Fragen und Unterlagen prüfen kann, statt nur einen leeren Zustand
 * zu sehen. Die Felder folgen `normalizeBriefingData`, damit Kurz- und Langansicht
 * denselben Datensatz lesen.
 */
export const COLLABORATION_REVIEW_BRIEFING = {
  title: "Hintergrundgespräch Schulinvestitionen",
  instructions: "Kurzposition zur Schulinvestition: drei Kernaussagen, zwei erwartete Fragen und die Unterlagen für das Gespräch.",
  preparationData: {
    visit_reason: "fraktionsarbeit",
    visit_reason_details: "Die Elterninitiative bittet um eine Einordnung der geplanten Investitionen in die Schulinfrastruktur im Wahlkreis.",
    objectives: "Position des Büros zur Schulinvestition klarmachen und einen Ortstermin vereinbaren.",
    conversation_partners: [
      { id: "partner-1", name: "Andrea Kern", role: "Sprecherin", organization: "Elterninitiative Schulinvestitionen" },
    ],
    key_topic_items: [
      { id: "topic-1", topic: "Sanierungsstau", background: "Zwei Schulgebäude im Wahlkreis warten seit 2023 auf die Sanierung." },
      { id: "topic-2", topic: "Finanzierung", background: "Land und Kommune streiten über den Kostenanteil; die Stadt rechnet mit 4,2 Mio. Euro." },
    ],
    talking_point_items: [
      { id: "talk-1", point: "Sanierungsstau benennen", text: "Der Stau ist bekannt und im Landtag angesprochen.", background: "Antwort der Landesregierung vom 12. November." },
      { id: "talk-2", point: "Keine Zusage ohne Haushaltsberatung", text: "Vor den Haushaltsberatungen keine feste Zusage.", background: "" },
      { id: "talk-3", point: "Ortstermin anbieten", text: "Termin im Januar gemeinsam mit der Schulleitung.", background: "" },
    ],
    qa_pairs: [
      { id: "qa-1", question: "Warum wurde die Sanierung nicht schon 2024 begonnen?", answer: "Die Planung lag bei der Stadt; das Land hat die Mittel 2025 freigegeben." },
      { id: "qa-2", question: "Unterstützen Sie eine Sonderförderung?", answer: "Erst nach Vorlage der Kostenberechnung; eine Zusage vorher wäre unseriös." },
    ],
    position_statements: "Kernaussage 1: Sanierungsstau anerkennen.\nKernaussage 2: Finanzierung nach belastbarer Kostenberechnung.\nKernaussage 3: Ortstermin und regelmäßiger Austausch.",
    facts_figures: "4,2 Mio. Euro geschätzte Kosten; 2 betroffene Schulgebäude; 640 Schülerinnen und Schüler.",
    materials_needed: "Antwort der Landesregierung vom 12.11.; Kostenberechnung der Stadt (Entwurf); Übersicht der Förderprogramme.",
    briefing_notes: "Zur Freigabe: Bitte die dritte Kernaussage prüfen – der Ortstermin ist noch nicht mit der Schulleitung abgestimmt.",
  },
} as const;

/**
 * Wählt aus den aktiven Büromitgliedschaften je eine Person für Abgeordneten- und
 * Mitarbeiterrolle. Die Auswahl ist rein und sortiert, damit dieselbe Mitgliederliste
 * immer dieselben Personen ergibt.
 *
 * Ein anderes Abgeordneten-Konto hat Vorrang vor `currentUserId`, dem anlegenden
 * Konto. Ist das anlegende Konto der einzige Abgeordnete – der häufigste Fall im
 * Büro eines Abgeordneten –, liefert die Auswahl den gekennzeichneten Solomodus
 * statt einer Sperre; `notes` nennt dann die Kacheln, die leer bleiben. Verweigert
 * wird nur, wenn eine der beiden Rollen ganz fehlt.
 */
export function pickCollaborationMembers(memberships: DemoMembership[], currentUserId?: string): CollaborationMemberPick {
  const idsForRole = (role: string) => [...new Set(memberships
    .filter((membership) => membership.role === role)
    .map((membership) => membership.user_id)
    .filter((userId): userId is string => typeof userId === "string" && userId.length > 0))].sort();

  const deputyCandidates = idsForRole(COLLABORATION_ROLE_DEPUTY);
  // Dieselbe Person zählt nicht als Gegenrolle: Das Szenario braucht zwei Konten.
  const employeeIds = idsForRole(COLLABORATION_ROLE_EMPLOYEE).filter((userId) => !deputyCandidates.includes(userId));
  const currentIsDeputy = currentUserId ? deputyCandidates.includes(currentUserId) : false;
  const otherDeputyIds = currentUserId ? deputyCandidates.filter((userId) => userId !== currentUserId) : deputyCandidates;
  const deputyId = otherDeputyIds[0] ?? (currentIsDeputy ? currentUserId ?? null : deputyCandidates[0]) ?? null;
  const soloDeputy = Boolean(deputyId) && deputyId === currentUserId;

  const missing: string[] = [];
  if (!deputyId) missing.push(`ein aktives Büromitglied mit Rolle „Abgeordneter“`);
  if (employeeIds.length === 0) missing.push(`ein aktives Büromitglied mit Rolle „Mitarbeiter“`);
  const notes = missing.length === 0 && soloDeputy
    ? [COLLABORATION_SOLO_NOTES.deputyQueue, COLLABORATION_SOLO_NOTES.signatureFolder]
    : [];

  return {
    ok: missing.length === 0,
    mode: missing.length === 0 ? (soloDeputy ? "solo-deputy" : "paired") : null,
    deputyId,
    employeeId: employeeIds[0] ?? null,
    missing,
    notes,
  };
}

/** Diese Bereiche haben bewusst keine lokalen Testdaten. */
export const DEMO_EXCLUSIONS = [
  "Chat und Matrix: Nachrichten liegen außerhalb der Büro-Datenbank.",
  "Wissen: Antworten und Prüfverlauf sind auditgeschützt und nicht frei löschbar.",
  "News, Karten und Wahldaten: Inhalte stammen aus externen Quellen bzw. festen Datenbeständen.",
  "Personal und Verwaltungsstammdaten: bewusst geschützte Personaldaten und Konfiguration.",
  "Audit-Protokoll: Einträge bleiben aus Nachvollziehbarkeit erhalten. Trigger-erzeugte In-App-Benachrichtigungen werden dagegen über den serverseitigen, büro- und kontobegrenzten Aufräumweg mit entfernt.",
];

export function demoLabel(label: string): string {
  return `${DEMO_PREFIX}${label}`;
}

/** Storage-Policy des Buckets „documents“ verlangt die Benutzer-ID als ersten Ordner. */
export function demoStoragePath(userId: string, runId: string, fileName: string): string {
  return `${userId}/demo-data/${runId}/${fileName}`;
}

/**
 * Reservierter UUID-Bereich für Demo-Zeilen.
 *
 * Die Domain `de000000-…` ist kein Zufallswert: Die Zustell-Trigger der Datenbank
 * erkennen daran eine Demo-Zeile und reihen weder Push noch E-Mail ein. Nur so
 * lässt sich das serverseitig prüfen, ohne echte Meldungen zu verändern –
 * Meldungen zu realen Zeilen tragen IDs außerhalb dieses Bereichs.
 */
export const DEMO_ENTITY_ID_PREFIX = "de000000-0000-4000-8000-";
const DEMO_ENTITY_ID_PATTERN = /^de000000-0000-4000-8000-[0-9a-f]{12}$/i;

/**
 * Grenzen des reservierten Bereichs für Datenbankabfragen. Beide Werte sind
 * gültige UUIDs; `gte`/`lte` liefern deshalb genau die Demo-Zeilen, auch ohne
 * dass die Seite eine lokale Laufakte besitzt.
 */
export const DEMO_ID_RANGE_START = `${DEMO_ENTITY_ID_PREFIX}000000000000`;
export const DEMO_ID_RANGE_END = `${DEMO_ENTITY_ID_PREFIX}ffffffffffff`;

/**
 * Bereichstabellen ohne eigene `tenant_id`. Sie hängen an einer Elternzeile und
 * werden von deren Büro-Grenze (RLS) mit erfasst; die Erkennung darf deshalb
 * keinen `tenant_id`-Filter setzen.
 */
export const DEMO_TABLES_WITHOUT_TENANT = new Set([
  "task_decision_participants",
  "task_decision_responses",
  "letter_collaborators",
  "meeting_participants",
  "meeting_agenda_items",
  "event_planning_dates",
  "event_planning_speakers",
  "event_planning_contacts",
  "event_planning_checklist_items",
]);

/** Alle Tabellen der Testdaten-Bereiche in Katalogreihenfolge, ohne Doppelte. */
export function demoTableNames(): string[] {
  const seen = new Set<string>();
  const tables: string[] = [];
  for (const area of DEMO_AREAS) {
    for (const table of area.tables) {
      if (seen.has(table)) continue;
      seen.add(table);
      tables.push(table);
    }
  }
  return tables;
}

/**
 * Ordnet eine Tabelle ihrem ersten Fachbereich zu. Gemeinsame Tabellen (etwa
 * `appointments` bei Kalender und Sitzungen) zählen dadurch genau einmal.
 */
export function demoAreaForTable(table: string): DemoAreaId | undefined {
  return DEMO_AREAS.find((area) => area.tables.includes(table))?.id;
}

/**
 * Bereichskennung im UUID-Suffix. Sie hält Zeilen, die sich mehrere Fachbereiche
 * teilen (etwa `appointments`), auch nach einem Browserwechsel beim richtigen
 * Bereich. Die Erkennung fällt für ältere Zeilen ohne Kennung auf die Tabelle zurück.
 */
const DEMO_AREA_TAG_LENGTH = 6;
const DEMO_AREA_TAG_SUFFIX = "de00";
const DEMO_AREA_TAG_BY_ID = new Map<DemoAreaId, string>(
  DEMO_AREAS.map((area, index) => [area.id, `${String(index + 1).padStart(2, "0")}${DEMO_AREA_TAG_SUFFIX}`]),
);
const DEMO_AREA_BY_TAG = new Map([...DEMO_AREA_TAG_BY_ID].map(([areaId, tag]) => [tag, areaId]));

/**
 * Neue Primärschlüssel-ID für eine Demo-Zeile im reservierten Bereich. Mit
 * `areaId` trägt die ID zusätzlich die Bereichskennung (24 Bit Zufall dahinter);
 * ohne Angabe entstehen weiterhin vollständig zufällige Demo-IDs.
 */
export function newDemoEntityId(areaId?: DemoAreaId): string {
  const tag = areaId ? DEMO_AREA_TAG_BY_ID.get(areaId) ?? "" : "";
  const random = crypto.getRandomValues(new Uint8Array(tag ? 3 : 6));
  const suffix = Array.from(random, (value) => value.toString(16).padStart(2, "0")).join("");
  return `${DEMO_ENTITY_ID_PREFIX}${tag}${suffix}`;
}

/** Liest die Bereichskennung einer Demo-ID; ältere IDs ohne Kennung liefern `undefined`. */
export function demoAreaFromEntityId(value: string): DemoAreaId | undefined {
  if (!isDemoEntityId(value)) return undefined;
  const tag = value.slice(DEMO_ENTITY_ID_PREFIX.length, DEMO_ENTITY_ID_PREFIX.length + DEMO_AREA_TAG_LENGTH);
  return DEMO_AREA_BY_TAG.get(tag);
}

/** Erkennt IDs aus dem reservierten Demo-Bereich (Gegenstück zu `is_demo_entity_id` in der Datenbank). */
export function isDemoEntityId(value: string): boolean {
  return DEMO_ENTITY_ID_PATTERN.test(value);
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * IDs, deren trigger-erzeugte Benachrichtigungen zu diesem Lauf gehören.
 * Doppelte Einträge und beschädigte IDs werden nicht an die Server-RPC gegeben.
 */
export function demoNotificationEntityIds(records: Array<{ id: string }>): string[] {
  return [...new Set(records.map((record) => record.id).filter((id) => UUID_PATTERN.test(id)))];
}

/**
 * Zerlegt die IDs eines Laufs in Stapel für den serverseitigen Aufräumweg.
 * Die RPC nimmt höchstens 2.000 IDs je Aufruf an; 500 halten Trockenlauf,
 * Löschen und Nachkontrolle je Stapel kurz.
 */
export function notificationPurgeBatches(records: Array<{ id: string }>, batchSize = 500): string[][] {
  const size = Math.max(1, Math.floor(batchSize));
  const ids = demoNotificationEntityIds(records);
  const batches: string[][] = [];
  for (let start = 0; start < ids.length; start += size) batches.push(ids.slice(start, start + size));
  return batches;
}

export interface DemoRunLike {
  areaId: string;
  records: Array<unknown>;
  storageObjects: Array<unknown>;
  notes?: string[];
}

export interface DemoAreaSummary {
  area: DemoArea;
  runs: number;
  records: number;
  files: number;
  populated: boolean;
  /** Einschränkungen des Laufs, z. B. Kacheln, die leer bleiben. */
  notes: string[];
}

/** Fasst die lokal aufgezeichneten Läufe je Bereich zusammen. */
export function summarizeRuns(runs: DemoRunLike[]): DemoAreaSummary[] {
  return DEMO_AREAS.map((area) => {
    const scoped = runs.filter((run) => run.areaId === area.id);
    const records = scoped.reduce((sum, run) => sum + run.records.length, 0);
    const files = scoped.reduce((sum, run) => sum + run.storageObjects.length, 0);
    const notes = [...new Set(scoped.flatMap((run) => run.notes ?? []))];
    // Auch ein noch leerer Lauf gilt als befüllt: Sonst ließe sich ein
    // abgebrochener Anlauf ohne Datensätze nicht mehr über die Kachel löschen.
    return { area, runs: scoped.length, records, files, populated: scoped.length > 0, notes };
  });
}

/** Bereiche, für die noch kein aufgezeichneter Lauf existiert. */
export function missingAreaIds(runs: DemoRunLike[]): DemoAreaId[] {
  const populated = new Set(runs.map((run) => run.areaId));
  return DEMO_AREAS.filter((area) => !populated.has(area.id)).map((area) => area.id);
}

/**
 * Löscht in umgekehrter Anlage-Reihenfolge. Alle Seeds legen Eltern vor Kindern
 * an; dadurch werden abhängige Zeilen zuerst entfernt, ohne eine zweite,
 * pflegebedürftige Tabellenrangfolge zu benötigen.
 */
export function cleanupSequence<T>(records: T[]): T[] {
  return [...records].reverse();
}

export function isDemoAreaId(value: string): value is DemoAreaId {
  return DEMO_AREA_BY_ID.has(value as DemoAreaId);
}
