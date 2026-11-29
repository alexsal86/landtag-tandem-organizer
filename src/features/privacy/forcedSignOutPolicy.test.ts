import { describe, expect, it } from "vitest";
import { DRAFT_MAX_AGE_MS, SNAPSHOT_MAX_AGE_MS } from "@/features/quick-notes/localRetention";
import {
  FORCED_SIGN_OUT_POLICY,
  describeForcedSignOutLoss,
  hasForcedSignOutLoss,
  planForcedSignOutDisposition,
  type ForcedSignOutPending,
} from "./forcedSignOutPolicy";

const pending = (overrides: Partial<ForcedSignOutPending> = {}): ForcedSignOutPending => ({
  noteWrites: 0,
  daySlipDays: 0,
  daySlipSettings: false,
  drafts: 0,
  recoveryKeyUnconfirmed: false,
  ...overrides,
});

describe("Richtlinie für ungesendete Änderungen bei erzwungenem Sitzungsende", () => {
  it("überträgt ohne Sitzung nichts mehr und verwirft sofort", () => {
    const loss = planForcedSignOutDisposition({
      reason: "expired",
      pending: pending({ noteWrites: 2, daySlipDays: 1, drafts: 3 }),
    });
    expect(loss.uploadAttempted).toBe(false);
    expect(loss.discard).toEqual({ noteWrites: 2, daySlipDays: 1, daySlipSettings: false, drafts: 3, total: 6 });
    // Die Fristen gelten nur für angemeldete Sitzungen; danach wird sofort gelöscht.
    expect(loss.description).toContain("14 Tage");
    expect(loss.description).toContain("30 Tage");
    expect(loss.description).toContain("sofort gelöscht");
    expect(loss.description).toContain("nicht übertragen");
    expect(FORCED_SIGN_OUT_POLICY.uploadAttempts).toBe(0);
    expect(FORCED_SIGN_OUT_POLICY.purgeImmediately).toBe(true);
    expect(FORCED_SIGN_OUT_POLICY.snapshotMaxAgeMs).toBe(SNAPSHOT_MAX_AGE_MS);
    expect(FORCED_SIGN_OUT_POLICY.draftMaxAgeMs).toBe(DRAFT_MAX_AGE_MS);
  });

  it("unterscheidet abgelaufene und anderweitig beendete Sitzungen im Text", () => {
    const expired = planForcedSignOutDisposition({ reason: "expired", pending: pending({ drafts: 1 }) });
    const revoked = planForcedSignOutDisposition({ reason: "ended-elsewhere", pending: pending({ drafts: 1 }) });
    expect(expired.title).toContain("abgelaufen");
    expect(revoked.title).toContain("beendet");
    expect(expired.description).toContain("abgelaufen");
    expect(revoked.description).toContain("widerrufen");
    // Der Umgang mit den Änderungen ist in beiden Fällen gleich.
    expect(expired.discard).toEqual(revoked.discard);
    expect(expired.uploadAttempted).toBe(revoked.uploadAttempted);
  });

  it("zählt Tageszettel-Einstellungen als einen Eintrag und normalisiert Unsinn", () => {
    const loss = planForcedSignOutDisposition({
      reason: "expired",
      pending: pending({
        noteWrites: Number.NaN,
        daySlipDays: -3,
        daySlipSettings: true,
        drafts: 1.9,
      }),
    });
    expect(loss.discard).toEqual({ noteWrites: 0, daySlipDays: 0, daySlipSettings: true, drafts: 1, total: 2 });
    expect(loss.description).toContain("Tageszettel-Einstellungen");
  });

  it("benennt den Matrix-Schlüssel nur ohne bestätigte zweite Kopie", () => {
    const unconfirmed = planForcedSignOutDisposition({
      reason: "ended-elsewhere",
      pending: pending({ recoveryKeyUnconfirmed: true }),
    });
    expect(unconfirmed.recoveryKeyLost).toBe(true);
    expect(unconfirmed.description).toContain("Matrix-Wiederherstellungsschlüssel");
    expect(hasForcedSignOutLoss(unconfirmed)).toBe(true);

    const confirmed = planForcedSignOutDisposition({
      reason: "ended-elsewhere",
      pending: pending({ recoveryKeyUnconfirmed: false }),
    });
    expect(confirmed.recoveryKeyLost).toBe(false);
    expect(confirmed.description).not.toContain("Matrix-Wiederherstellungsschlüssel");
  });

  it("meldet nichts, wenn nichts zu verlieren war – und ist wiederholbar", () => {
    const clean = planForcedSignOutDisposition({ reason: "expired", pending: pending() });
    expect(clean.discard.total).toBe(0);
    expect(hasForcedSignOutLoss(clean)).toBe(false);
    expect(describeForcedSignOutLoss(clean)).toBe("");
    // Die Richtlinie bleibt trotzdem erklärt: Ohne Sitzung wird nichts übertragen.
    expect(clean.description).toContain("keine ungesendeten Änderungen");

    const input = { reason: "ended-elsewhere" as const, pending: pending({ noteWrites: 1, drafts: 2 }) };
    const first = planForcedSignOutDisposition(input);
    const second = planForcedSignOutDisposition(input);
    expect(second).toEqual(first);
    expect(describeForcedSignOutLoss(first)).toContain("3 ungesendete Einträge verworfen");
  });
});
