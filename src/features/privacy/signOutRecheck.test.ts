import { describe, expect, it } from "vitest";
import { planSignOutWarning } from "./localData";
import { SIGN_OUT_RECHECK_NOTE, signOutRiskIncreased, signOutRiskOf, type SignOutRisk } from "./signOutRecheck";

const USER = "8a1c6f6e-recheck";
const risk = (overrides: Partial<SignOutRisk> = {}): SignOutRisk => ({
  required: false,
  losesRecoveryKey: false,
  pendingWrites: 0,
  pendingDaySlipDays: 0,
  pendingDaySlipSettings: false,
  pendingDrafts: 0,
  ...overrides,
});

describe("signOutRiskOf", () => {
  it("übernimmt genau die vergleichbaren Zahlen der Warnung", () => {
    const warning = planSignOutWarning({
      keys: [],
      userId: USER,
      pendingWrites: 2,
      pendingDaySlipDays: 1,
      pendingDaySlipSettings: true,
      pendingDrafts: 3,
    });
    expect(signOutRiskOf(warning)).toEqual({
      required: true,
      losesRecoveryKey: false,
      pendingWrites: 2,
      pendingDaySlipDays: 1,
      pendingDaySlipSettings: true,
      pendingDrafts: 3,
    });
  });
});

describe("signOutRiskIncreased", () => {
  it("warnt erneut, sobald seit der Anzeige ein Risiko entstanden ist", () => {
    expect(signOutRiskIncreased(null, risk())).toBe(false);
    expect(signOutRiskIncreased(null, risk({ required: true, pendingDrafts: 1 }))).toBe(true);
    expect(signOutRiskIncreased(risk(), risk({ required: true, pendingWrites: 1 }))).toBe(true);
  });

  it("erkennt jede Zunahme und den neu unbestätigten Matrix-Schlüssel", () => {
    const shown = risk({ required: true, pendingWrites: 2, pendingDaySlipDays: 1, pendingDrafts: 1 });
    expect(signOutRiskIncreased(shown, { ...shown, pendingWrites: 3 })).toBe(true);
    expect(signOutRiskIncreased(shown, { ...shown, pendingDaySlipDays: 2 })).toBe(true);
    expect(signOutRiskIncreased(shown, { ...shown, pendingDaySlipSettings: true })).toBe(true);
    expect(signOutRiskIncreased(shown, { ...shown, pendingDrafts: 2 })).toBe(true);
    expect(signOutRiskIncreased(shown, { ...shown, losesRecoveryKey: true })).toBe(true);
  });

  it("blockiert nicht erneut bei Gleichstand, Rückgang oder bereits bestätigtem Schlüssel", () => {
    const shown = risk({
      required: true,
      losesRecoveryKey: true,
      pendingWrites: 2,
      pendingDaySlipDays: 2,
      pendingDaySlipSettings: true,
      pendingDrafts: 2,
    });
    expect(signOutRiskIncreased(shown, shown)).toBe(false);
    expect(signOutRiskIncreased(shown, { ...shown, pendingWrites: 0, pendingDrafts: 1 })).toBe(false);
    expect(signOutRiskIncreased(shown, { ...shown, losesRecoveryKey: true })).toBe(false);
    expect(signOutRiskIncreased(shown, risk())).toBe(false);
  });

  it("beschreibt den Grund der zweiten Anzeige", () => {
    expect(SIGN_OUT_RECHECK_NOTE).toContain("erneut geprüft");
    expect(SIGN_OUT_RECHECK_NOTE).toContain("weitere Änderungen");
  });
});
