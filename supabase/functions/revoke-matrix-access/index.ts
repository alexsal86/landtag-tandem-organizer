/**
 * Arbeitet die Matrix-Sperranforderungen nach dem Ausscheiden ab.
 *
 * Aufruf nur durch den Scheduler (gemeinsames Secret) oder mit der
 * Service-Role (manueller Lauf). Der Trigger auf `user_tenant_memberships` legt
 * beim Ausscheiden eine Anforderung an, egal durch welchen Weg; hier wird sie
 * beansprucht, der Token am Homeserver abgemeldet und die Zeile erst entfernt,
 * wenn die Abmeldung bestätigt ist. Bleibt etwas liegen, bleibt die
 * Anforderung offen und wird beim nächsten Lauf erneut versucht.
 */

import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.4";

import { requireServiceRole, requireSharedSecret, withSafeHandler } from "../_shared/security.ts";
import {
  planMatrixRevocationQueueOutcome,
  revokeMatrixAccessForUser,
  type MatrixCredentialRow,
  type MatrixRevocationReport,
} from "../_shared/matrixRevocation.ts";

const BATCH_LIMIT = 50;

function json(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

type ClaimedRequest = {
  outbox_id: string;
  target_user: string;
  target_tenant: string;
  attempt: number;
};

Deno.serve(withSafeHandler("revoke-matrix-access", async (req) => {
  if (req.method !== "POST") {
    return json({ error: "Method not allowed" }, 405);
  }

  // Scheduler schickt das gemeinsame Secret, ein manueller Lauf die
  // Service-Role. Beides wird gegen die Umgebung geprüft, nie gegen den Body.
  const authorized = requireServiceRole(req)
    || requireSharedSecret(req, "MATRIX_REVOCATION_SECRET", "x-revocation-secret");
  if (!authorized) {
    return json({ error: "Forbidden" }, 403);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!supabaseUrl || !serviceKey) {
    console.error("revoke-matrix-access: Supabase-Konfiguration fehlt");
    return json({ error: "Not configured" }, 503);
  }
  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: claimed, error: claimError } = await supabase.rpc("claim_matrix_revocation_outbox", {
    _limit: BATCH_LIMIT,
  });
  if (claimError) {
    console.error("revoke-matrix-access: Anforderungen konnten nicht beansprucht werden:", claimError.message);
    return json({ error: "Claim failed" }, 500);
  }

  const requests = (claimed ?? []) as ClaimedRequest[];
  let resolved = 0;
  let retried = 0;

  for (const request of requests) {
    const userId = String(request.target_user);
    const tenantId = String(request.target_tenant);

    let report: MatrixRevocationReport | null = null;
    let failure: string | null = null;
    try {
      report = await revokeMatrixAccessForUser({
        userId,
        tenantId,
        store: {
          list: async ({ userId: targetUser, tenantId: targetTenant }) => {
            let query = supabase
              .from("matrix_credentials")
              .select("user_id, tenant_id, matrix_user_id, access_token, homeserver_url")
              .eq("user_id", targetUser);
            if (targetTenant) query = query.eq("tenant_id", targetTenant);
            const { data, error } = await query;
            if (error) throw new Error(error.message);
            return (data ?? []) as MatrixCredentialRow[];
          },
          remove: async ({ userId: targetUser, tenantId: targetTenant }) => {
            const { error } = await supabase
              .from("matrix_credentials")
              .delete()
              .eq("user_id", targetUser)
              .eq("tenant_id", targetTenant);
            if (error) throw new Error(error.message);
          },
        },
      });
    } catch (error) {
      failure = error instanceof Error ? error.message : String(error);
    }

    const decision = planMatrixRevocationQueueOutcome({ report, error: failure });
    const { error: resolveError } = await supabase.rpc("resolve_matrix_revocation_outbox", {
      _id: request.outbox_id,
      _resolved: decision.resolve,
      _error: decision.error,
    });
    if (resolveError) {
      // Dann bleibt die Anforderung offen und wird erneut versucht.
      console.error("revoke-matrix-access: Anforderung konnte nicht verbucht werden:", resolveError.message);
      retried += 1;
      continue;
    }
    if (decision.resolve) resolved += 1;
    else retried += 1;
  }

  return json({
    success: true,
    processed: requests.length,
    resolved,
    retried,
  });
}));
