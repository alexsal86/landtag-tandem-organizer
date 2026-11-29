/**
 * Zurücksetzen der im Arbeitsspeicher gehaltenen Anwendungszustände bei der
 * Abmeldung.
 *
 * Der globale React-Query-Client hält Abfrageergebnisse bis zu 15 Minuten
 * (`gcTime`), und die Realtime-Kanäle der Anwendung bleiben offen, solange die
 * Seite läuft. Beim Abmelden wurde beides bisher nicht ausdrücklich geräumt:
 * Nach einem Kontowechsel im selben Tab konnte der nächste Nutzer kurz Daten
 * des vorherigen Kontos sehen, wenn ein Cache-Schlüssel nicht ausreichend an
 * Konto und Mandant gebunden war.
 *
 * Deshalb gilt für jede Abmeldung – bestätigt oder erzwungen – dieselbe
 * Reihenfolge:
 *
 * 1. **Laufende Abfragen abbrechen.** Eine Antwort, die erst nach dem Leeren
 *    eintrifft, würde sonst wieder in den frischen Cache geschrieben.
 * 2. **Realtime-Verbindungen beenden.** Ein Ereignis nach dem Leeren würde mit
 *    den noch gültigen Anmeldedaten neu laden und den Cache erneut füllen –
 *    deshalb endet Realtime **vor** dem Leeren.
 * 3. **Caches leeren.** Geleert wird der gesamte Client, nicht nur Schlüssel
 *    mit erkennbarer Konto- oder Mandantenkennung: Genau die unzureichend
 *    gebundenen Schlüssel sind das Risiko.
 * 4. **Globale Anwendungszustände zurücksetzen.** Zustände, die außerhalb des
 *    Query-Caches im Speicher liegen (etwa die Meldungsliste des
 *    Benachrichtigungs-Providers), melden sich über eine Registrierung an.
 *
 * Jeder Schritt läuft auch dann, wenn ein vorheriger scheitert; Fehler werden
 * gesammelt statt geworfen. Die Funktion ist wiederholbar: Ein zweiter Lauf
 * auf bereits geleertem Stand ist folgenlos. Wird währenddessen eine andere
 * Sitzung aktiv, prüft `shouldContinue` vor jedem Schritt und stoppt, bevor
 * der Cache oder Zustände der neuen Sitzung geleert werden.
 *
 * Die Regeln sind rein (Transport, Cache und Zustände werden injiziert), damit
 * Selbsttest und Abmeldeablauf dieselbe Zusage prüfen.
 */

/** Verbindliche Reihenfolge; der Selbsttest prüft sie mit. */
export const SESSION_MEMORY_STEPS = [
  "cancel-queries",
  "stop-realtime",
  "clear-cache",
  "reset-global-state",
] as const;

export type SessionMemoryStep = (typeof SESSION_MEMORY_STEPS)[number];

export type SessionMemoryResetResult = {
  /** Laufende Abfragen wurden abgebrochen. */
  canceledQueries: boolean;
  /** Alle Realtime-Kanäle wurden beendet. */
  realtimeEnded: boolean;
  /** Der Abfrage- und Mutations-Cache wurde geleert. */
  cacheCleared: boolean;
  /** Registrierte globale Zustände wurden zurückgesetzt (oder keiner war da). */
  globalStateReset: boolean;
  problems: string[];
};

const reasonText = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/** Eine Zeile für Bericht und Oberfläche; leer, wenn alles geklappt hat. */
export function describeSessionMemoryReset(result: SessionMemoryResetResult): string {
  if (result.problems.length === 0) return "";
  return `Arbeitsspeicher nicht vollständig zurückgesetzt: ${result.problems.join(" ")}`;
}

/**
 * Führt das Zurücksetzen in der verbindlichen Reihenfolge aus.
 *
 * `resetGlobalState` darf Problemtexte zurückgeben (etwa wenn ein einzelner
 * Zustand nicht zurückgesetzt werden konnte); sie werden den gesammelten
 * Problemen hinzugefügt. Fehlt der Schritt, gibt es nichts zu registrieren.
 */
export async function runSessionMemoryReset(input: {
  cancelQueries: () => Promise<void>;
  stopRealtime: () => Promise<void>;
  clearCache: () => void;
  resetGlobalState?: () => void | string[];
  /** Prüft vor jedem Schritt, ob noch dieselbe Sitzung bereinigt wird. */
  shouldContinue?: () => boolean;
}): Promise<SessionMemoryResetResult> {
  const problems: string[] = [];
  const mayContinue = (): boolean => input.shouldContinue?.() ?? true;

  let canceledQueries = false;
  if (mayContinue()) {
    try {
      await input.cancelQueries();
      canceledQueries = true;
    } catch (error) {
      problems.push(`Laufende Abfragen konnten nicht abgebrochen werden: ${reasonText(error)}`);
    }
  }

  let realtimeEnded = false;
  if (mayContinue()) {
    try {
      await input.stopRealtime();
      realtimeEnded = true;
    } catch (error) {
      problems.push(`Realtime-Verbindungen konnten nicht beendet werden: ${reasonText(error)}`);
    }
  }

  let cacheCleared = false;
  if (mayContinue()) {
    try {
      input.clearCache();
      cacheCleared = true;
    } catch (error) {
      problems.push(`Zwischengespeicherte Daten konnten nicht geleert werden: ${reasonText(error)}`);
    }
  }

  let globalStateReset = false;
  if (input.resetGlobalState && mayContinue()) {
    try {
      const reported = input.resetGlobalState();
      if (Array.isArray(reported)) {
        for (const problem of reported) {
          if (typeof problem === "string" && problem.trim().length > 0) problems.push(problem);
        }
      }
      globalStateReset = true;
    } catch (error) {
      problems.push(`Globale Anwendungszustände konnten nicht zurückgesetzt werden: ${reasonText(error)}`);
    }
  }

  return {
    canceledQueries,
    realtimeEnded,
    cacheCleared,
    globalStateReset,
    problems,
  };
}
