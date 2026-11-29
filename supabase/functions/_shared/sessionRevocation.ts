/**
 * Serverseitiger Widerruf aller Anmeldesitzungen („Von allen Geräten
 * abmelden“).
 *
 * Der Admin-Endpunkt von GoTrue widerruft Sitzungen **anhand eines gültigen
 * JWT**, nicht anhand einer Benutzer-ID: `signOut(userId, "global")` schickt die
 * UUID als Token, scheitert und ändert nichts. Deshalb reicht die Edge Function
 * das Bearer-Token des Aufrufers durch.
 *
 * Erfolg wird erst gemeldet, wenn der Auth-Server den Widerruf bestätigt hat;
 * die Sitzungstabelle wird erst danach geleert. Die Regeln sind rein, damit der
 * Selbsttest sie ohne Netzwerk prüfen kann.
 */

export type RevocationRequest =
  | { ok: true; token: string }
  | { ok: false; status: number; message: string };

/** Liest das Bearer-Token; alles andere ist keine Anmeldung. */
export function bearerToken(authHeader: string | null | undefined): string | null {
  if (!authHeader) return null;
  const match = /^Bearer\s+(\S+)$/i.exec(authHeader.trim());
  const token = match?.[1] ?? "";
  return token.length > 0 ? token : null;
}

/** Prüft die Anmeldung, bevor widerrufen wird. */
export function sessionRevocationRequest(authHeader: string | null | undefined): RevocationRequest {
  const token = bearerToken(authHeader);
  if (!token) return { ok: false, status: 401, message: "Keine gültige Anmeldung" };
  return { ok: true, token };
}

export type RevocationOutcome = { ok: true } | { ok: false; status: number; message: string };

/**
 * Antwort des Auth-Servers auswerten. Jeder Fehler ist ein Fehlschlag – auch ein
 * protokollierter, denn der Widerruf ist dann nicht bestätigt.
 */
export function sessionRevocationOutcome(
  error: { message?: string | null } | null | undefined,
): RevocationOutcome {
  if (error) {
    const message = typeof error.message === "string" ? error.message.trim() : "";
    return { ok: false, status: 502, message: message || "Sitzungen konnten nicht widerrufen werden" };
  }
  return { ok: true };
}

/** Die Sitzungstabelle darf erst nach bestätigtem Widerruf geleert werden. */
export function mayClearSessionTable(outcome: RevocationOutcome): boolean {
  return outcome.ok;
}
