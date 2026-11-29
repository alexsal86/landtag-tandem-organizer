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
 * Die Regel ist vom Browser getrennt, damit der Selbsttest prüfen kann:
 * ohne bestätigtes Sitzungsende wird nichts gelöscht, mit ihm genau die eigene
 * Zeile (Sitzungskennung, sonst Gerätekennung – nie der User-Agent).
 */

import { planSessionRemoval } from "./sessionIdentity";

export type RemoveSessionRowInput = {
  userId: string;
  /** Erst `true`, wenn das Authentifizierungsende bestätigt ist. */
  sessionEnded: boolean;
  sessionId: string | null;
  deviceId: string | null;
  /** Access-Token der beendeten Sitzung; bleibt bis `exp` gültig. */
  accessToken: string | null;
  url: string;
  anonKey: string;
  fetchImpl?: typeof fetch;
};

export type RemoveSessionRowResult = {
  /** `false` bedeutet: bewusst nichts gelöscht (Sitzung lebt noch). */
  attempted: boolean;
  removed: boolean;
  problem?: string;
};

const encode = (value: string): string => `eq.${value}`;

/**
 * Löscht die Zeile über PostgREST mit dem Token der beendeten Sitzung.
 * Fehler werden als Problemtext zurückgegeben, nicht geworfen: Die lokale
 * Abmeldung ist bereits abgeschlossen, die Zeile bleibt dann stehen und die
 * Oberfläche meldet es.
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
  if (!input.url || !input.anonKey) {
    return {
      attempted: false,
      removed: false,
      problem: "Die Sitzungszeile blieb stehen, weil die Supabase-Adresse nicht konfiguriert ist.",
    };
  }

  const params = new URLSearchParams({ user_id: encode(input.userId) });
  if (scope.by === "session") params.set("session_id", encode(scope.sessionId));
  else params.set("device_id", encode(scope.deviceId));

  try {
    const response = await (input.fetchImpl ?? fetch)(
      `${input.url.replace(/\/$/, "")}/rest/v1/user_sessions?${params.toString()}`,
      {
        method: "DELETE",
        headers: {
          apikey: input.anonKey,
          Authorization: `Bearer ${input.accessToken}`,
          Accept: "application/json",
          Prefer: "return=minimal",
        },
      },
    );
    if (!response.ok) {
      return {
        attempted: true,
        removed: false,
        problem: `Die Sitzungszeile konnte nach dem Sitzungsende nicht gelöscht werden (HTTP ${response.status}).`,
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
