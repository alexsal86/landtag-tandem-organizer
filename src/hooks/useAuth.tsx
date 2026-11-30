import React, { useState, useEffect, createContext, useContext, useRef, useCallback } from "react";
import type {
  Session,
  User,
} from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { logAuditEvent, AuditActions } from "@/hooks/useAuditLog";
import { debugConsole } from "@/utils/debugConsole";
import { safeRemoveItem } from "@/utils/storage";
import { purgeLocalUserData } from "@/features/privacy/localCleanup";
import {
  clearLocalSignOutMarker,
  countPendingDaySlips,
  countPendingDrafts,
  listLocalDataKeys,
  markLocalSignOut,
  matrixCryptoStoreNames,
  matrixRecoveryKeyBackupState,
} from "@/features/privacy/localData";
import { countPendingNoteWrites } from "@/features/quick-notes/localCleanup";
import { releasePushForDevice } from "@/features/notifications/pushDeviceRelease";
import { disconnectMatrixForSignOut, performSignOut } from "@/features/privacy/signOutSequence";
import { lockLocalWrites, unlockLocalWrites } from "@/features/privacy/localWriteLock";
import { lastSessionEndCleanup, noteSessionEndCleanup, planSessionEndCleanup, runSessionEndCleanup } from "@/features/privacy/sessionEndCleanup";
import { announceSignOutAcrossTabs, publishSignOutResult } from "@/features/privacy/signOutChannel";
import { newSignOutOperationId, shouldReleaseLocalWritesAfterSignOut } from "@/features/privacy/signOutCoordination";
import { resetSessionMemory } from "@/features/privacy/sessionMemory";
import { describeSessionMemoryReset } from "@/features/privacy/sessionMemoryReset";
import {
  buildSignOutCleanupReport, cleanupNeedsAttention, failedCleanupSteps, remainingCleanupKeys,
  retrySignOutCleanupReport, type SignOutCleanupReport, type SignOutCleanupStep,
} from "@/features/privacy/signOutCleanupReport";
import { planSessionTracking, readDeviceId, sessionIdFromAccessToken, type SessionIdentity } from "@/features/privacy/sessionIdentity";
import { authorizedSessionDeleteFetch, removeSessionRowAfterSignOut, type SessionRowDelete } from "@/features/privacy/sessionRowRemoval";
import { revokeMatrixServerSessionForSignOut } from "@/features/privacy/matrixServerRevocation";
import { noteActiveSessionUser } from "@/features/privacy/syncSessionState";
import { enqueuePendingCleanup, removePendingCleanup } from "@/features/privacy/pendingCleanup";
import {
  activeCleanupSession, captureCleanupLease, cleanupLeaseFor, endedSessionLease,
  setActiveCleanupSession, type CleanupSessionBinding, type CleanupSessionLease,
} from "@/features/privacy/cleanupSessionBinding";

interface AuthContextType {
  user: User | null;
  session: Session | null;
  loading: boolean;
  authError: string | null;
  signOut: () => Promise<void>;
  /** Ein anderer Tab ist verantwortlich; dieser Tab sperrt nur und wartet. */
  expectCoordinatedSignOut: (userId: string) => void;
  /** Ergebnis `ok`: lokale Sitzung ohne zweiten Aufräumlauf beenden. */
  adoptCoordinatedSignOut: (userId: string, sessionId?: string | null) => Promise<void>;
  /** Ergebnis `failed`: Sperre freigeben, Sitzung dieses Tabs bleibt bestehen. */
  releaseCoordinatedSignOut: (userId: string) => void;
  /** Reste auf diesem Gerät nach der Abmeldung; `null`, wenn nichts offen ist. */
  signOutCleanup: SignOutCleanupReport | null;
  /** Startet die Bereinigung für das abgemeldete Konto erneut. */
  retrySignOutCleanup: () => Promise<void>;
  dismissSignOutCleanup: () => void;
}

type OnAuthStateChangeCallback = (event: string, session: Session | null) => void;
type GetSessionResult = { data: { session: Session | null }; error: unknown | null };

// Keep one context instance across HMR reloads so a re-evaluated module cannot orphan consumers.
const authContextStore = globalThis as typeof globalThis & {
  __appAuthContext?: React.Context<AuthContextType | undefined>;
};
const AuthContext = authContextStore.__appAuthContext ??= createContext<AuthContextType | undefined>(undefined);

const sessionIdentityOf = (userId: string, sessionId: string | null): SessionIdentity => ({
  userId,
  sessionId,
  deviceId: readDeviceId(),
});

/**
 * Kennung der Sitzung für die Bereinigungsbindung. Fehlt die SID im Token,
 * dient der Access-Token als opaker Schlüssel – er bleibt nur im
 * Arbeitsspeicher und wird nie gespeichert oder protokolliert.
 */
const cleanupBindingOf = (session: Session | null): CleanupSessionBinding | null => {
  const userId = session?.user?.id;
  if (!userId) return null;
  return {
    userId,
    sessionKey: sessionIdFromAccessToken(session.access_token) ?? session.access_token,
  };
};

/**
 * Legt die Sitzungszeile dieser Anmeldung an bzw. frischt sie auf.
 *
 * Schlüssel ist `(user_id, session_id)` – die Supabase-Sitzung, nicht der
 * User-Agent. Deshalb teilen sich zwei Rechner mit gleichem User-Agent keine
 * Zeile mehr, und eine neue Anmeldung setzt **nicht** alle Sitzungen des Kontos
 * auf „nicht aktuell“: Nur ältere Zeilen desselben Browsers (`device_id`)
 * verlieren die Markierung, andere Geräte bleiben unberührt.
 */
const trackSession = async (userId: string, sessionId: string | null): Promise<void> => {
  const identity = sessionIdentityOf(userId, sessionId);
  const plan = planSessionTracking(identity);
  if (!plan.track || !plan.row) {
    if (plan.reason === "no-session-id") {
      debugConsole.warn("Sitzung ohne Sitzungskennung: keine Sitzungszeile angelegt.");
    }
    return;
  }

  try {
    const { error: upsertError } = await supabase
      .from("user_sessions")
      .upsert([{
        ...plan.row,
        device_info: navigator.userAgent,
        last_active_at: new Date().toISOString(),
      }], { onConflict: "user_id,session_id" });

    if (upsertError) {
      throw upsertError;
    }

    if (identity.deviceId) {
      const { error: clearError } = await supabase
        .from("user_sessions")
        .update({ is_current: false })
        .eq("user_id", userId)
        .eq("device_id", identity.deviceId)
        .neq("session_id", plan.row.session_id);

      if (clearError) {
        throw clearError;
      }
    }
  } catch (error: unknown) {
    debugConsole.error("Error tracking session:", error);
  }
};

/** Frischt nur die Zeile dieser Sitzung auf (bzw. diesen Browser ohne Kennung). */
const updateLastActive = async (userId: string, sessionId: string | null): Promise<void> => {
  const identity = sessionIdentityOf(userId, sessionId);
  const base = supabase
    .from("user_sessions")
    .update({ last_active_at: new Date().toISOString() })
    .eq("user_id", userId);
  const scoped = identity.sessionId
    ? base.eq("session_id", identity.sessionId)
    : identity.deviceId
      ? base.eq("device_id", identity.deviceId)
      : null;
  if (!scoped) return;
  try {
    const { error } = await scoped;
    if (error) throw error;
  } catch (error: unknown) {
    debugConsole.error("Error updating last active:", error);
  }
};

const deleteOwnSessionRow: SessionRowDelete = async ({ userId, accessToken, scope }) => {
  // Die konfigurierte Verbindung liefert Adresse und Schlüssel; nur diese eine
  // Anfrage erhält den noch gültigen Token der beendeten Sitzung.
  const query = supabase
    .from("user_sessions", { fetch: authorizedSessionDeleteFetch(accessToken) })
    .delete()
    .eq("user_id", userId);
  const scoped = scope.by === "session"
    ? query.eq("session_id", scope.sessionId)
    : query.eq("device_id", scope.deviceId);
  const { error, status } = await scoped;
  return { ok: !error, status, message: error?.message };
};

export const AuthProvider = ({ children }: { children: React.ReactNode }): React.JSX.Element => {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [signOutCleanup, setSignOutCleanup] = useState<SignOutCleanupReport | null>(null);
  /** Läuft gerade die reguläre Abmeldung? Dann räumt sie selbst auf. */
  const deliberateSignOut = useRef(false);
  /**
   * Konto, dessen Abmeldung ein anderer Tab verantwortlich ausführt. Dieses
   * Tab sperrt nur und übernimmt danach das Ergebnis; ein `SIGNED_OUT` darf
   * hier keinen zweiten, konkurrierenden Aufräumlauf starten.
   */
  const coordinatedSignOut = useRef<string | null>(null);
  /** Nur im Arbeitsspeicher, nie im Bericht: Token für eine Wiederholung der Sitzungszeile. */
  const signedOutSessionForRetry = useRef<{
    userId: string; sessionId: string | null; deviceId: string | null; accessToken: string | null;
    lease: CleanupSessionLease;
  } | null>(null);
  /** Zuletzt angemeldetes Konto, auch außerhalb des Auth-Listeners. */
  const previousUserId = useRef<string | null>(null);
  /** Verhindert zwei gleichzeitige Aufräumläufe nach einem Sitzungsende. */
  const sessionEndCleanupRunning = useRef(false);
  /** Ablaufzeit der zuletzt gesehenen Sitzung (Sekunden, Supabase-Format). */
  const sessionExpiresAt = useRef<number | null>(null);

  useEffect((): (() => void) => {

    /**
     * Sitzung ohne reguläre Abmeldung beendet (Token abgelaufen, Sitzung
     * widerrufen, anderswo beendet): derselbe Aufräumablauf wie nach einer
     * bestätigten Abmeldung, nur ohne Sitzungsbeendigung. Reste werden wie dort
     * gemeldet, statt nur im Debug-Log zu landen.
     */
    const cleanUpEndedSession = async (endedUserId: string, lease: CleanupSessionLease): Promise<void> => {
      if (sessionEndCleanupRunning.current) return;
      // Eine inzwischen begonnene andere Sitzung gehört nicht zu diesem Lauf.
      if (!lease.isCurrent()) return;
      const plan = planSessionEndCleanup({
        userId: endedUserId,
        deliberate: deliberateSignOut.current,
        expiresAtSeconds: sessionExpiresAt.current,
        now: Date.now(),
        handledAt: lastSessionEndCleanup(endedUserId),
      });
      if (!plan.run) {
        if (plan.reason === "deliberate") debugConsole.warn("Sitzungsende während der Abmeldung: Aufräumen läuft dort.");
        return;
      }
      sessionEndCleanupRunning.current = true;
      // Der Auftrag überlebt diese Sitzung und wird beim nächsten Start
      // abgearbeitet, falls die Bereinigung hier nicht vollständig gelingt.
      enqueuePendingCleanup(endedUserId, "session-ended");
      try {
        const before = listLocalDataKeys();
        const usesMatrix = before.some(
          key => key.startsWith("matrix_owner:") && key.endsWith(`:${endedUserId}`),
        );
        const result = await runSessionEndCleanup({
          userId: endedUserId,
          before,
          // Der Grund steuert nur den Text der Verlustmeldung; beides – abgelaufen
          // und anderweitig beendet – behandelt ungesendete Änderungen gleich.
          reason: plan.reason === "expired" ? "expired" : "ended-elsewhere",
          markSignOut: () => { markLocalSignOut(endedUserId); },
          lockWrites: () => { lockLocalWrites(endedUserId, `Sitzung beendet (${plan.reason})`); },
          // Zählen, bevor gelöscht wird: Was jetzt noch ungesendet liegt, wird
          // nach der Richtlinie verworfen, weil die Sitzung nicht mehr schreiben darf.
          countPending: async () => {
            const daySlips = countPendingDaySlips(endedUserId, before);
            return {
              noteWrites: await countPendingNoteWrites(endedUserId),
              daySlipDays: daySlips.days,
              daySlipSettings: daySlips.settingsDirty,
              drafts: countPendingDrafts(before, endedUserId),
              recoveryKeyUnconfirmed: matrixRecoveryKeyBackupState(before, endedUserId) === "unconfirmed",
            };
          },
          disconnectMatrix: async () => {
            if (lease.isCurrent()) await disconnectMatrixForSignOut();
          },
          purge: async () => {
            if (!lease.isCurrent()) return { matrixStores: 0 };
            const cleanup = await purgeLocalUserData(endedUserId, {
              shouldDeleteMatrixStores: () => lease.isCurrent(),
            });
            return { notesError: cleanup.notesError, matrixStores: cleanup.matrixStores };
          },
          expectedMatrixStores: usesMatrix ? matrixCryptoStoreNames().length : 0,
        });
        if (!lease.isCurrent()) {
          // Eine neue Anmeldung ist aktiv: Der alte Auftrag bleibt in der
          // Warteschlange und läuft beim nächsten Start ohne Sitzung weiter.
          return;
        }
        // Der Arbeitsbereich gehörte zur Sitzung; ohne Sitzung ist er keiner.
        safeRemoveItem("currentTenantId");
        safeRemoveItem(`currentTenantId_${endedUserId}`);
        noteSessionEndCleanup(endedUserId);
        // Push-Zustellung dieses Geräts freigeben: Die Sitzung ist weg, das
        // Browser-Abo und angezeigte Meldungen verschwinden trotzdem lokal.
        const push = await releasePushForDevice(endedUserId, readDeviceId(), {
          shouldContinue: () => lease.isCurrent(),
        });
        if (push.problems.length > 0) {
          debugConsole.warn("Sitzungsende: Push-Zustellung:", push.problems.join(" "));
        }
        // Ohne Sitzung darf auch im Arbeitsspeicher nichts des Kontos bleiben:
        // laufende Abfragen abbrechen, Realtime beenden, Cache und globale
        // Zustände zurücksetzen.
        const memoryReset = lease.isCurrent()
          ? await resetSessionMemory({ shouldContinue: () => lease.isCurrent() })
          : null;
        const memoryResetText = memoryReset ? describeSessionMemoryReset(memoryReset) : "";
        if (memoryResetText) {
          debugConsole.warn("Sitzungsende:", memoryResetText);
        }
        if (result.matrixError) {
          debugConsole.warn("Sitzungsende: Matrix konnte nicht sauber getrennt werden:", result.matrixError);
        }
        for (const problem of result.problems) {
          debugConsole.warn("Sitzungsende:", problem);
        }
        const report = buildSignOutCleanupReport({
          userId: endedUserId,
          before,
          after: listLocalDataKeys(),
          failures: [
            ...result.problems.map(message => ({ step: "local-data" as const, message })),
            ...push.problems.map(message => ({ step: "push" as const, message })),
            ...(memoryReset?.problems ?? []).map(message => ({ step: "memory" as const, message })),
          ],
          matrixError: result.matrixError,
          loss: result.loss,
        });
        if (!lease.isCurrent()) return;
        if (cleanupNeedsAttention(report)) setSignOutCleanup(report);
        // Der Auftrag ist auch dann erledigt, wenn nur verworfene Änderungen
        // gemeldet werden; offen bleibt er allein bei Resten oder Problemen.
        if (report.resolved) removePendingCleanup(endedUserId);
      } catch (error: unknown) {
        debugConsole.error("Sitzungsende: Aufräumen fehlgeschlagen:", error);
      } finally {
        sessionEndCleanupRunning.current = false;
      }
    };

    const handleAuthStateChange: OnAuthStateChangeCallback = (event, nextSession) => {
      const endedBinding = activeCleanupSession();
      // Jede Statusänderung bindet künftige Bereinigungen an genau diese
      // Sitzung; eine neue Anmeldung macht die Lease des alten Laufs ungültig.
      setActiveCleanupSession(cleanupBindingOf(nextSession));
      setSession(nextSession);
      setUser(nextSession?.user ?? null);
      setLoading(false);
      sessionExpiresAt.current = nextSession?.expires_at ?? sessionExpiresAt.current;

      const nextUserId = nextSession?.user?.id ?? null;
      // Vor jedem weiteren Schreibvorgang einer laufenden Synchronisation
      // prüfbar: Ohne Sitzung enden die Aufträge sofort, ein Kontowechsel
      // lässt den alten Lauf nicht weiterschreiben.
      noteActiveSessionUser(nextUserId);

      if (event === "SIGNED_IN" && nextUserId && nextUserId !== previousUserId.current) {
        // Only track on genuine sign-in (user changed), not token refresh
        previousUserId.current = nextUserId;
        coordinatedSignOut.current = null;
        // Der alte Bereinigungsbericht enthält Schlüssel des vorherigen Kontos
        // und gehört nicht auf den Bildschirm der neuen Sitzung. Der Auftrag
        // bleibt in der Warteschlange und wird ohne Anmeldung nachgeholt.
        setSignOutCleanup(null);
        signedOutSessionForRetry.current = null;
        // Eine echte neue Anmeldung hebt die Schreibsperre der letzten Abmeldung auf.
        unlockLocalWrites();
        const sessionId = sessionIdFromAccessToken(nextSession?.access_token);
        const binding = cleanupBindingOf(nextSession);
        const lease = binding ? cleanupLeaseFor(binding) : null;
        setTimeout((): void => {
          if (!lease || !lease.isCurrent()) return;
          void trackSession(nextUserId, sessionId);
        }, 0);
      } else if (event === "TOKEN_REFRESHED" && nextUserId) {
        // Just update last_active, don't create new session
        const sessionId = sessionIdFromAccessToken(nextSession?.access_token);
        const binding = cleanupBindingOf(nextSession);
        const lease = binding ? cleanupLeaseFor(binding) : null;
        setTimeout((): void => {
          if (!lease || !lease.isCurrent()) return;
          void updateLastActive(nextUserId, sessionId);
        }, 0);
      } else if (event === "SIGNED_OUT") {
        const endedUserId = previousUserId.current;
        previousUserId.current = null;
        // Der verantwortliche Tab hat Matrix, Bestände und Sitzung bereits
        // aufgeräumt. Dieser Tab setzt nur seinen Arbeitsspeicher zurück.
        if (endedUserId && coordinatedSignOut.current === endedUserId) {
          coordinatedSignOut.current = null;
          // Der Leiter entscheidet über die Warteschlange: Ist seine
          // Bereinigung unvollständig, bleibt der Auftrag für den nächsten
          // Start bestehen. Dieser Tab löscht ihn nicht.
          noteSessionEndCleanup(endedUserId);
          const lease = endedBinding && endedBinding.userId === endedUserId
            ? endedSessionLease(endedBinding)
            : captureCleanupLease(endedUserId);
          if (lease.isCurrent()) {
            void resetSessionMemory({ shouldContinue: () => lease.isCurrent() });
          }
          return;
        }
        if (endedUserId) {
          const lease = endedBinding && endedBinding.userId === endedUserId
            ? endedSessionLease(endedBinding)
            : captureCleanupLease(endedUserId);
          void cleanUpEndedSession(endedUserId, lease);
        }
      }
    };

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(handleAuthStateChange);

    void supabase.auth.getSession().then((result: GetSessionResult): void => {
      const { data, error } = result;
      if (error) {
        debugConsole.error("Error loading initial session:", error);
        setAuthError((error as { message?: string })?.message ?? "Fehler beim Laden der Sitzung");
        setActiveCleanupSession(null);
        setSession(null);
        setUser(null);
        noteActiveSessionUser(null);
        setLoading(false);
        return;
      }

      const existingSession = data.session ?? null;
      setActiveCleanupSession(cleanupBindingOf(existingSession));
      noteActiveSessionUser(existingSession?.user?.id ?? null);
      setSession(existingSession);
      setUser(existingSession?.user ?? null);
      setLoading(false);
      sessionExpiresAt.current = existingSession?.expires_at ?? null;

      const existingUserId = existingSession?.user?.id;
      if (existingUserId) {
        previousUserId.current = existingUserId;
        // Beim Laden/Neuladen die eigene Zeile sichern (falls sie fehlt) und
        // auffrischen – weiterhin nur für diese Sitzung.
        const sessionId = sessionIdFromAccessToken(existingSession?.access_token);
        const binding = cleanupBindingOf(existingSession);
        const lease = binding ? cleanupLeaseFor(binding) : null;
        setTimeout((): void => {
          if (!lease || !lease.isCurrent()) return;
          void trackSession(existingUserId, sessionId);
        }, 0);
      }
    });

    return (): void => {
      subscription.unsubscribe();
    };
  }, []);

  const signOut = async (): Promise<void> => {
    const activeUser = user;
    // Das `SIGNED_OUT` dieser Abmeldung gehört zum regulären Ablauf; der räumt
    // selbst auf und darf nicht zusätzlich das Sitzungsende-Aufräumen starten.
    deliberateSignOut.current = true;
    // Schon vor dem ersten `await` festhalten: Auch wenn dieser Tab danach
    // geschlossen wird, arbeitet der nächste Anwendungsstart den Auftrag ab.
    if (activeUser?.id) enqueuePendingCleanup(activeUser.id, "signout");
    if (activeUser?.email) {
      logAuditEvent({
        action: AuditActions.LOGOUT,
        email: activeUser.email,
        details: { user_id: activeUser.id },
      });
    }

    safeRemoveItem("currentTenantId");
    if (activeUser?.id) {
      safeRemoveItem(`currentTenantId_${activeUser.id}`);
    }

    // Reihenfolge (verbindlich): Matrix ausdrücklich und awaited trennen, dann
    // lokale Bestände löschen und das Ergebnis prüfen – die Sitzung endet in
    // jedem Fall, auch wenn Trennen oder Löschen fehlschlägt. Wartende Notizen
    // und Tageszettel wurden vorher in der Oberfläche begrenzt übertragen, und
    // nur der verbleibende Verlust wurde bestätigt.
    // Mehr-Tab-Abmeldung: eigene Schreiber sperren, Merker setzen und die
    // anderen Tabs bitten, ihre Schreiber anzuhalten und Matrix zu trennen.
    // Ein stummer Tab hält die Abmeldung nur bis zum Zeitlimit auf.
    //
    // Scheitert die Abmeldung danach, lebt die Sitzung weiter: Sperre und
    // Merker dieses Tabs werden im `finally` wieder freigegeben, sonst
    // speichert der Tab still keine Entwürfe und Tageszettel mehr. Nur eine
    // wirklich beendete Sitzung lässt die Sperre bis zur nächsten Anmeldung
    // stehen.
    let sessionEnded = false;
    let signOutFailed = false;
    /** Kennung, mit der die gesperrten Tabs das Ergebnis erhalten. */
    const operationId = newSignOutOperationId();
    // Der Token wird für das Löschen der Sitzungszeile **nach** dem Ende
    // gebraucht; erst dann darf die Geräteübersicht die Zeile verlieren.
    const signedOutAccessToken = session?.access_token ?? null;
    const signedOutSessionId = sessionIdFromAccessToken(signedOutAccessToken);
    // Alle folgenden asynchronen Schritte bleiben an genau diese Sitzung
    // gebunden. Meldet sich jemand schneller neu an, brechen sie ab, statt den
    // Zustand der neuen Sitzung zu leeren oder deren Push abzumelden.
    const cleanupLease = captureCleanupLease(activeUser?.id ?? "");
    signedOutSessionForRetry.current = activeUser?.id
      ? {
        userId: activeUser.id, sessionId: signedOutSessionId, deviceId: readDeviceId(),
        accessToken: signedOutAccessToken, lease: cleanupLease,
      }
      : null;
    let sessionRowProblem: string | null = null;
    try {
      const announcement = await announceSignOutAcrossTabs(activeUser?.id ?? "", {
        sessionId: sessionIdFromAccessToken(session?.access_token),
        operationId,
      }).catch(() => {
        signOutFailed = true;
        return null;
      });
      // Auch wenn die Ankündigung scheitert, kennen die Tabs den Vorgang aus
      // der gesendeten `signout-begin`; das Ergebnis erreicht sie trotzdem.
      if (announcement?.timedOut.length) {
        debugConsole.warn("Abmeldung: keine Bestätigung von Tab(s)", announcement.timedOut.join(", "));
      }
      if (announcement?.failed.length) {
        debugConsole.warn("Abmeldung: Tab(s) nicht vollständig abgemeldet", announcement.failed.join(", "));
      }

      const before = listLocalDataKeys();
      // Nur wenn dieses Konto Matrix nutzt (Zuordnung vorhanden), gehört der
      // geräteweite Schlüsselspeicher zu ihm und wird gelöscht.
      const usesMatrix = Boolean(activeUser?.id) && before.some(
        key => key.startsWith("matrix_owner:") && key.endsWith(`:${activeUser?.id}`),
      );
      // Die Sitzung ist hier noch gültig: Jetzt lassen sich Push-Abo und mobile
      // Tokens dieses Geräts deaktivieren. Die eigene Sitzungszeile wurde oben
      // bereits gelöscht; der Trigger hat die Ziele dann schon freigegeben.
      const pushRelease = await releasePushForDevice(activeUser?.id ?? null, readDeviceId(), {
        shouldContinue: () => cleanupLease.isCurrent(),
      });
      for (const problem of pushRelease.problems) {
        debugConsole.warn("Abmeldung: Push-Zustellung:", problem);
      }
      // Vor dem lokalen Trennen den Token am Homeserver entwerten. Best-effort
      // und mit Zeitlimit: Ein nicht erreichbarer Server verhindert die
      // Abmeldung nicht, bleibt aber als eigener Schritt sichtbar.
      const matrixServer = usesMatrix
        ? await revokeMatrixServerSessionForSignOut({
          timeoutMs: 4_000,
          shouldContinue: () => cleanupLease.isCurrent(),
          invoke: options => supabase.functions.invoke("revoke-matrix-session", {
            body: {},
            ...(options?.signal ? { signal: options.signal } : {}),
          }),
        })
        : { status: "skipped" as const, problems: [] as string[] };
      for (const problem of matrixServer.problems) {
        debugConsole.warn("Abmeldung: Matrix-Server-Zugang:", problem);
      }
      const result = await performSignOut({
        userId: activeUser?.id ?? "",
        before,
        disconnectMatrix: async () => {
          if (cleanupLease.isCurrent()) await disconnectMatrixForSignOut();
        },
        purge: async () => {
          if (!activeUser?.id || !cleanupLease.isCurrent()) return { matrixStores: 0 };
          const cleanup = await purgeLocalUserData(activeUser.id, {
            shouldDeleteMatrixStores: () => cleanupLease.isCurrent(),
          });
          return { notesError: cleanup.notesError, matrixStores: cleanup.matrixStores };
        },
        endSession: async () => {
          // Nicht die neue Sitzung abmelden, die inzwischen im selben Client
          // aktiv ist. Der alte Lauf endet dann als Fehlschlag und die neue
          // Anmeldung bleibt unangetastet.
          if (!cleanupLease.isCurrent()) {
            throw new Error("Sitzungswechsel während der Abmeldung: die neue Sitzung bleibt angemeldet.");
          }
          const { error } = await supabase.auth.signOut({ scope: "local" });
          if (error) throw error;
        },
        expectedMatrixStores: usesMatrix ? matrixCryptoStoreNames().length : 0,
      });
      // Nach dem Sitzungsende darf der Arbeitsspeicher nichts des Kontos mehr
      // halten: laufende Abfragen abbrechen, Realtime-Kanäle beenden, den
      // gesamten Query-Cache leeren und globale Zustände zurücksetzen. Das
      // schließt die Lücke beim Kontowechsel im selben Tab.
      // Erst nach bestätigtem Authentifizierungsende die eigene Zeile aus der
      // Geräteübersicht entfernen. Der eben beendete Access-Token bleibt bis
      // zu seinem Ablauf gültig und autorisiert genau diesen DELETE; scheitert
      // die Abmeldung, bleibt die Zeile unangetastet.
      sessionEnded = result.sessionEnded && !result.sessionError;
      if (sessionEnded && activeUser?.id && cleanupLease.isCurrent()) {
        const removal = await removeSessionRowAfterSignOut({
          userId: activeUser.id,
          sessionEnded,
          sessionId: signedOutSessionId,
          deviceId: readDeviceId(),
          accessToken: signedOutAccessToken,
          deleteRow: deleteOwnSessionRow,
        });
        if (removal.problem) {
          sessionRowProblem = removal.problem;
          debugConsole.warn("Abmeldung: Sitzungszeile:", removal.problem);
        }
      }
      const memoryReset = cleanupLease.isCurrent()
        ? await resetSessionMemory({ shouldContinue: () => cleanupLease.isCurrent() })
        : null;
      const memoryResetText = memoryReset ? describeSessionMemoryReset(memoryReset) : "";
      if (memoryResetText) {
        debugConsole.warn("Abmeldung:", memoryResetText);
      }
      if (result.matrixError) {
        debugConsole.warn("Matrix konnte nicht sauber getrennt werden:", result.matrixError);
      }
      for (const problem of result.problems) {
        debugConsole.warn("Abmeldung:", problem);
      }
      // Was zurückblieb, ist keine Log-Zeile: Der Nutzer sieht die Meldung nach
      // der Abmeldung und kann die Bereinigung erneut anstoßen.
      const cleanupReport = buildSignOutCleanupReport({
        userId: activeUser?.id ?? "",
        before,
        after: listLocalDataKeys(),
        failures: [
          ...pushRelease.problems.map(message => ({ step: "push" as const, message })),
          ...matrixServer.problems.map(message => ({ step: "matrix-server" as const, message })),
          ...result.problems.map(message => ({ step: "local-data" as const, message })),
          ...(memoryReset?.problems ?? []).map(message => ({ step: "memory" as const, message })),
          ...(sessionRowProblem ? [{ step: "session-row" as const, message: sessionRowProblem }] : []),
        ],
        matrixError: result.matrixError,
      });
      if (activeUser?.id && cleanupLease.isCurrent()) {
        if (cleanupNeedsAttention(cleanupReport)) setSignOutCleanup(cleanupReport);
        if (cleanupReport.resolved) removePendingCleanup(activeUser.id);
      }
      if (result.sessionError) {
        throw new Error(result.sessionError);
      }
    } catch (error: unknown) {
      signOutFailed = true;
      throw error;
    } finally {
      // Die anderen Tabs haben nur gesperrt; sie erfahren hier, ob sie die
      // lokale Sitzung übernehmen oder ihre Sperre wieder freigeben dürfen.
      if (activeUser?.id) {
        publishSignOutResult({
          userId: activeUser.id,
          operationId,
          sessionEnded,
          sessionId: signedOutSessionId,
          // Das Ergebnis richtet sich nach der tatsächlich beendeten Sitzung,
          // nicht nach einem Fehler beim Ankündigen: Nur dann dürfen die
          // anderen Tabs übernehmen.
          outcome: sessionEnded ? "ok" : "failed",
        });
      }
      if (shouldReleaseLocalWritesAfterSignOut({ sessionEnded, signOutFailed })) {
        if (activeUser?.id) clearLocalSignOutMarker(activeUser.id);
        unlockLocalWrites();
        debugConsole.warn("Abmeldung fehlgeschlagen: lokale Schreibsperre wieder freigegeben.");
      }
      // Ein spät eintreffendes `SIGNED_OUT` dieser Abmeldung findet bereits
      // aufgeräumt vor und startet keinen zweiten Lauf.
      if (sessionEnded && activeUser?.id) noteSessionEndCleanup(activeUser.id);
      deliberateSignOut.current = false;
    }
  };

  const expectCoordinatedSignOut = useCallback((userId: string): void => {
    coordinatedSignOut.current = userId;
  }, []);

  /**
   * Ergebnis des verantwortlichen Tabs übernehmen, ohne selbst Matrix zu
   * trennen, Bestände zu löschen oder die gemeinsame Sitzung erneut zu beenden.
   * Ein späteres `SIGNED_OUT` findet den Merker und startet keinen zweiten Lauf.
   */
  const adoptCoordinatedSignOut = useCallback(async (userId: string, sessionId?: string | null): Promise<void> => {
    // Ohne Sitzungskennung bleibt nur die Vorsicht: Die Übernahme läuft dann
    // ausschließlich, wenn bereits keine Sitzung mehr aktiv ist. Eine neue
    // Anmeldung darf ein verspätetes Ergebnis nie übernehmen.
    const lease = cleanupLeaseFor({ userId, sessionKey: sessionId ?? "" });
    if (!lease.isCurrent()) return;
    coordinatedSignOut.current = userId;
    setActiveCleanupSession(null);
    // Die Warteschlange gehört dem verantwortlichen Tab; hier nichts entfernen.
    noteSessionEndCleanup(userId);
    const memoryReset = lease.isCurrent()
      ? await resetSessionMemory({ shouldContinue: () => lease.isCurrent() })
      : null;
    const memoryResetText = memoryReset ? describeSessionMemoryReset(memoryReset) : "";
    if (memoryResetText) debugConsole.warn("Übernommene Abmeldung:", memoryResetText);
    if (!lease.isCurrent()) {
      coordinatedSignOut.current = null;
      return;
    }
    // Der Auth-Listener soll dieses Ende nicht noch einmal als fremdes
    // Sitzungsende einordnen; Übernahme und Merker sind hier bereits gesetzt.
    previousUserId.current = null;
    setSession(null);
    setUser(null);
    setLoading(false);
    noteActiveSessionUser(null);
    try {
      // Die Sitzung wurde vom Leiter bereits entfernt; dieser Aufruf räumt nur
      // den lokalen Client/Speicher dieses Tabs auf und darf keinen Serverruf
      // auslösen (scope: local). Eine inzwischen neue Sitzung wird nicht beendet.
      if (!lease.isCurrent()) {
        coordinatedSignOut.current = null;
        return;
      }
      const { error } = await supabase.auth.signOut({ scope: "local" });
      if (error) debugConsole.warn("Übernommene Abmeldung: lokale Sitzung war bereits beendet:", error.message);
    } catch (error: unknown) {
      debugConsole.warn("Übernommene Abmeldung: lokale Sitzung konnte nicht zurückgesetzt werden:", error);
    } finally {
      coordinatedSignOut.current = null;
    }
  }, []);

  const releaseCoordinatedSignOut = useCallback((userId: string): void => {
    if (coordinatedSignOut.current !== userId) return;
    coordinatedSignOut.current = null;
    unlockLocalWrites();
    debugConsole.warn("Abmeldung im anderen Tab fehlgeschlagen: lokale Schreibsperre wieder freigegeben.");
  }, []);

  /**
   * Wiederholt **jeden** offenen Teilschritt einzeln und ersetzt nur dessen
   * Ergebnis. Eine erfolgreiche lokale Löschung lässt einen Push- oder
   * Arbeitsspeicher-Fehler ausdrücklich stehen; umgekehrt wird ein nicht
   * wiederholter Schritt nie als erledigt ausgegeben.
   */
  const retrySignOutCleanup = async (): Promise<void> => {
    const report = signOutCleanup;
    if (!report) return;
    const steps = new Set<SignOutCleanupStep>(failedCleanupSteps(report));
    if (report.remaining.length > 0 || steps.size === 0) steps.add("local-data");
    const results: Partial<Record<SignOutCleanupStep, { ok: boolean; problems?: string[] }>> = {};
    // Nur im Arbeitsspeicher und nur für dieses Konto: Der eben beendete
    // Access-Token autorisiert Push-Widerruf und Sitzungszeile noch bis `exp`.
    const retryContext = signedOutSessionForRetry.current?.userId === report.userId
      ? signedOutSessionForRetry.current
      : null;
    const retryLease = retryContext?.lease
      ?? cleanupLeaseFor({ userId: report.userId, sessionKey: "" });
    if (!retryLease.isCurrent()) {
      throw new Error("Die Bereinigung gehört zu einer beendeten Sitzung; eine neue Anmeldung ist aktiv.");
    }

    if (steps.has("local-data") && retryLease.isCurrent()) {
      const cleanup = await purgeLocalUserData(report.userId, {
        shouldDeleteMatrixStores: () => retryLease.isCurrent(),
      });
      const afterLocal = listLocalDataKeys();
      const remaining = remainingCleanupKeys(report.plannedKeys, afterLocal);
      results["local-data"] = {
        ok: !cleanup.notesError && remaining.length === 0,
        problems: cleanup.notesError
          ? [`Lokale Notizen konnten nicht vollständig gelöscht werden: ${cleanup.notesError}`]
          : [],
      };
    }

    if (steps.has("matrix") && retryLease.isCurrent()) {
      try {
        await disconnectMatrixForSignOut();
        results.matrix = { ok: true };
      } catch (error: unknown) {
        results.matrix = { ok: false, problems: [`Matrix konnte nicht getrennt werden: ${error instanceof Error ? error.message : String(error)}`] };
      }
    }

    if (steps.has("matrix-server") && retryLease.isCurrent()) {
      const accessToken = retryContext?.accessToken ?? null;
      const url = String(import.meta.env.VITE_SUPABASE_URL ?? "");
      const anonKey = String(import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? "");
      if (!accessToken || !url || !anonKey) {
        results["matrix-server"] = {
          ok: false,
          problems: ["Matrix-Zugang kann ohne gültigen Anmeldetoken nicht mehr am Server entwertet werden."],
        };
      } else {
        const server = await revokeMatrixServerSessionForSignOut({
          timeoutMs: 4_000,
          shouldContinue: () => retryLease.isCurrent(),
          invoke: options => fetch(`${url}/functions/v1/revoke-matrix-session`, {
            method: "POST",
            headers: {
              apikey: anonKey,
              Authorization: `Bearer ${accessToken}`,
              "Content-Type": "application/json",
            },
            body: "{}",
            signal: options?.signal,
          }).then(async response => ({
            data: await response.json().catch(() => null),
            error: response.ok ? null : { message: `HTTP ${response.status}` },
          })),
        });
        results["matrix-server"] = {
          ok: server.status === "revoked" || server.status === "already-invalid" || server.status === "skipped",
          problems: server.problems,
        };
      }
    }

    if (steps.has("push") && retryLease.isCurrent()) {
      const push = await releasePushForDevice(report.userId, readDeviceId(), {
        accessToken: retryContext?.accessToken ?? null,
        shouldContinue: () => retryLease.isCurrent(),
      });
      results.push = { ok: push.problems.length === 0, problems: push.problems };
    }

    if (steps.has("memory") && retryLease.isCurrent()) {
      const memory = await resetSessionMemory({ shouldContinue: () => retryLease.isCurrent() });
      results.memory = {
        ok: memory.problems.length === 0,
        problems: memory.problems.length > 0 ? [describeSessionMemoryReset(memory)] : [],
      };
    }

    if (steps.has("session-row") && retryLease.isCurrent()) {
      const removal = await removeSessionRowAfterSignOut({
        userId: report.userId,
        sessionEnded: true,
        sessionId: retryContext?.sessionId ?? null,
        deviceId: retryContext?.deviceId ?? readDeviceId(),
        accessToken: retryContext?.accessToken ?? null,
        deleteRow: deleteOwnSessionRow,
      });
      results["session-row"] = {
        ok: removal.removed,
        problems: removal.problem ? [removal.problem] : [],
      };
    }

    if (!retryLease.isCurrent()) {
      throw new Error("Während der Bereinigung wurde eine neue Sitzung aktiv; die Wiederholung wurde abgebrochen.");
    }
    const next = retrySignOutCleanupReport(report, { after: listLocalDataKeys(), results });
    setSignOutCleanup(next);
    if (next.resolved) removePendingCleanup(report.userId);
  };

  const dismissSignOutCleanup = (): void => setSignOutCleanup(null);

  const value: AuthContextType = {
    user,
    session,
    loading,
    authError,
    signOut,
    expectCoordinatedSignOut,
    adoptCoordinatedSignOut,
    releaseCoordinatedSignOut,
    signOutCleanup,
    retrySignOutCleanup,
    dismissSignOutCleanup,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
};
