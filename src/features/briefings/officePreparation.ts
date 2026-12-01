// Vorbereitungsliste des Büro-Arbeitsbereichs: ein rollierendes Fenster von
// sieben Tagen. Termine ohne Briefingbedarf oder bereits beendete Termine
// gehören nicht in die Liste; die eigentliche Aufgabenverwaltung bleibt bestehen.
import { asBriefingStatus, BRIEFING_STATUS_LABELS } from "@/features/appointments/briefing";

export const officePreparationHorizonDays = 7;

export interface OfficePreparationAppointment {
  start_time: string;
  end_time?: string | null;
  briefing_status?: string | null;
}

/** Rollierendes Fenster ab jetzt; die Query nutzt dieselben Grenzen. */
export function officePreparationWindow(now: Date = new Date()): { from: string; to: string } {
  return {
    from: now.toISOString(),
    to: new Date(now.getTime() + officePreparationHorizonDays * 86_400_000).toISOString(),
  };
}

/**
 * Relevant ist, was noch nicht beendet ist, innerhalb von sieben Tagen liegt
 * und nicht bewusst ohne Briefing beauftragt wurde. Laufende Termine bleiben
 * sichtbar, auch wenn ihr Beginn vor dem Fenster liegt.
 */
export function isOfficePreparationRelevant(
  appointment: OfficePreparationAppointment,
  now: Date = new Date(),
): boolean {
  const start = Date.parse(appointment.start_time);
  const end = Date.parse(appointment.end_time ?? appointment.start_time);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return false;
  if (end <= now.getTime()) return false;
  if (start >= now.getTime() + officePreparationHorizonDays * 86_400_000) return false;
  return asBriefingStatus(appointment.briefing_status) !== "none";
}

export function officePreparationStatusLabel(status: string | null | undefined): string {
  const resolved = asBriefingStatus(status);
  return resolved === "undecided" ? "Nicht beauftragt" : BRIEFING_STATUS_LABELS[resolved];
}
