import { useEffect, useMemo, useState } from "react";
import { startOfDay, endOfDay, format } from "date-fns";
import { NotebookPen, X } from "lucide-react";
import { useCalendarData } from "@/components/calendar/hooks/useCalendarData";
import { useAuth } from "@/hooks/useAuth";
import { sendToDaySlip } from "@/lib/daySlipBridge";
import { cn } from "@/lib/utils";
import { minutesUntil, splitDayEvents } from "./daySlipAppointmentState";

const cleanTitle = (t: string) => t.replace(/^[^\p{L}\p{N}]+/u, "").trim() || t;

function useFollowUpMemory(userId: string | undefined) {
  const key = `dayslip.followup-asked.${userId ?? "anon"}`;
  const [asked, setAsked] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem(key) ?? "[]") as string[]; } catch { return []; }
  });
  const markAsked = (id: string) => {
    setAsked((prev) => {
      const next = [...prev, id].slice(-200);
      try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* storage blocked */ }
      return next;
    });
  };
  return { asked, markAsked };
}

export function DaySlipAppointments({ canAdd }: { canAdd: boolean }) {
  const [now, setNow] = useState(() => new Date());
  const [expanded, setExpanded] = useState(false);
  const { user } = useAuth();
  const { asked, markAsked } = useFollowUpMemory(user?.id);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);

  const { appointments, loading, isError, refreshAppointments } = useCalendarData(now, "day");
  const todays = useMemo(
    () => appointments.filter((e) => e.date <= endOfDay(now) && (e.endTime ?? e.date) >= startOfDay(now)),
    [appointments, now],
  );
  const { remaining, past, runningIds, next } = splitDayEvents(todays, now);
  const ordered = [...remaining, ...past];
  const extraCount = Math.max(0, ordered.length - 2);
  const nextMinutes = next ? minutesUntil(next.date, now) : 0;

  // Ask once per finished internal appointment (not leave, birthdays, blocked or external entries).
  const followUp = past.find(
    (e) => !e.is_all_day && !e._isExternal && e.sourceScope === "internal" && e.type !== "birthday" && !asked.includes(e.id),
  );

  if (isError) return <button type="button" className="mt-2 text-left text-xs text-destructive underline" onClick={refreshAppointments}>Termine konnten nicht geladen werden. Erneut versuchen</button>;
  if (loading || todays.length === 0) return null;

  return <section aria-label="Heutige Termine" className="pb-1 pt-2">
    <div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto">
      {(expanded ? ordered : ordered.slice(0, 2)).map(event => (
        <button
          key={event.id}
          type="button"
          disabled={!canAdd}
          title={`Als Zeile übernehmen: ${event.title}`}
          className={cn("flex min-w-0 max-w-full items-center gap-1.5 rounded-lg border border-border px-2.5 py-1 text-xs hover:bg-muted disabled:opacity-60", (runningIds.has(event.id) || next?.id === event.id) && "border-l-[3px] border-l-green-700")}
          onClick={() => sendToDaySlip({ text: `${event.is_all_day ? "" : format(event.date, "HH:mm") + " "}${cleanTitle(event.title)}` })}
        >
          <span className="shrink-0 font-semibold tabular-nums">{event.is_all_day ? "Ganztägig" : format(event.date, "HH:mm")}</span>
          <span className="truncate">{cleanTitle(event.title)}</span>
          {runningIds.has(event.id) && <span className="shrink-0 text-green-700 dark:text-green-400">jetzt</span>}
          {next?.id === event.id && <span className="shrink-0 text-green-700 dark:text-green-400">in {nextMinutes < 60 ? `${nextMinutes} Min.` : `${Math.round(nextMinutes / 60)} Std.`}</span>}
        </button>
      ))}
      {extraCount > 0 && (
        <button type="button" aria-expanded={expanded} className="rounded-lg border border-border px-2.5 py-1 text-xs text-muted-foreground hover:bg-muted" onClick={() => setExpanded(value => !value)}>
          {expanded ? "Weniger anzeigen" : `+${extraCount} ${extraCount === 1 ? "weiterer" : "weitere"}`}
        </button>
      )}
    </div>
    {canAdd && followUp && (
      <div className="mt-2 flex items-center gap-2 rounded-md border border-border bg-muted/50 px-2 py-1.5 text-xs">
        <NotebookPen className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1 truncate">„{cleanTitle(followUp.title)}“ ist vorbei – Nachbereitung notieren?</span>
        <button type="button" className="rounded border border-border px-2 py-0.5 font-medium hover:bg-background" onClick={() => { sendToDaySlip({ text: `Nachbereitung: ${cleanTitle(followUp.title)}` }); markAsked(followUp.id); }}>Notieren</button>
        <button type="button" className="rounded p-0.5 text-muted-foreground hover:text-foreground" aria-label="Nicht nachbereiten" onClick={() => markAsked(followUp.id)}><X className="h-3.5 w-3.5" /></button>
      </div>
    )}
  </section>;
}
