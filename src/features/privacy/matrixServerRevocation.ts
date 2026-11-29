/**
 * Serverseitige Entwertung des Matrix-Zugangs beim Abmelden.
 *
 * `disconnectMatrixForSignOut` trennt nur den lokalen Client; der Access-Token
 * bliebe am Homeserver gültig. Deshalb ruft die Abmeldung – solange die
 * Supabase-Sitzung noch besteht – die geschützte Edge Function
 * `revoke-matrix-session` auf. Sie meldet den eigenen Zugang mit
 * `POST /_matrix/client/v3/logout/all` ab und entfernt die Zugangszeile erst,
 * wenn der Homeserver die Abmeldung bestätigt oder den Token bereits als
 * ungültig meldet.
 *
 * Der Aufruf ist best-effort: Ein nicht erreichbarer Homeserver, ein Zeitlimit
 * oder ein Fehler verhindert die lokale Abmeldung nicht. Das Ergebnis landet
 * als eigener Schritt im Abmeldebericht, damit der Nutzer nicht glaubt, der
 * Zugang sei sicher entwertet.
 */

export type MatrixServerRevocationStatus = "skipped" | "revoked" | "already-invalid" | "failed" | "timeout";

export type MatrixServerRevocationOutcome = {
  tenantId?: string;
  status?: string;
  error?: string;
};

export type MatrixServerRevocationReport = {
  revoked?: number;
  alreadyInvalid?: number;
  failed?: number;
  keptRows?: number;
  outcomes?: MatrixServerRevocationOutcome[];
};

export type MatrixServerRevocationResponse = {
  data?: { report?: MatrixServerRevocationReport } | null;
  error?: { message?: string } | null;
};

export type MatrixServerRevocationResult = {
  status: MatrixServerRevocationStatus;
  problems: string[];
  report?: MatrixServerRevocationReport;
};

const reasonText = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** Baut aus dem Serverbericht die Meldung für den Abmeldebericht. */
export function summarizeMatrixServerRevocation(report: MatrixServerRevocationReport | null | undefined): MatrixServerRevocationResult {
  if (!report) {
    return { status: "failed", problems: ["Matrix-Zugang konnte am Server nicht geprüft werden: Antwort ohne Bericht."] };
  }
  const failed = Math.max(0, Math.trunc(report.failed ?? 0));
  const keptRows = Math.max(0, Math.trunc(report.keptRows ?? 0));
  const revoked = Math.max(0, Math.trunc(report.revoked ?? 0));
  const alreadyInvalid = Math.max(0, Math.trunc(report.alreadyInvalid ?? 0));
  if (failed > 0 || keptRows > 0) {
    const details = (report.outcomes ?? [])
      .filter(outcome => outcome.status === "failed" || outcome.error)
      .map(outcome => formatOutcome(outcome))
      .filter(Boolean);
    return {
      status: "failed",
      report,
      problems: [
        `Matrix-Zugang konnte am Server nicht vollständig entwertet werden${details.length > 0 ? `: ${details.join("; ")}` : "."}`,
      ],
    };
  }
  if (revoked > 0) return { status: "revoked", problems: [], report };
  if (alreadyInvalid > 0) return { status: "already-invalid", problems: [], report };
  return { status: "skipped", problems: [], report };
}

const formatOutcome = (outcome: MatrixServerRevocationOutcome): string => {
  const tenant = (outcome.tenantId ?? "").trim();
  const error = (outcome.error ?? "").trim();
  if (!tenant && !error) return "";
  return [tenant, error].filter(Boolean).join(": ");
};

/**
 * Ruft die Edge Function mit Zeitlimit auf. `invoke` wird injiziert, damit der
 * Selbsttest Erfolg, Fehlschlag und Timeout ohne Netz prüfen kann.
 */
export async function revokeMatrixServerSessionForSignOut(input: {
  invoke: (options?: { signal?: AbortSignal }) => Promise<MatrixServerRevocationResponse>;
  timeoutMs?: number;
  shouldContinue?: () => boolean;
}): Promise<MatrixServerRevocationResult> {
  if (input.shouldContinue && !input.shouldContinue()) {
    return { status: "skipped", problems: [] };
  }
  const timeoutMs = Math.max(500, Math.trunc(input.timeoutMs ?? 4_000));
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new Error(`Zeitlimit von ${timeoutMs} ms überschritten`));
      }, timeoutMs);
    });
    const response = await Promise.race([
      input.invoke({ signal: controller.signal }),
      timeout,
    ]);
    if (input.shouldContinue && !input.shouldContinue()) {
      return { status: "skipped", problems: [] };
    }
    if (response.error) {
      return {
        status: "failed",
        problems: [`Matrix-Zugang konnte am Server nicht entwertet werden: ${response.error.message ?? "Edge Function fehlgeschlagen."}`],
      };
    }
    return summarizeMatrixServerRevocation(response.data?.report);
  } catch (error) {
    const timedOut = controller.signal.aborted;
    return {
      status: timedOut ? "timeout" : "failed",
      problems: [
        timedOut
          ? `Matrix-Zugang konnte am Server nicht rechtzeitig entwertet werden (Zeitlimit ${timeoutMs} ms).`
          : `Matrix-Zugang konnte am Server nicht entwertet werden: ${reasonText(error)}`,
      ],
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}
