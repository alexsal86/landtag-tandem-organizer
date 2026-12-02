/**
 * Gemeinsame Tageszählung für Abwesenheiten.
 *
 * Ein Urlaubstag zählt nur, wenn er laut individuellem Arbeitsplan
 * (`employee_settings.workdays`, Montag zuerst) ein Arbeitstag ist und an
 * diesem Tag kein Feiertag des Mandanten liegt. Überlappende Anträge zählen
 * denselben Kalendertag nur einmal.
 *
 * Dieselbe Regel liegt in der Datenbank als `public.is_leave_workday`,
 * `public.leave_workdays` und `public.leave_counted_days_in_year`; dort ist der
 * Mandant Pflichtparameter, damit Menschen in mehreren Büros die Feiertage des
 * gerade aktiven Büros sehen und nicht die der ersten Mitgliedschaft. Beide
 * Seiten werden gegen dasselbe Fixture geprüft (`__fixtures__/vacationScenario.json`),
 * damit Urlaubskonto, Jahresstatistik und übertragener Resturlaub dieselbe Zahl
 * zeigen.
 */
import { eachDayOfInterval, format, parseISO, startOfDay } from "date-fns";

/** Montag zuerst, wie in `employee_settings.workdays`; Standard ist Mo–Fr. */
export const DEFAULT_WORKDAYS: readonly boolean[] = [true, true, true, true, true, false, false];

/**
 * Diese Zustände sind für das Urlaubskonto bereits verbraucht: Ein genehmigter
 * Antrag, dessen Stornierung beantragt ist (`cancel_requested`), bleibt bis zur
 * Entscheidung eine Abwesenheit. Erst `cancelled` gibt die Tage wieder frei.
 */
export const COUNTED_LEAVE_STATUSES = ["approved", "cancel_requested"] as const;

export const countsAsTaken = (status: string | null | undefined): boolean =>
  !!status && (COUNTED_LEAVE_STATUSES as readonly string[]).includes(status);

/** Zustände, die im Kalender als Abwesenheit sichtbar bleiben. */
export const VISIBLE_LEAVE_STATUSES = ["approved", "pending", "cancel_requested"] as const;

export const visibleOnCalendar = (status: string | null | undefined): boolean =>
  !!status && (VISIBLE_LEAVE_STATUSES as readonly string[]).includes(status);

export interface LeaveDayOptions {
  /** Arbeitsplan Montag zuerst; fehlt er, gilt Mo–Fr. */
  workdays?: readonly boolean[] | null;
  /** Feiertage des Mandanten als `yyyy-MM-dd`. */
  holidayDates?: ReadonlySet<string> | null;
}

export const dayKey = (day: Date): string => format(day, "yyyy-MM-dd");

export function holidayDateSet(
  holidays: readonly { holiday_date: string }[] | null | undefined,
): Set<string> {
  return new Set((holidays ?? []).map((holiday) => holiday.holiday_date.slice(0, 10)));
}

function workdayPlan(options: LeaveDayOptions): readonly boolean[] {
  const plan = options.workdays;
  return plan && plan.length === 7 ? plan : DEFAULT_WORKDAYS;
}

/** Arbeitstag nach Arbeitsplan und Feiertagen (Montag = Index 0). */
export function isLeaveWorkday(day: Date, options: LeaveDayOptions = {}): boolean {
  const plan = workdayPlan(options);
  if (!plan[(day.getDay() + 6) % 7]) return false;
  return !options.holidayDates?.has(dayKey(day));
}

/** Zählt die Abwesenheitstage eines Zeitraums nach Arbeitsplan und Feiertagen. */
export function countLeaveDays(
  start: string,
  end: string,
  options: LeaveDayOptions = {},
): number {
  const from = parseISO(start);
  const to = parseISO(end);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || to < from) return 0;
  return eachDayOfInterval({ start: from, end: to }).filter((day) => isLeaveWorkday(day, options))
    .length;
}

/**
 * Arbeitstage eines Zeitraums (Arbeitsplan + Feiertage). Grundlage für das
 * Monats-Soll: Eine Teilzeitkraft mit drei Arbeitstagen hat drei Solltage, nicht fünf.
 */
export function workingDaysInRange(from: Date, to: Date, options: LeaveDayOptions = {}): number {
  if (to < from) return 0;
  return eachDayOfInterval({ start: from, end: to }).filter((day) => isLeaveWorkday(day, options))
    .length;
}

/**
 * Tages-Schlüssel einer Abwesenheit, beschnitten auf den Zeitraum und gefiltert
 * nach Arbeitsplan und Feiertagen. Grundlage für Monatsgutschrift und Saldo.
 */
export function leaveDatesInRange(
  start: string,
  end: string,
  from: Date,
  to: Date,
  options: LeaveDayOptions = {},
): string[] {
  const leaveStart = parseISO(start);
  const leaveEnd = parseISO(end);
  if (Number.isNaN(leaveStart.getTime()) || Number.isNaN(leaveEnd.getTime()) || leaveEnd < leaveStart) {
    return [];
  }
  const clippedStart = leaveStart < from ? from : leaveStart;
  const clippedEnd = leaveEnd > to ? to : leaveEnd;
  if (clippedEnd < clippedStart) return [];
  return eachDayOfInterval({ start: clippedStart, end: clippedEnd })
    .filter((day) => isLeaveWorkday(day, options))
    .map(dayKey);
}

/**
 * Vereinigung aller Abwesenheitstage mehrerer Anträge im Zeitraum. Überlappende
 * Anträge und Tage außerhalb des Arbeitsplans erscheinen nur einmal bzw. gar nicht.
 */
export function absenceDateSet(
  leaves: readonly { start_date: string; end_date: string; status?: string | null }[],
  from: Date,
  to: Date,
  options: LeaveDayOptions = {},
): Set<string> {
  const dates = new Set<string>();
  for (const leave of leaves) {
    if (leave.status !== undefined && !countsAsTaken(leave.status)) continue;
    leaveDatesInRange(leave.start_date, leave.end_date, from, to, options)
      .forEach((day) => dates.add(day));
  }
  return dates;
}

/** Zählt nur die Tage, die in das angegebene Jahr fallen (Jahreswechsel). */
export function countLeaveDaysInYear(
  start: string,
  end: string,
  year: number,
  options: LeaveDayOptions = {},
): number {
  const from = parseISO(start);
  const to = parseISO(end);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || to < from) return 0;
  const yearStart = new Date(year, 0, 1);
  const yearEnd = new Date(year, 11, 31);
  if (to < yearStart || from > yearEnd) return 0;
  const clippedStart = from < yearStart ? yearStart : from;
  const clippedEnd = to > yearEnd ? yearEnd : to;
  return countLeaveDays(dayKey(clippedStart), dayKey(clippedEnd), options);
}

/** Liegt der Zeitraum (anteilig) im Jahr? Ersetzt die beidseitige Kappung. */
export function leaveOverlapsYear(start: string, end: string, year: number): boolean {
  const from = parseISO(start);
  const to = parseISO(end);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) return false;
  return to >= new Date(year, 0, 1) && from <= new Date(year, 11, 31);
}

/**
 * Stichtag des übertragenen Resturlaubs: 31.03. des Jahres, in das er übertragen
 * wurde. An diesem Tag ist er noch verfügbar, ab dem 01.04. nicht mehr. Ein in
 * `employee_settings.carry_over_expires_at` hinterlegtes Datum ersetzt den
 * Stichtag. Tag-genau, damit ein Zeitstempel am 31.03. den Resturlaub nicht
 * vorzeitig verfallen lässt.
 */
export function carryOverExpiryDate(year: number, expiresAt?: string | null): Date {
  if (expiresAt) {
    const parsed = parseISO(expiresAt);
    if (!Number.isNaN(parsed.getTime())) return startOfDay(parsed);
  }
  return new Date(year, 2, 31);
}

export interface CarryOverOptions {
  expiresAt?: string | null;
  /** Nur für Tests: „heute“ für den Verfall. */
  today?: Date;
}

/** Verfallen ist Resturlaub erst am Tag nach dem Stichtag, nicht am Stichtag selbst. */
export function isCarryOverExpired(
  carryOverDays: number,
  year: number,
  options: CarryOverOptions = {},
): boolean {
  if (!carryOverDays || carryOverDays <= 0) return false;
  const today = options.today ?? new Date();
  return dayKey(today) > dayKey(carryOverExpiryDate(year, options.expiresAt));
}

/** Gültiger (noch verfügbarer) Resturlaub; nach dem Stichtag 0. */
export function validCarryOverDays(
  carryOverDays: number,
  year: number,
  options: CarryOverOptions = {},
): number {
  const raw = Math.max(0, carryOverDays || 0);
  return isCarryOverExpired(raw, year, options) ? 0 : raw;
}

/** Verfallener Resturlaub; vor dem Stichtag 0. */
export function expiredCarryOverDays(
  carryOverDays: number,
  year: number,
  options: CarryOverOptions = {},
): number {
  const raw = Math.max(0, carryOverDays || 0);
  return raw - validCarryOverDays(raw, year, options);
}

/**
 * Verbrauchte Urlaubstage eines Jahres: genehmigte und stornobehaftete Anträge,
 * auf das Jahr beschnitten, überlappende Tage nur einmal.
 */
export function takenVacationDays(
  leaves: readonly { start_date: string; end_date: string; status?: string | null }[],
  year: number,
  options: LeaveDayOptions = {},
): number {
  const days = new Set<string>();
  for (const leave of leaves) {
    if (leave.status !== undefined && !countsAsTaken(leave.status)) continue;
    const from = parseISO(leave.start_date);
    const to = parseISO(leave.end_date);
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || to < from) continue;
    const yearStart = new Date(year, 0, 1);
    const yearEnd = new Date(year, 11, 31);
    if (to < yearStart || from > yearEnd) continue;
    eachDayOfInterval({
      start: from < yearStart ? yearStart : from,
      end: to > yearEnd ? yearEnd : to,
    })
      .filter((day) => isLeaveWorkday(day, options))
      .forEach((day) => days.add(dayKey(day)));
  }
  return days.size;
}
