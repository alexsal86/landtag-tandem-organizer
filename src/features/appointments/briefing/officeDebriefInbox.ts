import { berlinClock, berlinDaysSince, berlinWeekdayShortDate } from "@/utils/berlinDate";

export const debriefSources = ["phone", "present", "message", "documents"] as const;
export type DebriefSource = typeof debriefSources[number];

export function debriefPersonLabel(name?: string | null) {
  return name?.trim() || "Abgeordneter";
}

export function debriefSourceLabel(source: DebriefSource, deputy?: string | null) {
  const name = deputy?.trim().split(/\s+/)[0] || "dem Abgeordneten";
  return { phone: `Telefonat mit ${name}`, present: "Vor Ort dabei",
    message: deputy ? `Nachricht von ${name}` : "Nachricht vom Abgeordneten", documents: "Aus Unterlagen" }[source];
}

export interface DebriefEvent {
  id: string;
  title: string;
  starts_at: string;
  deputy_name: string | null;
  is_external: boolean;
  /** `skipped` = bewusst nicht erforderlich; `null`/`pending`/`completed` ohne Text = tatsächlich fehlend. */
  feedback_status?: "pending" | "completed" | "skipped" | null;
}

export type DebriefNeed = "missing" | "not_required";

/**
 * Ein Termin braucht nur dann eine Rückmeldung, wenn niemand ihn bewusst als nicht
 * erforderlich geschlossen hat. Eine Rückmeldung ohne Text zählt weiterhin als fehlend.
 */
export function debriefNeed(event: { feedback_status?: string | null }): DebriefNeed {
  return event.feedback_status === "skipped" ? "not_required" : "missing";
}

/** Wartezeit in Berliner Kalendertagen seit dem Terminbeginn; nie negativ. */
export function debriefWaitingDays(startsAt: string, now = new Date()): number | null {
  if (!Number.isFinite(Date.parse(startsAt))) return null;
  return Math.max(0, berlinDaysSince(startsAt, now));
}

/**
 * Staffel für ausstehende Rückmeldungen: Mit der Wartezeit steigt die Relevanz,
 * ohne dass eine neue Frist erfunden wird.
 */
export const DEBRIEF_WAIT_DAYS = { attention: 3, pressing: 7, urgent: 10 } as const;

/** Zusagen brauchen Vorlauf: Ab drei Kalendertagen vor der Frist ist die Bearbeitung einzuplanen. */
export const PROMISE_PREPARATION_DAYS = 3;

/** Kalendertage bis zur Zusagenfrist (Berlin); negativ = überfällig, null = unlesbar. */
export function daysUntilPromise(dueOn: string, now = new Date()): number | null {
  if (!Number.isFinite(Date.parse(dueOn))) return null;
  return -berlinDaysSince(dueOn, now);
}

/**
 * Eine Zusage gegenüber Dritten wird schon vor dem Fälligkeitstag zur Handlung, wenn
 * ihre rechtzeitige Bearbeitung oder Vorbereitung jetzt beginnen muss. Eine überfällige
 * oder fehlende Frist löst hier nichts aus; sie bleibt der normale Zusage-Eintrag.
 */
export function needsPromisePreparation(
  report: { promise: string | null; due_on: string | null },
  now = new Date(),
): boolean {
  if (!report.promise || !report.due_on) return false;
  const days = daysUntilPromise(report.due_on, now);
  return days !== null && days >= 0 && days <= PROMISE_PREPARATION_DAYS;
}

export interface DebriefReport extends Omit<DebriefEvent, "is_external"> {
  appointment_id: string | null;
  received_at: string | null;
  notes: string;
  entered_by: string | null;
  source: DebriefSource | null;
  confirmed_at: string | null;
  promise: string | null;
  due_on: string | null;
  spoken_seconds: number | null;
  question: string | null;
}

export function sortDebriefReports<T extends Pick<DebriefReport, "promise" | "due_on" | "received_at">>(reports: T[]) {
  return [...reports].sort((a, b) => Number(!!b.promise && !b.due_on) - Number(!!a.promise && !a.due_on)
    || (a.received_at ?? "9999").localeCompare(b.received_at ?? "9999"));
}

export function debriefReceivedAt(value: string, now = new Date()) {
  const days = berlinDaysSince(value, now);
  const elapsed = now.getTime() - Date.parse(value);
  if (elapsed >= 0 && elapsed < 60_000) return "gerade eben";
  const day = days === 0 ? "heute" : days === 1 ? "gestern" : berlinWeekdayShortDate(value);
  return `${day} ${berlinClock(value)}`;
}

export function debriefDuration(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
