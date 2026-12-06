import { useState } from "react";
import { format } from "date-fns";
import { Button } from "@/components/ui/button";
import { canMoveAppointment, nextFreeSlot, overlaps, travelConflictBetween, type TravelConflict } from "./collisions";
import { TravelTimeBridge } from "./TravelTimeBridge";
import type { CalendarEvent } from "./types";

interface TravelIssue {
  /** Der Termin, der mit dem angezeigten Termin kollidiert. */
  other: CalendarEvent;
  /** Der Termin, der verschoben werden muss. */
  moving: CalendarEvent;
  issue: TravelConflict;
}

export function CollisionRadar({ event, events, onMove }: { event: CalendarEvent; events: CalendarEvent[]; onMove: (event: CalendarEvent, start: Date, end: Date) => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const conflicts = events.filter(other => overlaps(event, other));
  // Fahrtzeit-Konflikte: A endet, B beginnt – aber die Pause reicht nicht für
  // Bs Fahrtzeit und Abfahrtspuffer. Überschneidungen deckt `overlaps` ab.
  const travelIssues = events.flatMap((other): TravelIssue[] => {
    if (other.id === event.id) return [];
    const following = travelConflictBetween(other, event);
    if (following) return [{ other, moving: event, issue: following }];
    const preceding = travelConflictBetween(event, other);
    return preceding ? [{ other, moving: other, issue: preceding }] : [];
  });
  if (!conflicts.length && !travelIssues.length) return null;
  const next = conflicts.length && canMoveAppointment(event) ? nextFreeSlot(event, events) : null;
  const move = (moving: CalendarEvent, start: Date) => {
    const duration = moving.endTime ? moving.endTime.getTime() - moving.date.getTime() : 0;
    return onMove(moving, start, new Date(start.getTime() + duration));
  };
  const runMove = async (moving: CalendarEvent, start: Date) => {
    setBusy(true);
    try { await move(moving, start); } finally { setBusy(false); }
  };
  return <div className="shrink-0 border-b border-destructive/40 bg-destructive/10 p-3 space-y-2" role="status">
    <p className="font-semibold text-destructive">⚠ Terminkollision</p>
    {conflicts.length > 0 && <p className="text-sm">Überschneidung mit: {conflicts.map(other => other.title).join(", ")}</p>}
    {conflicts.length > 0 && (next && event.endTime ? <Button size="sm" variant="outline" disabled={busy} onClick={() => void runMove(event, next)}>{busy ? "Wird verschoben …" : `Auf ${format(next, "dd.MM. HH:mm")} verschieben`}</Button> : <p className="text-xs">Bitte diesen Termin in seiner Quelle bearbeiten oder einen anderen kollidierenden Termin verschieben.</p>)}
    {travelIssues.map(({ other, moving, issue }) => {
      // Mindestverschiebung: genau die fehlenden Minuten, nicht das nächste Raster.
      const start = new Date(moving.date.getTime() + issue.missingMinutes * 60_000);
      const canMove = canMoveAppointment(moving);
      return <div key={`travel-${other.id}`} className="space-y-1">
        <div className="space-y-1">
          <TravelTimeBridge
            fromEnd={(moving.id === event.id ? other : event).endTime!}
            toStart={(moving.id === event.id ? event : other).date}
            travelMinutes={(moving.id === event.id ? event : other).travel_minutes}
            bufferMinutes={(moving.id === event.id ? event : other).departure_buffer_minutes}
            travelMode={(moving.id === event.id ? event : other).travel_mode}
            fromStation={(moving.id === event.id ? other : event).location}
            toStation={(moving.id === event.id ? event : other).location}
          />
          <p className="text-xs text-muted-foreground">
            <span className="font-medium">Fahrtzeit-Konflikt:</span>{" "}
            Puffer reicht nicht: {issue.breakMinutes} Min. Pause bei {issue.requiredMinutes} Min. Fahrzeit
            {moving.id === event.id ? "" : ` · Anschlusstermin „${other.title}“`}
          </p>
        </div>
        {canMove ? <Button size="sm" variant="outline" disabled={busy} onClick={() => void runMove(moving, start)}>
          {busy ? "Wird verschoben …" : `Um ${issue.missingMinutes} Min. auf ${format(start, "dd.MM. HH:mm")} verschieben`}
        </Button> : <p className="text-xs">Bitte den Anschlusstermin „{moving.title}“ oder diesen Termin in seiner Quelle bearbeiten.</p>}
      </div>;
    })}
  </div>;
}
