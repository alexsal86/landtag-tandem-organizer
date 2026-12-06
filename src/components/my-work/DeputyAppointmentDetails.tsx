import { useQuery } from "@tanstack/react-query";
import { Mail, Navigation, Phone } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { focusContactAction } from "@/features/appointments/dashboardFocus";
import { getWeatherForecast, getWeatherIcon, translateCondition } from "@/utils/dashboard/weatherApi";
import { berlinClock } from "@/utils/berlinDate";
import type { TransitConnection } from "@/features/appointments/transit/transportRest";
import { cn } from "@/lib/utils";

const box = "min-w-0 rounded-xl bg-muted px-3 py-2";

export function DeputyAppointmentDetails({ tenant, contactId, contribution, dressCode, travel, route, weatherLocation, addressPending, appointmentStart, showWeather = true, transit }: {
  tenant: string;
  contactId?: string | null;
  contribution: string;
  dressCode?: string;
  travel?: number;
  route: string | null;
  weatherLocation: string | null;
  addressPending: boolean;
  /** Terminbeginn: dafür gilt die Wetterprognose. */
  appointmentStart?: string | null;
  /** Die Editor-Vorschau fragt kein Wetter ab; die Dashboard-Karte schon. */
  showWeather?: boolean;
  /** Bahn-Schnellwahl: Abfrage erst nach Klick, ohne Antwort stiller Rückfall. */
  transit?: {
    active: boolean;
    loading: boolean;
    connection: TransitConnection | null;
    onToggle: () => void;
  };
}) {
  const contact = useQuery({
    queryKey: ["appointment-focus-contact-details", tenant, contactId],
    enabled: !!contactId,
    queryFn: async () => {
      const { data, error } = await supabase.from("contacts").select("name,phone,email,position")
        .eq("tenant_id", tenant).eq("id", contactId!).maybeSingle();
      if (error) throw error;
      return data;
    },
    staleTime: 60_000,
  });
  const office = useQuery({
    queryKey: ["appointment-focus-office", tenant],
    enabled: !contactId || contact.isSuccess && !contact.data,
    queryFn: async () => {
      const { data, error } = await supabase.from("sender_information")
        .select("phone,wahlkreis_email,landtag_email")
        .eq("tenant_id", tenant).eq("is_active", true)
        .order("is_default", { ascending: false, nullsFirst: false }).order("id").limit(1).maybeSingle();
      if (error) throw error;
      return data;
    },
    staleTime: 60_000,
  });
  const contactPending = !!contactId && contact.isPending;
  const officeEmail = office.data?.wahlkreis_email?.trim() || office.data?.landtag_email;
  const action = contact.data
    ? focusContactAction(contact.data.phone, contact.data.email)
    : !contactPending && !contact.isError ? focusContactAction(office.data?.phone, officeEmail) : null;
  const contactRole = contact.data?.position;
  const ContactIcon = action?.label === "Anrufen" ? Phone : Mail;

  const coordinates = useQuery({
    queryKey: ["appointment-focus-weather-location", tenant, weatherLocation],
    enabled: showWeather && !!weatherLocation && !addressPending,
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke("detect-appointment-district", {
        body: { location: weatherLocation },
      });
      const coords = data?.coordinates as { lat?: number; lng?: number } | undefined;
      if (error || typeof coords?.lat !== "number" || typeof coords.lng !== "number"
        || !Number.isFinite(coords.lat) || !Number.isFinite(coords.lng)) return null;
      return { lat: coords.lat, lng: coords.lng };
    },
    staleTime: 24 * 60 * 60_000,
  });
  const location = coordinates.data;
  const weather = useQuery({
    queryKey: ["appointment-focus-weather", location?.lat, location?.lng, appointmentStart],
    enabled: showWeather && !!location,
    queryFn: () => getWeatherForecast(location!.lat, location!.lng, appointmentStart ?? new Date()),
    staleTime: 15 * 60_000,
    refetchInterval: 15 * 60_000,
  });

  // Nur gefüllte Angaben rendern: keine „Kein Beitrag/keine Fahrtzeit“-Platzhalter.
  const contributionText = contribution?.trim();
  const hasContribution = !!contributionText || !!dressCode;
  const hasWeather = showWeather && !!weather.data && Number.isFinite(weather.data.temperature);
  const hasTravel = !!travel || !!route || hasWeather || !!transit;

  return (
    <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,12rem),1fr))] gap-2 text-sm">
      <div className={box}>
        <dt className="text-xs text-muted-foreground">Ansprechperson</dt>
        <dd className="break-words font-medium">
          {contactPending ? "Kontakt wird geladen …" : contact.isError ? "Kontakt nicht verfügbar" : contact.data?.name ?? "Eigenes Büro"}
        </dd>
        {contactRole && <dd className="break-words text-xs text-muted-foreground">{contactRole}</dd>}
        {action && <dd>
          <a href={action.href} aria-label={action.label} title={action.label}
            className="mt-1 inline-grid size-9 place-items-center rounded-full border border-border text-primary hover:bg-background focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring">
            <ContactIcon aria-hidden="true" className="size-4" />
          </a>
        </dd>}
      </div>
      {hasContribution && <div className={box}>
        <dt className="text-xs text-muted-foreground">Dein Beitrag</dt>
        {contributionText && <dd className="break-words font-medium">{contributionText}</dd>}
        {dressCode && <dd className="mt-1 break-words text-xs text-muted-foreground">Dresscode: {dressCode}</dd>}
      </div>}
      {hasTravel && <div className={box}>
        <dt className="text-xs text-muted-foreground">Fahrt</dt>
        {travel && <dd className="flex flex-wrap items-baseline gap-x-2 font-medium">
          {travel} Min.
          {route && <a href={route} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-primary underline">
            <Navigation aria-hidden="true" className="size-3" />Route
          </a>}
        </dd>}
        {transit && <dd className="mt-1 space-y-1">
          <button type="button" onClick={transit.onToggle} aria-pressed={transit.active}
            className="text-xs font-medium text-primary underline decoration-dotted">
            🚆 Bahn
          </button>
          {transit.active && transit.loading && (
            <p className="text-xs text-muted-foreground" aria-live="polite">Bahnverbindung wird gesucht …</p>
          )}
          {transit.active && transit.connection && (
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs" aria-live="polite">
              <span className="font-medium">{transit.connection.line}</span>
              {transit.connection.platform && <span>Gleis {transit.connection.platform}</span>}
              {transit.connection.transfers > 0 && (
                <span>{transit.connection.transfers === 1 ? "1 Umstieg" : `${transit.connection.transfers} Umstiege`}</span>
              )}
              <span className={cn("font-medium",
                transit.connection.cancelled ? "text-destructive"
                  : transit.connection.delayMinutes > 1 ? "text-amber-600 dark:text-amber-300"
                    : "text-emerald-700 dark:text-emerald-400")}>
                {transit.connection.status}
              </span>
              <a href={transit.connection.navigatorUrl} target="_blank" rel="noreferrer"
                className="underline decoration-dotted">DB Navigator</a>
            </p>
          )}
        </dd>}
        {hasWeather && <dd className="mt-1 text-xs text-muted-foreground">
          <span aria-hidden="true">{getWeatherIcon(weather.data!.icon)}</span>{" "}
          {weather.data!.temperature} °C · {translateCondition(weather.data!.condition)}
          {" · "}{weather.data!.kind === "forecast"
            ? `Prognose ${berlinClock(weather.data!.at)}`
            : "aktuell"}
        </dd>}
      </div>}
    </dl>
  );
}
