import { describe, expect, it, vi } from "vitest";
import {
  revokeMatrixServerSessionForSignOut,
  summarizeMatrixServerRevocation,
} from "./matrixServerRevocation";

describe("Matrix-Zugang beim Abmelden serverseitig entwerten", () => {
  it("meldet eine bestätigte Abmeldung als Erfolg", async () => {
    const result = await revokeMatrixServerSessionForSignOut({
      invoke: async () => ({ data: { report: { revoked: 1, alreadyInvalid: 0, failed: 0, keptRows: 0, outcomes: [] } } }),
    });
    expect(result.status).toBe("revoked");
    expect(result.problems).toEqual([]);
  });

  it("meldet einen bereits ungültigen Token als erledigt", () => {
    const result = summarizeMatrixServerRevocation({ revoked: 0, alreadyInvalid: 1, failed: 0, keptRows: 0, outcomes: [] });
    expect(result.status).toBe("already-invalid");
    expect(result.problems).toEqual([]);
  });

  it("behält einen fehlgeschlagenen Zugang als offenen Schritt", () => {
    const result = summarizeMatrixServerRevocation({
      revoked: 0,
      alreadyInvalid: 0,
      failed: 1,
      keptRows: 1,
      outcomes: [{ tenantId: "t-buero", status: "failed", error: "Homeserver nicht erreichbar" }],
    });
    expect(result.status).toBe("failed");
    expect(result.problems.join(" ")).toContain("t-buero: Homeserver nicht erreichbar");
  });

  it("wertet ein Zeitlimit als Fehlschlag, nicht als Erfolg", async () => {
    const result = await revokeMatrixServerSessionForSignOut({
      timeoutMs: 500,
      invoke: async () => new Promise(() => { /* antwortet nie */ }),
    });
    expect(result.status).toBe("timeout");
    expect(result.problems.join(" ")).toContain("Zeitlimit");
  });

  it("ruft bei einer neuen Sitzung nicht mehr auf", async () => {
    const invoke = vi.fn();
    const result = await revokeMatrixServerSessionForSignOut({
      invoke,
      shouldContinue: () => false,
    });
    expect(result.status).toBe("skipped");
    expect(invoke).not.toHaveBeenCalled();
  });

  it("meldet einen Fehler der Edge Function", async () => {
    const result = await revokeMatrixServerSessionForSignOut({
      invoke: async () => ({ data: null, error: { message: "HTTP 503" } }),
    });
    expect(result.status).toBe("failed");
    expect(result.problems.join(" ")).toContain("HTTP 503");
  });
});
