// Ruft die Expo-Receipts zu bereits angenommenen Mobile-Pushes ab.
//
// Ein Expo-Ticket bedeutet nur "angenommen", ein Receipt die Übergabe an
// APNs/FCM – nicht die Anzeige auf dem Gerät. Der Worker verbucht das Ergebnis
// in der Zustell-Outbox; abgemeldete Geräte werden deaktiviert. Gezählt wird
// ausschließlich, was die Datenbank verbucht hat: Ein abgewiesenes Ergebnis
// (abgelöster Abruf, bereits abgeschlossene Zeile) läuft als `rejected`.
//
// Angestoßen von pg_cron alle fünf Minuten (dispatch_notification_receipts).
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.52.0";
import { requireServiceRole, unauthorizedResponse, withSafeHandler } from "../_shared/security.ts";

interface ReceiptRow {
  delivery_id: string;
  provider_message_id: string;
  target_id: string;
  user_id: string;
  tenant_id: string;
  /** Kennung dieses Abrufs; ohne sie verbucht die Datenbank ein verspätetes Ergebnis. */
  receipt_claim_token: string | null;
}

interface ExpoReceipt {
  status?: "ok" | "error";
  message?: string;
  details?: { error?: string };
}

serve(withSafeHandler("check-mobile-push-receipts", async (req) => {
  if (!requireServiceRole(req)) return unauthorizedResponse();

  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const supabase = createClient(url, key);

  try {
    const body = (await req.json().catch(() => ({}))) as { limit?: number };
    const limit = Number.isFinite(body.limit) ? Math.min(Math.max(Number(body.limit), 1), 200) : 50;

    const { data, error } = await supabase.rpc("claim_notification_delivery_receipts", { _limit: limit });
    if (error) throw error;

    const rows = (data ?? []) as ReceiptRow[];
    if (rows.length === 0) return json({ claimed: 0, ok: 0, failed: 0, pending: 0, rejected: 0 });

    const ids = rows.map((row) => row.provider_message_id);
    const response = await fetch("https://exp.host/--/api/v2/push/getReceipts", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Accept-Encoding": "gzip, deflate",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ ids }),
    });

    if (!response.ok) {
      // Kein Receipt-Ergebnis: Zeilen bleiben pending und werden später erneut gefragt.
      throw new Error(`Expo getReceipts HTTP ${response.status}`);
    }

    const payload = (await response.json()) as { data?: Record<string, ExpoReceipt> };
    const receipts = payload.data ?? {};

    // Gezählt wird nur, was die Datenbank tatsächlich verbucht hat. Ein
    // abgewiesenes Ergebnis (älterer Abruf, bereits abgeschlossene Zeile)
    // erscheint als `rejected` und nicht als Erfolg.
    let ok = 0;
    let failed = 0;
    let pending = 0;
    let rejected = 0;

    const record = async (
      row: ReceiptRow,
      patch: Record<string, unknown>,
    ): Promise<boolean> => {
      const { data, error } = await supabase.rpc("finish_notification_delivery_receipt", {
        _delivery_id: row.delivery_id,
        _receipt_token: row.receipt_claim_token,
        ...patch,
      });
      if (error) {
        console.error("finish_notification_delivery_receipt failed", row.delivery_id, error.message);
        return false;
      }
      return data === true;
    };

    for (const row of rows) {
      const receipt = receipts[row.provider_message_id];

      if (!receipt || !receipt.status) {
        if (await record(row, { _status: "pending" })) pending += 1;
        else rejected += 1;
        continue;
      }

      if (receipt.status === "ok") {
        if (await record(row, { _status: "ok" })) ok += 1;
        else rejected += 1;
        continue;
      }

      const detail = receipt.details?.error ?? receipt.message ?? "Expo-Receipt-Fehler";
      // Ein abgelöster Abruf darf weder den Status noch das Gerät ändern.
      const written = await record(row, {
        _status: "error",
        _error: detail.slice(0, 500),
        _invalidate_target: detail === "DeviceNotRegistered",
      });
      if (written) failed += 1;
      else rejected += 1;
    }

    return json({ claimed: rows.length, ok, failed, pending, rejected });
  } catch (error) {
    console.error("check-mobile-push-receipts error", error);
    return json({ error: "Internal server error" }, 500);
  }
}));

function json(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}
