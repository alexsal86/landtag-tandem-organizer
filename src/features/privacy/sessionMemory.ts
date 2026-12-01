/**
 * Verdrahtung des Arbeitsspeicher-Resets mit dem globalen Query-Client, den
 * Realtime-Kanälen und den Zuständen, die außerhalb des Caches im Speicher
 * liegen.
 *
 * Der Reset läuft in beiden Abmeldewegen (`useAuth.signOut` und
 * `useAuth.cleanUpEndedSession`). Ein Provider, der personenbezogene Daten im
 * Speicher hält, registriert sein Zurücksetzen mit
 * `registerSessionStateReset`; die Rückgabe hebt die Registrierung beim
 * Unmount wieder auf.
 *
 * Die Reihenfolge und das Fehlerverhalten stehen als reine Regeln in
 * `sessionMemoryReset.ts`.
 */

import { supabase } from "@/integrations/supabase/client";
import { queryClient } from "@/providers/queryClient";
import { clearToastContext } from "@/features/notifications/toastSession";
import { runSessionMemoryReset, type SessionMemoryResetResult } from "./sessionMemoryReset";

type GlobalStateReset = () => void | string[];

const resetters = new Set<GlobalStateReset>();

/**
 * Meldet einen globalen Zustand für den Reset bei der Abmeldung an. Die
 * Rückgabe entfernt ihn wieder (für den Effekt-Aufräumer).
 */
export function registerSessionStateReset(reset: GlobalStateReset): () => void {
  resetters.add(reset);
  return () => {
    resetters.delete(reset);
  };
}

const resetGlobalState = (): string[] => {
  const problems: string[] = [];
  for (const reset of [...resetters]) {
    try {
      const reported = reset();
      if (Array.isArray(reported)) {
        problems.push(...reported.filter(problem => typeof problem === "string" && problem.trim().length > 0));
      }
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      problems.push(`Ein globaler Zustand konnte nicht zurückgesetzt werden: ${reason}`);
    }
  }
  return problems;
};

/**
 * Bricht laufende Abfragen ab, beendet alle Realtime-Kanäle dieses Tabs, leert
 * den gesamten Query-Cache und setzt die registrierten globalen Zustände
 * zurück. Fehler werden gesammelt und im Ergebnis gemeldet, nicht geworfen.
 */
export async function resetSessionMemory(
  options: { shouldContinue?: () => boolean } = {},
): Promise<SessionMemoryResetResult> {
  // Sichtbare und wartende Hinweise des bisherigen Kontos verschwinden sofort,
  // unabhängig davon, welche Ansicht den Abmeldeweg ausgelöst hat. Der
  // Zielkontext ist hier bereits abgemeldet, damit kein Hinweis des alten
  // Kontos als „neu“ überlebt.
  clearToastContext({ userId: null, tenantId: null });
  return runSessionMemoryReset({
    shouldContinue: options.shouldContinue,
    cancelQueries: async () => {
      await queryClient.cancelQueries();
    },
    stopRealtime: async () => {
      await supabase.removeAllChannels();
    },
    clearCache: () => {
      queryClient.clear();
    },
    resetGlobalState,
  });
}

