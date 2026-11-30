/**
 * Terminänderungen als persönliche Vorbereitungshandlung: Verschiebt sich ein Termin
 * oder ändert sich sein Ort, muss die zugearbeitete Vorbereitung angepasst werden.
 * Reine Regeln für „Heute zuerst“, UI und Selbsttest.
 */

export interface ChangeAlertLike {
  id: string;
  appointment_id: string | null;
  kind: string;
  created_at: string;
}

export interface ChangedAppointment {
  id: string;
  title: string;
  start_time: string;
  status?: string | null;
  briefing_status?: string | null;
  briefing_assignee_id?: string | null;
}

/** Ein Termin mit Zeit- oder Ortsänderung und offener Vorbereitung dieser Person. */
export interface PreparationChange {
  appointmentId: string;
  title: string;
  startTime: string;
  /** Zeitpunkt der jüngsten gemeldeten Änderung. */
  changedAt: string;
  time: boolean;
  location: boolean;
}

/** Zustände, in denen eine zugearbeitete Vorbereitung existiert und angepasst werden kann. */
const PREPARED_BRIEFING_STATES = new Set(["assigned", "in_review", "approved"]);

/**
 * Je Termin eine Vorbereitungshandlung, wenn
 * - die Person die Zuarbeit/Briefing verantwortet (`briefing_assignee_id`),
 * - bereits eine Vorbereitung existiert (zugewiesen, in Prüfung oder freigegeben),
 * - der Termin noch bevorsteht und nicht abgesagt ist und
 * - mindestens eine Zeit- oder Ortsänderung gemeldet wurde.
 * Freie Hinweise lösen keine Vorbereitungshandlung aus, weil daraus keine konkrete
 * Anpassung folgt; ohne zugearbeitete Vorbereitung entsteht keine erfundene Umbuchung.
 */
export function preparationChanges(
  alerts: readonly ChangeAlertLike[],
  appointments: readonly ChangedAppointment[],
  userId: string,
  now: Date = new Date(),
): PreparationChange[] {
  const byId = new Map(appointments.map(appointment => [appointment.id, appointment]));
  const grouped = new Map<string, PreparationChange>();
  for (const alert of alerts) {
    const appointment = alert.appointment_id ? byId.get(alert.appointment_id) : undefined;
    if (!appointment || appointment.briefing_assignee_id !== userId) continue;
    if (!appointment.briefing_status || !PREPARED_BRIEFING_STATES.has(appointment.briefing_status)) continue;
    if (appointment.status === "cancelled" || appointment.status === "canceled") continue;
    const start = Date.parse(appointment.start_time);
    if (!Number.isFinite(start) || start <= now.getTime()) continue;
    const kind = alert.kind === "time" ? "time" : alert.kind === "location" ? "location" : null;
    if (!kind) continue;

    const entry = grouped.get(appointment.id) ?? {
      appointmentId: appointment.id,
      title: appointment.title,
      startTime: appointment.start_time,
      changedAt: alert.created_at,
      time: false,
      location: false,
    };
    if (kind === "time") entry.time = true;
    else entry.location = true;
    if (Date.parse(alert.created_at) > Date.parse(entry.changedAt)) entry.changedAt = alert.created_at;
    grouped.set(appointment.id, entry);
  }
  return [...grouped.values()].sort((a, b) => Date.parse(a.startTime) - Date.parse(b.startTime));
}

/** Kurzer Grund aus den gemeldeten Änderungsarten. */
export function preparationChangeLabel(change: Pick<PreparationChange, "time" | "location">): string {
  if (change.time && change.location) return "Zeit und Ort geändert";
  return change.time ? "Zeit geändert" : "Ort geändert";
}
