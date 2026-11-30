/**
 * Persönlich verantwortete Vorbereitung für den nächsten Jour fixe: Offene
 * Tagesordnungspunkte, die dieser Person zugewiesen sind. Ein Punkt, aus dem bereits
 * eine Aufgabe entstanden ist, wird hier nicht erneut empfohlen – die Aufgabe selbst
 * ist der Handlungsschritt. Reine Regeln für „Heute zuerst“, UI und Selbsttest.
 */
import { berlinDayKey } from "@/utils/berlinDate";

export interface JourFixeAgendaItem {
  id: string;
  meeting_id: string;
  title: string;
  assigned_to?: string[] | null;
  is_completed?: boolean | null;
  task_id?: string | null;
  /** Vom System erzeugter Punkt (z. B. markierte Termine); dafür gibt es eigene Blöcke. */
  system_type?: string | null;
  is_visible?: boolean | null;
  created_at?: string | null;
}

export interface JourFixeMeeting {
  id: string;
  /** Berliner Kalendertag (`YYYY-MM-DD`). */
  meeting_date: string;
}

/** Offene, persönlich verantwortete Vorbereitung für den nächsten Jour fixe. */
export interface JourFixePreparation {
  itemId: string;
  meetingId: string;
  title: string;
  meetingDate: string;
  createdAt: string | null;
  /** Bereits vorhandene Aufgabe zum Punkt; verhindert eine doppelte Empfehlung. */
  taskId: string | null;
}

/**
 * Liefert je offenem Tagesordnungspunkt des nächsten Jour fixe eine Vorbereitung, wenn
 * - die Person dem Punkt zugewiesen ist (`assigned_to`),
 * - der Punkt noch nicht erledigt und sichtbar ist,
 * - er kein Systempunkt ist (dafür gibt es eigene Empfehlungen) und
 * - der Termin nicht in der Vergangenheit liegt.
 * Aufgabenbezug und Erledigung werden bewusst nicht erfunden.
 */
export function pendingJourFixePreparations(
  items: readonly JourFixeAgendaItem[],
  meeting: JourFixeMeeting,
  userId: string,
  now: Date = new Date(),
): JourFixePreparation[] {
  const meetingDay = meeting.meeting_date.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(meetingDay) || meetingDay < berlinDayKey(now)) return [];
  return items
    .filter(item => item.meeting_id === meeting.id)
    .filter(item => !item.is_completed && item.is_visible !== false && !item.system_type)
    .filter(item => Boolean(item.assigned_to?.includes(userId)))
    .map(item => ({
      itemId: item.id,
      meetingId: meeting.id,
      title: item.title,
      meetingDate: meetingDay,
      createdAt: item.created_at ?? null,
      taskId: item.task_id ?? null,
    }))
    .sort((a, b) => a.title.localeCompare(b.title, "de") || a.itemId.localeCompare(b.itemId));
}
