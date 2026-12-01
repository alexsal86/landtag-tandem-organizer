import { describe, expect, it } from "vitest";

import {
  countMissedNotifications,
  MISSED_NOTIFICATION_MIN_AGE_MS,
  missedNotificationsMessage,
} from "./missedNotifications";

const now = Date.parse("2026-12-01T12:00:00.000Z");
const ago = (ms: number) => new Date(now - ms).toISOString();

describe("Abgleich nach einer Verbindungspause", () => {
  it("zählt nur ungelesene, unbekannte und abgelegte Meldungen", () => {
    const count = countMissedNotifications([
      { id: "verpasst-1", is_read: false, created_at: ago(60_000) },
      { id: "verpasst-2", is_read: false, created_at: ago(30_000) },
      { id: "gelesen", is_read: true, created_at: ago(30_000) },
      { id: "bekannt", is_read: false, created_at: ago(30_000) },
      { id: "gerade-erst", is_read: false, created_at: ago(MISSED_NOTIFICATION_MIN_AGE_MS - 1_000) },
    ], { now, knownIds: new Set(["bekannt"]) });

    expect(count).toBe(2);
  });

  it("lässt unlesbare Zeitstempel nicht durchfallen", () => {
    const count = countMissedNotifications(
      [{ id: "ohne-zeit", is_read: false, created_at: "keine-zeit" }],
      { now, knownIds: new Set() },
    );

    expect(count).toBe(1);
  });

  it("formuliert Einzahl und Mehrzahl", () => {
    expect(missedNotificationsMessage(1)).toBe("1 Meldung während der Verbindungspause eingegangen");
    expect(missedNotificationsMessage(3)).toBe("3 Meldungen während der Verbindungspause eingegangen");
  });
});
