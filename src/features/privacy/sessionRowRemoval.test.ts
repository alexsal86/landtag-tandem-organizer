import { describe, expect, it, vi } from "vitest";
import { authorizedSessionDeleteFetch, removeSessionRowAfterSignOut } from "./sessionRowRemoval";

const USER = "8a1c6f6e-5b2d-4f1e-9a3c-7d4b2e1f0c3a";
const SESSION = "session-1";
const DEVICE = "device-1";

const base = {
  userId: USER,
  sessionEnded: true,
  sessionId: SESSION,
  deviceId: DEVICE,
  accessToken: "jwt-123",
};

describe("Sitzungszeile nach dem Sitzungsende löschen", () => {
  it("löscht nichts, solange das Sitzungsende nicht bestätigt ist", async () => {
    const deleteRow = vi.fn();
    const result = await removeSessionRowAfterSignOut({ ...base, sessionEnded: false, deleteRow });
    expect(deleteRow).not.toHaveBeenCalled();
    expect(result).toEqual({ attempted: false, removed: false });
  });

  it("löscht nach bestätigtem Ende genau die eigene Sitzungszeile mit dem alten Token", async () => {
    const deleteRow = vi.fn(async () => ({ ok: true, status: 204 }));
    const result = await removeSessionRowAfterSignOut({ ...base, deleteRow });

    expect(result).toEqual({ attempted: true, removed: true });
    expect(deleteRow).toHaveBeenCalledTimes(1);
    expect(deleteRow).toHaveBeenCalledWith({
      userId: USER,
      accessToken: "jwt-123",
      scope: { by: "session", sessionId: SESSION },
    });
  });

  it("nutzt ohne Sitzungskennung die Gerätekennung und nie den User-Agent", async () => {
    const deleteRow = vi.fn(async () => ({ ok: true, status: 204 }));
    await removeSessionRowAfterSignOut({ ...base, sessionId: null, deleteRow });
    expect(deleteRow).toHaveBeenCalledWith({
      userId: USER,
      accessToken: "jwt-123",
      scope: { by: "device", deviceId: DEVICE },
    });
  });

  it("meldet einen abgelehnten oder fehlenden Token als Problem, ohne zu werfen", async () => {
    const rejected = await removeSessionRowAfterSignOut({
      ...base,
      deleteRow: async () => ({ ok: false, status: 401 }),
    });
    expect(rejected).toMatchObject({ attempted: true, removed: false });
    expect(rejected.problem).toContain("HTTP 401");

    const missing = await removeSessionRowAfterSignOut({
      ...base,
      accessToken: null,
      deleteRow: vi.fn(),
    });
    expect(missing).toMatchObject({ attempted: false, removed: false });
    expect(missing.problem).toContain("Access-Token");
  });

  it("setzt den alten Token nur in der einen Lösch-Anfrage vor die Verbindungs-Header", async () => {
    const fetchImpl = vi.fn(async () => new Response(null, { status: 204 }));
    const scoped = authorizedSessionDeleteFetch("jwt-123", fetchImpl as unknown as typeof fetch);
    await scoped("https://example.supabase.co/rest/v1/user_sessions?user_id=eq.u1", {
      method: "DELETE",
      headers: {
        apikey: "anon-key",
        Authorization: "Bearer token-der-neuen-oder-keiner-sitzung",
      },
    });

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    const headers = new Headers(init.headers);
    expect(init.method).toBe("DELETE");
    expect(headers.get("apikey")).toBe("anon-key");
    expect(headers.get("Authorization")).toBe("Bearer jwt-123");
  });

  it("löscht ohne bestätigtes Ende auch bei vorhandenem Token nichts", async () => {
    const deleteRow = vi.fn();
    const result = await removeSessionRowAfterSignOut({
      ...base,
      sessionEnded: false,
      deleteRow,
    });
    expect(result.attempted).toBe(false);
    expect(deleteRow).not.toHaveBeenCalled();
  });
});
