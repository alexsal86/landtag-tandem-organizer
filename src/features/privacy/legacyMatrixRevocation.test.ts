import { describe, expect, it } from "vitest";
import {
  canConfirmLegacyRevocation,
  failedLegacyRevocationOutcomes,
  legacyRevocationDryRunText,
  legacyRevocationNeedsAttention,
  legacyRevocationRequest,
  legacyRevocationResultText,
  parseLegacyRevocationReport,
  type LegacyRevocationReport,
} from "./legacyMatrixRevocation";

const report = (overrides: Partial<LegacyRevocationReport> = {}): LegacyRevocationReport => ({
  candidates: 3,
  dryRun: true,
  revoked: 0,
  alreadyInvalid: 0,
  failed: 0,
  keptRows: 3,
  outcomes: [],
  ...overrides,
});

describe("Widerruf des Matrix-Altbestands", () => {
  it("nimmt nur vollständige Berichte mit nicht negativen Zahlen an", () => {
    expect(parseLegacyRevocationReport(null)).toBeNull();
    expect(parseLegacyRevocationReport({})).toBeNull();
    expect(parseLegacyRevocationReport({ ...report(), candidates: -1 })).toBeNull();
    expect(parseLegacyRevocationReport({ ...report(), dryRun: "ja" })).toBeNull();
    expect(parseLegacyRevocationReport({ ...report(), keptRows: 1.5 })).toBeNull();
    expect(parseLegacyRevocationReport(report())).toMatchObject({ candidates: 3, dryRun: true });
  });

  it("verlangt für den echten Widerruf einen Trockenlauf mit Kandidaten", () => {
    expect(canConfirmLegacyRevocation(report())).toBe(true);
    expect(canConfirmLegacyRevocation(report({ candidates: 0 }))).toBe(false);
    expect(canConfirmLegacyRevocation(report({ dryRun: false }))).toBe(false);
    expect(canConfirmLegacyRevocation(null)).toBe(false);
  });

  it("sendet den Trockenlauf ausdrücklich und den Widerruf nur mit dryRun false", () => {
    expect(legacyRevocationRequest(true)).toEqual({
      action: "revokeLegacyMatrixCredentials", dryRun: true,
    });
    expect(legacyRevocationRequest(false)).toEqual({
      action: "revokeLegacyMatrixCredentials", dryRun: false,
    });
  });

  it("benennt Anzahl, Ergebnis und verbliebene Zeilen", () => {
    expect(legacyRevocationDryRunText(report({ candidates: 0 }))).toBe("Keine belasteten Tokens gefunden.");
    expect(legacyRevocationDryRunText(report({ candidates: 1 }))).toBe("1 belastetes Token gefunden.");
    expect(legacyRevocationDryRunText(report())).toBe("3 belastete Tokens gefunden.");
    const applied = report({
      dryRun: false,
      candidates: 3,
      revoked: 2,
      alreadyInvalid: 1,
      failed: 1,
      keptRows: 1,
    });
    expect(legacyRevocationResultText(applied)).toBe(
      "2 widerrufen, 1 fehlgeschlagen, 1 Zeile verblieben, 1 bereits ungültig",
    );
    expect(legacyRevocationResultText(report({
      dryRun: false, candidates: 1, revoked: 1, alreadyInvalid: 0, failed: 0, keptRows: 0,
    }))).toBe("1 widerrufen, 0 fehlgeschlagen, 0 Zeilen verblieben");
  });

  it("fordert Aufmerksamkeit bei Fehlschlägen oder liegen gebliebenen Zeilen", () => {
    expect(legacyRevocationNeedsAttention(report({ dryRun: false, candidates: 1, revoked: 1, keptRows: 0 })))
      .toBe(false);
    expect(legacyRevocationNeedsAttention(report({ dryRun: false, failed: 1, keptRows: 1 }))).toBe(true);
    expect(legacyRevocationNeedsAttention(report({ dryRun: false, failed: 0, keptRows: 1 }))).toBe(true);
  });

  it("nennt nur fehlgeschlagene Arbeitsbereiche mit Grund", () => {
    const failed = report({
      dryRun: false,
      outcomes: [
        { tenantId: "t-a", status: "revoked" },
        { tenantId: "t-b", status: "failed", error: "HTTP 502" },
        { tenantId: "t-c", status: "already_invalid" },
      ],
    });
    expect(failedLegacyRevocationOutcomes(failed)).toEqual([
      { tenantId: "t-b", status: "failed", error: "HTTP 502" },
    ]);
  });
});
