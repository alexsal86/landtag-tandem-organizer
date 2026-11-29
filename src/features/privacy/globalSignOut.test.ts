import { describe, expect, it } from "vitest";
import { GLOBAL_SIGN_OUT_TOKEN_NOTE, runGlobalSignOut } from "./globalSignOut";

describe("Globale Abmeldung", () => {
  it("widerruft zuerst serverseitig und meldet danach lokal ab", async () => {
    const calls: string[] = [];
    const result = await runGlobalSignOut({
      revokeSessions: async () => { calls.push("revoke"); },
      localSignOut: async () => { calls.push("local"); },
      releaseWriteLock: () => { calls.push("unlock"); },
    });
    expect(calls).toEqual(["revoke", "local"]);
    expect(result).toEqual({ revoked: true, signedOut: true });
  });

  it("meldet bei gescheitertem Widerruf nicht lokal ab und gibt die Sperre frei", async () => {
    const calls: string[] = [];
    await expect(runGlobalSignOut({
      revokeSessions: async () => { calls.push("revoke"); throw new Error("Auth-Server nicht erreichbar"); },
      localSignOut: async () => { calls.push("local"); },
      releaseWriteLock: () => { calls.push("unlock"); },
    })).rejects.toThrow("Auth-Server nicht erreichbar");
    expect(calls).toEqual(["revoke", "unlock"]);
  });

  it("reicht einen Fehler der lokalen Abmeldung weiter, nachdem der Widerruf bestätigt ist", async () => {
    const calls: string[] = [];
    await expect(runGlobalSignOut({
      revokeSessions: async () => { calls.push("revoke"); },
      localSignOut: async () => { calls.push("local"); throw new Error("Sitzung nicht beendet"); },
      releaseWriteLock: () => { calls.push("unlock"); },
    })).rejects.toThrow("Sitzung nicht beendet");
    expect(calls).toEqual(["revoke", "local"]);
  });

  it("benennt die verbleibende Gültigkeit fremder Access-Tokens", () => {
    expect(GLOBAL_SIGN_OUT_TOKEN_NOTE).toContain("bis zu ihrem Ablauf gültig");
    expect(GLOBAL_SIGN_OUT_TOKEN_NOTE).toContain("Erneuerung ist gesperrt");
  });
});
