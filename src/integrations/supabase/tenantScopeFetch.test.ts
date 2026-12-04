// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createSecuredFetch } from "./securedFetch";
import { setActiveTenantScope } from "./tenantScope";
import { createTenantScopeFetch } from "./tenantScopeFetch";

const base = "https://example.supabase.co";
const scope = { userId: "user-1", tenantId: "tenant-a" };
const json = (data: unknown) => new Response(JSON.stringify(data), {
  headers: { "Content-Type": "application/json" },
});

async function errorCode(response: Response): Promise<string> {
  return (await response.json() as { code: string }).code;
}

describe("active tenant transport boundary", () => {
  beforeEach(() => setActiveTenantScope(null));

  it("uses the active office for Edge Functions when no explicit target is sent", async () => {
    setActiveTenantScope(scope);
    const send = vi.fn<typeof fetch>().mockResolvedValue(json({}));
    const scopedFetch = createTenantScopeFetch(base, send);
    await scopedFetch(`${base}/functions/v1/send-document-email`, { method: "POST", body: "{}" });
    expect(new Headers(send.mock.calls[0][1]?.headers).get("x-tenant-id")).toBe("tenant-a");
    await scopedFetch("https://other.example/functions/v1/test");
    expect(send.mock.calls[1][1]?.headers).toBeUndefined();
  });

  it("keeps an explicit decision target for Edge Functions", async () => {
    setActiveTenantScope(scope);
    const send = vi.fn<typeof fetch>().mockResolvedValue(json({}));
    const scopedFetch = createTenantScopeFetch(base, send);
    await scopedFetch(`${base}/functions/v1/send-decision-email`, {
      method: "POST", headers: { "x-tenant-id": "tenant-b" }, body: "{}",
    });
    expect(new Headers(send.mock.calls[0][1]?.headers).get("x-tenant-id")).toBe("tenant-b");
  });

  it("rejects a late function response after switching offices", async () => {
    setActiveTenantScope(scope);
    let finish: ((response: Response) => void) | undefined;
    const send = vi.fn<typeof fetch>().mockReturnValue(new Promise(resolve => { finish = resolve; }));
    const pending = createTenantScopeFetch(base, send)(`${base}/functions/v1/test`);
    setActiveTenantScope({ ...scope, tenantId: "tenant-b" });
    finish?.(json({ result: "old-office" }));
    expect((await pending).status).toBe(409);
  });

  it("preserves legacy global endpoint CORS compatibility", async () => {
    setActiveTenantScope(scope);
    const send = vi.fn<typeof fetch>().mockResolvedValue(json({}));
    await createTenantScopeFetch(base, send)(`${base}/functions/v1/register-mobile-push-token`, { method: "POST" });
    expect(new Headers(send.mock.calls[0][1]?.headers).has("x-tenant-id")).toBe(false);
  });

  it("scopes a direct table read to its explicit request target", async () => {
    setActiveTenantScope(scope);
    const send = vi.fn<typeof fetch>().mockResolvedValue(json([]));
    await createTenantScopeFetch(base, send)(`${base}/rest/v1/tasks?select=id,title`, {
      headers: { "x-tenant-id": "tenant-b" },
    });
    const url = new URL(String(send.mock.calls[0][0]));
    expect(url.searchParams.get("tenant_id")).toBe("eq.tenant-b");
    expect(url.searchParams.get("select")).toBe("id,title");
    expect(new Headers(send.mock.calls[0][1]?.headers).get("x-tenant-id")).toBe("tenant-b");
  });

  it("passes the office context to decision children without adding a tenant_id column", async () => {
    setActiveTenantScope(scope);
    const send = vi.fn<typeof fetch>().mockResolvedValue(json([]));
    const scopedFetch = createTenantScopeFetch(base, send);
    const body = JSON.stringify({ decision_id: "decision-1", user_id: "user-2" });
    await scopedFetch(`${base}/rest/v1/task_decision_participants`, { method: "POST", body });
    await scopedFetch(`${base}/rest/v1/task_decision_responses?decision_id=eq.decision-1`);
    await scopedFetch(`${base}/rest/v1/task_decision_attachments?decision_id=eq.decision-1`);

    for (const [url, options] of send.mock.calls) {
      expect(new Headers(options?.headers).get("x-tenant-id")).toBe(scope.tenantId);
      expect(new URL(String(url)).searchParams.has("tenant_id")).toBe(false);
    }
    expect(send.mock.calls[0][1]?.body).toBe(body);
  });

  it("intersects IN filters with the active tenant and rejects foreign filters", async () => {
    setActiveTenantScope(scope);
    const send = vi.fn<typeof fetch>().mockResolvedValue(json([]));
    const scopedFetch = createTenantScopeFetch(base, send);
    await scopedFetch(`${base}/rest/v1/tasks?tenant_id=in.(tenant-a,tenant-b)`);
    expect(new URL(String(send.mock.calls[0][0])).searchParams.get("tenant_id")).toBe("eq.tenant-a");

    const response = await scopedFetch(`${base}/rest/v1/tasks?tenant_id=eq.tenant-b`);
    expect(response.status).toBe(403);
    expect(await errorCode(response)).toBe("TENANT_SCOPE_CONFLICT");
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("allows only the explicit active-or-global fallback for app settings", async () => {
    setActiveTenantScope(scope);
    const send = vi.fn<typeof fetch>().mockResolvedValue(json([]));
    const scopedFetch = createTenantScopeFetch(base, send);
    await scopedFetch(`${base}/rest/v1/app_settings?or=(tenant_id.eq.tenant-a,tenant_id.is.null)`);
    expect(new URL(String(send.mock.calls[0][0])).searchParams.get("tenant_id")).toBeNull();

    const response = await scopedFetch(`${base}/rest/v1/tasks?or=(tenant_id.eq.tenant-a,tenant_id.is.null)`);
    expect(response.status).toBe(403);
  });

  it("adds the active tenant to inserts and rejects cross-tenant writes", async () => {
    setActiveTenantScope(scope);
    const send = vi.fn<typeof fetch>().mockResolvedValue(json([]));
    const scopedFetch = createTenantScopeFetch(base, send);
    await scopedFetch(`${base}/rest/v1/tasks`, { method: "POST", body: JSON.stringify({ title: "A" }) });
    expect(JSON.parse(String(send.mock.calls[0][1]?.body))).toEqual({ title: "A", tenant_id: "tenant-a" });

    const response = await scopedFetch(`${base}/rest/v1/tasks`, {
      method: "POST", body: JSON.stringify({ title: "B", tenant_id: "tenant-b" }),
    });
    expect(response.status).toBe(403);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("preserves an explicit global app-setting write", async () => {
    setActiveTenantScope(scope);
    const send = vi.fn<typeof fetch>().mockResolvedValue(json([]));
    await createTenantScopeFetch(base, send)(`${base}/rest/v1/app_settings`, {
      method: "POST", body: JSON.stringify({ setting_key: "app_name", tenant_id: null }),
    });
    expect(JSON.parse(String(send.mock.calls[0][1]?.body))).toMatchObject({ tenant_id: null });
  });

  it("rejects tenant RPC parameters that conflict with the explicit target", async () => {
    setActiveTenantScope(scope);
    const send = vi.fn<typeof fetch>().mockResolvedValue(json([]));
    const response = await createTenantScopeFetch(base, send)(`${base}/rest/v1/rpc/example`, {
      method: "POST",
      headers: { "x-tenant-id": "tenant-b" },
      body: JSON.stringify({ _tenant_id: "tenant-a" }),
    });
    expect(response.status).toBe(403);
    expect(send).not.toHaveBeenCalled();
  });

  it("rejects foreign tenant RPC arguments without an explicit target", async () => {
    setActiveTenantScope(scope);
    const send = vi.fn<typeof fetch>().mockResolvedValue(json([]));
    const response = await createTenantScopeFetch(base, send)(`${base}/rest/v1/rpc/example`, {
      method: "POST", body: JSON.stringify({ _tenant_id: "tenant-b" }),
    });
    expect(response.status).toBe(403);
    expect(send).not.toHaveBeenCalled();
  });

  it("lets read-only RPCs probe another tenant", async () => {
    setActiveTenantScope(scope);
    const send = vi.fn<typeof fetch>().mockResolvedValue(json([]));
    const response = await createTenantScopeFetch(base, send)(`${base}/rest/v1/rpc/read_secured_contacts`, {
      method: "POST", body: JSON.stringify({ _tenant_id: "tenant-b", _ids: [] }),
    });
    expect(response.status).toBe(200);
    expect(send).toHaveBeenCalled();
  });

  it("lets the poll availability check reach the server-side tenant guard", async () => {
    setActiveTenantScope(scope);
    const send = vi.fn<typeof fetch>().mockResolvedValue(json([]));
    const response = await createTenantScopeFetch(base, send)(`${base}/rest/v1/rpc/get_poll_availability`, {
      method: "POST", body: JSON.stringify({ _tenant_id: "tenant-b", _emails: ["a@example.test"] }),
    });
    expect(response.status).toBe(200);
    expect(send).toHaveBeenCalled();
  });

  it("lets the duplicate scan reach the server-side tenant guard", async () => {
    setActiveTenantScope(scope);
    const send = vi.fn<typeof fetch>().mockResolvedValue(json([]));
    const response = await createTenantScopeFetch(base, send)(`${base}/rest/v1/rpc/find_contact_duplicates_trgm`, {
      method: "POST", body: JSON.stringify({ _tenant_id: "tenant-b", _threshold: 0.5, _limit: 10 }),
    });
    expect(response.status).toBe(200);
    expect(send).toHaveBeenCalled();
  });

  it("lets the central law catalog probe another tenant", async () => {
    setActiveTenantScope(scope);
    const send = vi.fn<typeof fetch>().mockResolvedValue(json({ code: "42501", message: "Keine Leseberechtigung" }));
    const response = await createTenantScopeFetch(base, send)(`${base}/rest/v1/rpc/law_catalog_list`, {
      method: "POST", body: JSON.stringify({ p_tenant: "tenant-b", p_query: "", p_pinned: false, p_limit: 5, p_offset: 0 }),
    });
    expect(send).toHaveBeenCalled();
    expect(await errorCode(response)).toBe("42501");
  });

  it("leaves membership discovery available before selecting a tenant", async () => {
    setActiveTenantScope(scope);
    const send = vi.fn<typeof fetch>().mockResolvedValue(json([]));
    await createTenantScopeFetch(base, send)(`${base}/rest/v1/user_tenant_memberships?user_id=eq.user-1`);
    expect(new URL(String(send.mock.calls[0][0])).searchParams.get("tenant_id")).toBeNull();
  });

  it("feeds the secured contacts reader with the active tenant", async () => {
    setActiveTenantScope(scope);
    const send = vi.fn<typeof fetch>().mockResolvedValue(json([]));
    const scopedFetch = createTenantScopeFetch(base, createSecuredFetch(base, send));
    await scopedFetch(`${base}/rest/v1/contacts?select=id,name`);
    const url = new URL(String(send.mock.calls[0][0]));
    expect(url.pathname).toBe("/rest/v1/rpc/read_secured_contacts");
    expect(url.searchParams.get("_tenant_id")).toBe("tenant-a");
    expect(url.searchParams.get("tenant_id")).toBeNull();
  });

  it("keeps the explicit decision target while the global tenant changes", async () => {
    setActiveTenantScope(scope);
    let resolveResponse: ((response: Response) => void) | undefined;
    const send = vi.fn<typeof fetch>().mockReturnValue(new Promise<Response>((resolve) => { resolveResponse = resolve; }));
    const pending = createTenantScopeFetch(base, send)(`${base}/rest/v1/rpc/get_decision_page`, {
      method: "POST",
      headers: { "x-tenant-id": "tenant-b" },
      body: JSON.stringify({ p_bucket: "open" }),
    });
    setActiveTenantScope({ ...scope, tenantId: "tenant-a-new" });
    resolveResponse?.(json([{ id: "target-row" }]));
    const response = await pending;
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual([{ id: "target-row" }]);
  });

  it("discards a response without explicit target that arrives after a tenant switch", async () => {
    setActiveTenantScope(scope);
    let resolveResponse: ((response: Response) => void) | undefined;
    const send = vi.fn<typeof fetch>().mockReturnValue(new Promise<Response>((resolve) => { resolveResponse = resolve; }));
    const pending = createTenantScopeFetch(base, send)(`${base}/rest/v1/tasks?select=id`);
    setActiveTenantScope({ ...scope, tenantId: "tenant-b" });
    resolveResponse?.(json([{ id: "old-tenant-row" }]));
    const response = await pending;
    expect(response.status).toBe(409);
    expect(await errorCode(response)).toBe("TENANT_SCOPE_CHANGED");
  });

  it("rewrites a Request body without losing its method", async () => {
    setActiveTenantScope(scope);
    const send = vi.fn<typeof fetch>().mockResolvedValue(json([]));
    await createTenantScopeFetch(base, send)(new Request(`${base}/rest/v1/tasks`, {
      method: "POST", body: JSON.stringify({ title: "Request" }),
    }));
    const request = send.mock.calls[0][0] as Request;
    expect(request.method).toBe("POST");
    expect(await request.text()).toBe(JSON.stringify({ title: "Request", tenant_id: "tenant-a" }));
  });
});
