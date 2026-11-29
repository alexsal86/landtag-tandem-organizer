/**
 * Serverseitiges Sperren von Matrix-Zugängen beim Ausscheiden.
 *
 * Wer einen Arbeitsbereich verlässt, darf den dort gespeicherten Matrix-Zugang
 * nicht weiter benutzen. Die RLS-Policy von `matrix_credentials` verhindert
 * seit der Mitgliedschaftsprüfung nur das Lesen; ein bereits kopierter
 * Zugangstoken bliebe am Homeserver gültig. Deshalb meldet dieser Prozess die
 * Sitzung mit dem gespeicherten Token ab
 * (`POST /_matrix/client/v3/logout/all`) und entfernt erst danach die Zeile.
 *
 * Die Regeln sind rein (URL, Antwortklassifizierung, Löschfreigabe), damit der
 * Selbsttest sie ohne Homeserver prüfen kann. Ablage und `fetch` werden
 * injiziert; der Aufrufer (manage-tenant-user) reicht den Service-Client und
 * die echte Netzwerkfunktion herein.
 */

export const MATRIX_LOGOUT_ALL_PATH = "/_matrix/client/v3/logout/all";
export const DEFAULT_MATRIX_HOMESERVER = "https://matrix.org";

export type MatrixCredentialRow = {
  user_id: string;
  tenant_id: string;
  matrix_user_id: string | null;
  access_token: string;
  homeserver_url: string | null;
  /** Token aus der Zeit der büroweit lesbaren Profilspalte. */
  legacy_exposed?: boolean;
};

export type MatrixRevocationStatus = "revoked" | "already_invalid" | "failed";

export type MatrixRevocationOutcome = {
  tenantId: string;
  status: MatrixRevocationStatus;
  error?: string;
};

/** Abmelde-Endpunkt des Homeservers; `null`, wenn die URL unbrauchbar ist. */
export function matrixLogoutAllUrl(homeserverUrl: string | null | undefined): string | null {
  const raw = (homeserverUrl ?? "").trim() || DEFAULT_MATRIX_HOMESERVER;
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
  const base = `${parsed.origin}${parsed.pathname.replace(/\/+$/, "")}`;
  return `${base}${MATRIX_LOGOUT_ALL_PATH}`;
}

/**
 * Antwort des Homeservers einordnen. Ein bereits ungültiger Token gilt als
 * gesperrt (nichts mehr zu tun), alles andere als Fehlschlag – dann bleibt die
 * Zeile für einen späteren Versuch liegen.
 */
export function classifyMatrixLogout(input: { status: number; errcode?: string | null }): MatrixRevocationStatus {
  if (input.status >= 200 && input.status < 300) return "revoked";
  if ((input.status === 401 || input.status === 403) && input.errcode === "M_UNKNOWN_TOKEN") return "already_invalid";
  return "failed";
}

/** Nur ein abgemeldeter oder schon ungültiger Zugang darf die Zeile entfernen. */
export function shouldDeleteMatrixCredential(status: MatrixRevocationStatus): boolean {
  return status === "revoked" || status === "already_invalid";
}

export type MatrixCredentialStore = {
  list: (input: { userId: string; tenantId: string | null }) => Promise<MatrixCredentialRow[]>;
  remove: (input: { userId: string; tenantId: string }) => Promise<void>;
};

export type MatrixRevocationReport = {
  revoked: number;
  alreadyInvalid: number;
  failed: number;
  /** Zeilen, die nach dem Lauf noch liegen (fehlgeschlagen oder Löschen scheiterte). */
  keptRows: number;
  outcomes: MatrixRevocationOutcome[];
};

/** Fordert die Abmeldung aller Matrix-Sitzungen dieses Zugangs an. */
export async function revokeMatrixCredential(
  row: MatrixCredentialRow,
  options: { fetchImpl?: typeof fetch; timeoutMs?: number } = {},
): Promise<MatrixRevocationOutcome> {
  const url = matrixLogoutAllUrl(row.homeserver_url);
  if (!url || !row.access_token) {
    return { tenantId: row.tenant_id, status: "failed", error: "Homeserver oder Zugangstoken fehlt" };
  }
  const request = options.fetchImpl ?? fetch;
  const timeoutMs = Math.max(1_000, Math.trunc(options.timeoutMs ?? 5_000));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await request(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${row.access_token}`, "Content-Type": "application/json" },
      body: "{}",
      signal: controller.signal,
    });
    const body = (await response.json().catch(() => null)) as { errcode?: string; error?: string } | null;
    const status = classifyMatrixLogout({ status: response.status, errcode: body?.errcode ?? null });
    if (status === "failed") {
      return { tenantId: row.tenant_id, status, error: body?.errcode ?? body?.error ?? `HTTP ${response.status}` };
    }
    return { tenantId: row.tenant_id, status };
  } catch (error) {
    return { tenantId: row.tenant_id, status: "failed", error: error instanceof Error ? error.message : String(error) };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Sperrt alle Zugänge eines Kontos – optional nur die eines Arbeitsbereichs.
 * Wirft nicht: Fehlschläge landen im Bericht, damit das Ausscheiden selbst
 * nicht an einem nicht erreichbaren Homeserver scheitert.
 */
export async function revokeMatrixAccessForUser(input: {
  store: MatrixCredentialStore;
  userId: string;
  tenantId?: string | null;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): Promise<MatrixRevocationReport> {
  const rows = await input.store.list({ userId: input.userId, tenantId: input.tenantId ?? null });
  const outcomes: MatrixRevocationOutcome[] = [];
  let revoked = 0;
  let alreadyInvalid = 0;
  let failed = 0;
  let keptRows = 0;
  for (const row of rows) {
    const outcome = await revokeMatrixCredential(row, { fetchImpl: input.fetchImpl, timeoutMs: input.timeoutMs });
    outcomes.push(outcome);
    if (outcome.status === "revoked") revoked += 1;
    if (outcome.status === "already_invalid") alreadyInvalid += 1;
    if (outcome.status === "failed") failed += 1;
    if (!shouldDeleteMatrixCredential(outcome.status)) {
      keptRows += 1;
      continue;
    }
    try {
      await input.store.remove({ userId: row.user_id, tenantId: row.tenant_id });
    } catch {
      keptRows += 1;
    }
  }
  return { revoked, alreadyInvalid, failed, keptRows, outcomes };
}

export type MatrixRevocationQueueDecision = {
  /** `true`: nichts mehr zu sperren – die Anforderung darf geschlossen werden. */
  resolve: boolean;
  /** Grund für den nächsten Versuch; `null`, wenn geschlossen wird. */
  error: string | null;
};

/**
 * Ergebnis eines Sperrversuchs für die Outbox (`matrix_revocation_outbox`).
 *
 * Geschlossen wird erst, wenn keine Zugangszeile mehr liegen bleibt. Ein
 * nicht erreichbarer Homeserver, eine fehlgeschlagene Abmeldung oder ein
 * Fehler beim Auflisten halten die Anforderung offen – der nächste Lauf
 * versucht es erneut, statt den Token still gültig zu lassen.
 */
export function planMatrixRevocationQueueOutcome(input: {
  report?: MatrixRevocationReport | null;
  error?: string | null;
}): MatrixRevocationQueueDecision {
  const failure = (input.error ?? "").trim();
  if (failure) return { resolve: false, error: failure };
  const report = input.report;
  if (!report) return { resolve: false, error: "Kein Sperrbericht" };
  if (report.keptRows === 0 && report.failed === 0) return { resolve: true, error: null };
  const failures = report.outcomes
    .filter(outcome => outcome.status === "failed")
    .map(outcome => `${outcome.tenantId}: ${outcome.error ?? "unbekannter Fehler"}`);
  return {
    resolve: false,
    error: failures.length > 0
      ? failures.join("; ")
      : `${report.keptRows} Matrix-Zugangszeile(n) blieben liegen`,
  };
}

export type LegacyMatrixCredentialStore = {
  /** Alle Zeilen mit `legacy_exposed = true`, kontoübergreifend. */
  listExposed: () => Promise<MatrixCredentialRow[]>;
  remove: (input: { userId: string; tenantId: string }) => Promise<void>;
};

export type LegacyRevocationReport = {
  /** Wie viele belastete Tokens gefunden wurden. */
  candidates: number;
  dryRun: boolean;
  revoked: number;
  alreadyInvalid: number;
  failed: number;
  keptRows: number;
  outcomes: MatrixRevocationOutcome[];
};

/**
 * Widerruft den gesamten Altbestand: Tokens, die vor der Trennung von
 * `profiles` für das ganze Büro lesbar waren. `dryRun` (Standard) zählt nur;
 * erst mit `dryRun: false` wird am Homeserver abgemeldet und gelöscht.
 */
export async function revokeLegacyExposedMatrixAccess(input: {
  store: LegacyMatrixCredentialStore;
  dryRun?: boolean;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): Promise<LegacyRevocationReport> {
  const dryRun = input.dryRun !== false;
  const rows = await input.store.listExposed();
  if (dryRun) {
    return { candidates: rows.length, dryRun, revoked: 0, alreadyInvalid: 0, failed: 0, keptRows: rows.length, outcomes: [] };
  }
  const outcomes: MatrixRevocationOutcome[] = [];
  let revoked = 0;
  let alreadyInvalid = 0;
  let failed = 0;
  let keptRows = 0;
  for (const row of rows) {
    const outcome = await revokeMatrixCredential(row, { fetchImpl: input.fetchImpl, timeoutMs: input.timeoutMs });
    outcomes.push(outcome);
    if (outcome.status === "revoked") revoked += 1;
    if (outcome.status === "already_invalid") alreadyInvalid += 1;
    if (outcome.status === "failed") failed += 1;
    if (!shouldDeleteMatrixCredential(outcome.status)) {
      keptRows += 1;
      continue;
    }
    try {
      await input.store.remove({ userId: row.user_id, tenantId: row.tenant_id });
    } catch {
      keptRows += 1;
    }
  }
  return { candidates: rows.length, dryRun, revoked, alreadyInvalid, failed, keptRows, outcomes };
}
