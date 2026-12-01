/**
 * Reihenfolge der Abmeldung (verbindlich).
 *
 * 1. Begrenzt synchronisieren: wartende Notiz- und Tageszetteländerungen
 *    übertragen (`prepareSignOut`), damit nicht mehr verloren geht als nötig.
 * 2. Den verbleibenden Verlust zählen und warnen – Matrix-Schlüssel ohne
 *    bestätigte Kopie, wartende Änderungen und Entwürfe.
 * 3. Nach der Bestätigung: Matrix ausdrücklich und awaited trennen, lokale
 *    Bestände löschen, das Ergebnis prüfen und die Sitzung **immer** beenden.
 *    Das Warten auf das Schließen des Matrix-Speichers steckt im Löschen: es
 *    wartet auf `onsuccess`/`onblocked` der Datenbank und meldet das Ergebnis.
 *
 * Die Schritte sind als reine Ablauf-Funktionen mit injizierten Abhängigkeiten
 * geschrieben, damit der Selbsttest Reihenfolge, Zeitlimit und „Sitzung endet
 * immer“ ohne Browser prüfen kann.
 */

import {
  countPendingDrafts,
  countPendingDaySlips,
  listLocalDataKeys,
  planLocalDataPurge,
  planSignOutWarning,
  type PendingDaySlipChanges,
  type SignOutWarning,
} from "./localData";
import { DEFAULT_SYNC_BUDGET_MS, flushLocalChanges, unsyncedLabels, type LocalSyncSummary } from "./localSync";

export type SignOutRiskAssessment = {
  warning: SignOutWarning;
  /** `null`: Zählung gescheitert – unbekannt, nicht null offen. */
  pendingWrites: number | null;
  pendingDaySlips: PendingDaySlipChanges;
  pendingDrafts: number;
};

export type SignOutPreparation = SignOutRiskAssessment & {
  sync: LocalSyncSummary;
};

/**
 * Zählt den aktuell gefährdeten Bestand und baut die Warnung – ohne zu
 * synchronisieren. Wird einmal vor der Anzeige und nach der Bestätigung erneut
 * aufgerufen, damit die Warnung zum tatsächlichen Stand passt.
 */
export async function assessSignOutRisk(input: {
  userId: string;
  countPendingWrites: () => Promise<number | null>;
  keys?: () => string[];
  /** Ergebnis der begrenzten Übertragung: unbestätigte Bereiche warnen auch ohne offene Zähler. */
  syncIncomplete?: boolean;
  syncTargets?: string[];
}): Promise<SignOutRiskAssessment> {
  const keys = (input.keys ?? listLocalDataKeys)();
  let pendingWrites: number | null;
  try {
    const counted = await input.countPendingWrites();
    pendingWrites = typeof counted === "number" && Number.isFinite(counted) ? counted : null;
  } catch {
    // Eine gescheiterte Prüfung ist kein leerer Ausgangskorb. Der unbekannte
    // Stand wird als eigener Warnfall weitergegeben.
    pendingWrites = null;
  }
  const pendingDaySlips = countPendingDaySlips(input.userId, keys);
  const pendingDrafts = countPendingDrafts(keys, input.userId);
  const warning = planSignOutWarning({
    keys,
    userId: input.userId,
    pendingWrites,
    pendingDaySlipDays: pendingDaySlips.days,
    pendingDaySlipSettings: pendingDaySlips.settingsDirty,
    pendingDrafts,
    syncIncomplete: input.syncIncomplete,
    syncTargets: input.syncTargets,
  });
  return { warning, pendingWrites, pendingDaySlips, pendingDrafts };
}

export type LocalCleanupReport = {
  notesError?: string;
  /** Tatsächlich gelöschte Matrix-Schlüsselspeicher. */
  matrixStores: number;
};

export type SignOutResult = {
  sync?: LocalSyncSummary;
  cleanup?: LocalCleanupReport;
  problems: string[];
  matrixError?: string;
  sessionEnded: boolean;
  sessionError?: string;
};

type MatrixShutdown = () => Promise<void>;
let matrixShutdown: MatrixShutdown | null = null;

/** Der Matrix-Anbieter meldet sein awaited Herunterfahren hier an. */
export function registerMatrixShutdown(shutdown: MatrixShutdown): () => void {
  matrixShutdown = shutdown;
  return () => {
    if (matrixShutdown === shutdown) matrixShutdown = null;
  };
}

/**
 * Trennt Matrix ausdrücklich. Fehlt eine angemeldete Verbindung, ist das kein
 * Fehler – dann gibt es nichts zu trennen.
 */
export async function disconnectMatrixForSignOut(): Promise<void> {
  const shutdown = matrixShutdown;
  if (!shutdown) return;
  await shutdown();
}

export function matrixShutdownRegistered(): boolean {
  return matrixShutdown !== null;
}

/**
 * Schritt 1 und 2: begrenzt synchronisieren, danach den **verbleibenden**
 * Verlust zählen und den Hinweis bauen. Erst nach dem Sync wird gezählt, damit
 * erfolgreich übertragene Änderungen die Warnung nicht künstlich auslösen.
 */
export async function prepareSignOut(input: {
  userId: string;
  /** Standard: angemeldete Flushes mit Budget. */
  sync?: (budgetMs: number) => Promise<LocalSyncSummary>;
  budgetMs?: number;
  countPendingWrites: () => Promise<number | null>;
  keys?: () => string[];
}): Promise<SignOutPreparation> {
  const budgetMs = Math.max(0, Math.trunc(input.budgetMs ?? DEFAULT_SYNC_BUDGET_MS));
  const sync = input.sync
    ? await input.sync(budgetMs)
    : await flushLocalChanges({ budgetMs });
  // Ein `false`, ein Fehler, ein Zeitlimit oder ein Abbruch aus dem Sync ist selbst
  // ein Warnfall: Sonst könnte die Abmeldung wie ein Erfolg aussehen, obwohl der
  // Tageszettel seinen Stand nicht bestätigt hat und gleich gelöscht wird.
  const syncTargets = unsyncedLabels(sync);
  const assessment = await assessSignOutRisk({
    userId: input.userId,
    countPendingWrites: input.countPendingWrites,
    keys: input.keys,
    syncIncomplete: syncTargets.length > 0,
    syncTargets,
  });
  return { sync, ...assessment };
}

/**
 * Prüft nach dem Löschen, ob wirklich alles geplante weg ist. Gibt die
 * Problemtexte zurück (leer = sauber).
 */
export function verifyLocalCleanup(input: {
  before: string[];
  after: string[];
  userId: string;
  cleanup: LocalCleanupReport;
  expectedMatrixStores: number;
}): string[] {
  const problems: string[] = [];
  const planned = new Set(planLocalDataPurge(input.before, input.userId).map(entry => entry.key));
  const leftover = input.after.filter(key => planned.has(key) || key.startsWith(`quick-note-draft:${input.userId}:`));
  if (leftover.length > 0) {
    problems.push(`${leftover.length} lokale Bestände blieben nach der Abmeldung liegen (z. B. ${leftover[0]}).`);
  }
  if (input.cleanup.notesError) {
    problems.push(`Lokale Notizen konnten nicht vollständig gelöscht werden: ${input.cleanup.notesError}`);
  }
  if (input.expectedMatrixStores > 0 && input.cleanup.matrixStores < input.expectedMatrixStores) {
    problems.push(`Der Matrix-Schlüsselspeicher blieb belegt (${input.cleanup.matrixStores} von ${input.expectedMatrixStores} gelöscht); er verschwindet, sobald der Browser die Verbindung schließt.`);
  }
  return problems;
}

/**
 * Schritt 3: Matrix awaited trennen, löschen, prüfen – und die Sitzung in jedem
 * Fall beenden, auch wenn Trennen oder Löschen fehlschlägt.
 */
export async function performSignOut(input: {
  userId: string;
  before: string[];
  disconnectMatrix: () => Promise<void>;
  purge: () => Promise<LocalCleanupReport>;
  endSession: () => Promise<void>;
  after?: () => string[];
  expectedMatrixStores?: number;
}): Promise<SignOutResult> {
  const problems: string[] = [];
  let cleanup: LocalCleanupReport | undefined;
  let matrixError: string | undefined;
  let sessionEnded = false;
  let sessionError: string | undefined;
  try {
    try {
      await input.disconnectMatrix();
    } catch (error) {
      matrixError = error instanceof Error ? error.message : String(error);
    }
    try {
      cleanup = await input.purge();
    } catch (error) {
      problems.push(`Lokale Daten konnten nicht gelöscht werden: ${error instanceof Error ? error.message : String(error)}`);
    }
    if (cleanup) {
      try {
        problems.push(...verifyLocalCleanup({
          before: input.before,
          after: (input.after ?? listLocalDataKeys)(),
          userId: input.userId,
          cleanup,
          expectedMatrixStores: input.expectedMatrixStores ?? 0,
        }));
      } catch (error) {
        problems.push(`Lokale Daten konnten nicht geprüft werden: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  } finally {
    try {
      await input.endSession();
      sessionEnded = true;
    } catch (error) {
      sessionError = error instanceof Error ? error.message : String(error);
    }
  }
  return { cleanup, problems, matrixError, sessionEnded, sessionError };
}
