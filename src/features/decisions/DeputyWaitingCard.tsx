import { useEffect, useRef, useState } from "react";
import { Bell, BellRing, UserRound } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useResolvedUserRole } from "@/hooks/useResolvedUserRole";
import { useTenant } from "@/hooks/useTenant";
import { supabase } from "@/integrations/supabase/client";
import { berlinClock, berlinDateShort, berlinDaysSince } from "@/utils/berlinDate";
import { notify } from "@/lib/notify";
import { canNudgeDecision, DECISION_NUDGE_WINDOW_MS, decisionNudgeSecondsRemaining, decisionNudgeSummary } from "./dashboardNudges";
import { useDeputyDashboardQueue, type DeputyDashboardEntry } from "./useDeputyDashboardDecisions";

/** Frist eines Handlungsschritts – überfällig wird ausdrücklich benannt. */
function taskDueLabel(due: string | null, now = new Date()): { label: string; overdue: boolean } | null {
  if (!due) return null;
  const daysSince = berlinDaysSince(due, now);
  if (daysSince > 0) return { label: `Überfällig seit ${berlinDateShort(due)}`, overdue: true };
  if (daysSince === 0) return { label: "Heute fällig", overdue: false };
  if (daysSince === -1) return { label: "Morgen fällig", overdue: false };
  return { label: `Fällig ${berlinDateShort(due)}`, overdue: false };
}

export function DeputyWaitingCard() {
  const query = useDeputyDashboardQueue();
  const { isEmployee } = useResolvedUserRole();
  return (
    <Card className="dashboard-motion-card animate-rise rounded-dashboard-card shadow-dashboard-card hover:shadow-dashboard-card-hover" style={{ animationDelay: "120ms" }}>
      <CardHeader className="flex min-h-[52px] flex-row flex-wrap items-center justify-between gap-2 space-y-0 px-5 pt-5 pb-3">
        <h3 className="inline-flex items-center gap-2 text-card-title">
          <UserRound className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />Beim Abgeordneten
        </h3>
      </CardHeader>
      <CardContent className="px-5 pb-5 pt-0">
        {query.isPending ? <p role="status" className="text-sm text-muted-foreground">Entscheidungen, Aufgaben, Freigaben, Anträge, Vorgänge und Terminanfragen werden geladen…</p>
          : query.isError ? <div className="space-y-2">
            <p role="alert" className="text-sm text-destructive">Die offenen Einträge beim Abgeordneten konnten nicht geladen werden.</p>
            <Button type="button" size="sm" variant="outline" onClick={() => void query.refetch()}>Erneut laden</Button>
          </div>
          : !query.data?.length ? <p className="text-sm text-muted-foreground">Beim Abgeordneten stehen keine Entscheidungen, Aufgaben, Freigaben, Anträge, Vorgänge oder Terminanfragen aus.</p>
          : <div className="divide-y divide-border">{query.data.map(entry =>
            <NudgeRow key={entry.item_id} entry={entry} canSend={isEmployee} />)}</div>}
      </CardContent>
    </Card>
  );
}

function NudgeRow({ entry, canSend }: { entry: DeputyDashboardEntry; canSend: boolean }) {
  const { currentTenant } = useTenant();
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [paused, setPaused] = useState(false);
  const [remaining, setRemaining] = useState(10);
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const [sentAt, setSentAt] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date());
  const input = useRef<HTMLTextAreaElement>(null);
  const inFlight = useRef(false);
  const sendRef = useRef<() => Promise<void>>(async () => {});
  const lastNudge = [sentAt, entry.nudged_at]
    .filter((value): value is string => !!value)
    .sort((a, b) => Date.parse(b) - Date.parse(a))[0] ?? null;
  // Alle Einträge der Kachel lassen sich anstupsen; Entscheidungen und Aufgaben über
  // ihre bestehenden RPCs, die übrigen Handlungen über nudge_deputy_dashboard_item.
  const canNudgeEntry = ["decision", "task", "letter", "press", "social", "protocol", "briefing", "appointment_request", "leave", "case_item", "employee_meeting_request"]
    .includes(entry.item_kind);
  const locked = !canNudgeDecision(lastNudge, now);
  const due = !entry.due_at ? null
    : entry.item_kind === "task" ? taskDueLabel(entry.due_at)
      : entry.item_kind === "social" ? { label: `Geplant ${berlinDateShort(entry.due_at)}`, overdue: false }
        : entry.item_kind === "briefing"
          ? { label: `Termin ${berlinDateShort(entry.due_at)}, ${berlinClock(entry.due_at)} Uhr`, overdue: false }
          : entry.item_kind === "appointment_request"
            ? { label: `Termin ${berlinDateShort(entry.due_at)}`, overdue: berlinDaysSince(entry.due_at) > 0 }
            : entry.item_kind === "leave"
              ? { label: `Ab ${berlinDateShort(entry.due_at)}`, overdue: berlinDaysSince(entry.due_at) > 0 }
              : entry.item_kind === "case_item"
                ? taskDueLabel(entry.due_at)
                : entry.item_kind === "employee_meeting_request"
                  ? { label: `Angefragt ${berlinDateShort(entry.due_at)}`, overdue: berlinDaysSince(entry.due_at) > 2 }
                  : null;

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 15_000);
    return () => window.clearInterval(timer);
  }, []);

  const send = async () => {
    if (inFlight.current || !canSend || !canNudgeEntry || locked) return;
    inFlight.current = true;
    setSending(true);
    setPaused(true);
    try {
      let stamp: string | null = null;
      if (entry.item_kind === "task" && entry.task_id) {
        // Anstupsen einer Aufgabe nutzt denselben RPC wie die Stafette
        // (24-Stunden-Sperre und Verlaufseintrag in der Datenbank).
        const { error } = await supabase.rpc("nudge_task", {
          _task_id: entry.task_id, _note: note.trim() || undefined,
        });
        if (error) throw error;
        const { data: row, error: readError } = await supabase.from("tasks")
          .select("nudged_at").eq("id", entry.task_id).single();
        if (readError) throw readError;
        stamp = row?.nudged_at ?? null;
      } else if (entry.item_kind === "decision" && entry.decision_id) {
        const { data, error } = await supabase.rpc("nudge_dashboard_decision", {
          _decision_id: entry.decision_id, _note: note.trim() || undefined,
        });
        if (error) throw error;
        stamp = data;
      } else {
        if (!currentTenant?.id) throw new Error("Kein Büro ausgewählt.");
        const { data, error } = await supabase.rpc("nudge_deputy_dashboard_item", {
          _tenant_id: currentTenant.id, _item_kind: entry.item_kind, _item_id: entry.item_id,
          _note: note.trim() || undefined,
        });
        if (error) throw error;
        stamp = data;
      }
      if (!stamp) throw new Error("Das Anstupsen konnte nicht bestätigt werden.");
      setSentAt(stamp);
      setEditing(false);
      setNote("");
      notify.success("Abgeordneten angestupst");
      await qc.invalidateQueries({ queryKey: ["deputy-dashboard-decisions", currentTenant?.id] });
    } catch (error) {
      const message = error && typeof error === "object" && "message" in error ? String(error.message) : "Bitte erneut versuchen.";
      notify.error("Anstupsen fehlgeschlagen", { description: message });
      void qc.invalidateQueries({ queryKey: ["deputy-dashboard-decisions", currentTenant?.id] });
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  };
  sendRef.current = send;

  useEffect(() => {
    if (!editing || paused || sending || locked) return;
    const deadline = Date.now() + DECISION_NUDGE_WINDOW_MS;
    const tick = window.setInterval(() => setRemaining(decisionNudgeSecondsRemaining(deadline)), 200);
    const timer = window.setTimeout(() => { void sendRef.current(); }, DECISION_NUDGE_WINDOW_MS);
    return () => {
      window.clearInterval(tick);
      window.clearTimeout(timer);
    };
  }, [editing, paused, sending, locked]);

  useEffect(() => {
    if (locked) setEditing(false);
  }, [locked]);

  return (
    <div className="py-3 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="break-words text-body font-medium">{entry.title}</p>
          {entry.detail && (
            <p className="mt-0.5 break-words text-meta text-muted-foreground">
              {entry.item_kind === "task" ? `Nächster Schritt: ${entry.detail}` : entry.detail}
            </p>
          )}
          {due && <p className={`mt-0.5 text-meta ${due.overdue ? "text-destructive" : "text-muted-foreground"}`}>{due.label}</p>}
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          {lastNudge && (
            <span className="inline-flex items-center gap-1.5 text-caption text-muted-foreground"
              title="Erneutes Anstupsen ist nach 24 Stunden möglich.">
              <Bell className="h-3 w-3 shrink-0" aria-hidden="true" />
              {decisionNudgeSummary(entry.nudged_by_name, entry.nudge_count, lastNudge)}
            </span>
          )}
          {canNudgeEntry && !locked && (
            <Button type="button" variant="outline" size="sm" className="h-8 shrink-0 text-meta font-medium"
              disabled={!canSend || editing || sending}
              onClick={() => { setRemaining(10); setPaused(false); setEditing(true); }}>
              <BellRing className="mr-1 h-3.5 w-3.5" />{editing ? "Vorgemerkt" : "Anstupsen"}
            </Button>
          )}
        </div>
      </div>
      {canNudgeEntry && editing && !locked && (
        <div className="animate-fade-up mt-3 space-y-2 rounded-xl border bg-muted/40 p-3">
          <Textarea ref={input} rows={2} maxLength={500} value={note} disabled={sending}
            aria-label="Kurzer Hinweis für ihn (optional)" placeholder="Kurzer Hinweis für ihn (optional)"
            onFocus={() => setPaused(true)} onChange={event => { setPaused(true); setNote(event.target.value); }} />
          <div className="flex flex-wrap gap-1.5">
            {["Muss bis Montag raus", "Bitte kurz ansehen", "Eilt"].map(preset => (
              <button key={preset} type="button" disabled={sending}
                className="rounded-full bg-muted px-2.5 py-1 text-caption text-muted-foreground hover:text-foreground"
                onClick={() => { setPaused(true); setNote(preset); input.current?.focus(); }}>{preset}</button>
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span role="status" className="text-caption text-muted-foreground">
              {sending ? "Wird gesendet…" : paused ? "Automatik pausiert" : `Wird in ${remaining} Sekunden gesendet`}
            </span>
            <Button type="button" size="sm" disabled={sending} onClick={() => void send()}>
              {sending ? "Wird gesendet…" : "Jetzt anstupsen"}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
