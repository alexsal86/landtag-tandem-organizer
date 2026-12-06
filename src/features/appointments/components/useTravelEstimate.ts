import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useTenant } from "@/hooks/useTenant";
import {
  knownTravelEstimate, matchKnownTravelAxis, travelEstimateFrom,
  type GeoPoint, type TravelEstimate,
} from "@/features/appointments/travelEstimate";

const part = (value?: string | null) => value?.trim() || "";
const line = (...parts: Array<string | null | undefined>) => parts.map(part).filter(Boolean).join(" ");

const isDigital = (location?: string | null) =>
  !location?.trim() || /^(digital|online|telefon|virtuell)\b|:\/\//i.test(location.trim());

async function geocode(address: string): Promise<GeoPoint | null> {
  const { data, error } = await supabase.functions.invoke("detect-appointment-district", { body: { location: address } });
  const coordinates = data?.coordinates as { lat?: number; lng?: number } | undefined;
  if (error || typeof coordinates?.lat !== "number" || typeof coordinates?.lng !== "number"
    || !Number.isFinite(coordinates.lat) || !Number.isFinite(coordinates.lng)) return null;
  return { lat: coordinates.lat, lng: coordinates.lng };
}

/**
 * Fahrtzeit-Schätzung für einen bekannten Ort (appointment_locations) vom
 * Ausgangsort des Büros aus. Rein lesend; ohne Adresse oder Geokodierung
 * entsteht kein Vorschlag. Die Schätzung ersetzt keine Route und keine
 * manuelle Angabe.
 */
export function useTravelEstimate(location?: string | null, { enabled = true }: { enabled?: boolean } = {}) {
  const { currentTenant } = useTenant();
  const tenant = currentTenant?.id;
  const destination = isDigital(location) ? null : location!.trim();

  const origin = useQuery({
    queryKey: ["appointment-focus-origin", tenant],
    enabled: enabled && !!tenant,
    staleTime: 10 * 60_000,
    queryFn: async (): Promise<string | null> => {
      const { data, error } = await supabase.from("sender_information")
        .select("wahlkreis_street,wahlkreis_house_number,wahlkreis_postal_code,wahlkreis_city,landtag_street,landtag_house_number,landtag_postal_code,landtag_city,return_address_line")
        .eq("tenant_id", tenant!).eq("is_active", true)
        .order("is_default", { ascending: false, nullsFirst: false }).order("id").limit(1).maybeSingle();
      if (error) throw error;
      if (!data) return null;
      const wahlkreis = [line(data.wahlkreis_street, data.wahlkreis_house_number),
        line(data.wahlkreis_postal_code, data.wahlkreis_city)].filter(Boolean).join(", ");
      const landtag = [line(data.landtag_street, data.landtag_house_number),
        line(data.landtag_postal_code, data.landtag_city)].filter(Boolean).join(", ");
      return wahlkreis || landtag || part(data.return_address_line) || null;
    },
  });

  const place = useQuery({
    queryKey: ["appointment-focus-place", tenant, destination],
    enabled: enabled && !!tenant && !!destination,
    staleTime: 10 * 60_000,
    queryFn: async (): Promise<string> => {
      const { data, error } = await supabase.from("appointment_locations").select("name,address")
        .eq("tenant_id", tenant!).eq("name", destination!).eq("is_active", true).limit(1).maybeSingle();
      if (error) throw error;
      return part(data?.address) || destination!;
    },
  });

  const originAddress = origin.data ?? null;
  const destinationAddress = place.data ?? null;
  // Bekannte Büro-Achsen (z. B. Wahlkreisbüro ↔ Landtag Stuttgart) brauchen
  // keine Geokodierung: die verifizierte Zeit steht sofort bereit.
  const knownAxis = matchKnownTravelAxis(originAddress, destinationAddress);

  const originPoint = useQuery({
    queryKey: ["appointment-focus-geo", originAddress],
    enabled: enabled && !!originAddress && !knownAxis,
    staleTime: 24 * 60 * 60_000,
    queryFn: () => geocode(originAddress!),
  });
  const destinationPoint = useQuery({
    queryKey: ["appointment-focus-geo", destinationAddress],
    enabled: enabled && !!destinationAddress && !knownAxis,
    staleTime: 24 * 60 * 60_000,
    queryFn: () => geocode(destinationAddress!),
  });

  const estimate: TravelEstimate | null = originAddress && destination && knownAxis
    ? knownTravelEstimate(knownAxis, { originLabel: `Büro (${originAddress})`, destinationLabel: destination })
    : originPoint.data && destinationPoint.data && destination
      ? travelEstimateFrom(originPoint.data, destinationPoint.data, {
        originLabel: `Büro (${originAddress})`, destinationLabel: destination,
      })
      : null;

  // Nur tatsächlich aktive Abfragen zählen: Eine wegen der hinterlegten
  // Büro-Achse abgeschaltete Geokodierung ist kein laufender Ladevorgang.
  // (`isPending` bleibt bei deaktivierten Abfragen ohne Daten dauerhaft true.)
  const loading = enabled && (
    (!!tenant && origin.isPending)
    || (!!tenant && !!destination && place.isPending)
    || (!!originAddress && !knownAxis && originPoint.isPending)
    || (!!destinationAddress && !knownAxis && destinationPoint.isPending)
  );

  return {
    estimate,
    originAddress,
    destinationAddress,
    loading,
  };
}
