import { describe, expect, it } from "vitest";
import {
  classifyMatrixLogout,
  matrixLogoutAllUrl,
  revokeLegacyExposedMatrixAccess,
  revokeMatrixAccessForUser,
  revokeMatrixCredential,
  shouldDeleteMatrixCredential,
  type MatrixCredentialRow,
} from "../../../supabase/functions/_shared/matrixRevocation";

const row = (tenantId: string, token = `tok-${tenantId}`, homeserver = "https://matrix.org"): MatrixCredentialRow => ({
  user_id: "user-1",
  tenant_id: tenantId,
  matrix_user_id: "@anna:matrix.org",
  access_token: token,
  homeserver_url: homeserver,
});

describe("Abmelde-Endpunkt des Homeservers", () => {
  it("baut die URL unabhängig von Schrägstrichen", () => {
    expect(matrixLogoutAllUrl("https://matrix.org")).toBe("https://matrix.org/_matrix/client/v3/logout/all");
    expect(matrixLogoutAllUrl("https://matrix.example.org/")).toBe("https://matrix.example.org/_matrix/client/v3/logout/all");
    expect(matrixLogoutAllUrl("https://example.org/matrix/")).toBe("https://example.org/matrix/_matrix/client/v3/logout/all");
    expect(matrixLogoutAllUrl(null)).toBe("https://matrix.org/_matrix/client/v3/logout/all");
  });

  it("verwirft unbrauchbare Homeserver", () => {
    expect(matrixLogoutAllUrl("ftp://example.org")).toBeNull();
    expect(matrixLogoutAllUrl("keine url")).toBeNull();
  });
});

describe("Antwort des Homeservers", () => {
  it("unterscheidet abgemeldet, schon ungültig und gescheitert", () => {
    expect(classifyMatrixLogout({ status: 200 })).toBe("revoked");
    expect(classifyMatrixLogout({ status: 401, errcode: "M_UNKNOWN_TOKEN" })).toBe("already_invalid");
    expect(classifyMatrixLogout({ status: 403, errcode: "M_FORBIDDEN" })).toBe("failed");
    expect(classifyMatrixLogout({ status: 502 })).toBe("failed");
  });

  it("entfernt die Zeile nur bei gesperrtem Zugang", () => {
    expect(shouldDeleteMatrixCredential("revoked")).toBe(true);
    expect(shouldDeleteMatrixCredential("already_invalid")).toBe(true);
    expect(shouldDeleteMatrixCredential("failed")).toBe(false);
  });
});

describe("Sperren beim Ausscheiden", () => {
  it("meldet nur den Zugang des Arbeitsbereichs ab und entfernt genau diese Zeile", async () => {
    const rows = [row("t-buero"), row("t-zweit")];
    const removed: string[] = [];
    const calls: string[] = [];
    const report = await revokeMatrixAccessForUser({
      userId: "user-1",
      tenantId: "t-buero",
      store: {
        list: async ({ userId, tenantId }) => rows.filter(entry => entry.user_id === userId && (!tenantId || entry.tenant_id === tenantId)),
        remove: async ({ tenantId }) => { removed.push(tenantId); },
      },
      fetchImpl: (async (input: string | URL | Request, init?: RequestInit) => {
        calls.push(`${String(input)} ${init?.method ?? "GET"} ${new Headers(init?.headers).get("Authorization")}`);
        return new Response(JSON.stringify({}), { status: 200 });
      }) as typeof fetch,
    });
    expect(report.revoked).toBe(1);
    expect(report.failed).toBe(0);
    expect(removed).toEqual(["t-buero"]);
    expect(calls).toEqual(["https://matrix.org/_matrix/client/v3/logout/all POST Bearer tok-t-buero"]);
  });

  it("behält die Zeile, wenn der Homeserver nicht erreichbar ist", async () => {
    const rows = [row("t-buero")];
    const removed: string[] = [];
    const report = await revokeMatrixAccessForUser({
      userId: "user-1",
      store: {
        list: async () => rows,
        remove: async ({ tenantId }) => { removed.push(tenantId); },
      },
      fetchImpl: (async () => { throw new Error("offline"); }) as unknown as typeof fetch,
    });
    expect(report.failed).toBe(1);
    expect(report.keptRows).toBe(1);
    expect(removed).toEqual([]);
  });

  it("löscht ohne Arbeitsbereich alle Zugänge eines Kontos", async () => {
    const rows = [row("t-buero"), row("t-zweit")];
    const removed: string[] = [];
    let status = 200;
    const report = await revokeMatrixAccessForUser({
      userId: "user-1",
      store: {
        list: async () => rows,
        remove: async ({ tenantId }) => { removed.push(tenantId); },
      },
      fetchImpl: (async () => {
        if (status === 200) return new Response(JSON.stringify({}), { status: 200 });
        return new Response(JSON.stringify({ errcode: "M_UNKNOWN_TOKEN" }), { status: 401 });
      }) as typeof fetch,
    });
    expect(report.revoked).toBe(2);
    expect(removed).toEqual(["t-buero", "t-zweit"]);

    status = 401;
    const removedAfter = removed.splice(0);
    const again = await revokeMatrixAccessForUser({
      userId: "user-1",
      store: {
        list: async () => rows,
        remove: async ({ tenantId }) => { removed.push(tenantId); },
      },
      fetchImpl: (async () => new Response(JSON.stringify({ errcode: "M_UNKNOWN_TOKEN" }), { status: 401 })) as typeof fetch,
    });
    expect(removedAfter).toEqual(["t-buero", "t-zweit"]);
    expect(again.alreadyInvalid).toBe(2);
    expect(again.failed).toBe(0);
  });

  it("meldet einen fehlenden Zugangstoken als Fehlschlag, ohne zu werfen", async () => {
    const outcome = await revokeMatrixCredential(row("t-buero", ""));
    expect(outcome.status).toBe("failed");
    expect(outcome.error).toContain("Zugangstoken");
  });
});

describe("Altbestand widerrufen", () => {
  const legacy = (tenantId: string, token: string): MatrixCredentialRow => ({ ...row(tenantId, token), legacy_exposed: true });

  it("zählt im Trockenlauf nur und ruft keinen Homeserver", async () => {
    let removed = 0;
    let calls = 0;
    const report = await revokeLegacyExposedMatrixAccess({
      store: {
        listExposed: async () => [legacy("t-a", "tok-a"), legacy("t-b", "tok-b")],
        remove: async () => { removed += 1; },
      },
      fetchImpl: (async () => { calls += 1; return new Response("{}", { status: 200 }); }) as typeof fetch,
    });
    expect(report.dryRun).toBe(true);
    expect(report.candidates).toBe(2);
    expect(calls).toBe(0);
    expect(removed).toBe(0);
    expect(report.keptRows).toBe(2);
  });

  it("meldet im Lauf jeden Token ab und löscht danach die Zeile", async () => {
    const removed: string[] = [];
    const report = await revokeLegacyExposedMatrixAccess({
      dryRun: false,
      store: {
        listExposed: async () => [legacy("t-a", "tok-a"), legacy("t-b", "tok-b")],
        remove: async ({ tenantId }) => { removed.push(tenantId); },
      },
      fetchImpl: (async () => new Response("{}", { status: 200 })) as typeof fetch,
    });
    expect(report.dryRun).toBe(false);
    expect(report.revoked).toBe(2);
    expect(report.failed).toBe(0);
    expect(report.keptRows).toBe(0);
    expect(removed).toEqual(["t-a", "t-b"]);
  });

  it("behält Zeilen, deren Abmeldung scheitert", async () => {
    const removed: string[] = [];
    const report = await revokeLegacyExposedMatrixAccess({
      dryRun: false,
      store: {
        listExposed: async () => [legacy("t-a", "tok-a")],
        remove: async ({ tenantId }) => { removed.push(tenantId); },
      },
      fetchImpl: (async () => { throw new Error("offline"); }) as unknown as typeof fetch,
    });
    expect(report.failed).toBe(1);
    expect(report.keptRows).toBe(1);
    expect(removed).toEqual([]);
  });
});
