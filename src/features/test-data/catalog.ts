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
  | "redaktion";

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
    | "redaktion";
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
];

export const DEMO_AREA_BY_ID = new Map(DEMO_AREAS.map((area) => [area.id, area]));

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

/** Neue Primärschlüssel-ID für eine Demo-Zeile (48 Bit Zufall im reservierten Bereich). */
export function newDemoEntityId(): string {
  const random = crypto.getRandomValues(new Uint8Array(6));
  const suffix = Array.from(random, (value) => value.toString(16).padStart(2, "0")).join("");
  return `${DEMO_ENTITY_ID_PREFIX}${suffix}`;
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
}

export interface DemoAreaSummary {
  area: DemoArea;
  runs: number;
  records: number;
  files: number;
  populated: boolean;
}

/** Fasst die lokal aufgezeichneten Läufe je Bereich zusammen. */
export function summarizeRuns(runs: DemoRunLike[]): DemoAreaSummary[] {
  return DEMO_AREAS.map((area) => {
    const scoped = runs.filter((run) => run.areaId === area.id);
    const records = scoped.reduce((sum, run) => sum + run.records.length, 0);
    const files = scoped.reduce((sum, run) => sum + run.storageObjects.length, 0);
    // Auch ein noch leerer Lauf gilt als befüllt: Sonst ließe sich ein
    // abgebrochener Anlauf ohne Datensätze nicht mehr über die Kachel löschen.
    return { area, runs: scoped.length, records, files, populated: scoped.length > 0 };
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
