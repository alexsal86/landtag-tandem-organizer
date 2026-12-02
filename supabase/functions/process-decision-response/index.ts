import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

import { withSafeHandler } from "../_shared/security.ts";
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-decision-vote-confirmed",
};

interface DecisionResponseRequest {
  token: string;
  responseType: string; // Now accepts any string key from response_options
  comment?: string;
}

const json = (status: number, payload: Record<string, unknown>) =>
  new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json", ...corsHeaders },
  });

const handler = async (req: Request): Promise<Response> => {
  // Handle CORS preflight requests
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  // Kein Votum ohne bewusste Bestätigung: Ein Linkaufruf (auch durch einen
  // Link-Scanner) ist immer ein GET und wird hier abgewiesen.
  if (req.method !== "POST") {
    return json(405, { success: false, error: "Antworten sind nur über die Bestätigung in der Entscheidungsansicht möglich." });
  }
  if (req.headers.get("x-decision-vote-confirmed") !== "true") {
    return json(400, { success: false, error: "Bitte bestätigen Sie die Antwort in der Entscheidungsansicht." });
  }

  let body: Partial<DecisionResponseRequest>;
  try {
    body = await req.json();
  } catch {
    return json(400, { success: false, error: "Ungültige Anfrage" });
  }

  const token = typeof body.token === "string" ? body.token : "";
  const responseType = typeof body.responseType === "string" ? body.responseType : "";
  const comment = typeof body.comment === "string" ? body.comment : null;

  if (!token || !responseType) {
    return json(400, { success: false, error: "Ungültiger Link oder Token" });
  }

  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
    );

    // Status, Antwortoptionen, Kommentarpflicht, Teilnahme und Ersteller-Sperre
    // prüft respond_to_decision_with_token: derselbe serverseitige Weg wie
    // Detailansicht, Schnellabstimmung und Matrix. Eine bestehende Antwort wird
    // dort aktualisiert, der Abschluss entsteht per Trigger.
    const { data, error } = await supabase.rpc("respond_to_decision_with_token", {
      _token: token,
      _response_type: responseType,
      _comment: comment,
      _source: "email",
    });

    if (error) {
      console.error("Decision response rejected:", error.message);
      return json(200, { success: false, error: error.message });
    }

    // Abgelaufene, widerrufene, gesperrte oder nicht mehr berechtigte Tokens
    // meldet die Datenbank als Ergebnis, damit der Fehlversuch gezählt wird.
    const tokenPayload = (data ?? {}) as { ok?: boolean; message?: string };

    if (tokenPayload.ok === false) {
      console.warn("Decision token rejected:", tokenPayload.message);
      return json(403, {
        success: false,
        error: tokenPayload.message ?? "Dieser Link ist ungültig oder abgelaufen.",
      });
    }

    const result = (data ?? {}) as {
      response_type?: string;
      decision_title?: string | null;
      participant_name?: string | null;
    };

    return json(200, {
      success: true,
      message: "Antwort erfolgreich gespeichert",
      participantName: result.participant_name ?? "Ein Teammitglied",
      decisionTitle: result.decision_title ?? "",
      responseType: result.response_type ?? responseType,
    });
  } catch (error: any) {
    console.error("Error in process-decision-response function:", error);
    return json(500, { success: false, error: "Internal server error" });
  }
};

serve(withSafeHandler("process-decision-response", handler));
