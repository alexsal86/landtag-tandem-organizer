/**
 * Regeln für den Widerruf des Matrix-Altbestands in der Superadmin-Oberfläche.
 *
 * Der Server (`manage-tenant-user`, Aktion `revokeLegacyMatrixCredentials`)
 * zählt im Trockenlauf nur die belasteten Tokens und meldet sie erst mit
 * `dryRun: false` am Homeserver ab. Die Oberfläche darf den echten Widerruf
 * deshalb erst nach einem Trockenlauf mit mindestens einem Kandidaten und einer
 * ausdrücklichen Bestätigung starten. Die Regeln sind rein, damit der
 * Selbsttest den Ablauf ohne Homeserver prüfen kann.
 */

export type LegacyRevocationOutcome = {
  tenantId: string;
  status: string;
  error?: string;
};

export type LegacyRevocationReport = {
  /** Wie viele belastete Tokens der Lauf gefunden hat. */
  candidates: number;
  dryRun: boolean;
  revoked: number;
  alreadyInvalid: number;
  failed: number;
  /** Zeilen, die nach dem Lauf noch liegen (fehlgeschlagen oder nicht löschbar). */
  keptRows: number;
  outcomes: LegacyRevocationOutcome[];
};

const isCount = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 0;

const isOutcome = (value: unknown): value is LegacyRevocationOutcome => {
  if (!value || typeof value !== "object") return false;
  const outcome = value as Record<string, unknown>;
  return typeof outcome.tenantId === "string"
    && typeof outcome.status === "string"
    && (outcome.error === undefined || typeof outcome.error === "string");
};

/** Antwort des Servers prüfen; fehlende oder negative Zahlen gelten als ungültig. */
export function parseLegacyRevocationReport(raw: unknown): LegacyRevocationReport | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Record<string, unknown>;
  if (
    !isCount(value.candidates)
    || typeof value.dryRun !== "boolean"
    || !isCount(value.revoked)
    || !isCount(value.alreadyInvalid)
    || !isCount(value.failed)
    || !isCount(value.keptRows)
  ) {
    return null;
  }
  return {
    candidates: value.candidates,
    dryRun: value.dryRun,
    revoked: value.revoked,
    alreadyInvalid: value.alreadyInvalid,
    failed: value.failed,
    keptRows: value.keptRows,
    outcomes: Array.isArray(value.outcomes) ? value.outcomes.filter(isOutcome) : [],
  };
}

/** Anfrage an `manage-tenant-user`; der Trockenlauf ist immer ausdrücklich. */
export function legacyRevocationRequest(dryRun: boolean): {
  action: "revokeLegacyMatrixCredentials";
  dryRun: boolean;
} {
  return { action: "revokeLegacyMatrixCredentials", dryRun };
}

/**
 * Darf der echte Widerruf angeboten werden? Nur nach einem Trockenlauf mit
 * mindestens einem belasteten Token; ein echtes Ergebnis oder eine leere Liste
 * öffnet keine zweite Bestätigung.
 */
export function canConfirmLegacyRevocation(report: LegacyRevocationReport | null): boolean {
  return report !== null && report.dryRun && report.candidates > 0;
}

export function legacyRevocationDryRunText(report: LegacyRevocationReport): string {
  if (report.candidates === 0) return "Keine belasteten Tokens gefunden.";
  return report.candidates === 1
    ? "1 belastetes Token gefunden."
    : `${report.candidates} belastete Tokens gefunden.`;
}

/** Ergebnis mit genau den geforderten Zahlen: widerrufen, fehlgeschlagen, verblieben. */
export function legacyRevocationResultText(report: LegacyRevocationReport): string {
  const rows = report.keptRows === 1 ? "1 Zeile verblieben" : `${report.keptRows} Zeilen verblieben`;
  const base = `${report.revoked} widerrufen, ${report.failed} fehlgeschlagen, ${rows}`;
  return report.alreadyInvalid > 0
    ? `${base}, ${report.alreadyInvalid} bereits ungültig`
    : base;
}

export function legacyRevocationNeedsAttention(report: LegacyRevocationReport): boolean {
  return report.failed > 0 || report.keptRows > 0;
}

/** Fehlgeschlagene Tokens für die Meldung; ohne Zugangstoken, nur Arbeitsbereich und Grund. */
export function failedLegacyRevocationOutcomes(report: LegacyRevocationReport): LegacyRevocationOutcome[] {
  return report.outcomes.filter(outcome => outcome.status === "failed");
}
