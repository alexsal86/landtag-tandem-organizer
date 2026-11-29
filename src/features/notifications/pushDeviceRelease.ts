/**
 * Browser- und Datenbankadapter für die Push-Freigabe beim Abmelden.
 *
 * Die Regeln stehen in `pushDeviceBinding.ts`; hier wird nur an die echten
 * Schnittstellen angeschlossen:
 *
 * - `deactivate_my_push_targets` (Datenbank, prüft `auth.uid()` selbst) setzt
 *   Abo und mobilen Token **dieses Geräts** auf inaktiv und überspringt offene
 *   Zustellzeilen,
 * - `pushManager.getSubscription().unsubscribe()` meldet das Browser-Abo ab,
 * - `registration.getNotifications()` liefert die bereits angezeigten
 *   Benachrichtigungen, die dann geschlossen werden.
 *
 * Ohne Dienst-Worker (Entwicklung, nicht veröffentlichte Anwendung) gibt es
 * nichts abzumelden; das ist kein Fehler.
 */

import { supabase } from "@/integrations/supabase/client";
import { debugConsole } from "@/utils/debugConsole";
import { readDeviceId } from "@/features/privacy/sessionIdentity";
import {
  runPushDeviceRelease,
  type PushDeviceReleaseResult,
  type PushTargetDeactivation,
} from "./pushDeviceBinding";

type PushRegistration = ServiceWorkerRegistration & { pushManager?: PushManager };

async function currentRegistration(): Promise<PushRegistration | null> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return null;
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    return (registration as PushRegistration | undefined) ?? null;
  } catch (error: unknown) {
    debugConsole.warn("Push-Freigabe: Dienst-Worker nicht lesbar:", error);
    return null;
  }
}

/** Meldet das Browser-Abo dieses Geräts ab. */
export async function unsubscribeBrowserPush(): Promise<boolean> {
  const registration = await currentRegistration();
  const subscription = await registration?.pushManager?.getSubscription().catch(() => null);
  if (!subscription) return false;
  return subscription.unsubscribe();
}

/** Schließt alle bereits angezeigten Benachrichtigungen dieses Geräts. */
export async function closeShownPushNotifications(): Promise<number> {
  const registration = await currentRegistration();
  if (!registration || typeof registration.getNotifications !== "function") return 0;
  try {
    const shown = await registration.getNotifications();
    for (const notification of shown) notification.close();
    return shown.length;
  } catch (error: unknown) {
    debugConsole.warn("Push-Freigabe: angezeigte Benachrichtigungen nicht lesbar:", error);
    return 0;
  }
}

/** Ruft die Datenbankfreigabe für dieses Gerät auf. */
async function deactivateTargets(deviceId: string): Promise<PushTargetDeactivation> {
  const { data, error } = await supabase.rpc("deactivate_my_push_targets", { p_device_id: deviceId });
  if (error) throw error;
  const payload = (data ?? {}) as Partial<Record<keyof PushTargetDeactivation, unknown>>;
  return {
    subscriptions: Number(payload.subscriptions ?? 0),
    tokens: Number(payload.tokens ?? 0),
    deliveriesSkipped: Number(payload.deliveriesSkipped ?? 0),
  };
}

/**
 * Gibt die Push-Zustellung dieses Geräts frei. Wird von jedem Weg aufgerufen,
 * der eine Sitzung beendet; ohne gültige Sitzung scheitert nur der
 * Datenbankschritt (als Problem gesammelt), das lokale Abmelden läuft trotzdem.
 */
export async function releasePushForDevice(
  userId: string | null,
  deviceId: string | null = readDeviceId(),
): Promise<PushDeviceReleaseResult> {
  return runPushDeviceRelease({
    userId,
    deviceId,
    deactivate: deactivateTargets,
    unsubscribe: unsubscribeBrowserPush,
    closeNotifications: closeShownPushNotifications,
  });
}
