/**
 * Dauerhafte Aufträge für eine noch ausstehende lokale Nachbereinigung.
 *
 * Der Abmelde-Merker (`local_data_signout:<userId>`) erreicht nur Tabs, die
 * noch offen sind und ein bekanntes Konto haben; nach 24 Stunden galt er
 * bisher als verfallen. Ein lange schlafender Tab oder ein Browser, der erst
 * nach der Abmeldung wieder startet, verpasste die Bereinigung dadurch ganz.
 *
 * Deshalb steht hier eine kleine, von jeder Anmeldung unabhängige Warteschlange
 * in `localStorage`: Konto-ID, Zeitpunkt, Grund und die Zahl der Versuche.
 * Sie enthält keine Notizinhalte und wird vom Register bewusst nicht gelöscht.
 * Der Läufer (`pendingCleanupRunner.ts`) arbeitet sie beim nächsten
 * Anwendungsstart ab, prüft das Ergebnis und entfernt einen Auftrag erst, wenn
 * nichts mehr offen ist.
 */

export const PENDING_CLEANUP_STORAGE_KEY = "local_data_cleanup_pending";

/** Mehr Aufträge als das sind ein Hinweis auf ein Problem, nicht auf Nutzung. */
export const PENDING_CLEANUP_MAX_ENTRIES = 10;

export type PendingCleanupReason = "signout" | "session-ended";

export type PendingCleanup = {
  userId: string;
  /** Zeitpunkt der Abmeldung bzw. des Sitzungsendes. */
  at: number;
  reason: PendingCleanupReason;
  /** Bisherige Startversuche; wird bei einem neuen Ereignis zurückgesetzt. */
  attempts: number;
  lastAttemptAt: number | null;
  /** Kurztexte des letzten Fehlschlags (maximal fünf). */
  lastProblems: string[];
};

const isReason = (value: unknown): value is PendingCleanupReason =>
  value === "signout" || value === "session-ended";

const isCount = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 0;

const isTimestamp = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value > 0;

/** Liest die gespeicherte Liste; kaputte Einträge werden verworfen. */
export function parsePendingCleanups(raw: string | null): PendingCleanup[] {
  if (!raw) return [];
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const entries: PendingCleanup[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const entry = item as Record<string, unknown>;
    if (typeof entry.userId !== "string" || entry.userId.length === 0 || entry.userId.length > 64) continue;
    if (!isTimestamp(entry.at) || !isReason(entry.reason) || !isCount(entry.attempts)) continue;
    if (seen.has(entry.userId)) continue;
    seen.add(entry.userId);
    entries.push({
      userId: entry.userId,
      at: entry.at,
      reason: entry.reason,
      attempts: entry.attempts,
      lastAttemptAt: isTimestamp(entry.lastAttemptAt) ? entry.lastAttemptAt : null,
      lastProblems: Array.isArray(entry.lastProblems)
        ? entry.lastProblems.filter((problem): problem is string => typeof problem === "string").slice(0, 5)
        : [],
    });
  }
  return entries.sort((a, b) => a.at - b.at);
}

export function listPendingCleanups(): PendingCleanup[] {
  try {
    return parsePendingCleanups(localStorage.getItem(PENDING_CLEANUP_STORAGE_KEY));
  } catch {
    return [];
  }
}

function writePendingCleanups(entries: PendingCleanup[]): boolean {
  const capped = [...entries].sort((a, b) => a.at - b.at).slice(-PENDING_CLEANUP_MAX_ENTRIES);
  try {
    if (capped.length === 0) {
      localStorage.removeItem(PENDING_CLEANUP_STORAGE_KEY);
    } else {
      localStorage.setItem(PENDING_CLEANUP_STORAGE_KEY, JSON.stringify(capped));
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Trägt eine ausstehende Bereinigung ein (oder erneuert sie). Ein neues
 * Ereignis für dasselbe Konto behält den frühesten Zeitpunkt, setzt aber die
 * Versuche zurück: Es gibt jetzt wieder etwas zu tun.
 */
export function enqueuePendingCleanup(
  userId: string,
  reason: PendingCleanupReason,
  at = Date.now(),
): boolean {
  if (!userId || !Number.isFinite(at) || at <= 0) return false;
  const entries = listPendingCleanups();
  const existing = entries.find(entry => entry.userId === userId);
  const next: PendingCleanup = existing
    ? { ...existing, at: Math.min(existing.at, at), reason, attempts: 0, lastAttemptAt: null, lastProblems: [] }
    : { userId, at, reason, attempts: 0, lastAttemptAt: null, lastProblems: [] };
  return writePendingCleanups([...entries.filter(entry => entry.userId !== userId), next]);
}

export function removePendingCleanup(userId: string): boolean {
  if (!userId) return false;
  return writePendingCleanups(listPendingCleanups().filter(entry => entry.userId !== userId));
}

/** Hält einen fehlgeschlagenen Versuch fest, ohne den Auftrag zu verlieren. */
export function recordPendingCleanupAttempt(input: {
  userId: string;
  problems: readonly string[];
  at?: number;
}): boolean {
  if (!input.userId) return false;
  const at = input.at ?? Date.now();
  const entries = listPendingCleanups();
  const existing = entries.find(entry => entry.userId === input.userId);
  if (!existing) return false;
  const next: PendingCleanup = {
    ...existing,
    attempts: existing.attempts + 1,
    lastAttemptAt: at,
    lastProblems: input.problems.slice(0, 5),
  };
  return writePendingCleanups([...entries.filter(entry => entry.userId !== input.userId), next]);
}

/**
 * Welche Aufträge darf dieser Start abarbeiten?
 *
 * - nie das gerade angemeldete Konto: Dessen Bestände gehören zur laufenden
 *   Sitzung und werden von der normalen Abmeldung bzw. dem Sitzungsende
 *   behandelt, nicht von einem Hintergrundlauf,
 * - jeden Auftrag höchstens einmal je Start (kein Wiederholen in einer Schleife).
 */
export function planPendingCleanups(input: {
  entries: readonly PendingCleanup[];
  activeUserId: string | null;
  attempted: ReadonlySet<string>;
}): PendingCleanup[] {
  return input.entries.filter(entry =>
    entry.userId !== input.activeUserId && !input.attempted.has(entry.userId));
}

export type PendingCleanupRun = {
  userId: string;
  removed: boolean;
  problems: string[];
};

export type PendingCleanupRunResult = {
  ran: PendingCleanupRun[];
  remaining: PendingCleanup[];
};

/**
 * Arbeitet die Warteschlange ab, ohne die Löschfunktion selbst zu kennen – so
 * bleibt die Reihenfolge (einmal je Konto und Start, nicht das aktive Konto,
 * erst nach sauberer Prüfung entfernen) ohne Browser prüfbar.
 */
export async function runPendingCleanupQueue(input: {
  activeUserId: string | null;
  purge: (userId: string, includeMatrixStores: boolean) => Promise<string[]>;
  entries?: readonly PendingCleanup[];
  shouldContinue?: () => boolean;
}): Promise<PendingCleanupRunResult> {
  const entries = input.entries ?? listPendingCleanups();
  const attempted = new Set<string>();
  const due = planPendingCleanups({ entries, activeUserId: input.activeUserId, attempted });
  const ran: PendingCleanupRun[] = [];
  const includeMatrixStores = input.activeUserId === null;

  for (const entry of due) {
    if (input.shouldContinue && !input.shouldContinue()) break;
    attempted.add(entry.userId);
    let problems: string[];
    try {
      problems = await input.purge(entry.userId, includeMatrixStores);
    } catch (error) {
      problems = [`Lokale Daten konnten nicht gelöscht werden: ${error instanceof Error ? error.message : String(error)}`];
    }
    if (input.shouldContinue && !input.shouldContinue()) break;
    if (problems.length === 0) {
      removePendingCleanup(entry.userId);
      ran.push({ userId: entry.userId, removed: true, problems: [] });
    } else {
      recordPendingCleanupAttempt({ userId: entry.userId, problems });
      ran.push({ userId: entry.userId, removed: false, problems });
    }
  }

  return { ran, remaining: listPendingCleanups() };
}
