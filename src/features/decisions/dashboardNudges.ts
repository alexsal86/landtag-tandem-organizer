import { berlinDaysSince } from "@/utils/berlinDate";

export const DECISION_NUDGE_WINDOW_MS = 10_000;
export const DECISION_NUDGE_COOLDOWN_MS = 24 * 3600_000;

export function canNudgeDecision(nudgedAt: string | null, now = new Date()): boolean {
  if (!nudgedAt) return true;
  const sent = Date.parse(nudgedAt);
  return Number.isFinite(sent) && now.getTime() - sent >= DECISION_NUDGE_COOLDOWN_MS;
}

export const decisionNudgeTime = (value: string) => new Intl.DateTimeFormat("de-DE", {
  timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit",
}).format(new Date(value));

export function decisionNudgeDateTime(value: string, now = new Date()): string {
  return `${decisionNudgeDay(value, now)} um ${decisionNudgeTime(value)}`;
}

export function decisionNudgeDay(value: string, now = new Date()): string {
  const days = berlinDaysSince(value, now);
  if (days === 0) return "heute";
  if (days === 1) return "gestern";
  if (days === 2) return "vorgestern";
  return new Intl.RelativeTimeFormat("de-DE", { numeric: "always" }).format(-days, "day");
}

export const DECISION_NUDGE_VISIBILITY_MS = 7 * 24 * 3600_000;

export function isDecisionNudgeVisible(at: string, dismissedAt: string | null, now: Date): boolean {
  const age = now.getTime() - Date.parse(at);
  return dismissedAt !== at && age >= 0 && age < DECISION_NUDGE_VISIBILITY_MS;
}

export function decisionNudgeSummary(
  byName: string | null | undefined,
  count: number | null | undefined,
  at: string,
  now = new Date(),
  includeTime = true,
): string {
  const person = byName ? ` von ${byName}` : "";
  const times = (count ?? 0) > 1 ? ` · ${count}×` : "";
  return `Angestupst${person}${times} · ${includeTime ? decisionNudgeDateTime(at, now) : decisionNudgeDay(at, now)}`;
}

export function decisionNudgeSecondsRemaining(deadline: number, now = Date.now()): number {
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}

export function decisionNudgePriority(nudgedAt: string | null | undefined, now = new Date()): number {
  if (!nudgedAt || canNudgeDecision(nudgedAt, now)) return 0;
  const timestamp = Date.parse(nudgedAt);
  return Number.isFinite(timestamp) ? timestamp : 0;
}
