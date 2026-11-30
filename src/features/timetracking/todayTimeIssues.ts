/**
 * Tatsächlich klärungsbedürftige oder unvollständige Arbeitszeiterfassungen des
 * zuständigen Mitarbeiters: offene Einträge ohne Ende, fehlende Ruhepausen nach ArbZG,
 * unklare (null Minuten) Einträge und – zusammengefasst – fehlende Arbeitstage.
 *
 * Bewusst keine tägliche Einzelerinnerung: Tage ohne Eintrag werden erst ab der
 * bestehenden Schwelle (drei Arbeitstage) als ein zusammengefasster Hinweis gemeldet,
 * und heute laufende Einträge sind kein Klärungsfall. Reine Regeln für „Heute zuerst“,
 * UI und Selbsttest.
 */
import { berlinDayKey, shiftBerlinDay } from "@/utils/berlinDate";
import { summarizeArbzgDay, type ArbzgEntryLike } from "./arbzg";

export interface TimeEntryLike extends ArbzgEntryLike {
  id: string;
  work_date: string;
  minutes?: number | null;
}

export interface TimeTrackingOptions {
  today?: Date;
  /** Feiertage als Berliner Kalendertage (`YYYY-MM-DD`). */
  holidays?: ReadonlySet<string>;
  /** Genehmigte Abwesenheiten als Berliner Kalendertage. */
  absences?: ReadonlySet<string>;
  /** Arbeitstage Montag bis Sonntag; Standard ist Montag bis Freitag. */
  workdays?: readonly boolean[];
  employmentStartDate?: string | null;
  lookbackDays?: number;
  /** Ab so vielen fehlenden Arbeitstagen ein zusammengefasster Hinweis. */
  gapThreshold?: number;
}

export type TimeIssueKind = "open" | "pause" | "zero" | "gap";

export interface TimeIssue {
  /** Tag des Klärungsfalls; beim Sammelhinweis der älteste fehlende Tag. */
  date: string;
  kind: TimeIssueKind;
  openCount?: number;
  missingPauseMinutes?: number;
  missingDays?: number;
}

const DEFAULT_WORKDAYS = [true, true, true, true, true, false, false] as const;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/** Montag = 0 … Sonntag = 6 für einen Kalendertag. */
const weekdayIndex = (day: string): number => {
  const date = new Date(`${day}T12:00:00Z`);
  return (date.getUTCDay() + 6) % 7;
};

export function timeTrackingIssues(
  entries: readonly TimeEntryLike[],
  options: TimeTrackingOptions = {},
): TimeIssue[] {
  const today = options.today ?? new Date();
  const todayKey = berlinDayKey(today);
  const workdays = options.workdays ?? DEFAULT_WORKDAYS;
  const holidays = options.holidays ?? new Set<string>();
  const absences = options.absences ?? new Set<string>();
  const lookbackDays = options.lookbackDays ?? 14;
  const gapThreshold = options.gapThreshold ?? 3;

  const byDay = new Map<string, TimeEntryLike[]>();
  for (const entry of entries) {
    const day = entry.work_date?.slice(0, 10);
    if (!day || !DATE_ONLY.test(day) || day >= todayKey) continue;
    const list = byDay.get(day) ?? [];
    list.push(entry);
    byDay.set(day, list);
  }

  const issues: TimeIssue[] = [];
  const missingDays: string[] = [];

  for (let offset = 1; offset <= lookbackDays; offset += 1) {
    const day = shiftBerlinDay(todayKey, -offset);
    if (options.employmentStartDate && day < options.employmentStartDate) break;
    const dayEntries = byDay.get(day) ?? [];

    if (dayEntries.length === 0) {
      const expected = Boolean(workdays[weekdayIndex(day)]) && !holidays.has(day) && !absences.has(day);
      if (expected) missingDays.push(day);
      continue;
    }

    // An Feiertagen und genehmigten Abwesenheiten entsteht kein Klärungsfall.
    if (holidays.has(day) || absences.has(day)) continue;
    const issue = classifyDay(day, dayEntries);
    if (issue) issues.push(issue);
  }

  if (missingDays.length >= gapThreshold) {
    issues.push({
      date: missingDays[missingDays.length - 1]!,
      kind: "gap",
      missingDays: missingDays.length,
    });
  }

  return issues.sort((a, b) => a.date.localeCompare(b.date));
}

/** Höchstens ein Klärungsfall je Tag: offenes Ende vor Pausenpflicht vor unklarer Zeit. */
function classifyDay(day: string, entries: readonly TimeEntryLike[]): TimeIssue | undefined {
  const open = entries.filter(entry => entry.started_at && !entry.ended_at);
  if (open.length > 0) return { date: day, kind: "open", openCount: open.length };

  const summary = summarizeArbzgDay([...entries]);
  if (summary.missingPauseMinutes > 0) {
    return { date: day, kind: "pause", missingPauseMinutes: summary.missingPauseMinutes };
  }

  if (entries.every(entry => !(Number(entry.minutes) > 0))) return { date: day, kind: "zero" };
  return undefined;
}
