/**
 * Löscht die eigene `user_sessions`-Zeile erst nach bestätigtem Sitzungsende.
 *
 * Die Zeile ist die Geräteübersicht: Sie darf nicht verschwinden, solange die
 * Authentifizierungssitzung noch gültig ist. Deshalb läuft das Löschen **nach**
 * `supabase.auth.signOut({ scope: "local" })` und nur, wenn dieses Ende
 * bestätigt wurde. Der eben beendete Access-Token ist bis zu seinem Ablauf
 * noch gültig und authentifiziert diesen einen DELETE; ohne ihn bliebe die
 * Zeile stehen.
 *
 * Der Aufrufer übergibt die Löschfunktion der bereits konfigurierten
 * Supabase-Verbindung. Dadurch braucht dieser Schritt weder eine eigene
 * Adresse noch einen eigenen Schlüssel aus `VITE_SUPABASE_*`; der alte Token
 * wird nur für genau diesen einen Aufruf vorangestellt.
 *
 * Die Regel ist vom Browser getrennt, damit der Selbsttest prüfen kann:
 * ohne bestätigtes Sitzungsende wird nichts gelöscht, mit ihm genau die eigene
 * Zeile (Sitzungskennung, sonst Gerätekennung – nie der User-Agent).
 */

import { planSessionRemoval } from "./sessionIdentity";

export type SessionRowRemovalScope =
  | { by: "session"; sessionId: string }
  | { by: "device"; deviceId: string };

export type SessionRowDeleteRequest = {
  userId: string;
  /** Access-Token der beendeten Sitzung; bleibt bis `exp` gültig. */
  accessToken: string;
  scope: SessionRowRemovalScope;
};

export type SessionRowDeleteResult = {
  ok: boolean;
  status?: number;
  message?: string;
};

export type SessionRowDelete = (request: SessionRowDeleteRequest) => Promise<SessionRowDeleteResult>;

export type RemoveSessionRowInput = {
  userId: string;
  /** Erst `true`, wenn das Authentifizierungsende bestätigt ist. */
  sessionEnded: boolean;
  sessionId: string | null;
  deviceId: string | null;
  accessToken: string | null;
  /** Löscht über die bereits konfigurierte Supabase-Verbindung. */
  deleteRow: SessionRowDelete;
};

/**
 * Setzt den noch gültigen Token genau für diesen einen Aufruf vor die von der
 * Supabase-Verbindung bereits gesetzten Header. Der Wrapper wird nur an
 * `from(..., { fetch })` dieser einen Anfrage übergeben.
 */
export function authorizedSessionDeleteFetch(
  accessToken: string,
  fetchImpl: typeof fetch = fetch,
): typeof fetch {
  return (input, init) => {
    const headers = new Headers(init?.headers);
    headers.set("Authorization", `Bearer ${accessToken}`);
    return fetchImpl(input, { ...init, headers });
  };
}

export type RemoveSessionRowResult = {
  /** `false` bedeutet: bewusst nichts gelöscht (Sitzung lebt noch). */
  attempted: boolean;
  removed: boolean;
  problem?: string;
};

/**
 * Löscht die Zeile über die übergebene Supabase-Verbindung mit dem Token der
 * beendeten Sitzung. Fehler werden als Problemtext zurückgegeben, nicht
 * geworfen: Die lokale Abmeldung ist bereits abgeschlossen, die Zeile bleibt
 * dann stehen und die Oberfläche meldet es.
 */
export async function removeSessionRowAfterSignOut(
  input: RemoveSessionRowInput,
): Promise<RemoveSessionRowResult> {
  if (!input.sessionEnded) return { attempted: false, removed: false };
  if (!input.userId) return { attempted: false, removed: false };

  const scope = planSessionRemoval({
    userId: input.userId,
    sessionId: input.sessionId,
    deviceId: input.deviceId,
  });
  if (scope.by === "none") {
    return {
      attempted: false,
      removed: false,
      problem: "Die Sitzungszeile konnte keiner Sitzung oder Gerätekennung zugeordnet werden.",
    };
  }
  if (!input.accessToken) {
    return {
      attempted: false,
      removed: false,
      problem: "Die Sitzungszeile blieb stehen, weil der Access-Token der beendeten Sitzung fehlte.",
    };
  }

  try {
    // Genau ein Aufruf, genau ein DELETE – mit dem Token der beendeten Sitzung.
    const result = await input.deleteRow({
      userId: input.userId,
      accessToken: input.accessToken,
      scope,
    });
    if (!result.ok) {
      return {
        attempted: true,
        removed: false,
        problem: result.status
          ? `Die Sitzungszeile konnte nach dem Sitzungsende nicht gelöscht werden (HTTP ${result.status}).`
          : `Die Sitzungszeile konnte nach dem Sitzungsende nicht gelöscht werden${result.message ? `: ${result.message}` : "."}`,
      };
    }
    return { attempted: true, removed: true };
  } catch (error: unknown) {
    return {
      attempted: true,
      removed: false,
      problem: `Die Sitzungszeile konnte nach dem Sitzungsende nicht gelöscht werden: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}
