import { describe, expect, it } from "vitest";

import {
  burstSummaryMessage,
  createNotificationBurst,
  MAX_INDIVIDUAL_NOTIFICATION_TOASTS,
  NOTIFICATION_BURST_WINDOW_MS,
  planBurstToast,
} from "./notificationBurst";

const burst = (now = 1_000) => createNotificationBurst(now);

describe("Meldungsschübe", () => {
  it("zeigt die ersten Meldungen einzeln und fasst den Rest zusammen", () => {
    let state = burst();
    const modes: string[] = [];
    for (let index = 0; index < 8; index += 1) {
      const decision = planBurstToast(state, { now: 1_000 + index * 10, urgent: false });
      state = decision.state;
      modes.push(decision.mode);
    }

    expect(modes.slice(0, MAX_INDIVIDUAL_NOTIFICATION_TOASTS).every((mode) => mode === "individual")).toBe(true);
    expect(modes.slice(MAX_INDIVIDUAL_NOTIFICATION_TOASTS)).toEqual(["summary", "summary", "summary", "summary", "summary"]);
    expect(state.summarized).toBe(5);
  });

  it("zählt die Sammelmeldung im selben Toast hoch", () => {
    let state = burst();
    const decisions = [];
    for (let index = 0; index < 5; index += 1) {
      const decision = planBurstToast(state, { now: 1_000 + index, urgent: false });
      decisions.push(decision);
      state = decision.state;
    }
    const fourth = decisions[3];
    const fifth = decisions[4];

    expect(fourth.summaryCount).toBe(1);
    expect(fifth.summaryCount).toBe(2);
    expect(fifth.summaryId).toBe(fourth.summaryId);
    expect(fifth.summaryId).toContain("1000");
  });

  it("reserviert auf kleinen Bildschirmen einen Platz für die Sammelmeldung", () => {
    const first = planBurstToast(burst(), { now: 1_000, urgent: false, maxIndividual: 1 });
    const second = planBurstToast(first.state, { now: 1_010, urgent: false, maxIndividual: 1 });

    expect(first.mode).toBe("individual");
    expect(second.mode).toBe("summary");
    expect(second.summaryCount).toBe(1);
  });

  it("lässt Dringendes immer einzeln erscheinen", () => {
    let state = burst();
    for (let index = 0; index < MAX_INDIVIDUAL_NOTIFICATION_TOASTS; index += 1) {
      state = planBurstToast(state, { now: 1_000 + index, urgent: false }).state;
    }
    const urgent = planBurstToast(state, { now: 1_010, urgent: true });

    expect(urgent.mode).toBe("individual");
    expect(urgent.state.summarized).toBe(0);
  });

  it("beginnt nach dem Schubfenster einen neuen Schub", () => {
    let state = burst();
    for (let index = 0; index < 5; index += 1) {
      state = planBurstToast(state, { now: 1_000 + index, urgent: false }).state;
    }
    const later = planBurstToast(state, { now: 1_000 + NOTIFICATION_BURST_WINDOW_MS, urgent: false });

    expect(later.mode).toBe("individual");
    expect(later.state.shown).toBe(1);
    expect(later.state.summarized).toBe(0);
    expect(later.summaryId).not.toBe(`notification-burst:1000`);
  });

  it("formuliert Einzahl und Mehrzahl", () => {
    expect(burstSummaryMessage(1)).toBe("1 weitere Meldung eingegangen");
    expect(burstSummaryMessage(4)).toBe("4 weitere Meldungen eingegangen");
  });
});
