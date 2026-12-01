/**
 * Fehler in Toasts: Nutzerinnen und Nutzer erfahren, was nicht geklappt hat,
 * welche Wirkung das hat und was sie als Nächstes tun können. Technische
 * Details (SQL, HTTP-Codes, Stacktraces) bleiben im Debug-Log.
 */

export type ToastErrorKind =
  | "network"
  | "session"
  | "permission"
  | "conflict"
  | "dependency"
  | "not-found"
  | "validation"
  | "rate-limit"
  | "timeout"
  | "unknown";

const TECHNICAL_PATTERNS: RegExp[] = [
  /PGRST\d+/i,
  /PostgREST/i,
  /Supabase/i,
  /duplicate key/i,
  /unique constraint/i,
  /violates .*constraint/i,
  /row-level security/i,
  /permission denied/i,
  /foreign key/i,
  /invalid input syntax/i,
  /null value in column/i,
  /relation ".*" does not exist/i,
  /column ".*" does not exist/i,
  /JWT/i,
  /Failed to fetch/i,
  /NetworkError/i,
  /Network request failed/i,
  /fetch failed/i,
  /ECONN|ENOTFOUND|ETIMEDOUT/i,
  /TypeError/i,
  /Cannot read propert/i,
  /is not a function/i,
  /HTTP\s*[45]\d\d/i,
  /\b(401|403|409|422|42501|23502|23503|23505|22P02)\b/,
];

/** Erkennt typische technische Fehlertexte, die nicht in die Oberfläche gehören. */
export const isTechnicalErrorText = (value: string | null | undefined): boolean => {
  const text = (value ?? "").trim();
  if (!text) return false;
  return TECHNICAL_PATTERNS.some((pattern) => pattern.test(text));
};

const errorText = (error: unknown): string => {
  if (!error) return "";
  if (typeof error === "string") return error;
  if (error instanceof Error) return `${error.name}: ${error.message}`;
  if (typeof error === "object") {
    const record = error as { code?: unknown; status?: unknown; message?: unknown; details?: unknown; hint?: unknown };
    return [record.code, record.status, record.message, record.details, record.hint]
      .filter((part) => (typeof part === "string" && part.trim().length > 0) || typeof part === "number")
      .map(String)
      .join(" ");
  }
  return String(error);
};

/** Ordnet einen Fehler einer verständlichen Ursache zu. */
export const classifyToastError = (error: unknown): ToastErrorKind => {
  const text = errorText(error);
  if (!text) return "unknown";

  if (/(jwt|pgrst301|not authenticated|auth session|invalid token|session expired|refresh token|token has expired|unauthorized|anmeldung abgelaufen|\b401\b)/i.test(text)) {
    return "session";
  }
  if (/(failed to fetch|networkerror|network request failed|fetch failed|econn|enotfound|offline|netzwerk|service unavailable|\b50[23]\b)/i.test(text)) {
    return "network";
  }
  if (/(rate limit|too many requests|429|zu viele anfragen)/i.test(text)) return "rate-limit";
  if (/(timeout|timed out|etimedout|\b408\b|\b504\b)/i.test(text)) return "timeout";
  if (/(permission denied|row-level security|42501|403|keine berechtigung)/i.test(text)) return "permission";
  if (/(duplicate key|unique constraint|23505|409|note_conflict|inzwischen geändert|revision[^.]*(konflikt|conflict|geändert)|konflikt[^.]*revision|bereits vorhanden)/i.test(text)) {
    return "conflict";
  }
  if (/(foreign key|23503|wird noch verwendet|abhängig)/i.test(text)) return "dependency";
  if (/(pgrst116|404|not found|keine zeile|0 rows|nicht mehr vorhanden)/i.test(text)) return "not-found";
  if (/(invalid input syntax|null value in column|23502|22p02|400|422|check constraint|ungültig|unvollständig)/i.test(text)) {
    return "validation";
  }
  return "unknown";
};

export type ToastRecoveryKind = "reauth" | "reload" | "compare-conflict";

/**
 * Wählt die Recovery-Aktion allein aus der Ursache. Ein Konfliktvergleich ist
 * nur möglich, wenn der Aufrufer den fachlichen Vergleich mitgibt; sonst wird
 * die Ansicht neu geladen, damit der aktuelle Stand sichtbar wird.
 */
export const resolveToastRecovery = (
  kind: ToastErrorKind,
  { conflictComparison = false }: { conflictComparison?: boolean } = {},
): ToastRecoveryKind | null => {
  switch (kind) {
    case "session":
      return "reauth";
    case "conflict":
      return conflictComparison ? "compare-conflict" : "reload";
    case "network":
    case "not-found":
    case "timeout":
    case "unknown":
      return "reload";
    case "permission":
    case "dependency":
    case "validation":
    case "rate-limit":
      return null;
  }
};

const IMPACT: Record<ToastErrorKind, string> = {
  network: "Die Verbindung zum Server ist unterbrochen; die Änderung wurde nicht gespeichert.",
  session: "Ihre Anmeldung ist abgelaufen; die Änderung wurde nicht gespeichert.",
  permission: "Für diese Aktion fehlt die Berechtigung; es wurde nichts geändert.",
  conflict: "Die Änderung kollidiert mit einem bereits vorhandenen Eintrag; es wurde nichts gespeichert.",
  dependency: "Der Eintrag wird noch an anderer Stelle verwendet; es wurde nichts geändert.",
  "not-found": "Der Eintrag ist nicht mehr vorhanden oder wurde inzwischen geändert; es wurde nichts gespeichert.",
  validation: "Die Angaben sind unvollständig oder ungültig; es wurde nichts gespeichert.",
  "rate-limit": "Es wurden zu viele Anfragen in kurzer Zeit gesendet; es wurde nichts geändert.",
  timeout: "Der Server hat nicht rechtzeitig geantwortet; ob die Änderung gespeichert wurde, ist unklar.",
  unknown: "Die Aktion wurde nicht abgeschlossen; es kann sein, dass nichts gespeichert wurde.",
};

const NEXT_STEP: Record<ToastErrorKind, string> = {
  network: "Prüfen Sie Ihre Internetverbindung und versuchen Sie es erneut.",
  session: "Melden Sie sich erneut an und wiederholen Sie die Aktion.",
  permission: "Bitten Sie eine Administratorin oder einen Administrator um Zugriff.",
  conflict: "Prüfen Sie die Angaben und versuchen Sie es erneut.",
  dependency: "Lösen Sie zuerst die bestehende Verknüpfung und versuchen Sie es erneut.",
  "not-found": "Laden Sie die Ansicht neu und versuchen Sie es erneut.",
  validation: "Prüfen Sie die Eingaben und versuchen Sie es erneut.",
  "rate-limit": "Warten Sie einen Moment und versuchen Sie es erneut.",
  timeout: "Laden Sie die Ansicht neu, bevor Sie es erneut versuchen.",
  unknown: "Versuchen Sie es erneut; bleibt der Fehler, laden Sie die Seite neu.",
};

/**
 * Beschreibt einen Fehler mit Wirkung und Handlungsmöglichkeit. Eigene
 * Formulierungen ersetzen nur den jeweiligen Teil, damit die Meldung kurz und
 * fachlich präzise bleibt.
 */
export const describeToastError = ({
  error,
  impact,
  nextStep,
}: {
  error?: unknown;
  impact?: string;
  nextStep?: string;
} = {}): string => {
  const kind = classifyToastError(error);
  return `${impact ?? IMPACT[kind]} ${nextStep ?? NEXT_STEP[kind]}`.trim();
};

/**
 * Entfernt technische Details aus einer bereits formulierten Beschreibung.
 * Ein brauchbarer deutscher Vorsatz bleibt erhalten; der technische Rest wird
 * durch eine konkrete Handlungsempfehlung ersetzt.
 */
export const sanitizeToastErrorDescription = (
  description: string | null | undefined,
  fallback: string = describeToastError(),
): string | undefined => {
  const text = (description ?? "").trim();
  if (!text) return fallback;
  if (/^(unbekannter fehler|fehler|error|ein fehler ist aufgetreten)\.?$/i.test(text)) return fallback;
  if (!isTechnicalErrorText(text)) return text;

  const prefix = text.split(/\s*[:–—]\s*/)[0]?.trim();
  if (prefix && prefix.length >= 8 && !isTechnicalErrorText(prefix)) {
    return `${prefix}. Prüfen Sie die Angaben und versuchen Sie es erneut.`;
  }

  return fallback;
};
