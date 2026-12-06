import { useEffect, useState } from "react";
import { fetchTransitJourneys, type TransitConnection } from "./transportRest";

interface TransitConnectionArgs {
  from?: string | null;
  to?: string | null;
  departure?: Date | null;
  enabled?: boolean;
}

/**
 * Lädt die Bahn-/ÖPNV-Verbindung nur auf Anforderung (Klick auf „Bahn“) und
 * liefert still `null`, wenn die Quelle nicht antwortet – der Aufrufer bleibt
 * dann bei der Fahrtzeit-Schätzung (PKW/Luftlinie), ohne Fehlermeldung.
 */
export function useTransitConnection({ from, to, departure, enabled = true }: TransitConnectionArgs): {
  connection: TransitConnection | null;
  loading: boolean;
} {
  const fromAddress = from?.trim() ?? "";
  const toAddress = to?.trim() ?? "";
  const departureMs = departure && Number.isFinite(departure.getTime()) ? departure.getTime() : null;
  const key = enabled && fromAddress && toAddress && departureMs
    ? `${fromAddress}|${toAddress}|${Math.floor(departureMs / 60_000)}`
    : null;
  const [result, setResult] = useState<{ key: string; connection: TransitConnection | null } | null>(null);

  useEffect(() => {
    if (!key || !fromAddress || !toAddress || departureMs === null) return;
    let active = true;
    void fetchTransitJourneys(fromAddress, toAddress, new Date(departureMs)).then(connection => {
      if (active) setResult({ key, connection });
    });
    return () => {
      active = false;
    };
  }, [key, fromAddress, toAddress, departureMs]);

  return {
    connection: result?.key === key ? result.connection : null,
    loading: !!key && result?.key !== key,
  };
}
