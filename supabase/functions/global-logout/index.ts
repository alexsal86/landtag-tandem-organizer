import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

import { withSafeHandler } from "../_shared/security.ts";
import {
  mayClearSessionTable,
  sessionRevocationOutcome,
  sessionRevocationRequest,
} from "../_shared/sessionRevocation.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function json(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve(withSafeHandler("global-logout", async (req) => {
  // Anmeldung zuerst prüfen: Ohne gültiges Bearer-Token gibt es nichts zu
  // widerrufen, und eine Benutzer-ID ist kein JWT.
  const request = sessionRevocationRequest(req.headers.get('Authorization'));
  if (!request.ok) {
    return json({ success: false, error: request.message }, request.status);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

  const userClient = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: { user }, error: userError } = await userClient.auth.getUser(request.token);
  if (userError || !user) {
    return json({ success: false, error: 'Unauthorized' }, 401);
  }

  const adminClient = createClient(supabaseUrl, supabaseServiceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // GoTrue widerruft anhand des JWT des Aufrufers – nicht anhand der
  // Benutzer-ID. `admin.signOut(user.id, 'global')` schickte die UUID als Token
  // und scheiterte, ohne etwas zu ändern.
  const { error: revokeError } = await adminClient.auth.admin.signOut(request.token, 'global');
  const outcome = sessionRevocationOutcome(revokeError);
  if (!outcome.ok) {
    // Kein success: Die Sitzungen bestehen weiter. Die Sitzungstabelle bleibt
    // unangetastet, damit der Zustand nicht beschönigt wird.
    console.error('Global logout failed:', revokeError);
    return json({ success: false, error: outcome.message }, outcome.status);
  }

  // Erst nach bestätigtem Widerruf die Geräteliste des Kontos leeren. Ein
  // Fehler hier lässt die Sitzungen nicht wieder aufleben; er wird gemeldet.
  let sessionTableCleared = true;
  if (mayClearSessionTable(outcome)) {
    const { error: cleanupError } = await adminClient
      .from('user_sessions')
      .delete()
      .eq('user_id', user.id);
    if (cleanupError) {
      sessionTableCleared = false;
      console.error('Session table cleanup failed:', cleanupError);
    }
  }

  return json({ success: true, sessionTableCleared });
}));
