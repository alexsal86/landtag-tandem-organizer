import { describe, expect, it } from "vitest";
import {
  planMatrixRevocationQueueOutcome,
  type MatrixRevocationReport,
} from "../../../supabase/functions/_shared/matrixRevocation";

const cleanReport = (overrides: Partial<MatrixRevocationReport> = {}): MatrixRevocationReport => ({
  revoked: 1,
  alreadyInvalid: 0,
  failed: 0,
  keptRows: 0,
  outcomes: [{ tenantId: "tenant-a", status: "revoked" }],
  ...overrides,
});

describe("Sperranforderung nach dem Ausscheiden", () => {
  it("schließt die Anforderung nur, wenn nichts liegen bleibt", () => {
    expect(planMatrixRevocationQueueOutcome({ report: cleanReport() })).toEqual({ resolve: true, error: null });
    // Kein Zugang mehr vorhanden: ebenfalls erledigt.
    expect(planMatrixRevocationQueueOutcome({
      report: { revoked: 0, alreadyInvalid: 0, failed: 0, keptRows: 0, outcomes: [] },
    })).toEqual({ resolve: true, error: null });
  });

  it("hält sie bei einem Homeserver-Fehler offen und nennt den Grund", () => {
    const decision = planMatrixRevocationQueueOutcome({
      report: cleanReport({
        revoked: 0,
        failed: 1,
        keptRows: 1,
        outcomes: [{ tenantId: "tenant-a", status: "failed", error: "M_UNKNOWN" }],
      }),
    });
    expect(decision.resolve).toBe(false);
    expect(decision.error).toContain("tenant-a");
    expect(decision.error).toContain("M_UNKNOWN");
  });

  it("hält sie offen, wenn eine Zeile trotz Abmeldung liegen bleibt", () => {
    const decision = planMatrixRevocationQueueOutcome({
      report: cleanReport({ keptRows: 2 }),
    });
    expect(decision.resolve).toBe(false);
    expect(decision.error).toContain("2");
  });

  it("wertet einen abgebrochenen Lauf als offene Anforderung", () => {
    expect(planMatrixRevocationQueueOutcome({ error: "Datenbank nicht erreichbar" }))
      .toEqual({ resolve: false, error: "Datenbank nicht erreichbar" });
    expect(planMatrixRevocationQueueOutcome({ report: null }))
      .toEqual({ resolve: false, error: "Kein Sperrbericht" });
    // Ein leerer Fehlertext ist kein Fehlschlag.
    expect(planMatrixRevocationQueueOutcome({ report: cleanReport(), error: "   " }))
      .toEqual({ resolve: true, error: null });
  });
});
