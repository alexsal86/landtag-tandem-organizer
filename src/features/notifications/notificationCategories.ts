import {
  BarChart3,
  Calendar,
  CheckCheck,
  ClipboardList,
  Clock,
  FileText,
  GraduationCap,
  Handshake,
  MapPin,
  MessageSquare,
  Newspaper,
  Settings,
  StickyNote,
  Users,
  UsersRound,
  type LucideIcon,
} from "lucide-react";

/**
 * Fachbereiche der In-App-Meldungen. Die Schlüssel entsprechen den
 * Anzeige-Gruppen der Benachrichtigungseinstellungen und dem
 * `notification_types.category`-Wert der Datenbank.
 */
export const NOTIFICATION_CATEGORIES = [
  "tasks",
  "decisions",
  "cases",
  "calendar",
  "messages",
  "documents",
  "knowledge",
  "meetings",
  "employee",
  "time",
  "notes",
  "polls",
  "planning",
  "editorial",
  "team",
  "system",
] as const;

export type NotificationCategory = typeof NOTIFICATION_CATEGORIES[number];

export interface NotificationCategoryMeta {
  /** Gruppenlabel der Einstellungsseite (Plural). */
  label: string;
  /** Kurzlabel im Toast (Singular). */
  toastLabel: string;
  icon: LucideIcon;
  order: number;
}

export const NOTIFICATION_CATEGORY_META: Record<NotificationCategory, NotificationCategoryMeta> = {
  tasks: { label: "Aufgaben", toastLabel: "Aufgabe", icon: CheckCheck, order: 1 },
  decisions: { label: "Entscheidungen", toastLabel: "Entscheidung", icon: Handshake, order: 2 },
  cases: { label: "Vorgänge", toastLabel: "Vorgang", icon: ClipboardList, order: 3 },
  calendar: { label: "Termine & Kalender", toastLabel: "Termin", icon: Calendar, order: 4 },
  messages: { label: "Nachrichten", toastLabel: "Nachricht", icon: MessageSquare, order: 5 },
  documents: { label: "Dokumente & Briefe", toastLabel: "Dokument", icon: FileText, order: 6 },
  knowledge: { label: "Wissen: Fragen und Antworten", toastLabel: "Wissen", icon: GraduationCap, order: 7 },
  meetings: { label: "Jour fixe", toastLabel: "Jour fixe", icon: Users, order: 8 },
  employee: { label: "Mitarbeiter", toastLabel: "Mitarbeiter", icon: UsersRound, order: 9 },
  time: { label: "Zeiterfassung", toastLabel: "Zeiterfassung", icon: Clock, order: 10 },
  notes: { label: "Notizen", toastLabel: "Notiz", icon: StickyNote, order: 11 },
  polls: { label: "Abstimmungen", toastLabel: "Abstimmung", icon: BarChart3, order: 12 },
  planning: { label: "Veranstaltungsplanung", toastLabel: "Veranstaltung", icon: MapPin, order: 13 },
  editorial: { label: "Redaktion", toastLabel: "Redaktion", icon: Newspaper, order: 14 },
  team: { label: "Team", toastLabel: "Team", icon: UsersRound, order: 15 },
  system: { label: "System", toastLabel: "System", icon: Settings, order: 16 },
};

/** Präfixe der Meldungstypen, in Prüfreihenfolge (spezifische zuerst). */
const TYPE_PREFIX_CATEGORIES: ReadonlyArray<readonly [string, NotificationCategory]> = [
  ["task_decision_", "decisions"],
  ["decision_", "decisions"],
  ["task_", "tasks"],
  ["appointment_", "calendar"],
  ["calendar_", "calendar"],
  ["meeting_", "meetings"],
  ["message_", "messages"],
  ["letter_", "documents"],
  ["document_", "documents"],
  ["case_", "cases"],
  ["poll_", "polls"],
  ["note_", "notes"],
  ["knowledge_", "knowledge"],
  ["employee_", "employee"],
  ["leave_request_", "employee"],
  ["sick_leave_", "employee"],
  ["vacation_", "employee"],
  ["time_", "time"],
  ["planning_", "planning"],
  ["press_", "editorial"],
  ["social_", "editorial"],
  ["team_", "team"],
];

/** Einzelne Typen, deren Name den Fachbereich nicht verrät. */
const TYPE_CATEGORIES: Readonly<Record<string, NotificationCategory>> = {
  budget_exceeded: "system",
  system_update: "system",
};

export const isNotificationCategory = (value: unknown): value is NotificationCategory =>
  typeof value === "string" && (NOTIFICATION_CATEGORIES as readonly string[]).includes(value);

/**
 * Ordnet eine Meldung ihrem Fachbereich zu. Die in der Datenbank gepflegte
 * Kategorie hat Vorrang; fehlt oder widerspricht sie, entscheidet der Typname,
 * zuletzt bleibt „System“ als neutraler Auffangbereich.
 */
export const resolveNotificationCategory = (
  typeName?: string | null,
  storedCategory?: string | null,
): NotificationCategory => {
  if (isNotificationCategory(storedCategory)) return storedCategory;

  const type = (typeName ?? "").trim().toLowerCase();
  if (!type) return "system";
  if (TYPE_CATEGORIES[type]) return TYPE_CATEGORIES[type];

  for (const [prefix, category] of TYPE_PREFIX_CATEGORIES) {
    if (type.startsWith(prefix)) return category;
  }
  return "system";
};

/** Gemeinsame CSS-Klasse für Toast-Kennzeichnung (Farbton je Fachbereich). */
export const toastCategoryClassName = (category: NotificationCategory): string =>
  `toast-category-${category}`;
