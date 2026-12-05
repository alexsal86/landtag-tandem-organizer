/**
 * Sperrflag für lokale Schreiber.
 *
 * Läuft in einem Tab eine Abmeldung (eigene oder die eines anderen Tabs), darf
 * kein lokaler Schreibpfad mehr Daten anlegen: sonst schreibt ein Tipp-Event
 * genau nach der Bereinigung einen neuen Entwurf, und die Abmeldung hätte den
 * Bestand nicht wirklich entfernt. Das Flag gilt für das ganze Browserprofil,
 * liegt zusätzlich in `sessionStorage` (pro Tab, kein Geheimnis) und überlebt
 * damit ein Neuladen während der Abmeldung.
 *
 * Aufgehoben wird die Sperre nur ausdrücklich (nächste Anmeldung), nie durch
 * Zeitablauf – ein hängender Tab soll nicht still weiter schreiben.
 */

export const LOCAL_WRITE_LOCK_PREFIX = "local_write_lock:";

export type LocalWriteLock = {
  userId: string;
  reason: string;
  at: number;
};

let state: LocalWriteLock | null = null;
const listeners = new Set<(lock: LocalWriteLock | null) => void>();

/** Reine Prüfung: Darf in diesem Zustand lokal geschrieben werden? */
export function localWriteBlocked(lock: LocalWriteLock | null): boolean {
  return lock !== null;
}

export function localWriteLockState(): LocalWriteLock | null {
  return state;
}

/** `true`, solange die Abmeldung läuft – jeder Schreiber fragt das vorher. */
export function localWritesAllowed(): boolean {
  return !localWriteBlocked(state);
}

/**
 * Ein lokaler Schreibversuch während der Sperre.
 *
 * Er wird bewusst geworfen und nicht still verworfen: Ein Aufrufer, der einen
 * bestätigten Commit erwartet (etwa der Notiz-Editor), darf seinen Entwurf nur
 * löschen, wenn der Schreibvorgang wirklich abgeschlossen wurde.
 */
export class LocalWritesLockedError extends Error {
  constructor(message = "Lokales Speichern ist während der Abmeldung gesperrt") {
    super(message);
    this.name = "LocalWritesLockedError";
  }
}

/** Wirft, solange die Sperre aktiv ist; ohne Sperre passiert nichts. */
export function assertLocalWritesAllowed(): void {
  if (localWriteBlocked(state)) throw new LocalWritesLockedError();
}

export function subscribeLocalWriteLock(listener: (lock: LocalWriteLock | null) => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function emit(): void {
  for (const listener of listeners) {
    try { listener(state); } catch { /* Ein Listener darf die Sperre nicht aufhalten. */ }
  }
}

/**
 * Sperrt alle lokalen Schreiber für dieses Konto. Idempotent für dasselbe
 * Konto; eine Sperre eines anderen Kontos wird ersetzt, damit ein Wechsel der
 * Anmeldung nicht die Sperre des vorherigen Kontos mitschleppt.
 */
export function lockLocalWrites(userId: string, reason: string, at = Date.now()): LocalWriteLock {
  if (state?.userId === userId) return state;
  if (state) unlockLocalWrites();
  state = { userId, reason, at };
  try {
    sessionStorage.setItem(`${LOCAL_WRITE_LOCK_PREFIX}${userId}`, JSON.stringify({ reason, at }));
  } catch { /* Blockierter Speicher: die Sperre gilt trotzdem im Tab. */ }
  emit();
  return state;
}

/** Hebt die Sperre auf – nur beim nächsten Anmelden oder in Tests. */
export function unlockLocalWrites(): void {
  const previous = state;
  state = null;
  if (previous) {
    try { sessionStorage.removeItem(`${LOCAL_WRITE_LOCK_PREFIX}${previous.userId}`); } catch { /* Optional. */ }
  }
  emit();
}

/** Stellt eine Sperre nach einem Neuladen wieder her (sessionStorage, pro Tab). */
export function restoreLocalWriteLock(userId: string): LocalWriteLock | null {
  if (state?.userId === userId) return state;
  // Eine Sperre eines anderen Kontos gilt hier nicht und wird nicht übernommen.
  if (state) unlockLocalWrites();
  try {
    const raw = sessionStorage.getItem(`${LOCAL_WRITE_LOCK_PREFIX}${userId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { reason?: unknown; at?: unknown };
    const at = typeof parsed.at === "number" ? parsed.at : Date.now();
    const reason = typeof parsed.reason === "string" ? parsed.reason : "Abmeldung läuft";
    state = { userId, reason, at };
    emit();
    return state;
  } catch {
    return null;
  }
}
