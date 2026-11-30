import { berlinClock, berlinDateShort, berlinDateTimeToInstant, berlinDayKey, shiftBerlinDay, berlinStartOfDay } from "@/utils/berlinDate";

export type Deadline = { at: number; day: string; timed: boolean; label: string };

/** Vorlauf, in dem eine Frist als unmittelbar bevorstehend gilt. */
export const SOON_DAYS = 2;

/**
 * Einheitliches Fristband für alle Dokument- und Vorgangsarten: heute/überfällig,
 * bis übermorgen oder später. Die Objektart darf das Band nicht verändern, nur
 * zusätzliche Signale wie Dringlichkeit oder eine offene Freigabe dürfen davorstehen.
 */
export function deadlineRank(due: Deadline | undefined, today: string): 0 | 4 | 7 {
  if (!due) return 7;
  if (due.day <= today) return 0;
  if (due.day <= shiftBerlinDay(today, SOON_DAYS)) return 4;
  return 7;
}

/**
 * Liest eine gespeicherte Frist als Berliner Kalendertag oder Zeitpunkt. Reine Datumsangaben
 * enden am Berliner Tagesende; ungültige Angaben erzeugen bewusst keine Ersatzfrist.
 */
export function readPriorityDeadline(value: string | null | undefined, label: string, dateField?: "berlin" | "task"): Deadline | undefined {
  if (!value) return;
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const storedAsUtcDate = dateField === "task" && /^\d{4}-\d{2}-\d{2}T00:00:00(?:\.0+)?(?:Z|\+00:00)$/.test(value);
  if (!dateOnly && !/(?:Z|[+-]\d{2}:\d{2})$/i.test(value)) return;
  const day = value.slice(0, 10);
  const dayAnchor = new Date(`${day}T00:00:00Z`);
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed) || !Number.isFinite(dayAnchor.getTime()) || dayAnchor.toISOString().slice(0, 10) !== day) return;
  const date = new Date(parsed);
  const berlinDay = berlinDayKey(date);
  const storedAsBerlinDate = dateField && berlinStartOfDay(date).getTime() === parsed;
  if (dateOnly || storedAsUtcDate || storedAsBerlinDate) {
    const calendarDay = dateOnly || storedAsUtcDate ? day : berlinDay;
    const at = berlinDateTimeToInstant(shiftBerlinDay(calendarDay, 1) + "T00:00").getTime() - 1;
    return { at, day: calendarDay, timed: false, label };
  }
  return { at: parsed, day: berlinDay, timed: true, label };
}

export function earliest(a?: Deadline, b?: Deadline) {
  return a && b ? (a.at <= b.at ? a : b) : a ?? b;
}

export function deadlineReason(due: Deadline, now: Date) {
  const today = berlinDayKey(now);
  const date = due.day === today ? "heute" : due.day === shiftBerlinDay(today, 1) ? "morgen"
    : due.day === shiftBerlinDay(today, 2) ? "übermorgen" : berlinDateShort(new Date(due.at));
  const time = due.timed ? `, ${berlinClock(new Date(due.at))} Uhr` : "";
  return due.at < now.getTime() ? `${due.label} überfällig · ${date}${time}` : `${due.label} ${date}${time}`;
}
