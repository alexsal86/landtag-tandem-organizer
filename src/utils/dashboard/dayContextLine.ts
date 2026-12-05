import { berlinDayKey, berlinDaysSince } from '@/utils/berlinDate';
import type { AppointmentChangeAlertLike } from '@/features/appointments/change-alerts/changeModel';
import type { SummaryAppointment } from './daySummary';
import { isUrgent, type AppointmentRequest } from '@/features/appointment-requests/logic';

type Decision = { title: string; response_deadline: string | null; hasResponded: boolean; isParticipant: boolean; priority?: number };
const clock = (value: string) => new Intl.DateTimeFormat('de-DE', {
  timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit',
}).format(new Date(value));
const shortTitle = (title: string) => title.trim().slice(0, 48);

export function dayContextLine(events: SummaryAppointment[], alerts: AppointmentChangeAlertLike[], decisions: Decision[], now: Date, requests: AppointmentRequest[] = [], nextJourFixe: string | null = null): string | null {
  const today = berlinDayKey(now);
  const timed = events.filter(event => !event.is_all_day && berlinDayKey(event.start_time) === today)
    .sort((a, b) => Date.parse(a.start_time) - Date.parse(b.start_time));
  const change = alerts.find(alert => !alert.acknowledged_at &&
    (alert.kind === 'time' || alert.kind === 'location') &&
    events.some(event => event.id === alert.appointment_id && berlinDayKey(event.start_time) === today));
  if (change) {
    const event = events.find(item => item.id === change.appointment_id)!;
    if (change.kind === 'time' && change.new_start_time) return `${shortTitle(event.title)} beginnt heute erst um ${clock(change.new_start_time)}.`;
    if (change.kind === 'location' && change.new_location) return `${shortTitle(event.title)} findet heute in ${change.new_location.slice(0, 35)} statt.`;
  }
  const overlap = timed.find((event, index) => index > 0 && Date.parse(event.start_time) < Date.parse(timed[index - 1].end_time));
  if (overlap) return `Heute überschneiden sich ${shortTitle(timed[timed.indexOf(overlap) - 1].title)} und ${shortTitle(overlap.title)}.`;
  const open = decisions.filter(item => item.isParticipant && !item.hasResponded);
  const due = open.filter(item => item.response_deadline && item.response_deadline <= today)
    .sort((a, b) => a.response_deadline!.localeCompare(b.response_deadline!));
  const urgentDecisions = open.filter(item => (item.priority ?? 0) > 0);
  const urgentRequests = requests.filter(request => isUrgent(request, nextJourFixe, now));
  const urgentCount = urgentDecisions.length + urgentRequests.length;
  const relevantCount = new Set([...due, ...urgentDecisions]).size + urgentRequests.length;
  if (due.length && urgentCount) {
    const overdueCount = due.filter(item => item.response_deadline! < today).length;
    const deadlineLabel = overdueCount ? 'überfällige' : 'heute fällige';
    if (relevantCount === 1) return `Eine eilige und ${deadlineLabel} Entscheidung steht an.`;
    if (relevantCount === 2 && urgentCount === 1 && due.length === 1)
      return `Zwei Entscheidungen stehen an: eine eilige und eine ${deadlineLabel}.`;
    return `${relevantCount} Entscheidungen brauchen Aufmerksamkeit: ${urgentCount} eilig, ${due.length} ${overdueCount ? 'überfällig' : 'heute fällig'}.`;
  }
  if (due.length) {
    const days = berlinDaysSince(due[0].response_deadline!, now);
    return days ? `${shortTitle(due[0].title)} ist seit ${days} ${days === 1 ? 'Tag' : 'Tagen'} überfällig.`
      : `${shortTitle(due[0].title)} braucht heute deine Entscheidung.`;
  }
  if (urgentCount) return urgentCount === 1 ? 'Eine eilige Entscheidung steht an.'
    : `${urgentCount} eilige Entscheidungen stehen an.`;
  const active = timed.filter(event => Date.parse(event.end_time) > now.getTime());
  const hours = timed.reduce((sum, event) => sum + Math.max(0, Date.parse(event.end_time) - Date.parse(event.start_time)), 0) / 3600_000;
  if (timed.length >= 4 || hours >= 5) return `Ein dichter Tag mit ${timed.length} Terminen und wenig Luft dazwischen.`;
  if (active.length === 1 && timed.length === 1) return `Heute nur ${shortTitle(active[0].title)} um ${clock(active[0].start_time)}.`;
  for (let index = 0; index < active.length - 1; index++) {
    const gap = Date.parse(active[index + 1].start_time) - Date.parse(active[index].end_time);
    if (gap >= 2 * 3600_000) return `Zwischen ${clock(active[index].end_time)} und ${clock(active[index + 1].start_time)} bist du frei.`;
  }
  if (active.length === 0) {
    const tomorrow = new Date(Date.parse(`${today}T12:00:00Z`) + 86400_000).toISOString().slice(0, 10);
    const first = events.filter(event => !event.is_all_day && berlinDayKey(event.start_time) === tomorrow)
      .sort((a, b) => Date.parse(a.start_time) - Date.parse(b.start_time))[0];
    if (first && Date.parse(first.start_time) - now.getTime() > 6 * 3600_000 && Number(clock(first.start_time).slice(0, 2)) < 10)
      return `Morgen geht es um ${clock(first.start_time)} los.`;
  }
  return null;
}
