import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { unauthorizedResponse, withSafeHandler } from "../_shared/security.ts";
import { toExpoPriority } from "../_shared/pushPriority.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.52.0";

interface PushPayload {
  user_id: string;
  title: string;
  message: string;
  data?: Record<string, unknown>;
  /** Interne Priorität der Meldung (`low` | `medium` | `high` | `urgent`); sie wird
   *  über _shared/pushPriority in einen Expo-Wert übersetzt. */
  priority?: string;
  /** Gesetzt, wenn der Aufruf aus der Zustell-Outbox kommt. */
  delivery_id?: string;
  target_id?: string;
  /** Kennung des laufenden Zustellversuchs; verspätete Rückmeldungen älterer
   *  Läufe werden damit abgewiesen. */
  claim_token?: string;
}

interface ExpoTicket {
  status: "ok" | "error";
  id?: string;
  message?: string;
  details?: { error?: string };
}

serve(withSafeHandler("dispatch-mobile-push", async (req) => {
  // Only the notifications DB trigger (server credential) may dispatch pushes;
  // signed-in users must never choose recipients or content directly.
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const bearer = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!key || bearer !== key) return unauthorizedResponse();

  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const sb = createClient(url, key);

    const body = (await req.json()) as PushPayload;
    if (!body.user_id || !body.title || !body.message) {
      return json({ error: "user_id, title, message required" }, 400);
    }

    const deliveryId = typeof body.delivery_id === "string" ? body.delivery_id : null;
    const targetId = typeof body.target_id === "string" ? body.target_id : null;
    const claimToken = typeof body.claim_token === "string" ? body.claim_token : null;

    // Verbucht wird ausschließlich mit der Kennung des laufenden Versuchs; ohne
    // sie bleibt die Zeile offen, statt ein Ergebnis zu überschreiben.
    if (deliveryId && !claimToken) {
      return json({ error: "claim_token fehlt; Ergebnis wird nicht verbucht" }, 400);
    }

    let query = sb
      .from("mobile_push_tokens")
      .select("token, platform, id")
      .eq("user_id", body.user_id)
      .eq("is_active", true);
    if (deliveryId && targetId) query = query.eq("id", targetId);

    const { data: tokens, error: tErr } = await query;

    if (tErr) throw tErr;
    if (!tokens || tokens.length === 0) {
      if (deliveryId) {
        await sb.rpc("finish_notification_delivery", {
          _delivery_id: deliveryId,
          _outcome: "skipped",
          _error: "Kein aktives Mobile-Gerät für dieses Zielgerät",
          _claim_token: claimToken,
        });
      }
      return json({ sent: 0, reason: "no_tokens" });
    }

    type TokenRow = { token: string; platform: string; id: string };
    const messages = (tokens as TokenRow[]).map((t) => ({
      to: t.token,
      sound: "default",
      title: body.title,
      body: body.message,
      data: body.data ?? {},
      // Expo kennt nur `default` und `high`; die internen Werte `medium` und
      // `urgent` sind dort ungültig und müssen übersetzt werden.
      priority: toExpoPriority(body.priority),
    }));

    const resp = await fetch("https://exp.host/--/api/v2/push/send", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Accept-Encoding": "gzip, deflate",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(messages),
    });

    if (!resp.ok) {
      // Kein Ticket: die Outbox-Zeile bleibt offen und der Worker versucht es erneut.
      throw new Error(`Expo push/send HTTP ${resp.status}`);
    }

    const jsonBody = (await resp.json()) as { data?: ExpoTicket[] | ExpoTicket; errors?: unknown };
    const raw = jsonBody.data;
    const tickets: ExpoTicket[] = Array.isArray(raw) ? raw : raw ? [raw] : [];

    // Deactivate tokens that Expo reports as invalid
    const tokenList = tokens as TokenRow[];
    const toDeactivate: string[] = [];
    tickets.forEach((tk, idx) => {
      if (tk.status === "error" && (tk.details?.error === "DeviceNotRegistered" || tk.message?.includes("not a registered"))) {
        const tok = tokenList[idx];
        if (tok) toDeactivate.push(tok.id);
      }
    });
    if (toDeactivate.length > 0) {
      await sb.from("mobile_push_tokens").update({ is_active: false }).in("id", toDeactivate);
    }

    // Eine Outbox-Zeile betrifft genau ein Gerät: Das Ticket entscheidet über den
    // Zustellstatus. Erst das Receipt belegt später die Gerätezustellung.
    if (deliveryId) {
      const ticket = tickets[0];
      if (!ticket) {
        await sb.rpc("finish_notification_delivery", {
          _delivery_id: deliveryId,
          _outcome: "retry",
          _error: "Expo hat kein Ticket zurückgegeben",
          _claim_token: claimToken,
        });
      } else if (ticket.status === "ok") {
        await sb.rpc("finish_notification_delivery", {
          _delivery_id: deliveryId,
          _outcome: "sent",
          _provider_status: "ok",
          _provider_message_id: ticket.id ?? null,
          _claim_token: claimToken,
        });
      } else {
        const detail = ticket.details?.error ?? ticket.message ?? "Expo-Ticket-Fehler";
        const permanent = detail === "DeviceNotRegistered"
          || detail === "InvalidCredentials"
          || detail === "MessageTooBig"
          || detail === "MismatchSenderId";
        await sb.rpc("finish_notification_delivery", {
          _delivery_id: deliveryId,
          _outcome: permanent ? "failed" : "retry",
          _error: detail,
          _provider_status: "error",
          _claim_token: claimToken,
        });
      }
    }

    return json({ sent: tickets.length, tickets, deactivated: toDeactivate.length });
  } catch (error) {
    console.error("dispatch-mobile-push error", error);
    return json({ error: "Internal server error" }, 500);
  }
}));

function json(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}
