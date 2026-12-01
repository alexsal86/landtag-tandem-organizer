import { describe, expect, it } from "vitest";
import { planSignOutWarning } from "./localData";
import { SIGN_OUT_RECHECK_NOTE, signOutRiskIncreased, signOutRiskOf, type SignOutRisk } from "./signOutRecheck";

const USER = "8a1c6f6e-recheck";
const risk = (overrides: Partial<SignOutRisk> = {}): SignOutRisk => ({
  required: false,
  losesRecoveryKey: false,
  pendingWrites: 0,
  pendingWritesUnknown: false,
  pendingDaySlipDays: 0,
  pendingDaySlipSettings: false,
  pendingDrafts: 0,
  syncIncomplete: false,
  syncTargets: [],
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
      pendingWritesUnknown: false,
      pendingDaySlipDays: 1,
      pendingDaySlipSettings: true,
      pendingDrafts: 3,
      syncIncomplete: false,
      syncTargets: [],
    });
  });

  it("übernimmt den unbestätigten Sync samt betroffenen Bereichen", () => {
    const warning = planSignOutWarning({
      keys: [],
      userId: USER,
      pendingWrites: 0,
      syncIncomplete: true,
      syncTargets: ["Tageszettel"],
    });
    expect(signOutRiskOf(warning)).toEqual({
      required: true,
      losesRecoveryKey: false,
      pendingWrites: 0,
      pendingWritesUnknown: false,
      pendingDaySlipDays: 0,
      pendingDaySlipSettings: false,
      pendingDrafts: 0,
      syncIncomplete: true,
      syncTargets: ["Tageszettel"],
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

  it("wertet einen unbekannten Zählstand als eigenen, vorher ungedeckten Warnfall", () => {
    const known = risk({ required: true, pendingWrites: 0 });
    const unknown = risk({ required: true, pendingWrites: null, pendingWritesUnknown: true });
    expect(signOutRiskIncreased(known, unknown)).toBe(true);
    expect(signOutRiskIncreased(null, unknown)).toBe(true);
    // Bereits als unbekannt gewarnt: kein zweiter Hinweis ohne neue Änderung.
    expect(signOutRiskIncreased(unknown, unknown)).toBe(false);
    // Nach der Prüfung wieder bekannt und leer: weniger Risiko, kein erneuter Hinweis.
    expect(signOutRiskIncreased(unknown, known)).toBe(false);
  });

  it("hält einen unbestätigten Sync als eigenen Warnfall fest", () => {
    const shown = risk({ required: true });
    const failed = risk({ required: true, syncIncomplete: true, syncTargets: ["Tageszettel"] });

    // Der unbestätigte Sync ist ein neues Risiko und löst die erneute Warnung aus.
    expect(signOutRiskIncreased(shown, failed)).toBe(true);
    expect(signOutRiskIncreased(null, failed)).toBe(true);
    // Derselbe Stand warnt nicht doppelt.
    expect(signOutRiskIncreased(failed, failed)).toBe(false);
    // Ein weiterer betroffener Bereich ergänzt den Hinweis.
    expect(signOutRiskIncreased(failed, risk({ required: true, syncIncomplete: true, syncTargets: ["Tageszettel", "Notizen"] }))).toBe(true);
  });

  it("beschreibt den Grund der zweiten Anzeige", () => {
    expect(SIGN_OUT_RECHECK_NOTE).toContain("erneut geprüft");
    expect(SIGN_OUT_RECHECK_NOTE).toContain("weitere Änderungen");
  });
});
