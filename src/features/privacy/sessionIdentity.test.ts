import { describe, expect, it } from "vitest";
import {
  DEVICE_ID_KEY,
  isCurrentSessionRow,
  planSessionRemoval,
  planSessionTracking,
  readDeviceId,
  sessionIdFromAccessToken,
  type DeviceIdStorage,
} from "./sessionIdentity";

const USER = "8a1c6f6e-5b2d-4f1e-9a3c-7d4b2e1f0c3a";
const SESSION = "1f0c3a7d-4b2e-4f1e-9a3c-8a1c6f6e5b2d";

const base64url = (value: string): string =>
  btoa(value).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

const tokenWith = (payload: unknown): string => `header.${base64url(JSON.stringify(payload))}.signature`;

const memoryStorage = (initial: Record<string, string> = {}): DeviceIdStorage & { values: Record<string, string> } => {
  const values = { ...initial };
  return {
    values,
    getItem: key => values[key] ?? null,
    setItem: (key, value) => { values[key] = value; },
  };
};

describe("Sitzungskennung aus dem Zugriffstoken", () => {
  it("liest session_id und die Kurzform sid", () => {
    expect(sessionIdFromAccessToken(tokenWith({ sub: USER, session_id: SESSION }))).toBe(SESSION);
    expect(sessionIdFromAccessToken(tokenWith({ sub: USER, sid: SESSION }))).toBe(SESSION);
    expect(sessionIdFromAccessToken(tokenWith({ session_id: `  ${SESSION}  ` }))).toBe(SESSION);
  });

  it("verwirft Token ohne brauchbare Kennung, statt zu raten", () => {
    expect(sessionIdFromAccessToken(null)).toBeNull();
    expect(sessionIdFromAccessToken("")).toBeNull();
    expect(sessionIdFromAccessToken("nur-ein-teil")).toBeNull();
    expect(sessionIdFromAccessToken("header..signature")).toBeNull();
    expect(sessionIdFromAccessToken("header.%%%nicht-base64%%%.signature")).toBeNull();
    expect(sessionIdFromAccessToken(tokenWith({ sub: USER }))).toBeNull();
    expect(sessionIdFromAccessToken(tokenWith({ session_id: 42 }))).toBeNull();
    expect(sessionIdFromAccessToken(tokenWith({ session_id: "" }))).toBeNull();
    expect(sessionIdFromAccessToken(tokenWith({ session_id: "x".repeat(129) }))).toBeNull();
  });
});

describe("Gerätekennung dieses Browsers", () => {
  it("legt sie einmalig an und liest sie danach wieder", () => {
    const storage = memoryStorage();
    const first = readDeviceId(storage);
    expect(first).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
    expect(storage.values[DEVICE_ID_KEY]).toBe(first);
    expect(readDeviceId(storage)).toBe(first);
  });

  it("ersetzt einen unbrauchbaren Wert und überlebt einen blockierten Speicher", () => {
    const storage = memoryStorage({ [DEVICE_ID_KEY]: "zu kurz" });
    const replaced = readDeviceId(storage);
    expect(replaced).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
    expect(replaced).not.toBe("zu kurz");

    const broken: DeviceIdStorage = {
      getItem: () => { throw new Error("blockiert"); },
      setItem: () => { throw new Error("blockiert"); },
    };
    expect(readDeviceId(broken)).toBeNull();
    expect(readDeviceId(null)).toBeNull();
  });
});

describe("Sitzungszeile schreiben und löschen", () => {
  it("schreibt nur mit Benutzer und Sitzungskennung", () => {
    expect(planSessionTracking({ userId: "", sessionId: SESSION, deviceId: "device-1" }).track).toBe(false);
    expect(planSessionTracking({ userId: USER, sessionId: null, deviceId: "device-1" })).toMatchObject({
      track: false,
      reason: "no-session-id",
      row: null,
    });
    expect(planSessionTracking({ userId: USER, sessionId: SESSION, deviceId: "device-1" })).toEqual({
      track: true,
      reason: "track",
      row: { user_id: USER, session_id: SESSION, device_id: "device-1", is_current: true },
    });
  });

  it("löscht genau die eigene Sitzung, sonst nur den eigenen Browser", () => {
    expect(planSessionRemoval({ userId: USER, sessionId: SESSION, deviceId: "device-1" }))
      .toEqual({ by: "session", sessionId: SESSION });
    expect(planSessionRemoval({ userId: USER, sessionId: null, deviceId: "device-1" }))
      .toEqual({ by: "device", deviceId: "device-1" });
    expect(planSessionRemoval({ userId: USER, sessionId: null, deviceId: null })).toEqual({ by: "none" });
    expect(planSessionRemoval({ userId: "", sessionId: SESSION, deviceId: "device-1" })).toEqual({ by: "none" });
  });

  it("markiert nur die laufende Sitzung als aktuell – auch bei gleichem User-Agent", () => {
    // Zwei Rechner, gleicher User-Agent, verschiedene Sitzungen: nur eine ist aktuell.
    expect(isCurrentSessionRow({ session_id: SESSION }, { sessionId: SESSION })).toBe(true);
    expect(isCurrentSessionRow({ session_id: "andere-sitzung" }, { sessionId: SESSION })).toBe(false);
    expect(isCurrentSessionRow({ session_id: null }, { sessionId: SESSION })).toBe(false);
    expect(isCurrentSessionRow({ session_id: SESSION }, { sessionId: null })).toBe(false);
  });
});
