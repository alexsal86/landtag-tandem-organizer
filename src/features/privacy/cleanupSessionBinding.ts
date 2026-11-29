/**
 * Bindung asynchroner Bereinigungen an die Sitzung, zu der sie gehören.
 *
 * Nach einer Abmeldung oder einem Sitzungsende läuft die lokale Bereinigung
 * weiter, während der Browser bereits wieder eine andere Person anmelden kann.
 * Ohne Bindung würde ein später `resetSessionMemory` den Query-Cache des neuen
 * Kontos leeren, ein Push-Widerruf dessen Gerät abmelden oder ein
 * geräteweiter Matrix-Speicher gelöscht, der inzwischen dem neuen Konto gehört.
 *
 * Deshalb hält dieses Modul die aktuell aktive Sitzung (Konto + Sitzungsschlüssel)
 * und stellt eine Lease aus. Eine Lease bleibt gültig, solange **keine** Sitzung
 * aktiv ist (die Bereinigung nach dem Ende) oder die aktive Sitzung noch genau
 * die erwartete ist. Sobald eine andere Sitzung – auch dieselbe Person in einer
 * neuen Sitzung – aktiv wird, ist sie ungültig. Der Schlüssel ist die
 * Sitzungskennung aus dem Token; er wird nie gespeichert oder protokolliert.
 */

export type CleanupSessionBinding = {
  userId: string;
  /** Sitzungskennung; bei fehlender Kennung ein opaker Tokenfingerabdruck. */
  sessionKey: string;
};

export type CleanupSessionLease = CleanupSessionBinding & {
  isCurrent(): boolean;
};

let activeSession: CleanupSessionBinding | null = null;

/** Wird bei jeder Auth-Statusänderung und beim Laden der Sitzung gesetzt. */
export function setActiveCleanupSession(binding: CleanupSessionBinding | null): void {
  activeSession = binding;
}

export function activeCleanupSession(): CleanupSessionBinding | null {
  return activeSession;
}

/** Nur für Tests. */
export function resetActiveCleanupSession(): void {
  activeSession = null;
}

/**
 * Reine Regel: Eine Bereinigung darf fortfahren, wenn keine Sitzung aktiv ist
 * oder die aktive Sitzung noch die erwartete ist. Eine neue Sitzung derselben
 * Person hat einen anderen Schlüssel und blockiert ebenfalls.
 */
export function cleanupSessionMayContinue(
  expected: CleanupSessionBinding,
  active: CleanupSessionBinding | null,
): boolean {
  if (active === null) return true;
  if (active.userId !== expected.userId) return false;
  if (!expected.sessionKey || !active.sessionKey) return false;
  return active.sessionKey === expected.sessionKey;
}

/** Lease für die Sitzung, die gerade bereinigt wird. */
export function cleanupLeaseFor(expected: CleanupSessionBinding): CleanupSessionLease {
  return {
    ...expected,
    isCurrent: () => cleanupSessionMayContinue(expected, activeSession),
  };
}

/**
 * Nimmt die aktuell aktive Sitzung als erwartete Sitzung. Ist keine aktiv,
 * bleibt die Lease offen für die Bereinigung nach dem Ende; eine später
 * beginnende Sitzung macht sie ungültig.
 */
export function captureCleanupLease(userId: string): CleanupSessionLease {
  if (!userId) return cleanupLeaseFor({ userId: "", sessionKey: "" });
  const active = activeSession;
  return cleanupLeaseFor({
    userId,
    sessionKey: active?.userId === userId ? active.sessionKey : "",
  });
}

/** Nach einem Sitzungsende: erwartete Sitzung, aber aktuell ist keine aktiv. */
export function endedSessionLease(binding: CleanupSessionBinding): CleanupSessionLease {
  return cleanupLeaseFor(binding);
}

/** Für Hintergrundarbeit, die nur ohne jede Anmeldung laufen darf. */
export function noActiveSessionLease(): CleanupSessionLease {
  return {
    userId: "",
    sessionKey: "",
    isCurrent: () => activeSession === null,
  };
}
