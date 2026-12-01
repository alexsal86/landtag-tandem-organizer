// Zustell-Worker der Benachrichtigungs-Outbox.
//
// Beansprucht fällige Zeilen aus notification_deliveries und übergibt jede
// Zustellung an den zuständigen Kanal (Web-Push oder Expo). Nur der Kanal
// bestätigt das Ergebnis; dieser Worker verbucht ausschließlich dann einen
// temporären Fehler, wenn der Kanal gar nicht antwortet.
//
// Angestoßen wird der Lauf zweifach: bei einer kritischen Meldung (Frist, Rückzug,
// Alarm) direkt durch den Insert-Trigger mit `notification_id`, sonst jede Minute
// durch pg_cron. Beide Wege sind beliebig oft wiederholbar und zurren sich nicht
// gegenseitig an: claim_notification_deliveries markiert die Zeile atomar als
// processing, bevor der externe Aufruf passiert.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.52.0";
import { requireServiceRole, unauthorizedResponse, withSafeHandler } from "../_shared/security.ts";

interface DeliveryRow {
  delivery_id: string;
  notification_id: string;
  tenant_id: string;
  user_id: string;
  channel: "web_push" | "mobile_push";
  target_id: string;
  attempts: number;
  title: string;
  message: string;
  priority: string;
  data: Record<string, unknown> | null;
  /** Kennung des laufenden Versuchs; der Kanal gibt sie beim Verbuchen zurück.
   *  Der Claim setzt sie immer, das Verbuchen verlangt sie. */
  claim_token: string;
}

const CHANNEL_FUNCTION: Record<DeliveryRow["channel"], string> = {
  web_push: "send-push-notification",
  mobile_push: "dispatch-mobile-push",
};

const CONCURRENCY = 5;

serve(withSafeHandler("dispatch-notification-deliveries", async (req) => {
  // Nur der Cron-Lauf (Server-Credential) darf Zustellungen auslösen; angemeldete
  // Personen wählen niemals Empfänger oder Inhalte.
  if (!requireServiceRole(req)) return unauthorizedResponse();

  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const supabase = createClient(url, key);

  let claimed = 0;
  let routed = 0;
  let retried = 0;

  try {
    const body = (await req.json().catch(() => ({}))) as { limit?: number; notification_id?: string };
    const limit = Number.isFinite(body.limit) ? Math.min(Math.max(Number(body.limit), 1), 200) : 50;
    // Kritische Meldungen kommen mit ihrer ID und beanspruchen nur deren Zeilen;
    // der Cron-Lauf ohne ID arbeitet alle fälligen Zustellungen ab.
    const notificationId = typeof body.notification_id === "string"
      && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.notification_id)
      ? body.notification_id
      : null;

    const { data, error } = await supabase.rpc("claim_notification_deliveries", {
      _limit: limit,
      _notification_id: notificationId,
    });
    if (error) throw error;

    const rows = (data ?? []) as DeliveryRow[];
    claimed = rows.length;

    for (let offset = 0; offset < rows.length; offset += CONCURRENCY) {
      const batch = rows.slice(offset, offset + CONCURRENCY);
      const results = await Promise.allSettled(batch.map((row) => sendToChannel(row, url, key)));
      for (let index = 0; index < results.length; index += 1) {
        const result = results[index];
        const row = batch[index];
        if (result.status === "fulfilled" && result.value) {
          routed += 1;
          continue;
        }
        retried += 1;
        const reason = result.status === "rejected"
          ? (result.reason instanceof Error ? result.reason.message : String(result.reason))
          : "Kanal hat nicht geantwortet";
        await supabase.rpc("finish_notification_delivery", {
          _delivery_id: row.delivery_id,
          _outcome: "retry",
          _error: reason.slice(0, 500),
          _claim_token: row.claim_token,
        });
      }
    }

    return json({ claimed, routed, retried });
  } catch (error) {
    console.error("dispatch-notification-deliveries error", error);
    return json({ error: "Internal server error", claimed, routed, retried }, 500);
  }
}));

/** Ruft den Kanal auf. true = Kanal hat geantwortet und die Zeile verbucht. */
async function sendToChannel(row: DeliveryRow, url: string, key: string): Promise<boolean> {
  const target = CHANNEL_FUNCTION[row.channel];
  if (!target) return false;

  const response = await fetch(`${url}/functions/v1/${target}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${key}`,
    },
    body: JSON.stringify({
      delivery_id: row.delivery_id,
      // Dieselbe Meldungszeile wie im Toast: Der Kanal übernimmt die ID in die
      // Push-Nutzlast, damit Push und In-App-Anzeige eindeutig zusammenfinden.
      notification_id: row.notification_id,
      target_id: row.target_id,
      user_id: row.user_id,
      tenant_id: row.tenant_id,
      title: row.title,
      message: row.message,
      priority: row.priority,
      data: row.data ?? {},
      // Die Meldungszeile existiert bereits (Outbox schreibt in notifications);
      // der Kanal darf sie nicht ein zweites Mal anlegen.
      from_trigger: true,
      // Nur diese Kennung darf das Ergebnis dieses Versuchs verbuchen. Meldet
      // sich ein älterer, abgestürzter Lauf später, weist die Datenbank ihn ab.
      claim_token: row.claim_token,
    }),
  });

  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(`${target} HTTP ${response.status}${text ? `: ${text.slice(0, 200)}` : ""}`);
  }

  return true;
}

function json(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}
