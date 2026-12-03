import { createClient, type User } from "https://esm.sh/@supabase/supabase-js@2";
import { getCorsHeaders } from "./security.ts";
import { resolveTenantMembership } from "./tenant-policy.ts";
import { isOfficeRole } from "./tenant-roles.ts";

interface RequireTenantAccessOptions {
  req: Request;
  functionName: string;
  requestedTenantId?: string | null;
}

interface TenantMembership {
  tenant_id: string;
  role: string | null;
  tenant: { tenant_type: string } | null;
}

interface TenantAccessSuccess {
  user: User;
  tenantId: string;
  membership: TenantMembership;
}

interface TenantAccessFailure {
  response: Response;
}

function securityLog(functionName: string, userId: string | null, requestedTenantId: string | null, allowed: boolean, reason?: string) {
  if (allowed) return;
  console.warn(JSON.stringify({
    event: "tenant_access_check",
    function_name: functionName,
    user_id: userId,
    requested_tenant_id: requestedTenantId,
    allowed,
    reason: reason ?? null,
  }));
}

function getBearerToken(req: Request): string | null {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return null;
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  return match?.[1] ?? null;
}

export async function requireTenantAccess(
  options: RequireTenantAccessOptions,
): Promise<TenantAccessSuccess | TenantAccessFailure> {
  const { req, functionName } = options;
  const headerTenantId = req.headers.get("x-tenant-id");
  const requestedTenantId = options.requestedTenantId ?? headerTenantId;
  if ((options.requestedTenantId && headerTenantId && options.requestedTenantId !== headerTenantId)
    || (requestedTenantId != null && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(requestedTenantId))) {
    return { response: new Response(JSON.stringify({ error: "Invalid tenant context" }), {
      status: 400, headers: { ...getCorsHeaders(req), "Content-Type": "application/json" },
    }) };
  }
  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  const supabaseServiceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

  const token = getBearerToken(req);
  if (!token) {
    securityLog(functionName, null, requestedTenantId ?? null, false, "missing_token");
    return {
      response: new Response(JSON.stringify({ error: "Missing bearer token" }), {
        status: 401,
        headers: { ...getCorsHeaders(req), "Content-Type": "application/json" },
      }),
    };
  }

  const supabaseAuth = createClient(supabaseUrl, supabaseAnonKey);
  const { data: authData, error: authError } = await supabaseAuth.auth.getUser(token);

  if (authError || !authData.user) {
    securityLog(functionName, null, requestedTenantId ?? null, false, "invalid_token");
    return {
      response: new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...getCorsHeaders(req), "Content-Type": "application/json" },
      }),
    };
  }

  const user = authData.user;
  const supabaseAdmin = createClient(supabaseUrl, supabaseServiceRoleKey);

  let membershipQuery = supabaseAdmin
    .from("user_tenant_memberships")
    .select("tenant_id, role, tenant:tenants!inner(tenant_type)")
    .eq("tenant.is_active", true)
    .eq("user_id", user.id)
    .eq("is_active", true)
    .limit(2);

  if (requestedTenantId) {
    membershipQuery = membershipQuery.eq("tenant_id", requestedTenantId);
  }

  const { data: memberships, error: membershipError } = await membershipQuery;

  if (membershipError || !memberships || memberships.length === 0) {
    securityLog(functionName, user.id, requestedTenantId ?? null, false, "membership_not_found");
    return {
      response: new Response(JSON.stringify({ error: "Forbidden: no active membership for tenant" }), {
        status: 403,
        headers: { ...getCorsHeaders(req), "Content-Type": "application/json" },
      }),
    };
  }

  const membership = resolveTenantMembership(memberships as unknown as TenantMembership[], requestedTenantId);
  if (!membership) {
    securityLog(functionName, user.id, requestedTenantId ?? null, false, "ambiguous_tenant");
    return { response: new Response(JSON.stringify({ error: "Explicit tenant context required" }), {
      status: 403, headers: { ...getCorsHeaders(req), "Content-Type": "application/json" },
    }) };
  }
  if (membership.tenant?.tenant_type !== "buero" || !isOfficeRole(membership.role)) {
    securityLog(functionName, user.id, requestedTenantId ?? null, false, "office_role_required");
    return { response: new Response(JSON.stringify({ error: "Office access required" }), {
      status: 403, headers: { ...getCorsHeaders(req), "Content-Type": "application/json" },
    }) };
  }
  const resolvedTenantId = requestedTenantId ?? membership.tenant_id;
  securityLog(functionName, user.id, resolvedTenantId, true);

  return {
    user,
    tenantId: resolvedTenantId,
    membership,
  };
}
