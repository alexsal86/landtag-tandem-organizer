import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { notify } from "@/lib/notify";
import type { PrivateAppointmentDetails } from "@/components/calendar/types";

const frequencyLabels: Record<PrivateAppointmentDetails["frequency"], string> = {
  once: "Keine Wiederholung",
  daily: "Täglich",
  weekly: "Wöchentlich",
  biweekly: "Alle zwei Wochen",
  monthly: "Monatlich",
  yearly: "Jährlich",
};

const berlinInput = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

function shiftDate(value: string, days: number) {
  const date = new Date(`${value.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return "";
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function PrivateAppointmentDialog({ tenantId, start, end, appointment, onClose, onSaved }: {
  tenantId: string;
  start: Date;
  end: Date;
  appointment?: PrivateAppointmentDetails;
  onClose: () => void;
  onSaved: (saved?: { id: string; startsAt: string }) => void;
}) {
  const defaultStart = berlinInput.format(start).replace(" ", "T");
  const defaultEnd = berlinInput.format(end).replace(" ", "T");
  const defaultAllDay = defaultStart.endsWith("T00:00") && defaultEnd.endsWith("T00:00") && defaultEnd > defaultStart;
  const [title, setTitle] = useState(appointment?.title ?? "");
  const [description, setDescription] = useState(appointment?.description ?? "");
  const [location, setLocation] = useState(appointment?.location ?? "");
  const [startsAt, setStartsAt] = useState(appointment?.startsAt ?? defaultStart);
  const [endChanged, setEndChanged] = useState(false);
  const [endsAt, setEndsAt] = useState(() => {
    const exclusiveEnd = appointment?.endsAt ?? defaultEnd;
    return (appointment?.allDay ?? defaultAllDay) ? `${shiftDate(exclusiveEnd, -1)}T00:00` : exclusiveEnd;
  });
  const [allDay, setAllDay] = useState(appointment?.allDay ?? defaultAllDay);
  const [frequency, setFrequency] = useState<PrivateAppointmentDetails["frequency"]>(appointment?.frequency ?? "once");
  const [repeatUntil, setRepeatUntil] = useState(appointment?.repeatUntil ?? "");
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState("");

  const changeStart = (value: string) => {
    const next = value && allDay ? `${value}T00:00` : value;
    const previousStart = Date.parse(`${startsAt}Z`);
    const previousEnd = Date.parse(`${endsAt}Z`);
    const nextStart = Date.parse(`${next}Z`);
    if (Number.isFinite(nextStart) && (!endChanged || !endsAt || (allDay ? endsAt.slice(0, 10) < value : endsAt <= next))) {
      const offset = Number.isFinite(previousEnd - previousStart)
        ? Math.max(allDay ? 0 : 60_000, previousEnd - previousStart)
        : allDay ? 0 : 60 * 60_000;
      setEndsAt(new Date(nextStart + offset).toISOString().slice(0, 16));
    }
    setStartsAt(next);
  };

  const changeAllDay = (next: boolean) => {
    if (!next && startsAt && endsAt <= startsAt) {
      const start = Date.parse(`${startsAt}Z`);
      if (Number.isFinite(start)) setEndsAt(new Date(start + 60 * 60_000).toISOString().slice(0, 16));
    }
    setAllDay(next);
  };

  const finish = (message: string, saved?: { id: string; startsAt: string }) => {
    onSaved(saved);
    onClose();
    notify.success(message);
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setError("");
    const startValue = allDay ? `${startsAt.slice(0, 10)}T00:00` : startsAt;
    const endValue = allDay ? `${shiftDate(endsAt, 1)}T00:00` : endsAt;
    if (!title.trim() || !startsAt || !endsAt || startValue >= endValue) {
      setError("Bitte einen Titel und einen Zeitraum mit Ende nach dem Beginn angeben.");
      return;
    }
    if (frequency !== "once" && repeatUntil && repeatUntil < startsAt.slice(0, 10)) {
      setError("Der letzte Serientag muss am oder nach dem Beginn liegen.");
      return;
    }
    setBusy(true);
    try {
      if (!tenantId) throw new Error("Kein Mandant ausgewählt.");
      // Die SQL-Parameter akzeptieren NULL (neuer Termin, keine Wiederholung);
      // die generierten Typen führen sie ohne Nullable, deshalb der explizite Cast.
      const result = await supabase.rpc("save_private_calendar_appointment", {
        p_tenant_id: tenantId, p_id: (appointment?.id ?? null) as unknown as string,
        p_title: title.trim(), p_description: description.trim(), p_location: location.trim(),
        p_starts_at: startValue, p_ends_at: endValue, p_all_day: allDay,
        p_frequency: frequency,
        p_repeat_until: (frequency === "once" ? null : repeatUntil || null) as unknown as string,
      });
      if (result.error?.code === "42501") {
        setError("Private Termine kann nur der Abgeordnete im eigenen Kalender speichern.");
        return;
      }
      if (result.error || !result.data) throw result.error ?? new Error("Fehlende Termin-ID");
      finish("Privater Termin gespeichert", { id: result.data, startsAt: startValue });
    } catch {
      setError("Der private Termin konnte nicht gespeichert werden.");
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!appointment || busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await supabase.rpc("delete_private_calendar_appointment", { p_tenant_id: tenantId, p_id: appointment.id });
      if (result.error) throw result.error;
      finish("Privater Termin gelöscht");
    } catch {
      setError("Der private Termin konnte nicht gelöscht werden.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{appointment ? "Privaten Termin bearbeiten" : "Privaten Termin anlegen"}</DialogTitle>
          <DialogDescription>Dein Team sieht nur „Privater Termin“ und den blockierten Zeitraum. Uhrzeiten gelten in Berliner Zeit.</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={save}>
          <div className="space-y-1"><Label htmlFor="private-appointment-title">Titel</Label><Input id="private-appointment-title" required value={title} onChange={event => setTitle(event.target.value)} /></div>
          <div className="space-y-1"><Label htmlFor="private-appointment-location">Ort</Label><Input id="private-appointment-location" value={location} onChange={event => setLocation(event.target.value)} /></div>
          <div className="space-y-1"><Label htmlFor="private-appointment-description">Beschreibung</Label><Textarea id="private-appointment-description" value={description} onChange={event => setDescription(event.target.value)} /></div>
          <div className="flex items-center gap-2"><Checkbox id="private-appointment-all-day" checked={allDay} onCheckedChange={value => changeAllDay(value === true)} /><Label htmlFor="private-appointment-all-day">Ganztägig</Label></div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1"><Label htmlFor="private-appointment-start">Beginn</Label><Input id="private-appointment-start" required type={allDay ? "date" : "datetime-local"} value={allDay ? startsAt.slice(0, 10) : startsAt} onChange={event => changeStart(event.target.value)} /></div>
            <div className="space-y-1"><Label htmlFor="private-appointment-end">Ende</Label><Input id="private-appointment-end" required type={allDay ? "date" : "datetime-local"} value={allDay ? endsAt.slice(0, 10) : endsAt} onChange={event => { setEndChanged(true); setEndsAt(event.target.value && allDay ? `${event.target.value}T00:00` : event.target.value); }} /></div>
          </div>
          <div className="space-y-1">
            <Label htmlFor="private-appointment-frequency">Wiederholung</Label>
            <Select value={frequency} onValueChange={value => setFrequency(value as PrivateAppointmentDetails["frequency"])}>
              <SelectTrigger id="private-appointment-frequency"><SelectValue /></SelectTrigger>
              <SelectContent>{Object.entries(frequencyLabels).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          {frequency !== "once" && <div className="space-y-1"><Label htmlFor="private-appointment-until">Letzter Serientag (optional)</Label><Input id="private-appointment-until" type="date" min={startsAt.slice(0, 10)} value={repeatUntil} onChange={event => setRepeatUntil(event.target.value)} /></div>}
          {appointment && appointment.frequency !== "once" && <p className="text-sm text-muted-foreground">Änderungen gelten für die gesamte Serie.</p>}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            {appointment && <Button type="button" variant={confirmDelete ? "destructive" : "outline"} disabled={busy} onClick={() => confirmDelete ? void remove() : setConfirmDelete(true)}>{confirmDelete ? "Löschen bestätigen" : "Löschen"}</Button>}
            <Button type="submit" disabled={busy}>Speichern</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
