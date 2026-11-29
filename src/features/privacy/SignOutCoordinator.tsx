/**
 * Koordiniert die Abmeldung über alle Tabs dieses Browserprofils.
 *
 * - hält den eigenen BroadcastChannel offen und meldet sich regelmäßig,
 * - sperrt bei einer fremden Abmeldung sofort die lokalen Schreiber, trennt
 *   Matrix und bestätigt erst danach (der Kanal sendet die Bestätigung),
 * - holt beim Sichtbarwerden eine verpasste Abmeldung nach: Merker lesen,
 *   sperren, Matrix trennen, Reste des Kontos bereinigen.
 *
 * Der Koordinator braucht keinen Matrix-Kontext: das Trennen läuft über die
 * angemeldete Herunterfahr-Funktion in `signOutSequence`.
 */

import { useEffect, useRef } from "react";
import { useAuth } from "@/hooks/useAuth";
import { localSignOutMarker } from "./localData";
import { lockLocalWrites, restoreLocalWriteLock } from "./localWriteLock";
import { shouldAdoptSignOut } from "./signOutCoordination";
import { startSignOutChannel } from "./signOutChannel";
import { disconnectMatrixForSignOut } from "./signOutSequence";
import { purgeLocalUserData } from "./localCleanup";

export function SignOutCoordinator(): null {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const sessionStartedAt = useRef(Date.now());
  const knownUser = useRef<string | null>(null);

  useEffect(() => {
    if (knownUser.current !== userId) {
      knownUser.current = userId;
      sessionStartedAt.current = Date.now();
    }
    if (!userId) return;
    // Eine Sperre aus einem Neuladen während der Abmeldung bleibt bestehen;
    // aufgehoben wird sie erst bei einer echten neuen Anmeldung (useAuth).
    restoreLocalWriteLock(userId);

    const catchUp = async () => {
      const markerAt = localSignOutMarker(userId);
      if (!shouldAdoptSignOut({ markerAt, sessionStartedAt: sessionStartedAt.current, now: Date.now() })) return;
      lockLocalWrites(userId, "Abmeldung in einem anderen Tab");
      try {
        await disconnectMatrixForSignOut();
      } catch {
        /* Ohne Verbindung gibt es nichts zu trennen. */
      }
      try {
        await purgeLocalUserData(userId);
      } catch {
        /* Reste bleiben liegen; der nächste Sichtbarwerden-Versuch räumt nach. */
      }
    };

    const channel = startSignOutChannel({
      onForeignAnnounce: async () => {
        lockLocalWrites(userId, "Abmeldung in einem anderen Tab");
        try {
          await disconnectMatrixForSignOut();
        } catch {
          /* Auch ohne sauberes Trennen wird bestätigt; die Abmeldung darf nicht hängen. */
        }
      },
    });

    const onVisible = () => { if (document.visibilityState === "visible") void catchUp(); };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    window.addEventListener("pageshow", onVisible);
    void catchUp();

    return () => {
      channel.stop();
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
      window.removeEventListener("pageshow", onVisible);
    };
  }, [userId]);

  return null;
}
