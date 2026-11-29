import { describe, expect, it } from "vitest";
import {
  bearerToken,
  mayClearSessionTable,
  sessionRevocationOutcome,
  sessionRevocationRequest,
} from "../../../supabase/functions/_shared/sessionRevocation";

describe("Anmeldung für den globalen Widerruf", () => {
  it("nimmt nur ein Bearer-Token an", () => {
    expect(bearerToken("Bearer jwt-123")).toBe("jwt-123");
    expect(bearerToken("bearer jwt-123")).toBe("jwt-123");
    expect(bearerToken("Bearer ")).toBeNull();
    expect(bearerToken("Token jwt-123")).toBeNull();
    expect(bearerToken(null)).toBeNull();
  });

  it("weist eine Benutzer-ID ohne Präfix ab", () => {
    const request = sessionRevocationRequest("8a1c6f6e-5b2d-4f1e-9a3c-7d4b2e1f0c3a");
    expect(request.ok).toBe(false);
    if (!request.ok) expect(request.status).toBe(401);
  });

  it("reicht das Token unverändert weiter", () => {
    const request = sessionRevocationRequest("Bearer jwt-123");
    expect(request).toEqual({ ok: true, token: "jwt-123" });
  });
});

describe("Antwort des Auth-Servers", () => {
  it("meldet Erfolg nur ohne Fehler", () => {
    expect(sessionRevocationOutcome(null)).toEqual({ ok: true });
    expect(sessionRevocationOutcome(undefined)).toEqual({ ok: true });
  });

  it("wertet jeden Fehler als Fehlschlag mit 502", () => {
    const failed = sessionRevocationOutcome({ message: "invalid JWT: unable to parse" });
    expect(failed.ok).toBe(false);
    if (!failed.ok) {
      expect(failed.status).toBe(502);
      expect(failed.message).toContain("invalid JWT");
    }
    const blank = sessionRevocationOutcome({ message: "  " });
    expect(blank.ok).toBe(false);
    if (!blank.ok) expect(blank.message).toBe("Sitzungen konnten nicht widerrufen werden");
  });

  it("leert die Sitzungstabelle erst nach bestätigtem Widerruf", () => {
    expect(mayClearSessionTable({ ok: true })).toBe(true);
    expect(mayClearSessionTable({ ok: false, status: 502, message: "kaputt" })).toBe(false);
  });
});
