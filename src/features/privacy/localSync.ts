/**
 * Bounded Synchronisierung vor der Abmeldung.
 *
 * Beim Abmelden wird das Browserprofil gelöscht. Damit nicht übertragene
 * Änderungen nicht nur „schnell noch“ verschwinden, versucht die Abmeldung
 * zuerst, wartende Notizänderungen und Tageszettel zu übertragen – aber
 * begrenzt: Ein hängender Server darf die Abmeldung nicht blockieren.
 *
 * Komponenten, die lokale Änderungen übertragen, melden ihren Flush hier an
 * (`registerLocalFlush`); die Abmeldung kennt sie dadurch, ohne selbst in die
 * Notiz- oder Tageszettel-Hooks zu greifen. Die Regeln (Budget, Abbruch,
 * Ergebnis) sind rein und im Selbsttest prüfbar.
 */

export const DEFAULT_SYNC_BUDGET_MS = 4000;

export type LocalFlushTarget = { id: string; label: string };

export type LocalFlushStatus = "synced" | "failed" | "timeout";

export type LocalFlushOutcome = {
  id: string;
  label: string;
  status: LocalFlushStatus;
  error?: string;
};

export type LocalSyncSummary = {
  budgetMs: number;
  outcomes: LocalFlushOutcome[];
  /** Kurzer Satz für den Abmeldehinweis; leer, wenn nichts zu übertragen war. */
  note: string;
};

type Flusher = LocalFlushTarget & { flush: () => Promise<unknown> };

const flushers = new Map<string, Flusher>();

/** Meldet einen Flush an; die Rückgabe meldet ihn wieder ab. */
export function registerLocalFlush(target: { id: string; label: string; flush: () => Promise<unknown> }): () => void {
  flushers.set(target.id, target);
  return () => {
    if (flushers.get(target.id) === target) flushers.delete(target.id);
  };
}

export function listLocalFlushTargets(): LocalFlushTarget[] {
  return [...flushers.values()].map(({ id, label }) => ({ id, label }));
}

class SyncTimeout extends Error {
  constructor(budgetMs: number) {
    super(`Übertragung nach ${budgetMs} ms abgebrochen`);
    this.name = "SyncTimeout";
  }
}

function withTimeout<T>(work: Promise<T>, budgetMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new SyncTimeout(budgetMs)), Math.max(0, budgetMs));
    work.then(
      value => { clearTimeout(timer); resolve(value); },
      error => { clearTimeout(timer); reject(error); },
    );
  });
}

function summarize(budgetMs: number, outcomes: LocalFlushOutcome[]): LocalSyncSummary {
  const failed = outcomes.filter(outcome => outcome.status === "failed").length;
  const timedOut = outcomes.filter(outcome => outcome.status === "timeout").length;
  const synced = outcomes.filter(outcome => outcome.status === "synced").length;
  let note = "";
  if (!outcomes.length) note = "";
  else if (timedOut > 0) note = "Wartende Änderungen konnten vor der Abmeldung nicht vollständig übertragen werden (Zeitlimit).";
  else if (failed > 0) note = "Wartende Änderungen konnten vor der Abmeldung nicht vollständig übertragen werden.";
  else if (synced > 0) note = "Wartende Änderungen wurden vor der Abmeldung übertragen.";
  return { budgetMs, outcomes, note };
}

/**
 * Überträgt alle angemeldeten Flushes parallel, jeder höchstens `budgetMs`.
 * Ein hängender Flush wird nach dem Budget als `timeout` gemeldet; die
 * Abmeldung fährt fort. Fehler einzelner Flushes stoppen die anderen nicht.
 */
export async function flushLocalChanges(options: { budgetMs?: number } = {}): Promise<LocalSyncSummary> {
  const budgetMs = Math.max(0, Math.trunc(options.budgetMs ?? DEFAULT_SYNC_BUDGET_MS));
  const targets = [...flushers.values()];
  const outcomes = await Promise.all(targets.map(async (target): Promise<LocalFlushOutcome> => {
    try {
      await withTimeout(Promise.resolve(target.flush()), budgetMs);
      return { id: target.id, label: target.label, status: "synced" };
    } catch (error) {
      const timedOut = error instanceof SyncTimeout;
      const message = error instanceof Error ? error.message : String(error);
      return { id: target.id, label: target.label, status: timedOut ? "timeout" : "failed", error: message };
    }
  }));
  return summarize(budgetMs, outcomes);
}

/** Nur für Tests: alle angemeldeten Flushes entfernen. */
export function resetLocalFlushes(): void {
  flushers.clear();
}
