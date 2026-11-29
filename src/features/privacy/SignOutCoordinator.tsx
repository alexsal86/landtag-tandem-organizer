/**
 * Koordiniert die Abmeldung über alle Tabs dieses Browserprofils.
 *
 * - hält den eigenen BroadcastChannel offen und meldet sich regelmäßig,
 * - prüft bei einer fremden Abmeldung zuerst, ob sie das **eigene Konto**
 *   betrifft; nur dann sperrt der Tab seine Schreiber, trennt Matrix, räumt
 *   seine Reste und beendet seine Sitzung – in dieser Reihenfolge und erst
 *   danach bestätigt der Kanal,
 * - holt beim Sichtbarwerden eine verpasste Abmeldung nach: Merker lesen,
 *   Konto prüfen, dann derselbe Ablauf.
 *
 * Der Koordinator braucht keinen Matrix-Kontext: das Trennen läuft über die
 * angemeldete Herunterfahr-Funktion in `signOutSequence`.
 */

import { useEffect, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { debugConsole } from "@/utils/debugConsole";
import { useAuth } from "@/hooks/useAuth";
import { localSignOutMarker } from "./localData";
import { lockLocalWrites, restoreLocalWriteLock } from "./localWriteLock";
import { runForeignSignOut, shouldAdoptSignOut, type SignOutBegin } from "./signOutCoordination";
import { startSignOutChannel } from "./signOutChannel";
import { disconnectMatrixForSignOut } from "./signOutSequence";
import { purgeLocalUserData } from "./localCleanup";
import { releasePushForDevice } from "@/features/notifications/pushDeviceRelease";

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

    /**
     * Der eine Ablauf für Kanalmeldung und Nachholen: Kontoprüfung zuerst,
     * dann Sperre (synchron), Matrix trennen, eigene Reste räumen und die
     * eigene Sitzung beenden. Betrifft die Abmeldung ein anderes Konto,
     * passiert nichts.
     */
    const adoptForeign = async (message: SignOutBegin) => {
      const outcome = await runForeignSignOut({
        messageUserId: message.userId,
        ownUserId: userId,
        lockWrites: id => lockLocalWrites(id, "Abmeldung in einem anderen Tab"),
        // Auch dieser Tab erhält sonst weiter Push-Meldungen des abgemeldeten Kontos.
        releasePush: async () => { await releasePushForDevice(message.userId); },
        disconnectMatrix: disconnectMatrixForSignOut,
        purgeLocal: async () => { await purgeLocalUserData(message.userId); },
        endSession: async () => {
          const { error } = await supabase.auth.signOut({ scope: "local" });
          if (error) throw error;
        },
      });
      if (outcome.errors.length > 0) {
        debugConsole.warn("Mehr-Tab-Abmeldung:", outcome.errors.join(" "));
      }
      return outcome;
    };

    const catchUp = async () => {
      const markerAt = localSignOutMarker(userId);
      if (!shouldAdoptSignOut({ markerAt, sessionStartedAt: sessionStartedAt.current, now: Date.now() })) return;
      await adoptForeign({ type: "signout-begin", tabId: "catch-up", userId, at: markerAt ?? Date.now() });
    };

    const channel = startSignOutChannel({
      onForeignAnnounce: adoptForeign,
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
