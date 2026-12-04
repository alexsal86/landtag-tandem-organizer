import { shiftDayKey } from "./daySlipNavigation";
import { isDayKey, toDayKey } from "./dayslipTypes";

export type DaySlipShortcutKind = "task" | "note" | "decision";

export type DaySlipAssignee = { id: string; name: string };

export type ParsedDaySlipLine = {
  /** Triage target typed at the line start; undefined keeps the line for manual triage. */
  kind?: DaySlipShortcutKind;
  /** Text without shortcut tokens — used as the title of the created object. */
  text: string;
  /** Person the line is delegated to; her sheet carries the resulting task. */
  person?: DaySlipAssignee;
  /** Due date as YYYY-MM-DD (from `>date` or from a delegation). */
  dueDate?: string;
  /** Day the line is pushed to, typed as `@Fr` or `@12.12.`. */
  moveToDay?: string;
  /** Appointment time the line is hung on, typed as `14:30`. */
  appointmentTime?: string;
};

export const SHORTCUT_HELP = [
  { marker: "+ Aufgabe", description: "Beim Abschluss als Aufgabe vormerken" },
  { marker: "~ Notiz", description: "Beim Abschluss als Notiz vormerken" },
  { marker: "? Entscheidung", description: "Beim Abschluss als Entscheidung vormerken" },
  { marker: "@Name", description: "An eine Person delegieren – erscheint auf deren Zettel" },
  { marker: "@Fr / @12.12.", description: "Zeile auf diesen Tag schieben" },
  { marker: "14:30", description: "Zeile an den Termin um 14:30 hängen" },
  { marker: ">3.3.", description: "Fälligkeit setzen (auch >morgen, >2026-12-01, >+3)" },
] as const;

const TARGET_MARKERS: Record<string, DaySlipShortcutKind> = {
  "+": "task",
  "~": "note",
  "?": "decision",
};

const RELATIVE_DAYS: Record<string, number> = {
  heute: 0,
  morgen: 1,
  "übermorgen": 2,
  uebermorgen: 2,
};

/** `getDay()` der Wochentagsnamen, damit `@Fr` und `@Freitag` dasselbe bedeuten. */
const WEEKDAYS: Record<string, number> = {
  so: 0,
  sonntag: 0,
  mo: 1,
  montag: 1,
  di: 2,
  dienstag: 2,
  mi: 3,
  mittwoch: 3,
  do: 4,
  donnerstag: 4,
  fr: 5,
  freitag: 5,
  sa: 6,
  samstag: 6,
};

const normalizeName = (value: string) => value.trim().toLocaleLowerCase("de-DE");

/** Exact name first, then an unambiguous prefix — two people named "Müller" stay unresolved. */
export function matchAssignee(name: string, users: DaySlipAssignee[]): DaySlipAssignee | undefined {
  const needle = normalizeName(name);
  if (!needle) return undefined;
  const exact = users.filter(user => normalizeName(user.name) === needle);
  if (exact.length === 1) return exact[0];
  const prefixed = users.filter(user => normalizeName(user.name).startsWith(needle));
  return prefixed.length === 1 ? prefixed[0] : undefined;
}

function asDayKey(year: number, month: number, day: number): string | undefined {
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return undefined;
  return toDayKey(date);
}

/**
 * Accepts the compact forms people actually type: heute/morgen/übermorgen, +N days,
 * YYYY-MM-DD and DD.MM. (year inferred as the next occurrence) or DD.MM.YYYY.
 */
export function parseDueDate(token: string, todayKey: string): string | undefined {
  const value = token.trim().toLocaleLowerCase("de-DE");
  if (!value) return undefined;
  if (value in RELATIVE_DAYS) return shiftDayKey(todayKey, RELATIVE_DAYS[value]);
  const relative = value.match(/^\+(\d{1,3})$/);
  if (relative) return shiftDayKey(todayKey, Number(relative[1]));
  if (isDayKey(value)) return asDayKey(Number(value.slice(0, 4)), Number(value.slice(5, 7)), Number(value.slice(8, 10)));

  const german = value.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})?$/);
  if (!german) return undefined;
  const day = Number(german[1]);
  const month = Number(german[2]);
  if (german[3]) return asDayKey(Number(german[3]), month, day);

  const year = Number(todayKey.slice(0, 4));
  const sameYear = asDayKey(year, month, day) ?? asDayKey(year + 1, month, day);
  if (!sameYear) return undefined;
  return sameYear < todayKey ? asDayKey(year + 1, month, day) ?? asDayKey(year + 2, month, day) : sameYear;
}

/** The next occurrence of that weekday: today itself counts as next week, so `@Fr` really pushes. */
export function nextWeekdayKey(todayKey: string, weekday: number): string {
  const today = new Date(`${todayKey}T12:00:00`);
  const ahead = ((weekday - today.getDay() + 7) % 7) || 7;
  return shiftDayKey(todayKey, ahead);
}

/** `14:30` and `9:05` name an appointment time; everything else stays text. */
export function parseAppointmentTime(token: string): string | undefined {
  const match = token.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return undefined;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return undefined;
  return `${String(hours).padStart(2, "0")}:${match[2]}`;
}

type DirectiveOptions = { todayKey: string; users?: DaySlipAssignee[] };

/**
 * One in-line directive per line: @weekday/@date push the line to that day, @Name
 * delegates it, and HH:MM hangs it on an appointment. Weekdays win over namesakes
 * (`@Fr` is Friday; a person is addressed by the unambiguous name), and a second
 * directive stays text — the same way a second person or date stays text.
 */
function parseDirective(
  token: string,
  options: DirectiveOptions,
): { moveToDay?: string; appointmentTime?: string; person?: DaySlipAssignee } | null {
  if (token.length > 1 && token.startsWith("@")) {
    const value = token.slice(1);
    const weekday = WEEKDAYS[value.toLocaleLowerCase("de-DE")];
    if (weekday !== undefined) return { moveToDay: nextWeekdayKey(options.todayKey, weekday) };
    const day = parseDueDate(value, options.todayKey);
    // Auf den eigenen Tag schieben wäre ein stiller No-Op: Die Zeile bleibt hier.
    if (day && day > options.todayKey) return { moveToDay: day };
    const person = matchAssignee(value, options.users ?? []);
    return person ? { person } : null;
  }
  const appointmentTime = parseAppointmentTime(token);
  return appointmentTime ? { appointmentTime } : null;
}

/**
 * Reads line shortcuts without changing the sheet: a leading +, ~ or ? names the triage
 * target; anywhere in the line @weekday/@date push it to a day, HH:MM hangs it on an
 * appointment and @Name delegates it. A marker needs a following space, so phone
 * numbers such as "+49 30 …" keep their meaning. Without a recognised shortcut the
 * line stays byte-for-byte as typed.
 */
export function parseDaySlipLine(
  raw: string,
  options: DirectiveOptions,
): ParsedDaySlipLine {
  const original = raw.trim();
  let rest = original;
  let kind: DaySlipShortcutKind | undefined;

  const marker = rest.match(/^([+~?])(?:\s+|$)/);
  if (marker) {
    kind = TARGET_MARKERS[marker[1]];
    rest = rest.slice(marker[0].length).trim();
  }

  const kept: string[] = [];
  let person: DaySlipAssignee | undefined;
  let dueDate: string | undefined;
  let moveToDay: string | undefined;
  let appointmentTime: string | undefined;
  let consumed = Boolean(kind);
  for (const token of rest ? rest.split(/\s+/) : []) {
    // `>date` refines tasks; on notes and decisions it stays part of the text.
    if (kind === "task" && !dueDate && token.length > 1 && token.startsWith(">")) {
      const parsed = parseDueDate(token.slice(1), options.todayKey);
      if (parsed) { dueDate = parsed; consumed = true; continue; }
    }
    if (!moveToDay && !person && !appointmentTime) {
      const directive = parseDirective(token, options);
      if (directive?.moveToDay) { moveToDay = directive.moveToDay; consumed = true; continue; }
      if (directive?.person) { person = directive.person; consumed = true; continue; }
      if (directive?.appointmentTime) { appointmentTime = directive.appointmentTime; consumed = true; continue; }
    }
    kept.push(token);
  }

  return consumed
    ? {
      ...(kind ? { kind } : {}),
      text: kept.join(" ").trim(),
      ...(person ? { person } : {}),
      ...(dueDate ? { dueDate } : {}),
      ...(moveToDay ? { moveToDay } : {}),
      ...(appointmentTime ? { appointmentTime } : {}),
    }
    : { text: original, person, dueDate };
}
