/**
 * Bericht über lokale Reste nach der Abmeldung.
 *
 * `performSignOut` prüft die Bereinigung bereits und meldet Probleme – bisher
 * landeten sie nur im Debug-Log. Wer sich abmeldet, muss aber erfahren, dass
 * vertrauliche Daten auf dem Gerät zurückgeblieben sind, und die Bereinigung
 * erneut anstoßen können. Dieser Bericht hält deshalb fest, welche Schlüssel
 * verschwinden sollten, welche noch da sind und ob der Lauf sauber war.
 *
 * Die Regeln sind rein (Schlüsselmengen, Aufmerksamkeitsregel, Wiederholung),
 * damit der Selbsttest sie ohne Browser prüfen kann.
 */

import { hasForcedSignOutLoss, type ForcedSignOutLoss } from "./forcedSignOutPolicy";
import { planLocalDataPurge } from "./localData";

export type SignOutCleanupReport = {
  userId: string;
  /** Schlüssel, die nach der Abmeldung nicht mehr existieren dürfen. */
  plannedKeys: string[];
  /** Davon noch vorhandene Schlüssel. */
  remaining: string[];
  problems: string[];
  matrixError?: string;
  attempts: number;
  at: number;
  /** `true`, wenn nichts mehr offen ist und die Meldung nur noch bestätigt. */
  resolved: boolean;
  /**
   * Nur bei einem Sitzungsende ohne Abmeldung: was ungesendet blieb und nach
   * der Richtlinie verworfen wurde. `resolved` bezieht sich weiter allein auf
   * liegengebliebene Bestände – verworfene Änderungen sind kein Rest.
   */
  loss?: ForcedSignOutLoss;
};

const DRAFT_PREFIX = "quick-note-draft:";

/** Alle Schlüssel, die die Bereinigung für dieses Konto entfernen muss. */
export function plannedCleanupKeys(keys: readonly string[], userId: string): string[] {
  const planned = new Set(planLocalDataPurge([...keys], userId).map(entry => entry.key));
  for (const key of keys) {
    if (key.startsWith(`${DRAFT_PREFIX}${userId}:`)) planned.add(key);
  }
  return [...planned].sort();
}

/** Was von den geplanten Schlüsseln noch im Speicher steht. */
export function remainingCleanupKeys(plannedKeys: readonly string[], after: readonly string[]): string[] {
  const present = new Set(after);
  return plannedKeys.filter(key => present.has(key)).sort();
}

export function buildSignOutCleanupReport(input: {
  userId: string;
  before: readonly string[];
  after: readonly string[];
  problems?: readonly string[];
  matrixError?: string;
  /** Sitzungsende ohne Abmeldung: verworfene ungesendete Änderungen. */
  loss?: ForcedSignOutLoss;
  at?: number;
}): SignOutCleanupReport {
  const plannedKeys = plannedCleanupKeys(input.before, input.userId);
  return settleReport({
    userId: input.userId,
    plannedKeys,
    remaining: remainingCleanupKeys(plannedKeys, input.after),
    problems: [...(input.problems ?? [])],
    matrixError: input.matrixError,
    attempts: 1,
    at: input.at ?? Date.now(),
    loss: input.loss,
  });
}

/** Zweiter Lauf: derselbe Plan, neuer Zustand – der Bericht zählt den Versuch. */
export function retrySignOutCleanupReport(
  report: SignOutCleanupReport,
  input: { after: readonly string[]; problems?: readonly string[]; matrixError?: string; at?: number },
): SignOutCleanupReport {
  return settleReport({
    ...report,
    remaining: remainingCleanupKeys(report.plannedKeys, input.after),
    problems: [...(input.problems ?? [])],
    matrixError: input.matrixError,
    attempts: report.attempts + 1,
    at: input.at ?? Date.now(),
  });
}

function settleReport(report: Omit<SignOutCleanupReport, "resolved">): SignOutCleanupReport {
  return {
    ...report,
    resolved: report.remaining.length === 0 && report.problems.length === 0 && !report.matrixError,
  };
}

/**
 * Muss der Nutzer davon erfahren? Ja, wenn Bestände liegen blieben – dann mit
 * „Erneut bereinigen“ – oder wenn ein Sitzungsende ungesendete Änderungen
 * verworfen hat (dann nur zur Kenntnis, es gibt nichts zu wiederholen).
 */
export function cleanupNeedsAttention(report: SignOutCleanupReport | null): boolean {
  if (report === null) return false;
  return !report.resolved || hasForcedSignOutLoss(report.loss);
}

/**
 * `leftover`: Es liegen Bestände auf dem Gerät (Wiederholung anbieten).
 * `session-ended`: Das Sitzungsende hat ungesendete Änderungen verworfen.
 * `completed`: Alles gelöscht, nichts zu melden.
 */
export type CleanupNoticeKind = "leftover" | "session-ended" | "completed";

export function cleanupNoticeKind(report: SignOutCleanupReport): CleanupNoticeKind {
  if (!report.resolved) return "leftover";
  return hasForcedSignOutLoss(report.loss) ? "session-ended" : "completed";
}

/** Kurztext für die Meldung; leer, wenn nichts offen ist. */
export function describeCleanupRemainder(report: SignOutCleanupReport): string {
  if (report.resolved) return "";
  const parts: string[] = [];
  if (report.remaining.length > 0) {
    parts.push(`${report.remaining.length} lokale${report.remaining.length === 1 ? "r Bestand" : " Bestände"} noch vorhanden`);
  }
  if (report.problems.length > 0) parts.push(`${report.problems.length} Problem${report.problems.length === 1 ? "" : "e"}`);
  if (report.matrixError) parts.push("Matrix nicht sauber getrennt");
  return parts.join(", ");
}
