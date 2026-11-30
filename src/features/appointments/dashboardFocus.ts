import { berlinDayKey } from "@/utils/berlinDate";

export const focusModes = ["auto", "detailed", "compact", "hint"] as const;
export type FocusMode = typeof focusModes[number];
export const focusModeLabels: Record<FocusMode, string> = {
  auto: "Automatisch", detailed: "Ausführlich", compact: "Kompakt", hint: "Nur Hinweis",
};

export interface FocusAppointment {
  id: string;
  start_time: string;
  end_time?: string;
  is_all_day: boolean;
  category?: string | null;
  status?: string | null;
}

export function appointmentFocusMode(appointment: FocusAppointment, ready: boolean, mode?: string | null) {
  if (mode === "detailed" || mode === "compact" || mode === "hint") return mode;
  if (ready) return "detailed";
  const duration = appointment.end_time ? Date.parse(appointment.end_time) - Date.parse(appointment.start_time) : Infinity;
  return appointment.category === "intern" && duration > 0 && duration <= 30 * 60_000 ? "hint" : "compact";
}

export function pickFocusAppointment<T extends FocusAppointment>(appointments: T[], now: Date) {
  const current = now.getTime();
  const candidates = [...new Map(appointments.map(appointment => [appointment.id, appointment])).values()]
    .filter(appointment => !appointment.is_all_day && appointment.category !== "blocked" && appointment.category !== "birthday"
      && !["cancelled", "canceled"].includes(appointment.status ?? ""))
    .sort((a, b) => Date.parse(a.start_time) - Date.parse(b.start_time));
  const next = candidates.filter(appointment => Date.parse(appointment.start_time) > current);
  const running = candidates.filter(appointment => Date.parse(appointment.start_time) <= current
    && Date.parse(appointment.end_time ?? "") > current).at(-1);
  return { appointment: running ?? next[0], running: !!running, after: running ? next[0] : undefined };
}

export function departureTime(start: string, minutes: number | null | undefined, legacy?: string) {
  const parsed = legacy?.trim().match(/^(\d{1,4})(?:\s*(?:min\.?|minuten))?$/i);
  const travel = minutes ?? (parsed ? Number(parsed[1]) : null);
  const startMs = Date.parse(start);
  if (!travel || travel < 1 || travel > 1440 || !Number.isFinite(startMs)) return null;
  return { travel, at: new Date(startMs - (travel + 5) * 60_000) };
}

export function focusCountdown(time: string | Date, now: Date) {
  const minutes = Math.max(0, Math.ceil((new Date(time).getTime() - now.getTime()) / 60_000));
  if (minutes > 0 && berlinDayKey(time) !== berlinDayKey(now)) return null;
  return minutes;
}

export function focusContactAction(phone?: string | null, email?: string | null) {
  const number = phone?.trim().replace(/[\s()./-]/g, "");
  if (number && /^\+?\d+$/.test(number)) return { href: `tel:${number}`, label: "Anrufen" };
  const address = email?.trim();
  if (address && /^[^\s@?&#%]+@[^\s@?&#%]+\.[^\s@?&#%]+$/.test(address)) {
    return { href: `mailto:${address}`, label: "E-Mail schreiben" };
  }
  return null;
}

export const contributionOptions = ["Grußwort", "Impuls", "Nachfragen", "Ins Gespräch kommen", "Diskussionsrunde", "Zuhören"] as const;
export const dressCodeOptions = ["Sakko", "Sakko ohne Krawatte", "Anzug mit Krawatte", "Business Casual", "Leger"] as const;
export const maxDashboardKeyPoints = 5;
export const maxDashboardKeyPointLength = 160;

export type DashboardKeyPoint = { text: string; visible: boolean };
export type DashboardFocusContent = {
  dashboard_contribution?: string | null;
  dashboard_contribution_minutes?: number | null;
  dashboard_dress_code?: typeof dressCodeOptions[number] | null;
  dashboard_key_points?: DashboardKeyPoint[] | null;
};

export function readDashboardKeyPoints(value: unknown): DashboardKeyPoint[] {
  if (!Array.isArray(value)) return [];
  return value.filter((point): point is DashboardKeyPoint =>
    !!point && typeof point.text === "string" && typeof point.visible === "boolean",
  ).slice(0, maxDashboardKeyPoints);
}

export function visibleDashboardKeyPoints(value: unknown, briefingPoints: string[]): string[] {
  if (value == null) return briefingPoints;
  return [...new Set(readDashboardKeyPoints(value)
    .filter(point => point.visible).map(point => point.text.trim()).filter(Boolean))];
}

export function formatDashboardContribution(contribution?: string | null, minutes?: number | null): string {
  const label = contribution?.trim();
  if (!label) return "";
  return minutes ? `${label} · ${minutes} Min.` : label;
}
