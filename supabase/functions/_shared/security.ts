import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

// ─── CORS ─────────────────────────────────────────────────────────────────────

const ALLOWED_ORIGINS = [
  "https://app.landtag-tandem.de",
  "https://alexsal86.github.io",
  "http://localhost:5173",
  "http://localhost:3000",
  // Expo web dev server (`expo start --web`) used by apps/mobile.
  "http://localhost:8081",
];

/** Checks whether an origin matches the static list or known Lovable host patterns. */
function isAllowedOrigin(origin: string): boolean {
  if (ALLOWED_ORIGINS.includes(origin)) return true;
  try {
    const { hostname } = new URL(origin);
    if (hostname.endsWith(".lovableproject.com")) return true;
    if (hostname.endsWith(".lovable.app")) return true;
  } catch {
    // malformed origin
  }
  return false;
}

const ALLOW_HEADERS =
  "authorization, x-client-info, apikey, content-type, x-tenant-id, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version";

/**
 * Returns origin-specific CORS headers.
 * If the request origin is in the allowlist it is echoed back; otherwise the
 * primary production origin is used. The `Vary: Origin` header prevents
 * incorrect caching of responses for different origins.
 */
export function getCorsHeaders(req: Request): HeadersInit {
  const origin = req.headers.get("Origin");
  const allowed =
    origin && isAllowedOrigin(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    "Access-Control-Allow-Origin": allowed,
    "Access-Control-Allow-Headers": ALLOW_HEADERS,
    "Vary": "Origin",
  };
}

/**
 * @deprecated Use getCorsHeaders(req) for origin-aware CORS.
 * Kept for functions that define their own corsHeaders locally — those are
 * overridden automatically by withSafeHandler.
 */
export const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": ALLOW_HEADERS,
};

export type SafeErrorCode =
  | "bad_request"
  | "unauthorized"
  | "forbidden"
  | "internal_error";

export interface SafeErrorBody {
  error: {
    code: SafeErrorCode;
    message: string;
  };
}

export function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

export function errorResponse(
  status: 400 | 401 | 403 | 500,
  code: SafeErrorCode,
  message: string,
): Response {
  return jsonResponse({ error: { code, message } } satisfies SafeErrorBody, status);
}

// ─── Auth Guard ───────────────────────────────────────────────────────────────

export interface AuthResult {
  userId: string;
  email?: string;
}

export async function requireAuth(req: Request): Promise<AuthResult | null> {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) return null;

  const token = authHeader.replace("Bearer ", "");
  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";

  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
  });

  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data?.user) return null;

  return { userId: data.user.id, email: data.user.email ?? undefined };
}

// ─── Role Guard ───────────────────────────────────────────────────────────────

export async function requireRole(
  userId: string,
  role: string,
): Promise<boolean> {
  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const admin = createClient(supabaseUrl, serviceRoleKey);

  const { data } = await admin.rpc("has_role", {
    _user_id: userId,
    _role: role,
  });
  return data === true;
}

// ─── Cron / Internal Guard ────────────────────────────────────────────────────

export function requireServiceRole(req: Request): boolean {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) return false;
  const token = authHeader.replace("Bearer ", "");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  return token === serviceRoleKey && serviceRoleKey.length > 0;
}

// ─── Participant-Token Guard (public token endpoints) ─────────────────────────
// Poll and RSVP endpoints are reachable without a user session; the
// high-entropy per-participant token is their credential. Validate its shape
// centrally so every public token endpoint rejects missing or short tokens
// before it queries the database.
export const PARTICIPANT_TOKEN_MIN_LENGTH = 8;

export function isValidParticipantToken(token: unknown): token is string {
  return (
    typeof token === "string" && token.length >= PARTICIPANT_TOKEN_MIN_LENGTH
  );
}

// ─── Shared-Secret Guard (Webhooks) ───────────────────────────────────────────
// Constant-time comparison of a header value against an env-stored secret.
// Use for webhook endpoints (Matrix, third-party callbacks) that cannot present
// a Supabase JWT but can be configured with a long random shared secret.
export function requireSharedSecret(
  req: Request,
  envName: string,
  headerName = "x-webhook-secret",
): boolean {
  const expected = Deno.env.get(envName) ?? "";
  if (expected.length < 16) return false; // Refuse weak/missing secrets
  const received = req.headers.get(headerName) ?? "";
  if (received.length !== expected.length) return false;
  let mismatch = 0;
  for (let i = 0; i < expected.length; i++) {
    mismatch |= expected.charCodeAt(i) ^ received.charCodeAt(i);
  }
  return mismatch === 0;
}

// ─── Safe Error Responses ─────────────────────────────────────────────────────

export function badRequestResponse(message = "Bad request"): Response {
  return errorResponse(400, "bad_request", message);
}

export function unauthorizedResponse(): Response {
  return errorResponse(401, "unauthorized", "Unauthorized");
}

export function forbiddenResponse(message = "Forbidden"): Response {
  return errorResponse(403, "forbidden", message);
}

export function internalServerErrorResponse(): Response {
  return errorResponse(500, "internal_error", "Internal server error");
}

export function safeErrorResponse(
  error: unknown,
  context: string,
  status: 400 | 401 | 403 | 500 = 500,
): Response {
  console.error(`[${context}]`, error);

  if (status === 400) {
    return badRequestResponse();
  }

  if (status === 401) {
    return unauthorizedResponse();
  }

  if (status === 403) {
    return forbiddenResponse();
  }

  return internalServerErrorResponse();
}

export function withSafeHandler(
  functionName: string,
  handler: (req: Request) => Promise<Response>,
): (req: Request) => Promise<Response> {
  return async (req: Request): Promise<Response> => {
    const corseHdrs = getCorsHeaders(req);

    if (req.method === "OPTIONS") {
      return new Response(null, { headers: corseHdrs });
    }

    /** Overwrite any locally-set CORS headers with origin-specific values. */
    function patchCors(resp: Response): Response {
      const headers = new Headers(resp.headers);
      for (const [key, value] of Object.entries(corseHdrs)) {
        headers.set(key, value);
      }
      return new Response(resp.body, {
        status: resp.status,
        statusText: resp.statusText,
        headers,
      });
    }

    try {
      return patchCors(await handler(req));
    } catch (err: unknown) {
      return patchCors(safeErrorResponse(err, functionName));
    }
  };
}

// ─── Caller-scoped client ─────────────────────────────────────────────────────
// Returns a client that acts with the caller's JWT so RLS decides whether the
// caller may see a record. Use it to authorize request-selected IDs before any
// service-role work.
export function callerClient(req: Request) {
  const authHeader = req.headers.get("Authorization") ?? "";
  return createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_ANON_KEY") ?? "",
    { global: { headers: { Authorization: authHeader } } },
  );
}

/** True when the caller is Abgeordneter/Büroleitung in any active tenant or superadmin. */
export async function isTenantAdminOrSuperadmin(userId: string): Promise<boolean> {
  const admin = createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
  );
  const { data: superadmin } = await admin.rpc("is_superadmin", { _user_id: userId });
  if (superadmin === true) return true;
  const { data } = await admin
    .from("user_tenant_memberships")
    .select("id")
    .eq("user_id", userId)
    .eq("is_active", true)
    .in("role", ["abgeordneter", "bueroleitung"])
    .limit(1);
  return (data?.length ?? 0) > 0;
}

export async function isSuperadmin(userId: string): Promise<boolean> {
  const admin = createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
  );
  const { data } = await admin.rpc("is_superadmin", { _user_id: userId });
  return data === true;
}
