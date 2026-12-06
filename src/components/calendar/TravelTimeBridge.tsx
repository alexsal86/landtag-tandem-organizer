import { format } from "date-fns";
import { cn } from "@/lib/utils";
import {
  normalizeTravelMode,
  travelModeIcons,
  travelModeLabels,
  type TravelMode,
} from "@/features/appointments/travelMode";
import { useTransitConnection } from "@/features/appointments/transit/useTransitConnection";
import { matchKnownTravelAxis } from "@/features/appointments/travelEstimate";

/**
 * Zustand der Fahrtzeit-Brücke zwischen Termin A (Ende) und Termin B (Beginn).
 * `remainingMinutes` ist die echte Pause nach Abzug der Fahrtzeit; negativ,
 * wenn die Fahrtzeit schon nicht mehr reicht.
 */
export interface TravelBridgeState {
  travelMinutes: number;
  gapMinutes: number;
  remainingMinutes: number;
  /** Späteste Abfahrt, um B inklusive Puffer pünktlich zu erreichen. */
  departureAt: Date;
  severity: "ok" | "tight" | "late";
}

export function travelBridgeState({ fromEnd, toStart, travelMinutes, bufferMinutes = 0 }: {
  fromEnd: Date;
  toStart: Date;
  travelMinutes?: number | null;
  bufferMinutes?: number | null;
}): TravelBridgeState | null {
  const travel = travelMinutes == null ? 0 : Math.max(0, travelMinutes);
  const buffer = bufferMinutes == null ? 0 : Math.max(0, bufferMinutes);
  // Ohne Fahrtzeit und ohne Puffer gibt es keine Brücke zu zeichnen.
  if (!travel && !buffer) return null;
  const endMs = fromEnd.getTime();
  const startMs = toStart.getTime();
  if (!Number.isFinite(endMs) || !Number.isFinite(startMs) || startMs < endMs) return null;
  const gapMinutes = Math.round((startMs - endMs) / 60_000);
  const remainingMinutes = gapMinutes - travel;
  const severity = remainingMinutes < 0 ? "late" : remainingMinutes < buffer ? "tight" : "ok";
  return {
    travelMinutes: travel,
    gapMinutes,
    remainingMinutes,
    departureAt: new Date(startMs - (travel + buffer) * 60_000),
    severity,
  };
}

export interface TravelTimeBridgeProps {
  /** Ende von Termin A. */
  fromEnd: Date;
  /** Beginn von Termin B. */
  toStart: Date;
  /** Hinterlegte Fahrtzeit an B; Vorrang vor Verbindung und Schätzung. */
  travelMinutes?: number | null;
  /** Abfahrtspuffer an B. */
  bufferMinutes?: number | null;
  /** Schätzung aus der Adresse, wenn keine Fahrtzeit hinterlegt ist. */
  estimatedTravelMinutes?: number | null;
  travelMode?: string | null;
  /** Startbahnhof/-ort für die Bahn-Abfrage (i. d. R. der Ort von A). */
  fromStation?: string | null;
  /** Zielbahnhof/-ort für die Bahn-Abfrage (i. d. R. der Ort von B). */
  toStation?: string | null;
  className?: string;
}

/**
 * Kompakter Pufferstreifen: 🚗/🚆, Fahrtzeit und verbleibende echte Pause
 * („30 Min. Fahrt + 15 Min. Pause“). Bei Knappheit oder Konflikt warnt der
 * Streifen in Bernstein/Rot und nennt die nötige Abfahrt. Bei „Bahn“ wird die
 * Verbindung automatisch abgefragt; ohne Antwort bleibt es still bei der
 * Fahrtzeit-Schätzung (PKW/Luftlinie).
 */
export function TravelTimeBridge({
  fromEnd, toStart, travelMinutes, bufferMinutes, estimatedTravelMinutes, travelMode, fromStation, toStation, className,
}: TravelTimeBridgeProps) {
  const mode = normalizeTravelMode(travelMode);
  // Nur auf Wunsch „Bahn“ und nur zwischen zwei bekannten Orten abfragen.
  const transit = useTransitConnection({
    from: fromStation,
    to: toStation,
    departure: toStart,
    enabled: mode === "train",
  });
  // Hinterlegte Büro-Achsen (z. B. Wahlkreisbüro ↔ Landtag Stuttgart) liefern die
  // verifizierte Bahnzeit sofort, ohne Geokodierung.
  const knownAxis = matchKnownTravelAxis(fromStation, toStation);
  // Stiller Rückfall: Fahrtzeit am Termin → Live-Verbindung → hinterlegte Bahnzeit
  // der Büro-Achse → Schätzung (PKW/Luftlinie).
  const effectiveTravel = travelMinutes ?? transit.connection?.minutes
    ?? (mode === "train" ? knownAxis?.axis.transit?.minutes : undefined)
    ?? estimatedTravelMinutes;
  const state = travelBridgeState({
    fromEnd,
    toStart,
    travelMinutes: effectiveTravel,
    bufferMinutes,
  });
  if (!state) return null;
  const label = state.remainingMinutes >= 0
    ? `${state.travelMinutes} Min. Fahrt + ${state.remainingMinutes} Min. Pause`
    : `${state.travelMinutes} Min. Fahrt, ${-state.remainingMinutes} Min. zu spät`;
  const connection = transit.connection;
  return (
    <div className="space-y-1">
      <div
        role="group"
        aria-label={`Fahrtzeit-Brücke (${travelModeLabels[mode]}): ${label}`}
        data-severity={state.severity}
        className={cn(
          "inline-flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md border px-2 py-1 text-xs",
          state.severity === "late" ? "border-destructive/60 bg-destructive/10 text-destructive"
            : state.severity === "tight" ? "border-amber-500/70 bg-amber-500/10 text-amber-700 dark:text-amber-300"
              : "border-border bg-muted/40 text-muted-foreground",
          className,
        )}
      >
        <span aria-hidden="true">{travelModeIcons[mode]}</span>
        <span className="font-medium">{label}</span>
        {state.severity !== "ok" && (
          <span className="font-semibold">
            Abfahrt um {format(state.departureAt, "HH:mm")} Uhr nötig
          </span>
        )}
      </div>
      {mode === "train" && transit.loading && (
        <p className="text-xs text-muted-foreground" aria-live="polite">Bahnverbindung wird gesucht …</p>
      )}
      {mode === "train" && !connection && knownAxis?.axis.transit && (
        <p className="text-xs text-muted-foreground">
          Hinterlegt: {knownAxis.axis.transit.line} · {knownAxis.axis.transit.minutes} Min. (verifiziert)
        </p>
      )}
      {mode === "train" && connection && (
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs" aria-live="polite">
          <span className="font-medium">{connection.line}</span>
          {connection.platform && <span>Gleis {connection.platform}</span>}
          {connection.transfers > 0 && <span>{connection.transfers === 1 ? "1 Umstieg" : `${connection.transfers} Umstiege`}</span>}
          <span className={cn("font-medium",
            connection.cancelled ? "text-destructive"
              : connection.delayMinutes > 1 ? "text-amber-600 dark:text-amber-300"
                : "text-emerald-700 dark:text-emerald-400")}>
            {connection.status}
          </span>
          <a href={connection.navigatorUrl} target="_blank" rel="noreferrer" className="underline decoration-dotted">
            Im DB Navigator öffnen
          </a>
        </p>
      )}
    </div>
  );
}

/** Schnellwahl für das Verkehrsmittel; setzt `travel_mode` (Standard „car“). */
export function TravelModeSelect({ value, onChange, disabled, className }: {
  value: TravelMode;
  onChange: (mode: TravelMode) => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <div role="group" aria-label="Verkehrsmittel" className={cn("inline-flex rounded-md border bg-background p-0.5", className)}>
      {(["car", "train"] as const).map((mode) => (
        <button
          key={mode}
          type="button"
          aria-pressed={value === mode}
          disabled={disabled}
          onClick={() => onChange(mode)}
          className={cn(
            "rounded px-2 py-1 text-sm transition-colors disabled:opacity-50",
            value === mode ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted",
          )}
        >
          <span aria-hidden="true" className="mr-1">{travelModeIcons[mode]}</span>
          {travelModeLabels[mode]}
        </button>
      ))}
    </div>
  );
}
