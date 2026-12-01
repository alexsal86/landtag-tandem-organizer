import { useEffect, useId, useRef, useState } from "react";
import { MessageSquare } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { notify } from "@/lib/notify";
import { readOfficeFeedbackDraft, writeOfficeFeedbackDraft } from "@/features/appointments/briefing/officeFeedbackDraft";
import { useOfficeFeedbackDrafts } from "@/features/appointments/briefing/useOfficeFeedbackDrafts";

export function RunningAppointmentFeedback({ draftKey }: { draftKey: string }) {
  const panel = useId();
  const store = useOfficeFeedbackDrafts();
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState(() => readOfficeFeedbackDraft(draftKey));
  const [draft, setDraft] = useState(saved);
  const dirty = useRef(false);

  // Ein auf einem anderen Gerät gespeicherter Entwurf wird übernommen, solange
  // hier noch nicht getippt wurde.
  useEffect(() => {
    if (dirty.current) return;
    const remote = store.drafts[draftKey];
    if (remote === undefined) return;
    setSaved(remote);
    setDraft(remote);
  }, [store.drafts, draftKey]);

  const save = async () => {
    const value = draft.trim();
    try {
      writeOfficeFeedbackDraft(draftKey, value);
    } catch {
      // Storage kann deaktiviert sein; die Datenbank bleibt.
    }
    try {
      await store.save(draftKey, value);
      notify.success(value ? "Entwurf gespeichert – auf allen deinen Geräten." : "Entwurf entfernt.");
    } catch {
      notify.error("Entwurf nur in diesem Browser gespeichert.", {
        description: "Die geräteübergreifende Ablage ist derzeit nicht erreichbar; dein Text bleibt lokal erhalten.",
      });
    }
    setSaved(value);
    setOpen(false);
  };

  return <div className="space-y-2">
    <Button type="button" className="bg-[#38761c] text-white hover:bg-[#2b5e15]" aria-expanded={open} aria-controls={open ? panel : undefined}
      onClick={() => {
        if (!open) {
          dirty.current = false;
          setDraft(store.drafts[draftKey] ?? saved);
        }
        setOpen(!open);
      }}>
      <MessageSquare aria-hidden="true" />{saved ? "Rückmeldung bearbeiten" : "Rückmeldung hinterlegen"}
    </Button>
    {open && <form id={panel} className="space-y-2" onSubmit={event => {
      event.preventDefault();
      void save();
    }}>
      <Textarea autoFocus aria-label="Rückmeldung zum laufenden Termin" placeholder="Was soll das Büro wissen?"
        rows={3} maxLength={12000} value={draft} onChange={event => {
          dirty.current = true;
          setDraft(event.target.value);
        }} />
      <p className="text-xs text-muted-foreground">
        Der Entwurf ist privat, wird mit deinen Geräten synchronisiert und erst beim Senden an das Büro übermittelt.
        Danach kannst du ihn unter „Rückmeldung ans Büro“ absenden.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={!draft.trim() && !saved}>Entwurf speichern</Button>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Abbrechen</Button>
      </div>
    </form>}
  </div>;
}
