import { describe, expect, it } from "vitest";
import {
  claimNotificationDisplay,
  shouldOfferToast,
  TOAST_CLAIM_TTL_MS,
  TOAST_MAX_AGE_MS,
  toastClaimStorageKey,
  type ToastClaimStorage,
} from "./toastDisplayClaim";

const memoryStorage = (): ToastClaimStorage & { values: Map<string, string> } => {
  const values = new Map<string, string>();
  return {
    values,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
  };
};

const now = Date.parse("2026-12-01T10:00:00.000Z");
const claim = (storage: ToastClaimStorage, notificationId: string, at = now) =>
  claimNotificationDisplay({ storage, scope: "user:tenant", notificationId, now: at });

describe("claimNotificationDisplay", () => {
  it("lässt die erste Meldung zu und unterdrückt den zweiten Tab", () => {
    const storage = memoryStorage();
    expect(claim(storage, "notification-1")).toBe(true);
    expect(claim(storage, "notification-2")).toBe(true);
    expect(claim(storage, "notification-1")).toBe(false);
  });

  it("erlaubt dieselbe Meldung erst nach Ablauf des Anspruchs wieder", () => {
    const storage = memoryStorage();
    expect(claim(storage, "notification-1")).toBe(true);
    expect(claim(storage, "notification-1", now + TOAST_CLAIM_TTL_MS - 1)).toBe(false);
    expect(claim(storage, "notification-1", now + TOAST_CLAIM_TTL_MS + 1)).toBe(true);
  });

  it("räumt abgelaufene Ansprüche auf und bleibt bei defektem Speicher anzeigefreudig", () => {
    const storage = memoryStorage();
    claim(storage, "old", now - TOAST_CLAIM_TTL_MS - 1);
    claim(storage, "current");
    const stored = JSON.parse(storage.values.get(toastClaimStorageKey("user:tenant")) ?? "{}");
    expect(Object.keys(stored)).toEqual(["current"]);

    const broken: ToastClaimStorage = {
      getItem: () => {
        throw new Error("gesperrt");
      },
      setItem: () => {
        throw new Error("gesperrt");
      },
    };
    expect(claim(broken, "notification-1")).toBe(true);
  });
});

describe("shouldOfferToast", () => {
  const createdAt = new Date(now - 60_000).toISOString();

  it("zeigt ungelesene, frische Meldungen", () => {
    expect(shouldOfferToast({ isRead: false, createdAt, now })).toBe(true);
  });

  it("unterdrückt gelesene und nach der Verbindungspause veraltete Meldungen", () => {
    expect(shouldOfferToast({ isRead: true, createdAt, now })).toBe(false);
    expect(shouldOfferToast({
      isRead: false,
      createdAt: new Date(now - TOAST_MAX_AGE_MS - 1).toISOString(),
      now,
    })).toBe(false);
  });

  it("lässt unlesbare Zeitstempel zu, statt die Meldung zu verschlucken", () => {
    expect(shouldOfferToast({ isRead: false, createdAt: "kein Datum", now })).toBe(true);
  });
});
