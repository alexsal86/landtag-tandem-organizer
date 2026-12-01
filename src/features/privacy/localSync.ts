/**
 * Abbrechbare, zeitlich begrenzte Synchronisierung vor der Abmeldung.
 *
 * Das Zeitlimit beendet nicht mehr nur das Warten: Jeder Flush erhält ein
 * eigenes `AbortSignal`, das beim Ablauf des Budgets – und beim Sitzungsende –
 * ausgelöst wird. Die Flushes reichen es bis in die Supabase-Anfrage weiter
 * und prüfen vor jedem weiteren Schreibvorgang den Sitzungszustand
 * (`syncSessionState`). Ein hängender oder langsamer Lauf kann damit nach der
 * Bereinigung keine lokalen Daten mehr erzeugen.
 *
 * Komponenten, die lokale Änderungen übertragen, melden ihren Flush hier an
 * (`registerLocalFlush`); die Abmeldung kennt sie dadurch, ohne selbst in die
 * Notiz- oder Tageszettel-Hooks zu greifen. Die Regeln (Budget, Abbruch,
 * Ergebnis) sind rein und im Selbsttest prüfbar.
 */

import { trackLocalSync } from "./syncSessionState";

export const DEFAULT_SYNC_BUDGET_MS = 4000;

export type LocalFlushTarget = { id: string; label: string };

export type LocalFlushStatus = "synced" | "failed" | "timeout" | "aborted";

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

type Flusher = LocalFlushTarget & { flush: (signal: AbortSignal) => Promise<unknown> };

const flushers = new Map<string, Flusher>();

/**
 * Meldet einen Flush an; die Rückgabe meldet ihn wieder ab. Der Flush erhält
 * ein `AbortSignal` und muss es beachten: keine weitere Anfrage und keinen
 * weiteren lokalen Schreibvorgang nach dem Abbruch.
 */
export function registerLocalFlush(target: {
  id: string;
  label: string;
  flush: (signal: AbortSignal) => Promise<unknown>;
}): () => void {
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

/**
 * Wartet auf die Arbeit, endet aber beim Abbruch des Signals. Der abgebrochene
 * Lauf erhält das Signal; er kann nicht mehr in den Ablauf zurückschreiben,
 * weil alle Schreibvorgänge denselben Zustand prüfen.
 */
function raceAbort<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(signal.reason);
  return new Promise<T>((resolve, reject) => {
    const onAbort = (): void => reject(signal.reason);
    signal.addEventListener("abort", onAbort, { once: true });
    work.then(
      value => {
        signal.removeEventListener("abort", onAbort);
        resolve(value);
      },
      error => {
        signal.removeEventListener("abort", onAbort);
        reject(error);
      },
    );
  });
}

function outcomeFor(target: Flusher, budgetMs: number): Promise<LocalFlushOutcome> {
  const controller = new AbortController();
  const untrack = trackLocalSync(controller);
  const timer = setTimeout(() => {
    if (!controller.signal.aborted) controller.abort(new SyncTimeout(budgetMs));
  }, Math.max(0, budgetMs));
  return raceAbort(Promise.resolve(target.flush(controller.signal)), controller.signal)
    .then((result): LocalFlushOutcome => {
      // `false` heißt: Der Lauf hat seinen Stand nicht übertragen (gesperrt, abgebrochen,
      // falsches Konto oder Mandant) und behält ihn lokal. Das darf nie als Erfolg gelten,
      // sonst meldet die Abmeldung "übertragen" für Daten, die gleich gelöscht werden.
      if (result !== false) return { id: target.id, label: target.label, status: "synced" };
      if (controller.signal.aborted) {
        const reason = controller.signal.reason;
        return {
          id: target.id,
          label: target.label,
          status: reason instanceof SyncTimeout ? "timeout" : "aborted",
          error: reason instanceof Error ? reason.message : String(reason),
        };
      }
      return {
        id: target.id,
        label: target.label,
        status: "failed",
        error: "Der lokale Stand wurde nicht übertragen.",
      };
    })
    .catch((error: unknown): LocalFlushOutcome => {
      if (controller.signal.aborted) {
        const reason = controller.signal.reason;
        const timedOut = reason instanceof SyncTimeout;
        return {
          id: target.id,
          label: target.label,
          status: timedOut ? "timeout" : "aborted",
          error: error instanceof Error ? error.message : String(reason),
        };
      }
      return {
        id: target.id,
        label: target.label,
        status: "failed",
        error: error instanceof Error ? error.message : String(error),
      };
    })
    .finally(() => {
      clearTimeout(timer);
      untrack();
    });
}

/**
 * Bereiche, deren Stand vor der Abmeldung **nicht** bestätigt wurde. `false`,
 * ein Fehler, ein Zeitlimit oder ein Abbruch zählen alle als unbestätigt; nur
 * ein tatsächlich bestätigter Lauf gilt als übertragen.
 */
export function unsyncedLabels(summary: Pick<LocalSyncSummary, "outcomes">): string[] {
  return [...new Set(summary.outcomes.filter(outcome => outcome.status !== "synced").map(outcome => outcome.label))];
}

/** `true`, sobald irgendein Flush seinen Stand nicht bestätigt hat. */
export function syncIncomplete(summary: Pick<LocalSyncSummary, "outcomes">): boolean {
  return summary.outcomes.some(outcome => outcome.status !== "synced");
}

function summarize(budgetMs: number, outcomes: LocalFlushOutcome[]): LocalSyncSummary {
  const failed = outcomes.filter(outcome => outcome.status === "failed").length;
  const timedOut = outcomes.filter(outcome => outcome.status === "timeout").length;
  const aborted = outcomes.filter(outcome => outcome.status === "aborted").length;
  const synced = outcomes.filter(outcome => outcome.status === "synced").length;
  const unfinished = unsyncedLabels({ outcomes });
  // Ein Erfolgssatz darf nie erscheinen, solange ein Bereich unbestätigt ist;
  // die betroffenen Bereiche werden ausdrücklich genannt.
  const targets = unfinished.length ? ` (${unfinished.join(", ")})` : "";
  let note = "";
  if (!outcomes.length) note = "";
  else if (aborted > 0) note = `Wartende Änderungen wurden abgebrochen, weil die Sitzung endet${targets}.`;
  else if (timedOut > 0) note = `Wartende Änderungen konnten vor der Abmeldung nicht vollständig übertragen werden (Zeitlimit${unfinished.length ? `: ${unfinished.join(", ")}` : ""}); der Lauf wurde abgebrochen.`;
  else if (failed > 0) note = `Wartende Änderungen konnten vor der Abmeldung nicht vollständig übertragen werden${targets}.`;
  else if (synced > 0) note = "Wartende Änderungen wurden vor der Abmeldung übertragen.";
  return { budgetMs, outcomes, note };
}

/**
 * Überträgt alle angemeldeten Flushes parallel, jeder höchstens `budgetMs`.
 * Beim Ablauf wird der jeweilige Lauf über sein `AbortSignal` abgebrochen und
 * als `timeout` gemeldet; die Abmeldung fährt fort. Ein Sitzungsende kann
 * laufende Läufe zusätzlich als `aborted` beenden. Fehler einzelner Flushes
 * stoppen die anderen nicht.
 */
export async function flushLocalChanges(options: { budgetMs?: number } = {}): Promise<LocalSyncSummary> {
  const budgetMs = Math.max(0, Math.trunc(options.budgetMs ?? DEFAULT_SYNC_BUDGET_MS));
  const targets = [...flushers.values()];
  const outcomes = await Promise.all(targets.map(target => outcomeFor(target, budgetMs)));
  return summarize(budgetMs, outcomes);
}

/** Nur für Tests: alle angemeldeten Flushes entfernen. */
export function resetLocalFlushes(): void {
  flushers.clear();
}
