/**
 * Ausstehende persönliche Handlungen aus der Personal- und Urlaubsverwaltung:
 * Freigaben offener Anträge, Stornierungen, Rückfragen bei fehlender Vertretung und
 * fehlende Zeitangaben. Geprüft werden ausschließlich Anträge von Personen, für die die
 * handelnde Person als `admin_id` eingetragen ist – dieselbe Grenze wie in der
 * Datenbankpolitik (`is_admin_of`). Reine Regeln für „Heute zuerst“, UI und Selbsttest.
 */

export interface LeaveRequestLike {
  id: string;
  user_id: string;
  type: string;
  status: string;
  start_date: string;
  end_date: string;
  start_time?: string | null;
  end_time?: string | null;
  deputy_user_id?: string | null;
  created_at?: string | null;
}

/**
 * Freigaben liegen in der Mitarbeiterverwaltung, die nur die Rolle Abgeordneter sieht.
 * Nur dort ist die Oberfläche zum Genehmigen und Stornieren tatsächlich erreichbar.
 */
export const canApproveLeaveRequests = (role: string | null | undefined): boolean => role === "abgeordneter";

/** Ziel der Freigabe-Oberfläche: Mitarbeiterverwaltung, Übersicht mit offenen Anträgen. */
export const LEAVE_APPROVAL_HREF = "/employees?tab=overview";

/**
 * Verwaltete Personen, begrenzt auf aktive Mitglieder des aktuellen Tenants.
 * `employee_settings.admin_id` und `leave_requests` tragen keine Tenant-ID; ohne diese
 * zusätzliche Grenze könnten Personen aus einem anderen Tenant erscheinen.
 */
export function managedEmployeeIds(
  settings: readonly { user_id: string }[],
  activeTenantMemberIds: ReadonlySet<string>,
  adminUserId: string,
): string[] {
  return [...new Set(settings.map(row => row.user_id))]
    .filter(id => id !== adminUserId && activeTenantMemberIds.has(id));
}

/** Person, für die die handelnde Person die Personalverwaltung übernimmt. */
export interface ManagedEmployee {
  userId: string;
  name: string;
}

export type LeaveActionKind = "approve" | "cancellation" | "deputy" | "times";

export interface LeaveAction {
  requestId: string;
  employeeId: string;
  employeeName: string;
  kind: LeaveActionKind;
  typeLabel: string;
  /** Fristbezeichnung für den Antragsbeginn (z. B. „Urlaubsbeginn“). */
  startLabel: string;
  /** Kurzform des Zeitraums, z. B. „12.12.–16.12.“. */
  range: string;
  startDate: string;
  since: string | null;
}

const TYPE_LABELS: Record<string, string> = {
  vacation: "Urlaub",
  sick: "Krankmeldung",
  medical: "Arzttermin",
  overtime_reduction: "Überstundenabbau",
  other: "Sonstiges",
};

const START_LABELS: Record<string, string> = {
  vacation: "Urlaubsbeginn",
  sick: "Krankmeldung",
  medical: "Arzttermin",
  overtime_reduction: "Überstundenabbau",
  other: "Abwesenheit",
};

export const leaveTypeLabel = (type: string): string => TYPE_LABELS[type] ?? "Abwesenheit";
export const leaveStartLabel = (type: string): string => START_LABELS[type] ?? "Abwesenheit";

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

const shortDate = (value: string): string => {
  const [, month, day] = value.split("-");
  return `${day}.${month}.`;
};

/** Zeitraum in Kurzform: gleicher Tag, gleiches Jahr oder mit Jahreszahlen. */
export function leaveRange(startDate: string, endDate: string): string {
  if (startDate === endDate) return shortDate(startDate);
  if (startDate.slice(0, 4) === endDate.slice(0, 4)) return `${shortDate(startDate)}–${shortDate(endDate)}`;
  return `${shortDate(startDate)}${startDate.slice(0, 4)}–${shortDate(endDate)}${endDate.slice(0, 4)}`;
}

/**
 * Je offenem Antrag genau eine Handlung, in dieser Reihenfolge:
 * 1. Stornierung eines genehmigten Antrags prüfen,
 * 2. Rückfrage, wenn die vorgeschriebene Vertretung fehlt,
 * 3. fehlende Zeitangaben bei Arzttermin oder Überstundenabbau ergänzen lassen,
 * 4. sonst den Antrag freigeben oder ablehnen.
 * Eigene Anträge und Anträge außerhalb der verwalteten Personen bleiben außen vor.
 */
export function pendingLeaveActions(
  requests: readonly LeaveRequestLike[],
  employees: readonly ManagedEmployee[],
  adminUserId: string,
): LeaveAction[] {
  const managed = new Map(employees.map(employee => [employee.userId, employee.name]));
  const actions: LeaveAction[] = [];
  for (const request of requests) {
    const startDate = request.start_date?.slice(0, 10) ?? "";
    const endDate = request.end_date?.slice(0, 10) ?? "";
    if (!DATE_ONLY.test(startDate) || !DATE_ONLY.test(endDate) || endDate < startDate) continue;
    const employeeName = managed.get(request.user_id);
    if (!employeeName || request.user_id === adminUserId) continue;
    if (request.status !== "pending" && request.status !== "cancel_requested") continue;

    const kind: LeaveActionKind = request.status === "cancel_requested" ? "cancellation"
      : (request.type === "vacation" || request.type === "sick") && !request.deputy_user_id ? "deputy"
      : (request.type === "medical" || request.type === "overtime_reduction")
        && (!request.start_time || !request.end_time) ? "times"
      : "approve";

    actions.push({
      requestId: request.id,
      employeeId: request.user_id,
      employeeName,
      kind,
      typeLabel: leaveTypeLabel(request.type),
      startLabel: leaveStartLabel(request.type),
      range: leaveRange(startDate, endDate),
      startDate,
      since: request.created_at ?? null,
    });
  }
  return actions.sort((a, b) => a.startDate.localeCompare(b.startDate)
    || a.employeeName.localeCompare(b.employeeName, "de")
    || a.requestId.localeCompare(b.requestId));
}
