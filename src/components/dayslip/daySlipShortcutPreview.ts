import { parseDaySlipLine, type DaySlipAssignee } from "./daySlipShorthand";

/**
 * Vorschau der Kürzel, die beim Abschluss direkt wirken.
 *
 * `@Fr`/`@12.12.` schieben die Zeile auf einen anderen Tag, `14:30` hängt sie an
 * den Termin dieser Uhrzeit. Die Abschlussübersicht nennt beides vorab, damit die
 * Wirkung nicht überrascht; Aufgabe, Notiz, Entscheidung und Delegation werden
 * weiterhin erst über die Triage gewählt und brauchen keine Vorschau.
 */

export type DaySlipShortcutPreview =
  | { kind: "day"; dayKey: string; label: string; hint: string }
  | { kind: "appointment"; time: string; label: string; hint: string };

/** Kurzes Ziel-Datum wie „Fr., 04.12.“ – lang genug, um Verwechslungen zu vermeiden. */
export function formatShortcutDay(dayKey: string): string {
  return new Intl.DateTimeFormat("de-DE", {
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
  }).format(new Date(`${dayKey}T12:00:00`));
}

export function shortcutPreview(
  text: string,
  options: { todayKey: string; users?: DaySlipAssignee[] },
): DaySlipShortcutPreview | undefined {
  const parsed = parseDaySlipLine(text, options);
  if (parsed.moveToDay) {
    const label = formatShortcutDay(parsed.moveToDay);
    return {
      kind: "day",
      dayKey: parsed.moveToDay,
      label,
      hint: `Beim Abschluss wird die Zeile auf ${label} geschoben.`,
    };
  }
  if (parsed.appointmentTime) {
    return {
      kind: "appointment",
      time: parsed.appointmentTime,
      label: `Termin ${parsed.appointmentTime}`,
      hint: `Beim Abschluss wird die Zeile an den Termin um ${parsed.appointmentTime} gehängt.`,
    };
  }
  return undefined;
}
