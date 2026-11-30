// Gemeinsame Ableitung der Karte „Als Nächstes“.
//
// Dashboard und Editor-Vorschau rufen ausschließlich diese Funktion auf, damit
// Vorschau und echte Karte bei denselben Eingaben denselben Modus, Status,
// Countdown, Beitrag, Dresscode, Fahrtzeit, Abfahrt und dieselben Stichpunkte
// zeigen. Die Funktion ist rein: keine Abfragen, keine Schreibvorgänge.
import {
  appointmentCountdownLabel, appointmentFocusMode, departureBufferMinutes, departureFrom,
  focusCountdown, formatDashboardContribution, normalizeDepartureBuffer,
  resolveDashboardKeyPoints, resolveFocusDressCode, resolveFocusTravel,
  type FocusAppointment, type FocusPreparationData, type FocusValue,
} from "./dashboardFocus";

/** Die Dashboard-Spalten des Termins, soweit die Karte sie liest. */
export interface FocusCardSettings {
  dashboard_focus?: string | null;
  dashboard_contribution?: string | null;
  dashboard_contribution_minutes?: number | null;
  dashboard_dress_code?: string | null;
  dashboard_key_points?: unknown;
  travel_minutes?: number | null;
  /** Vorlage/Override am Termin; leer = persönlicher Standard. */
  departure_buffer_minutes?: number | null;
}

/** Anschlusstermin für Konfliktprüfung und Abfahrt dorthin. */
export interface FocusNextAppointment {
  title?: string;
  start_time: string;
  end_time?: string | null;
  travel_minutes?: number | null;
  bufferMinutes?: number;
}

export interface FocusCardInput {
  appointment: FocusAppointment & { title: string; original?: string };
  now: Date;
  running: boolean;
  settings?: FocusCardSettings | null;
  /** Nur das freigegebene Briefing; ohne Freigabe bleiben Ableitungen leer. */
  preparation?: FocusPreparationData | null;
  /** Freigegebenes Briefing vorhanden: die Karte darf ausführlich werden. */
  ready?: boolean;
  briefingPoints?: string[];
  resolveRef?: (ref: string) => string | null;
  /** Persönlicher Abfahrtspuffer in Minuten (0–60), Standard 5. */
  bufferMinutes?: number;
  next?: FocusNextAppointment | null;
}

export type FocusCardStatus = "Läuft gerade" | "Jetzt losfahren" | "Abfahrt überfällig" | "Als Nächstes";

export interface FocusCardConflict {
  kind: "overlap" | "departure";
  minutes: number;
}

export interface FocusCardModel {
  mode: "detailed" | "compact" | "hint";
  ready: boolean;
  status: FocusCardStatus;
  contribution: string;
  dressCode: string | null;
  travel: FocusValue<number | null>;
  departure: ReturnType<typeof departureFrom>;
  due: number | null;
  imminent: boolean;
  overdueMinutes: number | null;
  bufferMinutes: number;
  countdown: string | null;
  conflict: FocusCardConflict | null;
  points: string[];
}

/**
 * Konflikt mit dem Anschlusstermin:
 * - `overlap`: der Termin endet erst nach dessen Beginn.
 * - `departure`: die Abfahrt dorthin (Fahrtzeit + Puffer) liegt vor dem eigenen Ende.
 * Ohne bekannte Fahrtzeit wird kein Abfahrtskonflikt erfunden.
 */
export function focusConflict(
  appointment: Pick<FocusAppointment, "end_time">,
  next: FocusNextAppointment | null | undefined,
  bufferMinutes = departureBufferMinutes,
): FocusCardConflict | null {
  if (!next) return null;
  const nextStart = Date.parse(next.start_time);
  const end = appointment.end_time ? Date.parse(appointment.end_time) : Number.NaN;
  if (!Number.isFinite(nextStart) || !Number.isFinite(end)) return null;
  if (end > nextStart) return { kind: "overlap", minutes: Math.ceil((end - nextStart) / 60_000) };
  const travel = resolveFocusTravel(next.travel_minutes, null).value;
  if (travel == null) return null;
  const buffer = normalizeDepartureBuffer(next.bufferMinutes ?? bufferMinutes);
  const leaveAt = nextStart - (travel + buffer) * 60_000;
  if (leaveAt >= end) return null;
  return { kind: "departure", minutes: Math.ceil((end - leaveAt) / 60_000) };
}

export function buildFocusCardModel(input: FocusCardInput): FocusCardModel {
  const {
    appointment, now, running, settings, preparation, ready = false,
    briefingPoints = [], resolveRef, next, bufferMinutes,
  } = input;
  const buffer = normalizeDepartureBuffer(settings?.departure_buffer_minutes ?? bufferMinutes);
  const travel = resolveFocusTravel(settings?.travel_minutes, preparation);
  const departure = departureFrom(appointment.start_time, travel, buffer);
  const due = departure ? focusCountdown(departure.at, now) : null;
  const startMs = Date.parse(appointment.start_time);
  const overdueMinutes = departure && !running && Number.isFinite(startMs) && startMs > now.getTime()
    && now.getTime() > departure.at.getTime()
    ? Math.max(1, Math.ceil((now.getTime() - departure.at.getTime()) / 60_000))
    : null;
  const imminent = !running && !overdueMinutes && due === 0;
  return {
    mode: appointmentFocusMode(appointment, ready, settings?.dashboard_focus),
    ready,
    status: running ? "Läuft gerade" : overdueMinutes ? "Abfahrt überfällig" : imminent ? "Jetzt losfahren" : "Als Nächstes",
    contribution: formatDashboardContribution(
      settings?.dashboard_contribution?.trim(), settings?.dashboard_contribution_minutes,
    ),
    dressCode: resolveFocusDressCode(settings?.dashboard_dress_code, preparation).value,
    travel,
    departure,
    due,
    imminent,
    overdueMinutes,
    bufferMinutes: buffer,
    countdown: appointmentCountdownLabel(appointment.start_time, now),
    conflict: focusConflict(appointment, next, buffer),
    points: resolveDashboardKeyPoints(settings?.dashboard_key_points, briefingPoints, resolveRef).value,
  };
}
