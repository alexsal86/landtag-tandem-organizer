/**
 * Koordiniert die Abmeldung über alle Tabs dieses Browserprofils.
 *
 * - hält den eigenen BroadcastChannel offen und meldet sich regelmäßig,
 * - prüft bei einer fremden Abmeldung zuerst, ob sie das **eigene Konto**
 *   betrifft; nur dann sperrt der Tab seine Schreiber und bestätigt `locked`,
 * - wartet danach auf das Ergebnis des verantwortlichen Tabs und übernimmt es
 *   (`ok`: lokale Sitzung beenden) oder gibt die Sperre frei (`failed`),
 * - holt beim Sichtbarwerden eine verpasste Abmeldung nach, ohne selbst die
 *   gemeinsame Sitzung zu beenden.
 *
 * Nur der Tab, in dem der Nutzer abmeldet, trennt Matrix, räumt die Bestände
 * und beendet die Sitzung. Die anderen Tabs würden sonst gleichzeitig löschen
 * und dieselbe Sitzung entfernen, während der Leiter noch aufräumt.
 */

import { useEffect, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { debugConsole } from "@/utils/debugConsole";
import { useAuth } from "@/hooks/useAuth";
import { localSignOutMarker } from "./localData";
import { lockLocalWrites, restoreLocalWriteLock } from "./localWriteLock";
import {
  foreignSignOutDecision,
  prepareForeignSignOut,
  shouldAdoptSignOut,
  signOutResultAction,
  SIGN_OUT_RESULT_TIMEOUT_MS,
  type SignOutAckOutcome,
  type SignOutBegin,
  type SignOutResult,
} from "./signOutCoordination";
import { startSignOutChannel } from "./signOutChannel";
import { sessionIdFromAccessToken } from "./sessionIdentity";

export function SignOutCoordinator(): null {
  const {
    user, session,
    expectCoordinatedSignOut, adoptCoordinatedSignOut, releaseCoordinatedSignOut,
  } = useAuth();
  const userId = user?.id ?? null;
  // Die eigene Sitzung bindet fremde Abmeldeereignisse: Nur eine Abmeldung aus
  // derselben Sitzung (oder ohne bekannte Sitzung) darf diesen Tab beenden.
  const sessionId = sessionIdFromAccessToken(session?.access_token);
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
     * Fremde Abmeldung: Kontoprüfung zuerst, dann **nur** synchron sperren und
     * `locked` bestätigen. Matrix, Bestände und die gemeinsame Sitzung bleiben
     * unangetastet; das Ergebnis kommt vom verantwortlichen Tab.
     */
    const prepareForeign = (message: SignOutBegin): SignOutAckOutcome => {
      const decision = foreignSignOutDecision({
        messageUserId: message.userId,
        ownUserId: userId,
        messageSessionId: message.sessionId,
        ownSessionId: sessionId,
      });
      if (!decision.handle) return "skipped";
      expectCoordinatedSignOut(message.userId);
      const preparation = prepareForeignSignOut({
        messageUserId: message.userId,
        ownUserId: userId,
        messageSessionId: message.sessionId,
        ownSessionId: sessionId,
        lockWrites: id => lockLocalWrites(id, "Abmeldung in einem anderen Tab"),
      });
      if (preparation.ack === "failed") {
        debugConsole.warn("Mehr-Tab-Abmeldung: Schreiber konnten nicht gesperrt werden:", preparation.error);
        releaseCoordinatedSignOut(message.userId);
      }
      return preparation.ack;
    };

    const handleResult = async (message: SignOutResult): Promise<void> => {
      if (signOutResultAction(message) === "release") {
        debugConsole.warn("Mehr-Tab-Abmeldung: verantwortlicher Tab ist gescheitert.");
        releaseCoordinatedSignOut(message.userId);
        return;
      }
      // Der Leiter hat Matrix, Bestände und Sitzung bereits aufgeräumt.
      await adoptCoordinatedSignOut(message.userId, message.sessionId);
    };

    const handleResultTimeout = async (message: SignOutBegin): Promise<void> => {
      const { data } = await supabase.auth.getSession();
      if (data.session?.user?.id === message.userId) {
        // Die Sitzung lebt noch: Der Leiter ist gescheitert oder weg. Dieser
        // Tab bleibt angemeldet, statt die gemeinsame Sitzung selbst zu beenden.
        releaseCoordinatedSignOut(message.userId);
        return;
      }
      await adoptCoordinatedSignOut(message.userId, message.sessionId);
    };

    let catchUpTimer: number | null = null;
    const catchUp = async () => {
      const markerAt = localSignOutMarker(userId);
      if (!shouldAdoptSignOut({ markerAt, sessionStartedAt: sessionStartedAt.current })) return;
      expectCoordinatedSignOut(userId);
      lockLocalWrites(userId, "Abmeldung in einem anderen Tab");
      const { data } = await supabase.auth.getSession();
      if (!data.session) {
        await adoptCoordinatedSignOut(userId, sessionId);
        return;
      }
      // Der Leiter kann noch mitten im Aufräumen sein. Nach der Frist wird nur
      // die Sperre freigegeben; die Sitzung beendet dieser Tab nie selbst.
      if (catchUpTimer !== null) window.clearTimeout(catchUpTimer);
      catchUpTimer = window.setTimeout(() => {
        catchUpTimer = null;
        void supabase.auth.getSession().then(result => {
          if (result.data.session) releaseCoordinatedSignOut(userId);
          else void adoptCoordinatedSignOut(userId, sessionId);
        });
      }, SIGN_OUT_RESULT_TIMEOUT_MS);
    };

    const channel = startSignOutChannel({
      // Ausdrückliche Kontoprüfung am empfangenden Rand: Ein anderes Konto oder
      // eine andere Sitzung löst keinen Ablauf aus und wird nur `skipped` bestätigt.
      isOwnAccount: message => foreignSignOutDecision({
        messageUserId: message.userId,
        ownUserId: userId,
        messageSessionId: message.sessionId,
        ownSessionId: sessionId,
      }).handle,
      onForeignAnnounce: prepareForeign,
      onForeignResult: handleResult,
      onForeignResultTimeout: handleResultTimeout,
    });

    const onVisible = () => { if (document.visibilityState === "visible") void catchUp(); };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    window.addEventListener("pageshow", onVisible);
    void catchUp();

    return () => {
      if (catchUpTimer !== null) window.clearTimeout(catchUpTimer);
      channel.stop();
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
      window.removeEventListener("pageshow", onVisible);
    };
  }, [adoptCoordinatedSignOut, expectCoordinatedSignOut, releaseCoordinatedSignOut, sessionId, userId]);

  return null;
}
