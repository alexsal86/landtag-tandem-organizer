import { useCallback, useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Monitor, Smartphone, Tablet, Globe, LogOut, Shield } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { debugConsole } from "@/utils/debugConsole";
import { useAuth } from "@/hooks/useAuth";
import { isCurrentSessionRow, sessionIdFromAccessToken } from "@/features/privacy/sessionIdentity";
import { format, formatDistanceToNow } from "date-fns";
import { de } from "date-fns/locale";
import { notify } from "@/lib/notify";
import { useSignOutGuard } from "@/features/privacy/useSignOutGuard";
import { unlockLocalWrites } from "@/features/privacy/localWriteLock";
import { GLOBAL_SIGN_OUT_TOKEN_NOTE, runGlobalSignOut } from "@/features/privacy/globalSignOut";

type UserSession = Database["public"]["Tables"]["user_sessions"]["Row"];
type SessionDeviceDescriptor = { icon: typeof Monitor; label: string };

function parseDeviceInfo(ua: string | null): SessionDeviceDescriptor {
  if (!ua) return { icon: Globe, label: "Unbekanntes Gerät" };
  const lower = ua.toLowerCase();

  if (lower.includes("mobile") || lower.includes("android") || lower.includes("iphone")) {
    return { icon: Smartphone, label: "Mobilgerät" };
  }
  if (lower.includes("ipad") || lower.includes("tablet")) {
    return { icon: Tablet, label: "Tablet" };
  }

  let browser = "Browser";
  if (lower.includes("chrome") && !lower.includes("edg")) browser = "Chrome";
  else if (lower.includes("firefox")) browser = "Firefox";
  else if (lower.includes("safari") && !lower.includes("chrome")) browser = "Safari";
  else if (lower.includes("edg")) browser = "Edge";

  let os = "";
  if (lower.includes("windows")) os = "Windows";
  else if (lower.includes("mac")) os = "macOS";
  else if (lower.includes("linux")) os = "Linux";

  return { icon: Monitor, label: `${browser}${os ? ` auf ${os}` : ""}` };
}

export function ActiveSessionsCard(): React.JSX.Element {
  const { user, session, signOut } = useAuth();
  // „Aktuell“ ist die Zeile dieser Supabase-Sitzung – nicht irgendeine Zeile
  // mit `is_current` oder demselben User-Agent.
  const currentSessionId = sessionIdFromAccessToken(session?.access_token);
  const [sessions, setSessions] = useState<UserSession[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [loggingOut, setLoggingOut] = useState<boolean>(false);

  const loadSessions = async (): Promise<void> => {
    if (!user?.id) {
      setSessions([]);
      setLoading(false);
      return;
    }

    try {
      // Cleanup: delete sessions older than 30 days
      const thirtyDaysAgo = new Date();
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
      await supabase
        .from("user_sessions")
        .delete()
        .eq("user_id", user.id)
        .lt("last_active_at", thirtyDaysAgo.toISOString());

      const { data, error } = await supabase
        .from("user_sessions")
        .select("id, device_info, session_id, device_id, ip_address, last_active_at, created_at, is_current")
        .eq("user_id", user.id)
        .order("last_active_at", { ascending: false })
        .limit(10)
        .returns();

      if (error) throw error;
      setSessions(data ?? []);
    } catch (error: unknown) {
      debugConsole.error("Error loading sessions:", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect((): void => {
    void loadSessions();
  }, [user?.id]);

  /**
   * Nach dem bestätigten serverseitigen Widerruf läuft die eigene Abmeldung
   * sofort mit: Sie beendet diese Sitzung samt lokaler Bestände, statt nur die
   * Liste neu zu laden. Die Reihenfolge und der Fehlerfall stehen in
   * `runGlobalSignOut`; die vorherige Warnung samt Sync und Schreibsperre kommt
   * aus `useSignOutGuard`.
   */
  const handleLogoutAll = useCallback(async (): Promise<void> => {
    setLoggingOut(true);
    try {
      await runGlobalSignOut({
        revokeSessions: async () => {
          const { data, error } = await supabase.functions.invoke("global-logout", {
            method: "POST",
          });
          if (error) throw error;
          const payload = data as { success?: boolean; error?: string } | null;
          if (!payload?.success) {
            throw new Error(payload?.error || "Sitzungen konnten nicht widerrufen werden.");
          }
        },
        localSignOut: signOut,
        releaseWriteLock: unlockLocalWrites,
      });

      notify.success("Abgemeldet", {
        description: `Sie wurden auf allen Geräten abgemeldet; dieses Gerät ist sofort abgemeldet. ${GLOBAL_SIGN_OUT_TOKEN_NOTE}`,
      });
    } catch (error: unknown) {
      debugConsole.error("Globale Abmeldung:", error);
      notify.error("Fehler", {
        description: `Abmeldung fehlgeschlagen: ${error instanceof Error ? error.message : "Unbekannter Fehler"}`,
      });
    } finally {
      setLoggingOut(false);
    }
  }, [signOut]);

  const { requestSignOut, dialog: signOutDialog } = useSignOutGuard(user?.id, handleLogoutAll);

  if (loading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-sm flex items-center gap-2">
            <Shield className="h-4 w-4" />
            Aktive Sitzungen
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">Laden...</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm flex items-center justify-between">
          <span className="flex items-center gap-2">
            <Shield className="h-4 w-4" />
            Aktive Sitzungen ({sessions.length})
          </span>
          {sessions.length > 1 && (
            <Button variant="destructive" size="sm" onClick={() => void requestSignOut()} disabled={loggingOut}>
              <LogOut className="h-3.5 w-3.5 mr-1" />
              {loggingOut ? "Abmelden..." : "Von allen abmelden"}
            </Button>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {sessions.length === 0 ? (
          <p className="text-sm text-muted-foreground">Keine aktiven Sitzungen gefunden.</p>
        ) : (
          sessions.map((sessionRow: UserSession) => {
            const device = parseDeviceInfo(sessionRow.device_info);
            const DeviceIcon = device.icon;
            const lastActiveAt = sessionRow.last_active_at ? new Date(sessionRow.last_active_at) : null;
            const createdAt = sessionRow.created_at ? new Date(sessionRow.created_at) : null;

            return (
              <div key={sessionRow.id} className="flex items-center gap-3 p-3 rounded-lg border bg-muted/30">
                <DeviceIcon className="h-5 w-5 text-muted-foreground shrink-0" />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium">{device.label}</span>
                    {isCurrentSessionRow(sessionRow, { sessionId: currentSessionId }) && (
                      <Badge variant="secondary" className="text-xs">
                        Aktuelle Sitzung
                      </Badge>
                    )}
                    {!sessionRow.session_id && (
                      <Badge variant="outline" className="text-xs">
                        Ältere Sitzung
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Zuletzt aktiv: {lastActiveAt ? formatDistanceToNow(lastActiveAt, { addSuffix: true, locale: de }) : "Unbekannt"}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Angemeldet: {createdAt ? format(createdAt, "dd.MM.yyyy HH:mm", { locale: de }) : "Unbekannt"}
                  </p>
                </div>
              </div>
            );
          })
        )}
      </CardContent>
      {signOutDialog}
    </Card>
  );
}
