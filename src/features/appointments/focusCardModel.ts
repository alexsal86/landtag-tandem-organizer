// Gemeinsame Ableitung der Karte „Als Nächstes“.
//
// Dashboard und Editor-Vorschau rufen ausschließlich diese Funktion auf, damit
// Vorschau und echte Karte bei denselben Eingaben denselben Modus, Status,
// Beitrag, Dresscode, Fahrtzeit, Abfahrt und dieselben Stichpunkte zeigen.
// Die Funktion ist rein: keine Abfragen, keine Schreibvorgänge.
import {
  appointmentFocusMode, departureFrom, focusCountdown, formatDashboardContribution,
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
}

export type FocusCardStatus = "Läuft gerade" | "Jetzt losfahren" | "Als Nächstes";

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
  points: string[];
  minutesUntilStart: number | null;
}

export function buildFocusCardModel(input: FocusCardInput): FocusCardModel {
  const { appointment, now, running, settings, preparation, ready = false, briefingPoints = [], resolveRef } = input;
  const travel = resolveFocusTravel(settings?.travel_minutes, preparation);
  const departure = departureFrom(appointment.start_time, travel);
  const due = departure ? focusCountdown(departure.at, now) : null;
  const imminent = !running && due === 0;
  return {
    mode: appointmentFocusMode(appointment, ready, settings?.dashboard_focus),
    ready,
    status: running ? "Läuft gerade" : imminent ? "Jetzt losfahren" : "Als Nächstes",
    contribution: formatDashboardContribution(
      settings?.dashboard_contribution?.trim(), settings?.dashboard_contribution_minutes,
    ),
    dressCode: resolveFocusDressCode(settings?.dashboard_dress_code, preparation).value,
    travel,
    departure,
    due,
    imminent,
    points: resolveDashboardKeyPoints(settings?.dashboard_key_points, briefingPoints, resolveRef).value,
    minutesUntilStart: focusCountdown(appointment.start_time, now),
  };
}
