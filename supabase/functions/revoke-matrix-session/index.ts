/**
 * Entwertet den eigenen Matrix-Zugang beim Abmelden.
 *
 * Aufruf nur mit der Supabase-Sitzung der Person (kein Service-Role nötig).
 * Die Funktion liest ausschließlich die eigenen Zeilen aus
 * `matrix_credentials` (RLS), meldet den Token am Homeserver mit
 * `POST /_matrix/client/v3/logout/all` ab und entfernt die Zeile erst nach
 * Bestätigung oder wenn der Homeserver den Token bereits als ungültig meldet.
 *
 * Best-effort: Ein Fehler wird als Bericht zurückgegeben, nicht als
 * erfolgreiche Entwertung. Die lokale Abmeldung läuft unabhängig davon weiter.
 */

import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.4";

import { withSafeHandler } from "../_shared/security.ts";
import {
  revokeMatrixAccessForUser,
  type MatrixCredentialRow,
  type MatrixRevocationReport,
} from "../_shared/matrixRevocation.ts";

function json(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

Deno.serve(withSafeHandler("revoke-matrix-session", async (req) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  const authorization = req.headers.get("Authorization") ?? "";
  if (!supabaseUrl || !anonKey || !authorization.startsWith("Bearer ")) {
    return json({ error: "Unauthorized" }, 401);
  }

  const supabase = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: userData, error: userError } = await supabase.auth.getUser();
  const userId = userData.user?.id;
  if (userError || !userId) return json({ error: "Unauthorized" }, 401);

  const { data: rows, error: listError } = await supabase
    .from("matrix_credentials")
    .select("user_id, tenant_id, matrix_user_id, access_token, homeserver_url")
    .eq("user_id", userId);
  if (listError) {
    console.error("revoke-matrix-session: credential lookup failed", listError);
    return json({
      report: {
        revoked: 0,
        alreadyInvalid: 0,
        failed: rows === null ? 1 : 0,
        keptRows: 1,
        outcomes: [{ status: "failed", error: "Zugangsdaten konnten nicht gelesen werden" }],
      },
    });
  }

  const credentials = (rows ?? []) as MatrixCredentialRow[];
  let report: MatrixRevocationReport;
  try {
    report = await revokeMatrixAccessForUser({
      userId,
      store: {
        list: async () => credentials,
        remove: async ({ tenantId }) => {
          const { error } = await supabase
            .from("matrix_credentials")
            .delete()
            .eq("user_id", userId)
            .eq("tenant_id", tenantId);
          if (error) {
            console.error("revoke-matrix-session: credential delete failed", error);
            throw new Error("Zugangszeile konnte nicht entfernt werden");
          }
        },
      },
      timeoutMs: 3_000,
    });
  } catch (error) {
    console.error("revoke-matrix-session: revocation failed", error);
    return json({
      report: {
        revoked: 0,
        alreadyInvalid: 0,
        failed: credentials.length || 1,
        keptRows: credentials.length || 1,
        outcomes: [{
          status: "failed",
          error: "Entwertung fehlgeschlagen",
        }],
      },
    });
  }

  return json({ report });
}));
