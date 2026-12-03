import { describe, expect, it } from "vitest";
import { summarizeDaySlipSync } from "../daySlipSyncStatus";
import { MAX_AUTOMATIC_ATTEMPTS, type PendingWrite } from "../offline/changeQueue";

const entry = (key: string, enqueuedAt: number, attempts = 0, lastError?: string): PendingWrite => ({
  key, version: 1, enqueuedAt, attempts, ...(lastError ? { lastError } : {}),
});

describe("summarizeDaySlipSync", () => {
  it("meldet offline die wartenden Tage samt Anzahl", () => {
    const summary = summarizeDaySlipSync({ pending: [entry("2026-12-01", 1), entry("2026-12-02", 2)], online: false, saveStatus: "saved" });
    expect(summary.state).toBe("offline");
    expect(summary.label).toContain("2 Tage");
    expect(summary.label).toContain("Offline");
    expect(summary.pendingCount).toBe(2);
    expect(summary.details[0]).toContain("01.12.");
  });

  it("nennt aufgegebene Fassungen als Fehler mit Wiederholung", () => {
    const summary = summarizeDaySlipSync({
      pending: [entry("2026-12-01", 1, MAX_AUTOMATIC_ATTEMPTS, "Netzfehler")],
      online: true,
      saveStatus: "error",
    });
    expect(summary.state).toBe("error");
    expect(summary.failedCount).toBe(1);
    expect(summary.label).toContain("nicht übertragen");
    expect(summary.details[0]).toContain("Netzfehler");
  });

  it("unterscheidet wartend, laufend und übertragen", () => {
    expect(summarizeDaySlipSync({ pending: [entry("2026-12-01", 1)], online: true, saveStatus: "saved" }).state).toBe("pending");
    expect(summarizeDaySlipSync({ pending: [entry("2026-12-01", 1)], online: true, saveStatus: "saving" }).state).toBe("syncing");
    expect(summarizeDaySlipSync({ pending: [], online: true, saveStatus: "saved" })).toMatchObject({ state: "ok", pendingCount: 0 });
  });

  it("zeigt offline den Stand des letzten Verknüpfungsabgleichs", () => {
    const at = Date.parse("2026-12-03T09:15:00+01:00");
    const summary = summarizeDaySlipSync({ pending: [], online: false, saveStatus: "saved", linkStatesAt: at });
    expect(summary.label).toContain("Verknüpfungen: Stand");
  });
});
