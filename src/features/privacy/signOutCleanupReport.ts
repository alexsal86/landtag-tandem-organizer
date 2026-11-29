/**
 * Bericht über lokale Reste und fehlgeschlagene Teilschritte nach der Abmeldung.
 *
 * `performSignOut` prüft die Bereinigung bereits und meldet Probleme – bisher
 * landeten sie nur im Debug-Log. Wer sich abmeldet, muss aber erfahren, dass
 * vertrauliche Daten auf dem Gerät zurückgeblieben sind, und **jeden**
 * fehlgeschlagenen Schritt erneut anstoßen können. Deshalb hält der Bericht
 * Fehler je Schritt fest (lokale Daten, Matrix, Push, Arbeitsspeicher,
 * Sitzungszeile), statt sie zu einem ununterscheidbaren Textblock zu machen:
 * Eine Wiederholung der lokalen Löschung darf einen Push- oder
 * Arbeitsspeicher-Fehler weder ersetzen noch als erledigt ausgeben.
 *
 * Die Regeln sind rein (Schlüsselmengen, Schritt-Ergebnisse, Wiederholung),
 * damit der Selbsttest sie ohne Browser prüfen kann.
 */

import { hasForcedSignOutLoss, type ForcedSignOutLoss } from "./forcedSignOutPolicy";
import { planLocalDataPurge } from "./localData";

export type SignOutCleanupStep =
  | "local-data"
  | "matrix"
  | "matrix-server"
  | "push"
  | "memory"
  | "session-row";

export const SIGN_OUT_CLEANUP_STEP_LABELS: Record<SignOutCleanupStep, string> = {
  "local-data": "Lokale Daten",
  matrix: "Matrix",
  "matrix-server": "Matrix-Server-Zugang",
  push: "Push-Zustellung",
  memory: "Arbeitsspeicher",
  "session-row": "Sitzungszeile",
};

export type SignOutCleanupFailure = {
  step: SignOutCleanupStep;
  message: string;
};

export type SignOutCleanupStepResult = {
  ok: boolean;
  problems?: readonly string[];
};

export type SignOutCleanupReport = {
  userId: string;
  /** Schlüssel, die nach der Abmeldung nicht mehr existieren dürfen. */
  plannedKeys: string[];
  /** Davon noch vorhandene Schlüssel. */
  remaining: string[];
  /** Einzeln gespeicherte Fehler; ein Wiederholungslauf ersetzt nur seinen Schritt. */
  failures: SignOutCleanupFailure[];
  /** Abgeleitete Textliste für bestehende Anzeigen und Berichte. */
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
  /** Fehler je Teilschritt; bleibt getrennt erhalten. */
  failures?: readonly SignOutCleanupFailure[];
  /** Altaufrufe ohne Schrittzuordnung landen bei den lokalen Daten. */
  problems?: readonly string[];
  matrixError?: string;
  /** Sitzungsende ohne Abmeldung: verworfene ungesendete Änderungen. */
  loss?: ForcedSignOutLoss;
  at?: number;
}): SignOutCleanupReport {
  const plannedKeys = plannedCleanupKeys(input.before, input.userId);
  const failures: SignOutCleanupFailure[] = [...(input.failures ?? [])];
  for (const message of input.problems ?? []) {
    failures.push({ step: "local-data", message });
  }
  if (input.matrixError && !failures.some(failure => failure.step === "matrix")) {
    failures.push({ step: "matrix", message: input.matrixError });
  }
  return settleReport({
    userId: input.userId,
    plannedKeys,
    remaining: remainingCleanupKeys(plannedKeys, input.after),
    failures,
    attempts: 1,
    at: input.at ?? Date.now(),
    loss: input.loss,
  });
}

/**
 * Wiederholung: nur übergebene Schritte werden ersetzt. Nicht wiederholte
 * Schritte behalten ihre Fehler; ein erfolgreicher lokaler Lauf kann einen
 * Push- oder Arbeitsspeicher-Fehler daher nicht verschwinden lassen.
 */
export function retrySignOutCleanupReport(
  report: SignOutCleanupReport,
  input: {
    after: readonly string[];
    results?: Partial<Record<SignOutCleanupStep, SignOutCleanupStepResult>>;
    at?: number;
  },
): SignOutCleanupReport {
  let failures = [...report.failures];
  for (const [rawStep, result] of Object.entries(input.results ?? {})) {
    const step = rawStep as SignOutCleanupStep;
    const previous = failures.filter(failure => failure.step !== step);
    if (result.ok) {
      failures = previous;
      continue;
    }
    const messages = (result.problems ?? []).filter(message => message.trim().length > 0);
    failures = [
      ...previous,
      ...(messages.length > 0
        ? messages.map(message => ({ step, message }))
        : [{ step, message: `${SIGN_OUT_CLEANUP_STEP_LABELS[step]} konnte nicht abgeschlossen werden.` }]),
    ];
  }

  const remaining = remainingCleanupKeys(report.plannedKeys, input.after);
  if (remaining.length > 0 && !failures.some(failure => failure.step === "local-data")) {
    failures.push({
      step: "local-data",
      message: `${remaining.length} lokale${remaining.length === 1 ? "r Bestand" : " Bestände"} blieben zurück.`,
    });
  }

  return settleReport({
    ...report,
    remaining,
    failures,
    attempts: report.attempts + 1,
    at: input.at ?? Date.now(),
  });
}

function settleReport(
  report: Omit<SignOutCleanupReport, "resolved" | "problems" | "matrixError">,
): SignOutCleanupReport {
  const matrixError = report.failures.find(failure => failure.step === "matrix")?.message;
  return {
    ...report,
    matrixError,
    problems: report.failures.map(failure => failure.message),
    resolved: report.remaining.length === 0 && report.failures.length === 0,
  };
}

/**
 * Muss der Nutzer davon erfahren? Ja, wenn Bestände liegen blieben oder ein
 * Teilschritt offen ist – dann mit „Erneut bereinigen“ – oder wenn ein
 * Sitzungsende ungesendete Änderungen verworfen hat (dann nur zur Kenntnis,
 * es gibt nichts zu wiederholen).
 */
export function cleanupNeedsAttention(report: SignOutCleanupReport | null): boolean {
  if (report === null) return false;
  return !report.resolved || hasForcedSignOutLoss(report.loss);
}

/**
 * `leftover`: Es liegen Bestände oder offene Teilschritte vor (Wiederholung
 * anbieten).
 * `session-ended`: Das Sitzungsende hat ungesendete Änderungen verworfen.
 * `completed`: Alles gelöscht, nichts zu melden.
 */
export type CleanupNoticeKind = "leftover" | "session-ended" | "completed";

export function cleanupNoticeKind(report: SignOutCleanupReport): CleanupNoticeKind {
  if (!report.resolved) return "leftover";
  return hasForcedSignOutLoss(report.loss) ? "session-ended" : "completed";
}

/**
 * Titel und Beschreibung des Bereinigungsdialogs. Lokale Reste werden nur
 * genannt, wenn tatsächlich noch Schlüssel übrig sind; sonst bleibt der Text
 * bei den offenen Teilschritten (Push, Matrix, Arbeitsspeicher, Sitzungszeile).
 */
export function describeCleanupNotice(report: SignOutCleanupReport): { title: string; description: string } {
  if (report.remaining.length > 0) {
    const stepHint = report.failures.length > 0
      ? " Prüfe die offenen Schritte und bereinige erneut."
      : " Bereinige erneut.";
    return {
      title: "Lokale Daten blieben zurück",
      description: "Die Abmeldung ist abgeschlossen, aber nicht alle lokalen Bestände dieses Kontos konnten gelöscht werden. "
        + "Auf diesem Gerät liegen weiterhin Daten aus der Sitzung."
        + stepHint
        + " Wenn es weiter fehlschlägt, lösche die Browserdaten für diese Seite.",
    };
  }
  return {
    title: "Offene Schritte bei der Abmeldung",
    description: "Die Abmeldung ist abgeschlossen, aber einzelne Teilschritte sind offen. Die Sitzung ist beendet. "
      + "Prüfe die Liste und stoße die offenen Schritte erneut an.",
  };
}

/** Kurztext für die Meldung; leer, wenn nichts offen ist. */
export function describeCleanupRemainder(report: SignOutCleanupReport): string {
  if (report.resolved) return "";
  const parts: string[] = [];
  if (report.remaining.length > 0) {
    parts.push(`${report.remaining.length} lokale${report.remaining.length === 1 ? "r Bestand" : " Bestände"} noch vorhanden`);
  }
  if (report.failures.length > 0) {
    parts.push(`${report.failures.length} offene${report.failures.length === 1 ? "r Schritt" : " Schritte"}`);
  }
  return parts.join(", ");
}

/** Schrittnamen für die Anzeige; dedupliziert und in fester Reihenfolge. */
export function failedCleanupSteps(report: SignOutCleanupReport): SignOutCleanupStep[] {
  const present = new Set(report.failures.map(failure => failure.step));
  return (Object.keys(SIGN_OUT_CLEANUP_STEP_LABELS) as SignOutCleanupStep[]).filter(step => present.has(step));
}
