/**
 * Arbeitet beim Anwendungsstart ausstehende lokale Nachbereinigungen ab – auch
 * ohne Anmeldung. Läuft einmal je Seitenaufruf, sobald die Anmeldung geklärt
 * ist; beginnt in der Zwischenzeit eine neue Sitzung, bricht der Lauf ab.
 */

import { useEffect, useRef } from "react";
import { useAuth } from "@/hooks/useAuth";
import { debugConsole } from "@/utils/debugConsole";
import { runPendingCleanups } from "./pendingCleanupRunner";

export function PendingCleanupRunner(): null {
  const { user, loading } = useAuth();
  const activeUserId = user?.id ?? null;
  const started = useRef(false);

  useEffect(() => {
    if (loading || started.current) return;
    started.current = true;
    let cancelled = false;
    void runPendingCleanups({
      activeUserId,
      shouldContinue: () => !cancelled,
    }).then(result => {
      if (result.ran.length === 0) return;
      for (const run of result.ran) {
        if (run.removed) {
          debugConsole.log("Ausstehende Nachbereinigung abgeschlossen.");
        } else {
          debugConsole.warn("Ausstehende Nachbereinigung:", run.problems.join(" "));
        }
      }
    }).catch((error: unknown) => {
      debugConsole.warn("Ausstehende Nachbereinigung fehlgeschlagen:", error);
    });
    return () => { cancelled = true; };
  }, [activeUserId, loading]);

  return null;
}
