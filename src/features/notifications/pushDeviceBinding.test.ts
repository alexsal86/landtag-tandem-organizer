import { describe, expect, it } from "vitest";
import {
  base64FromBytes,
  describePushDeviceRelease,
  planPushDeviceRelease,
  pushSubscriptionRow,
  runPushDeviceRelease,
  type PushTargetDeactivation,
} from "./pushDeviceBinding";

const USER = "8a1c6f6e-5b2d-4f1e-9a3c-7d4b2e1f0c3a";
const DEVICE = "geraet-1";

describe("Push-Zustellung an Gerät und Sitzung binden", () => {
  it("gibt nur mit Konto und Gerätekennung frei", () => {
    expect(planPushDeviceRelease({ userId: null, deviceId: DEVICE })).toEqual({ release: false, reason: "no-user" });
    expect(planPushDeviceRelease({ userId: USER, deviceId: null })).toEqual({ release: false, reason: "no-device" });
    expect(planPushDeviceRelease({ userId: USER, deviceId: "   " })).toEqual({ release: false, reason: "no-device" });
    expect(planPushDeviceRelease({ userId: USER, deviceId: DEVICE })).toEqual({ release: true, reason: "bound" });
  });

  it("speichert das Abo mit Gerätekennung und aktiv", () => {
    const row = pushSubscriptionRow({
      userId: USER,
      deviceId: ` ${DEVICE} `,
      endpoint: "https://push.example/abc",
      p256dh: new Uint8Array([1, 2, 3]),
      auth: new Uint8Array([4, 5]),
      userAgent: "Test",
    });
    expect(row).toEqual({
      user_id: USER,
      device_id: DEVICE,
      endpoint: "https://push.example/abc",
      p256dh_key: base64FromBytes(new Uint8Array([1, 2, 3])),
      auth_key: base64FromBytes(new Uint8Array([4, 5])),
      user_agent: "Test",
      is_active: true,
    });
    expect(row?.p256dh_key).toBe("AQID");
    // Ohne Schlüssel gibt es keine gültige Zeile – dann darf nichts gespeichert werden.
    expect(pushSubscriptionRow({
      userId: USER, deviceId: DEVICE, endpoint: "https://push.example/abc",
      p256dh: null, auth: new Uint8Array([4]), userAgent: null,
    })).toBeNull();
    expect(pushSubscriptionRow({
      userId: USER, deviceId: DEVICE, endpoint: "https://push.example/abc",
      p256dh: new Uint8Array([]), auth: new Uint8Array([4]), userAgent: null,
    })).toBeNull();
  });

  it("deaktiviert Ziele, meldet das Abo ab und schließt Anzeigen in dieser Reihenfolge", async () => {
    const calls: string[] = [];
    const result = await runPushDeviceRelease({
      userId: USER,
      deviceId: DEVICE,
      deactivate: async (deviceId): Promise<PushTargetDeactivation> => {
        calls.push(`deactivate:${deviceId}`);
        return { subscriptions: 1, tokens: 1, deliveriesSkipped: 2 };
      },
      unsubscribe: async () => { calls.push("unsubscribe"); return true; },
      closeNotifications: async () => { calls.push("close"); return 3; },
    });
    expect(calls).toEqual([`deactivate:${DEVICE}`, "unsubscribe", "close"]);
    expect(result).toMatchObject({
      released: true,
      reason: "bound",
      deactivated: { subscriptions: 1, tokens: 1, deliveriesSkipped: 2 },
      unsubscribed: true,
      notificationsClosed: 3,
      problems: [],
    });
    expect(describePushDeviceRelease(result)).toContain("2 Push-Ziele dieses Geräts deaktiviert");
    expect(describePushDeviceRelease(result)).toContain("Browser-Abo abgemeldet");
  });

  it("meldet lokale Schritte trotz gescheiterter Datenbankfreigabe weiter ab", async () => {
    const result = await runPushDeviceRelease({
      userId: USER,
      deviceId: DEVICE,
      deactivate: async () => { throw new Error("keine Sitzung"); },
      unsubscribe: async () => true,
      closeNotifications: async () => 1,
    });
    expect(result.released).toBe(true);
    expect(result.deactivated).toBeUndefined();
    expect(result.unsubscribed).toBe(true);
    expect(result.notificationsClosed).toBe(1);
    expect(result.problems.join(" ")).toContain("keine Sitzung");
  });

  it("bricht bei einer neuen Sitzung vor dem nächsten Schritt ab", async () => {
    const calls: string[] = [];
    let current = true;
    const result = await runPushDeviceRelease({
      userId: USER,
      deviceId: DEVICE,
      deactivate: async () => {
        calls.push("deactivate");
        current = false;
        return { subscriptions: 1, tokens: 0, deliveriesSkipped: 0 };
      },
      unsubscribe: async () => { calls.push("unsubscribe"); return true; },
      closeNotifications: async () => { calls.push("close"); return 1; },
      shouldContinue: () => current,
    });
    expect(calls).toEqual(["deactivate"]);
    expect(result.released).toBe(false);
    expect(result.aborted).toBe(true);
    expect(result.problems).toEqual([]);
    expect(describePushDeviceRelease(result)).toBe("");
  });

  it("tut ohne Konto oder Gerät nichts und ist wiederholbar", async () => {
    const calls: string[] = [];
    const skipped = await runPushDeviceRelease({
      userId: null,
      deviceId: DEVICE,
      deactivate: async () => { calls.push("deactivate"); return { subscriptions: 1, tokens: 0, deliveriesSkipped: 0 }; },
      unsubscribe: async () => { calls.push("unsubscribe"); return true; },
      closeNotifications: async () => { calls.push("close"); return 1; },
    });
    expect(skipped.released).toBe(false);
    expect(calls).toEqual([]);
    expect(describePushDeviceRelease(skipped)).toBe("");

    const noDevice = await runPushDeviceRelease({
      userId: USER,
      deviceId: null,
      deactivate: async () => { calls.push("deactivate"); return { subscriptions: 1, tokens: 0, deliveriesSkipped: 0 }; },
    });
    expect(noDevice.reason).toBe("no-device");
    expect(calls).toEqual([]);

    // Zweiter Lauf auf demselben Stand: nichts mehr zu deaktivieren, nichts zu schließen.
    const second = await runPushDeviceRelease({
      userId: USER,
      deviceId: DEVICE,
      deactivate: async () => ({ subscriptions: 0, tokens: 0, deliveriesSkipped: 0 }),
      unsubscribe: async () => false,
      closeNotifications: async () => 0,
    });
    expect(second.released).toBe(true);
    expect(describePushDeviceRelease(second)).toBe("");
  });
});
