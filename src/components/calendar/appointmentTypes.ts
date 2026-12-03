import { rrulestr } from "rrule";

/** Die Felder, die für Terminart und Wiederholung nötig sind – ohne Teilnehmer, Profile oder Urlaube. */
export interface AppointmentTypeSource {
  id: string;
  start_time: string;
  end_time: string;
  category?: string | null;
  recurrence_rule?: string | null;
  is_all_day?: boolean | null;
  all_day?: boolean | null;
}

export interface AppointmentCategoryLabel {
  name: string;
  label?: string | null;
}

export function expandRecurringAppointment<T extends AppointmentTypeSource>(event: T, startDate: Date, endDate: Date): T[] {
  if (!event.recurrence_rule) return [event];
  try {
    const rule = rrulestr(event.recurrence_rule, { dtstart: new Date(event.start_time) });
    const expanded = event.recurrence_rule.includes("FREQ=YEARLY") || event.category === "birthday"
      ? (() => {
          const es = new Date(startDate); es.setFullYear(es.getFullYear() - 1);
          const ee = new Date(endDate); ee.setFullYear(ee.getFullYear() + 2);
          return rule.between(es, ee, true).filter((occurrence: Date) => occurrence >= startDate && occurrence <= endDate);
        })()
      : rule.between(startDate, endDate, true);

    return expanded.map((occurrence: Date, index: number) => {
      const origStart = new Date(event.start_time);
      const origEnd = new Date(event.end_time);
      const newStart = new Date(occurrence);

      let newEnd: Date;
      const isAllDayEvent = "is_all_day" in event ? Boolean(event.is_all_day) : Boolean(event.all_day);
      if (isAllDayEvent || event.category === "birthday") {
        newStart.setHours(origStart.getHours(), origStart.getMinutes(), origStart.getSeconds());
        newEnd = new Date(newStart);
        const dur24 = origEnd.getTime() - origStart.getTime() === 24 * 60 * 60 * 1000;
        if (dur24) { newEnd.setDate(newEnd.getDate() + 1); newEnd.setHours(0, 0, 0, 0); }
        else { newEnd = new Date(newStart.getTime() + (origEnd.getTime() - origStart.getTime())); }
      } else {
        newEnd = new Date(newStart.getTime() + (origEnd.getTime() - origStart.getTime()));
      }

      return { ...event, id: `${event.id}-recurrence-${index}`, start_time: newStart.toISOString(), end_time: newEnd.toISOString(), _isRecurring: true, _originalId: event.id };
    });
  } catch { return [event]; }
}

/** Die Terminarten des Tages: Kategorie-Schlüssel und Bezeichnung, ohne freien Titel. */
export function appointmentTypeLabelsForDay(
  appointments: AppointmentTypeSource[],
  categories: AppointmentCategoryLabel[],
  startDate: Date,
  endDate: Date,
): string[] {
  const labelByName = new Map(categories.map(category => [category.name, category.label ?? category.name]));
  const labels = new Set<string>();
  for (const appointment of appointments) {
    if (!appointment.category) continue;
    const occurrences = appointment.recurrence_rule
      ? expandRecurringAppointment(appointment, startDate, endDate)
      : [appointment];
    const happensToday = occurrences.some(occurrence =>
      new Date(occurrence.start_time) <= endDate && new Date(occurrence.end_time) >= startDate);
    if (!happensToday) continue;
    labels.add(appointment.category);
    const label = labelByName.get(appointment.category);
    if (label) labels.add(label);
  }
  return [...labels];
}
