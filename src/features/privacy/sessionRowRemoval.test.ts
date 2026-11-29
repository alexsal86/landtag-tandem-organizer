import { describe, expect, it, vi } from "vitest";
import { removeSessionRowAfterSignOut } from "./sessionRowRemoval";

const USER = "8a1c6f6e-5b2d-4f1e-9a3c-7d4b2e1f0c3a";
const SESSION = "session-1";
const DEVICE = "device-1";

const base = {
  userId: USER,
  sessionEnded: true,
  sessionId: SESSION,
  deviceId: DEVICE,
  accessToken: "jwt-123",
  url: "https://example.supabase.co",
  anonKey: "anon-key",
};

describe("Sitzungszeile nach dem Sitzungsende löschen", () => {
  it("löscht nichts, solange das Sitzungsende nicht bestätigt ist", async () => {
    const fetchImpl = vi.fn();
    const result = await removeSessionRowAfterSignOut({ ...base, sessionEnded: false, fetchImpl: fetchImpl as unknown as typeof fetch });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(result).toEqual({ attempted: false, removed: false });
  });

  it("löscht nach bestätigtem Ende genau die eigene Sitzungszeile mit dem alten Token", async () => {
    const fetchImpl = vi.fn(async () => new Response(null, { status: 204 }));
    const result = await removeSessionRowAfterSignOut({ ...base, fetchImpl: fetchImpl as unknown as typeof fetch });

    expect(result).toEqual({ attempted: true, removed: true });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(
      `https://example.supabase.co/rest/v1/user_sessions?user_id=eq.${USER}&session_id=eq.${SESSION}`,
    );
    expect(init.method).toBe("DELETE");
    expect(init.headers).toMatchObject({
      apikey: "anon-key",
      Authorization: "Bearer jwt-123",
      Prefer: "return=minimal",
    });
  });

  it("nutzt ohne Sitzungskennung die Gerätekennung und nie den User-Agent", async () => {
    const fetchImpl = vi.fn(async () => new Response(null, { status: 204 }));
    await removeSessionRowAfterSignOut({ ...base, sessionId: null, fetchImpl: fetchImpl as unknown as typeof fetch });
    const [url] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain(`device_id=eq.${DEVICE}`);
    expect(url).not.toContain("device_info");
  });

  it("meldet einen abgelehnten oder fehlenden Token als Problem, ohne zu werfen", async () => {
    const rejected = await removeSessionRowAfterSignOut({
      ...base,
      fetchImpl: (async () => new Response(null, { status: 401 })) as unknown as typeof fetch,
    });
    expect(rejected).toMatchObject({ attempted: true, removed: false });
    expect(rejected.problem).toContain("HTTP 401");

    const missing = await removeSessionRowAfterSignOut({ ...base, accessToken: null, fetchImpl: vi.fn() as unknown as typeof fetch });
    expect(missing).toMatchObject({ attempted: false, removed: false });
    expect(missing.problem).toContain("Access-Token");
  });

  it("löscht ohne bestätigtes Ende auch bei vorhandenem Token nichts", async () => {
    const fetchImpl = vi.fn(async () => new Response(null, { status: 204 }));
    const result = await removeSessionRowAfterSignOut({
      ...base,
      sessionEnded: false,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(result.attempted).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
