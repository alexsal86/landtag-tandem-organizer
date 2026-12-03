import type { DaySlipLineSource } from "@/components/lexical/DaySlipLineNode";

// ─── Types ───────────────────────────────────────────────────────────────────

export type ResolveTarget = "note" | "task" | "decision" | "archived" | "snoozed";

export interface DaySlipDayData {
  /** Schemafassung des gespeicherten Dokuments; fehlend = Fassung 1 (vor der Konsolidierung). */
  schemaVersion?: number;
  /** Inhalt und Reihenfolge: die eine Inhaltswahrheit. `data-line-id` trägt die Identität. */
  html: string;
  /** Immer aus `html` abgeleitet (`plainTextFromHtml`), nie eigenständig gepflegt. */
  plainText: string;
  /** Reiner Editor-Cache; nur erhalten, solange er zeilengleich zum HTML ist. */
  nodes?: string;
  struckLines?: string[];
  struckLineIds?: string[];
  resolved?: ResolvedItem[];
  sources?: Record<string, DaySlipSource>;
  /** Zeilen, die der Zustandsabgleich selbst abgehakt hat; nur diese nimmt er bei Wiedereröffnung zurück. */
  linkSyncedDone?: string[];
  carriedTo?: Record<string, string>;
  /**
   * Wie oft eine Zeile bereits mitgenommen wurde, je Zeilen-ID. Der Zähler wandert
   * bei jeder Übernahme mit und macht alte Punkte sichtbar („Noch aktuell?“).
   */
  carryCount?: Record<string, number>;
  /** Dauerhafte Antwort auf „Noch aktuell?“ („Ja, bleibt“); gesetzt = an diesem Tag nicht erneut fragen. */
  agePromptAnsweredAt?: string;
  completedAt?: string;
  recurringInjected?: boolean;
  weekPlanInjected?: boolean;
  deadlinesInjected?: boolean;
  deadlineLineMap?: Record<string, string>;
  lineTimestamps?: Record<string, { addedAt: string; checkedAt?: string }>;
  dayMood?: 1 | 2 | 3 | 4 | 5;
  /** Weekday template decision for this day is done (inserted or deliberately nothing); never applied again. */
  dayTemplateInjected?: boolean;
}

/** nextActionLabel: line mirrors a case's "next step"; striking it clears that step if still unchanged. */
export type DaySlipSource = DaySlipLineSource;
export type TaskOptions = { assignedTo?: string; dueDate?: string };
export type ResolvedItem = { lineId: string; text: string; target: ResolveTarget; persisted?: boolean; entityId?: string; snoozeUntil?: string; /** Freier Grund der Wiedervorlage; erscheint beim Fälligwerden und im Zeilenverlauf. */ snoozeNote?: string; taskOptions?: TaskOptions; error?: string };
export type DaySlipStore = Record<string, DaySlipDayData>;
export type DaySlipLineEntry = {
  id: string;
  text: string;
  /** 1..3 = Unterpunkt der Zeile davor (Tab/Shift+Tab), fehlend = eigene Zeile. */
  indent?: number;
};
export type CarryLine = DaySlipLineEntry & { sourceDayKey: string; source?: DaySlipSource };

export interface WeekPlan {
  weekStartKey: string;
  applied: boolean;
  dismissed: boolean;
  days: Record<string, string[]>;
}

export type WeekdayTemplates = Partial<Record<(typeof WEEK_DAYS)[number], string>>;

export interface DaySlipSettings {
  recurringItems: RecurringTemplate[];
  dayTemplates: DayTemplate[];
  weekdayTemplates: WeekdayTemplates;
  weekPlan: WeekPlan | null;
}

export type RecurringTemplate = {
  id: string;
  text: string;
  weekday: (typeof WEEK_DAYS)[number];
};

export type ResolveExportItem = {
  sourceDayKey: string;
  lineId: string;
  text: string;
  target: Exclude<ResolveTarget, "archived" | "snoozed">;
  createdAt: string;
};

export type DayTemplate = {
  id: string;
  name: string;
  lines: string[];
};

// ─── Constants ───────────────────────────────────────────────────────────────

export const STORAGE_KEY = "day-slip-v2";
export const RECURRING_STORAGE_KEY = "day-slip-recurring-v2";
export const DAY_TEMPLATE_STORAGE_KEY = "day-slip-day-templates-v1";
export const RESOLVE_EXPORT_KEY = "day-slip-resolve-export-v1";
export const SAVE_DEBOUNCE_MS = 400;

export const WEEK_DAYS = ["all", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"] as const;

export const WEEK_DAY_LABELS: Record<(typeof WEEK_DAYS)[number], string> = {
  all: "Jeden Tag",
  monday: "Montag",
  tuesday: "Dienstag",
  wednesday: "Mittwoch",
  thursday: "Donnerstag",
  friday: "Freitag",
  saturday: "Samstag",
  sunday: "Sonntag",
};

export const DEFAULT_WEEKDAY_TEMPLATES: WeekdayTemplates = {
  tuesday: "plenary-day",
  thursday: "committee-day",
};

export const DEFAULT_DAY_TEMPLATES: DayTemplate[] = [
  {
    id: "plenary-day",
    name: "Plenar-/Sitzungstag",
    lines: [
      "--- 1) Vor Start ---",
      "!! Tagesordnung + Redebeiträge final prüfen",
      "Mappen/Links für Sitzung und Team bereitstellen",
      "--- 2) Während der Sitzung ---",
      "! Offene Fragen + Zusagen live notieren",
      "Beschlüsse inkl. Fristen protokollieren",
      "--- 3) Direkt danach ---",
      "Aufgaben an zuständige Personen verteilen",
      "Follow-ups in Kalender/Taskliste eintragen",
    ],
  },
  {
    id: "committee-day",
    name: "Ausschusstag",
    lines: [
      "--- 1) Vorbereitung ---",
      "Einladung, Unterlagen und Stellungnahmen querlesen",
      "!! Kritische Nachfragen + Kernbotschaften formulieren",
      "--- 2) Termin ---",
      "Fragen, Antworten und nächste Schritte mitschreiben",
      "Stakeholder mit Bezug markieren",
      "--- 3) Nachbereitung ---",
      "Beschlusslage intern kurz zusammenfassen",
      "Offene Punkte an Fachreferate übergeben",
    ],
  },
  {
    id: "district-day",
    name: "Wahlkreis-/Bürgersprechstunden-Tag",
    lines: [
      "--- 1) Vorbereitung ---",
      "Termine + Anfahrten gegenprüfen",
      "Bürgeranliegen nach Dringlichkeit sortieren",
      "--- 2) Vor Ort ---",
      "! Zusagen realistisch und konkret festhalten",
      "Rückruf-/Antwortfristen direkt notieren",
      "--- 3) Nachbereitung ---",
      "Anliegen in Aufgaben überführen",
      "Status-Update für Team/Assistenz senden",
    ],
  },
  {
    id: "homeoffice-day",
    name: "Homeoffice-Tag",
    lines: [
      "--- 1) Fokusblöcke ---",
      "!! Wichtigste Aufgabe des Tages (MIT)",
      "! E-Mails nur um 11:00 und 16:00",
      "--- 2) Kommunikation ---",
      "Jour fixe vorbereiten",
      "Rückrufe und Nachrichten abarbeiten",
      "--- 3) Tagesabschluss ---",
      "Ergebnisse dokumentieren",
      "Top-3 für morgen festlegen",
    ],
  },
];

// ─── Helpers ─────────────────────────────────────────────────────────────────

export const isDayKey = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);

export const toDayKey = (date: Date) => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

export const formatDate = (dayKey: string) => {
  const date = new Date(`${dayKey}T12:00:00`);
  return new Intl.DateTimeFormat("de-DE", {
    weekday: "long",
    day: "2-digit",
    month: "long",
    year: "numeric",
  }).format(date);
};

export const stripHtml = (html: string) => {
  const doc = new DOMParser().parseFromString(html, "text/html");
  return Array.from(doc.body.children).map(node => node.textContent ?? "").join("\n").trim();
};

export const normalizeRuleMarker = (text: string) =>
  text.replace(/[‐‑‒–—―−]/g, "-").replace(/[\u200B-\u200D\uFEFF]/g, "").replace(/\u00A0/g, " ").replace(/\s+/g, "").trim();

export const normalizeLineText = (text: string) => text.replace(/\s+/g, " ").trim();

export const isRuleLine = (text: string) => /^[-_]{3,}$/.test(normalizeRuleMarker(text)) || parseRuleLine(text).isRule;

export const parseRuleLine = (text: string): { isRule: boolean; label?: string } => {
  const trimmed = text.trim();
  const match = trimmed.match(/^[-–—―−_]{3,}\s*(.*)$/);
  if (!match) return { isRule: false };
  const label = match[1]?.replace(/\s*[-–—―−_]{3,}\s*$/, "").trim();
  return { isRule: true, label: label || undefined };
};

export const escapeHtml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#039;");

export const sourceAttrs = (source?: DaySlipSource) => source
  ? ` data-source-type="${escapeHtml(source.type)}" data-source-id="${escapeHtml(source.id)}"${source.nextActionLabel ? ` data-source-label="${escapeHtml(source.nextActionLabel)}"` : ""}${source.completeTask ? ' data-complete-task="true"' : ""}${source.reminderDay ? ` data-reminder-day="${escapeHtml(source.reminderDay)}"` : ""}${source.reminderText ? ` data-reminder-text="${escapeHtml(source.reminderText)}"` : ""}`
  : "";

export const toParagraphHtml = (entry: DaySlipLineEntry & { source?: DaySlipSource }) =>
  `<p data-line-id="${escapeHtml(entry.id)}"${entry.indent && entry.indent > 0 ? ` data-indent="${Math.min(entry.indent, 3)}"` : ""}${sourceAttrs(entry.source)}>${escapeHtml(entry.text)}</p>`;

export const toRuleHtml = (label?: string) => {
  const safeLabel = label ? escapeHtml(label) : "";
  return `<div class="labeled-hr" data-label="${safeLabel}"></div>`;
};

export const extractLinesFromHtml = (html: string): DaySlipLineEntry[] => {
  if (!html.trim()) return [];
  const parser = new DOMParser();
  const dom = parser.parseFromString(html, "text/html");
  return Array.from(dom.querySelectorAll("p"))
    .map((p) => {
      const indent = Number(p.dataset.indent);
      return {
        id: p.dataset.lineId || crypto.randomUUID(),
        text: (p.textContent ?? "").trim(),
        ...(Number.isInteger(indent) && indent > 0 ? { indent: Math.min(indent, 3) } : {}),
      };
    })
    .filter((line) => line.text.length > 0 && !isRuleLine(line.text));
};

export const weekdayKey = (date: Date): (typeof WEEK_DAYS)[number] => {
  const idx = date.getDay();
  if (idx === 0) return "sunday";
  if (idx === 1) return "monday";
  if (idx === 2) return "tuesday";
  if (idx === 3) return "wednesday";
  if (idx === 4) return "thursday";
  if (idx === 5) return "friday";
  return "saturday";
};

export const weekdayOfDayKey = (dayKey: string): (typeof WEEK_DAYS)[number] => weekdayKey(new Date(`${dayKey}T12:00:00`));

export const COMMITTEE_TEMPLATE_ID = "committee-day";

/** Nur Typ/Kategorie und deren Bezeichnung – der frei formulierte Titel zählt nie („Rücksprache Ausschuss“ bleibt eine Besprechung). */
export const appointmentTypeLabels = (events: Array<{ type: string; categoryLabel?: string }>): string[] =>
  events
    .flatMap(event => [event.type, event.categoryLabel])
    .filter((label): label is string => Boolean(label));

/** Ein Ausschuss-Termin trägt „Ausschuss“ in der Terminkategorie; Plenartage zählen nicht. */
export const isCommitteeAppointment = (label: string) =>
  /ausschuss/i.test(label) && !/plenar/i.test(label);

/** Die Ausschuss-Vorlage: die bekannte ID oder eine selbst umbenannte Vorlage mit Ausschuss im Namen. */
export const committeeTemplateFor = (templates: DayTemplate[]): DayTemplate | undefined =>
  templates.find(template => template.id === COMMITTEE_TEMPLATE_ID)
  ?? templates.find(template => isCommitteeAppointment(template.name));

/**
 * Die Vorlage des Tages. Steht im Kalender ein Termin vom Typ Ausschuss, gilt die
 * Ausschuss-Vorlage – auch an einem Dienstag mit Plenartag-Vorlage; sonst entscheidet
 * die Wochentag-Zuordnung. Ohne Ausschuss-Vorlage bleibt es beim Wochentag.
 */
export const templateForDayKey = (
  dayKey: string,
  templates: DayTemplate[],
  weekdayTemplates: WeekdayTemplates,
  appointmentLabels: string[] = [],
): DayTemplate | undefined => {
  if (appointmentLabels.some(isCommitteeAppointment)) {
    const committee = committeeTemplateFor(templates);
    if (committee) return committee;
  }
  const id = weekdayTemplates[weekdayOfDayKey(dayKey)];
  return id ? templates.find(template => template.id === id) : undefined;
};

export const formatTimeStamp = (iso?: string) => {
  if (!iso) return "—";
  return new Date(iso).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
};

export const normalizeWeekdayTemplates = (value: unknown, templates: DayTemplate[]): WeekdayTemplates => {
  const known = new Set(templates.map(template => template.id));
  const source = value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
  // Settings from before the weekday mapping keep the domain default (Dienstag Plenum, Donnerstag Ausschuss).
  if (!source) return Object.fromEntries(Object.entries(DEFAULT_WEEKDAY_TEMPLATES).filter(([, id]) => known.has(id))) as WeekdayTemplates;
  const result: WeekdayTemplates = {};
  for (const day of WEEK_DAYS) {
    if (day === "all") continue;
    const id = source[day];
    if (typeof id === "string" && known.has(id)) result[day] = id;
  }
  return result;
};

export const normalizeDayTemplates = (value: unknown): DayTemplate[] => {
  if (!Array.isArray(value)) return DEFAULT_DAY_TEMPLATES;
  const normalized = value
    .map((entry, index) => {
      if (!entry || typeof entry !== "object") return null;
      const candidate = entry as Partial<DayTemplate> & { content?: string[] | string };
      const name = typeof candidate.name === "string" ? candidate.name.trim() : "";
      if (!name) return null;
      const rawLines = Array.isArray(candidate.lines) ? candidate.lines : Array.isArray(candidate.content) ? candidate.content : typeof candidate.content === "string" ? candidate.content.split("\n") : [];
      const lines = rawLines.map((line) => (typeof line === "string" ? line.trim() : "")).filter(Boolean);
      if (lines.length === 0) return null;
      return { id: typeof candidate.id === "string" && candidate.id.trim() ? candidate.id : `template-${index}-${crypto.randomUUID()}`, name, lines };
    })
    .filter((template): template is DayTemplate => Boolean(template));
  return normalized.length > 0 ? normalized : DEFAULT_DAY_TEMPLATES;
};
