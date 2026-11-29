import { describe, expect, it } from "vitest";
import { matrixCredentialNeedsReauth, matrixCredentialUsable } from "./matrixCredentialTrust";

describe("Verwendbarkeit gespeicherter Matrix-Zugänge", () => {
  it("benutzt nur unmarkierte Tokens", () => {
    expect(matrixCredentialUsable({ access_token: "tok", legacy_exposed: false })).toBe(true);
    expect(matrixCredentialUsable({ access_token: "tok" })).toBe(true);
    expect(matrixCredentialUsable({ access_token: "tok", legacy_exposed: true })).toBe(false);
  });

  it("verlangt bei markierten Tokens eine neue Anmeldung", () => {
    expect(matrixCredentialNeedsReauth({ access_token: "tok", legacy_exposed: true })).toBe(true);
    expect(matrixCredentialNeedsReauth({ access_token: "tok", legacy_exposed: false })).toBe(false);
    expect(matrixCredentialNeedsReauth({ access_token: "", legacy_exposed: true })).toBe(false);
  });

  it("behandelt fehlende oder leere Tokens als nicht verwendbar", () => {
    expect(matrixCredentialUsable(null)).toBe(false);
    expect(matrixCredentialUsable(undefined)).toBe(false);
    expect(matrixCredentialUsable({})).toBe(false);
    expect(matrixCredentialUsable({ access_token: "   " })).toBe(false);
  });
});
