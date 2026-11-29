/**
 * Aufräumen, wenn die Sitzung **ohne** reguläre Abmeldung endet.
 *
 * Ein `SIGNED_OUT` kann auch kommen, wenn der Nutzer gar nicht auf „Abmelden“
 * geklickt hat: Das Zugriffstoken ist abgelaufen und die Erneuerung
 * fehlgeschlagen, eine Administratorin hat die Sitzung widerrufen, oder ein
 * anderes Gerät hat sie beendet. Bisher blieb dabei alles liegen – Matrix blieb
 * verbunden, Notiz- und Tageszettelkopien, Suchverlauf und Schlüssel blieben im
 * Browser, und niemand erfuhr davon.
 *
 * Deshalb gilt für ein solches Sitzungsende derselbe Ablauf wie nach einer
 * bestätigten Abmeldung, nur ohne Sitzungsbeendigung (die Sitzung ist schon
 * weg): Merker setzen (damit die anderen Tabs nachziehen), Schreibsperre
 * setzen, Matrix trennen, lokale Bestände löschen, prüfen und Reste melden.
 *
 * Hier stehen die reinen Regeln; die Verdrahtung liegt in `useAuth`.
 */

import { listLocalDataKeys } from "./localData";
import {
  planForcedSignOutDisposition,
  type ForcedSignOutEndReason,
  type ForcedSignOutLoss,
  type ForcedSignOutPending,
} from "./forcedSignOutPolicy";
import { verifyLocalCleanup, type LocalCleanupReport } from "./signOutSequence";

/** So lange gilt ein bereits aufgeräumtes Sitzungsende als erledigt. */
export const SESSION_END_DEDUPE_MS = 30_000;

export type SessionEndReason =
  | "expired"
  | "ended-elsewhere"
  | "deliberate"
  | "no-session"
  | "already-cleaned";

export type SessionEndPlan = { run: boolean; reason: SessionEndReason };

/**
 * Soll dieses Sitzungsende aufgeräumt werden?
 *
 * - ohne Benutzer: nichts zu tun,
 * - während der regulären Abmeldung: die räumt selbst auf,
 * - wenn für dieses Konto gerade schon aufgeräumt wurde: nicht doppelt
 *   (ein spätes `SIGNED_OUT` nach der regulären Abmeldung, oder die
 *   Sitzungsbeendigung, die der Mehr-Tab-Ablauf selbst ausgelöst hat),
 * - sonst immer: abgelaufen (`expiresAtSeconds` liegt hinter `now`) oder
 *   anderweitig beendet/widerrufen.
 */
export function planSessionEndCleanup(input: {
  userId: string | null;
  deliberate: boolean;
  /** Ablaufzeit der Sitzung in Sekunden seit Epoche (Supabase-Format). */
  expiresAtSeconds?: number | null;
  now: number;
  /** Zeitpunkt des letzten Aufräumens für dieses Konto, falls bekannt. */
  handledAt?: number | null;
  dedupeMs?: number;
}): SessionEndPlan {
  if (!input.userId) return { run: false, reason: "no-session" };
  if (input.deliberate) return { run: false, reason: "deliberate" };
  const dedupeMs = Math.max(0, Math.trunc(input.dedupeMs ?? SESSION_END_DEDUPE_MS));
  if (
    typeof input.handledAt === "number"
    && Number.isFinite(input.handledAt)
    && input.now - input.handledAt >= 0
    && input.now - input.handledAt <= dedupeMs
  ) {
    return { run: false, reason: "already-cleaned" };
  }
  const expiresAtSeconds = input.expiresAtSeconds;
  if (
    typeof expiresAtSeconds === "number"
    && Number.isFinite(expiresAtSeconds)
    && expiresAtSeconds * 1000 <= input.now
  ) {
    return { run: true, reason: "expired" };
  }
  return { run: true, reason: "ended-elsewhere" };
}

const lastCleanup = new Map<string, number>();

/** Merkt sich, dass für dieses Konto gerade aufgeräumt wurde. */
export function noteSessionEndCleanup(userId: string, at = Date.now()): void {
  if (!userId) return;
  lastCleanup.set(userId, at);
}

export function lastSessionEndCleanup(userId: string): number | null {
  const at = lastCleanup.get(userId);
  return typeof at === "number" && Number.isFinite(at) ? at : null;
}

/** Nur für Tests. */
export function resetSessionEndCleanupRegistry(): void {
  lastCleanup.clear();
}

export type SessionEndCleanupResult = {
  /** Merker für die anderen Tabs gesetzt. */
  marked: boolean;
  /** Lokale Schreiber gesperrt. */
  locked: boolean;
  matrixDisconnected: boolean;
  cleanup?: LocalCleanupReport;
  /** Was an ungesendeten Änderungen verworfen wurde (Richtlinie unten). */
  loss?: ForcedSignOutLoss;
  problems: string[];
  matrixError?: string;
};

const reasonText = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/**
 * Führt das Aufräumen nach einem Sitzungsende aus – in derselben Reihenfolge
 * wie die bestätigte Abmeldung:
 *
 * 1. Merker setzen, damit andere Tabs dieselbe Abmeldung übernehmen,
 * 2. Schreibsperre setzen (synchron, vor jedem `await`),
 * 3. ungesendete Änderungen **vor** dem Löschen zählen und nach der Richtlinie
 *    in `forcedSignOutPolicy` behandeln (kein Upload ohne Sitzung,
 *    sofortiges Löschen, Verlust benennen),
 * 4. Matrix trennen,
 * 5. lokale Bestände löschen und gegen den Plan prüfen,
 * 6. Reste als Problem zurückgeben, damit die Oberfläche sie meldet.
 *
 * Der Lauf ist idempotent: Der Löschplan wird aus den vorhandenen Schlüsseln
 * abgeleitet, jeder Schritt ist wiederholbar, und ein zweiter Lauf auf demselben
 * Stand findet nichts mehr zu löschen und verwirft nichts erneut (die Zählung
 * liefert dann Nullen).
 *
 * Fehler werden gesammelt: Ein fehlgeschlagenes Trennen verhindert das Löschen
 * nicht, und ein fehlgeschlagenes Löschen verhindert die Prüfung nicht. Auch
 * eine fehlgeschlagene Zählung stoppt die Bereinigung nicht – dann fehlt nur
 * die Verlustmeldung.
 */
export async function runSessionEndCleanup(input: {
  userId: string;
  before: string[];
  /** Grund des Sitzungsendes; bestimmt nur den Text der Verlustmeldung. */
  reason?: ForcedSignOutEndReason;
  markSignOut: () => void;
  lockWrites: () => void;
  /** Zählt die ungesendeten Bestände; läuft nach der Sperre, vor dem Löschen. */
  countPending?: () => Promise<ForcedSignOutPending>;
  disconnectMatrix: () => Promise<void>;
  purge: () => Promise<LocalCleanupReport>;
  after?: () => string[];
  expectedMatrixStores?: number;
}): Promise<SessionEndCleanupResult> {
  const problems: string[] = [];
  let matrixError: string | undefined;
  let loss: ForcedSignOutLoss | undefined;
  let marked = false;
  let locked = false;

  try {
    input.markSignOut();
    marked = true;
  } catch (error) {
    problems.push(`Abmelde-Merker konnte nicht gesetzt werden: ${reasonText(error)}`);
  }

  try {
    input.lockWrites();
    locked = true;
  } catch (error) {
    problems.push(`Lokale Schreiber konnten nicht gesperrt werden: ${reasonText(error)}`);
  }

  if (input.countPending) {
    try {
      loss = planForcedSignOutDisposition({
        reason: input.reason ?? "ended-elsewhere",
        pending: await input.countPending(),
      });
    } catch (error) {
      problems.push(`Ungesendete Änderungen konnten nicht gezählt werden: ${reasonText(error)}`);
    }
  }

  let matrixDisconnected = false;
  try {
    await input.disconnectMatrix();
    matrixDisconnected = true;
  } catch (error) {
    matrixError = reasonText(error);
  }

  let cleanup: LocalCleanupReport | undefined;
  try {
    cleanup = await input.purge();
  } catch (error) {
    problems.push(`Lokale Daten konnten nicht gelöscht werden: ${reasonText(error)}`);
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
      problems.push(`Lokale Daten konnten nicht geprüft werden: ${reasonText(error)}`);
    }
  }

  return { marked, locked, matrixDisconnected, cleanup, loss, problems, matrixError };
}
