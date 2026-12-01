import { supabase } from "@/integrations/supabase/client";
import { notify } from "@/lib/notify";
import { resolveActionOutcome } from "@/features/notifications/actionOutcome";
import { debugConsole } from "@/utils/debugConsole";
import { format } from "date-fns";
import type { RecurrenceData, NewMeetingParticipant, AgendaItem, Meeting, MeetingTemplate } from "@/components/meetings/types";

interface AuthUser {
  id: string;
}

interface Tenant {
  id: string;
}

interface UseMeetingCreateDeps {
  user: AuthUser | null;
  currentTenant: Tenant | null;
  newMeeting: Meeting;
  newMeetingTime: string;
  newMeetingParticipants: NewMeetingParticipant[];
  newMeetingRecurrence: RecurrenceData;
  meetingTemplates: MeetingTemplate[];
  meetings: Meeting[];
  setMeetings: React.Dispatch<React.SetStateAction<Meeting[]>>;
  setSelectedMeeting: React.Dispatch<React.SetStateAction<Meeting | null>>;
  setAgendaItems: React.Dispatch<React.SetStateAction<AgendaItem[]>>;
  setIsNewMeetingOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setNewMeeting: React.Dispatch<React.SetStateAction<Meeting>>;
  setNewMeetingParticipants: React.Dispatch<React.SetStateAction<NewMeetingParticipant[]>>;
  setNewMeetingRecurrence: React.Dispatch<React.SetStateAction<RecurrenceData>>;
  loadAgendaItems: (meetingId: string) => Promise<void>;
  loadAndApplyCarryoverItems: (meetingId: string, templateId: string) => Promise<void>;
}

export function useMeetingCreate(deps: UseMeetingCreateDeps) {
  const {
    user, currentTenant, newMeeting, newMeetingTime, newMeetingParticipants,
    newMeetingRecurrence, meetingTemplates, meetings,
    setMeetings, setSelectedMeeting, setAgendaItems, setIsNewMeetingOpen,
    setNewMeeting, setNewMeetingParticipants, setNewMeetingRecurrence,
    loadAgendaItems, loadAndApplyCarryoverItems,
  } = deps;

  const createMeeting = async () => {
    if (!user) {
      notify.error("Meeting konnte nicht erstellt werden", {
        description: "Kein Benutzer gefunden. Bitte erneut anmelden.",
        category: "meetings",
      });
      return;
    }
    if (!newMeeting.title.trim()) {
      notify.error("Titel fehlt", {
        description: "Bitte einen Titel für das Meeting angeben.",
        category: "meetings",
      });
      return;
    }

    // Eine Fortschrittsmeldung für den gesamten Vorgang. Sie wird im selben
    // Hinweis zum Ergebnis, statt „Bitte warten“ stehen zu lassen und danach
    // Erfolg und Teilfehler als weitere Toasts zu stapeln.
    const progress = notify.progress("Meeting wird erstellt", {
      description: "Termin, Teilnehmende und Agenda werden angelegt.",
      category: "meetings",
    });
    const gaps: string[] = [];
    let followUps = 0;

    try {
      const insertData = {
        title: newMeeting.title, description: newMeeting.description || null,
        meeting_date: format(newMeeting.meeting_date, 'yyyy-MM-dd'), meeting_time: newMeetingTime,
        location: newMeeting.location || null, status: newMeeting.status, user_id: user.id,
        tenant_id: currentTenant?.id, template_id: newMeeting.template_id || null,
        is_public: newMeeting.is_public || false,
        recurrence_rule: newMeetingRecurrence.enabled ? JSON.parse(JSON.stringify(newMeetingRecurrence)) : null
      };

      const { data, error } = await supabase.from('meetings').insert([insertData]).select().single();
      if (error) throw error;

      // Create calendar appointment
      if (data.id && currentTenant?.id) {
        try {
          const meetingDateStr = format(newMeeting.meeting_date, 'yyyy-MM-dd');
          const localStartTime = new Date(`${meetingDateStr}T${newMeetingTime}:00`);
          const localEndTime = new Date(localStartTime.getTime() + 60 * 60 * 1000);
          const { error: appointmentError } = await supabase.from('appointments').insert([{
            title: newMeeting.title, description: newMeeting.description || null,
            location: newMeeting.location || null, start_time: localStartTime.toISOString(),
            end_time: localEndTime.toISOString(), category: 'meeting', status: 'planned',
            user_id: user.id, tenant_id: currentTenant.id, meeting_id: data.id
          }]);
          if (appointmentError) throw appointmentError;
        } catch (e) {
          debugConsole.error('Error creating appointment for meeting:', e);
          gaps.push("Kalendereintrag");
        }
      }

      // Add participants
      if (newMeetingParticipants.length > 0 && data.id) {
        const participantInserts = newMeetingParticipants.map(p => ({
          meeting_id: data.id, user_id: p.userId, role: p.role, status: 'pending'
        }));
        const { error: participantError } = await supabase.from('meeting_participants').insert(participantInserts);
        if (participantError) {
          debugConsole.error('Error adding meeting participants:', participantError);
          gaps.push("Teilnehmende");
        }
      }

      const newMeetingWithDate = { ...data, meeting_date: new Date(data.meeting_date) };
      setMeetings([newMeetingWithDate, ...meetings]);
      setSelectedMeeting(newMeetingWithDate);
      setAgendaItems([]);

      // Auto-create future recurring meetings
      if (newMeetingRecurrence.enabled && newMeeting.template_id) {
        try {
          const template = meetingTemplates.find(t => t.id === newMeeting.template_id);
          const autoCreateCount = template?.auto_create_count || 3;
          const { count: existingCount } = await supabase
            .from('meetings').select('id', { count: 'exact', head: true })
            .eq('template_id', newMeeting.template_id).eq('status', 'planned')
            .gte('meeting_date', format(new Date(), 'yyyy-MM-dd'));
          const toCreate = autoCreateCount - (existingCount || 1);

          if (toCreate > 0) {
            const futureDates: Date[] = [];
            let currentDate = new Date(newMeeting.meeting_date);
            for (let i = 0; i < toCreate; i++) {
              switch (newMeetingRecurrence.frequency) {
                case 'daily': currentDate = new Date(currentDate); currentDate.setDate(currentDate.getDate() + newMeetingRecurrence.interval); break;
                case 'weekly': currentDate = new Date(currentDate); currentDate.setDate(currentDate.getDate() + (7 * newMeetingRecurrence.interval)); break;
                case 'monthly': currentDate = new Date(currentDate); currentDate.setMonth(currentDate.getMonth() + newMeetingRecurrence.interval); break;
                case 'yearly': currentDate = new Date(currentDate); currentDate.setFullYear(currentDate.getFullYear() + newMeetingRecurrence.interval); break;
              }
              futureDates.push(new Date(currentDate));
            }
            for (const futureDate of futureDates) {
              const { data: futureMeeting, error: futureError } = await supabase
                .from('meetings').insert([{
                  title: newMeeting.title, description: newMeeting.description || null,
                  meeting_date: format(futureDate, 'yyyy-MM-dd'), location: newMeeting.location || null,
                  status: 'planned', user_id: user.id, tenant_id: currentTenant?.id,
                  template_id: newMeeting.template_id, recurrence_rule: JSON.parse(JSON.stringify(newMeetingRecurrence))
                }]).select().single();
              if (!futureError && futureMeeting?.id && newMeetingParticipants.length > 0) {
                await supabase.from('meeting_participants').insert(
                  newMeetingParticipants.map(p => ({ meeting_id: futureMeeting.id, user_id: p.userId, role: p.role, status: 'pending' }))
                );
              }
            }
            followUps = toCreate;
          }
        } catch (e) {
          debugConsole.error('Error creating recurring meetings:', e);
          gaps.push("Folgetermine");
        }
      }

      // Load agenda and apply carryover
      try {
        await loadAgendaItems(data.id);
      } catch (e) {
        debugConsole.error('Error loading agenda items for new meeting:', e);
        gaps.push("Agenda");
      }

      if (data.template_id) {
        try {
          await loadAndApplyCarryoverItems(data.id, data.template_id);
        } catch (e) {
          debugConsole.error('Error applying carryover items for new meeting:', e);
          gaps.push("Übertragspunkte");
        }
      }

      if (currentTenant && user) {
        try {
          const { data: allMeetings, error: reloadError } = await supabase
            .from('meetings').select('*').eq('tenant_id', currentTenant.id).eq('user_id', user.id)
            .neq('status', 'archived').order('meeting_date', { ascending: false });
          if (reloadError) throw reloadError;
          if (allMeetings) setMeetings(allMeetings.map((m: Record<string, any>) => ({ ...m, meeting_date: new Date(m.meeting_date) })));
        } catch (e) {
          debugConsole.error('Error reloading meetings after create:', e);
          gaps.push("Meetingliste");
        }
      }

      setIsNewMeetingOpen(false);
      setNewMeeting({ title: "", description: "", meeting_date: new Date(), location: "", status: "planned", is_public: false });
      setNewMeetingParticipants([]);
      setNewMeetingRecurrence({ enabled: false, frequency: 'weekly', interval: 1, weekdays: [] });

      // Ein Ergebnis-Toast für den gesamten Vorgang: Erfolg mit Zusatzangaben
      // oder eine Warnung, die die nicht übernommenen Teile benennt.
      const outcome = resolveActionOutcome({
        successTitle: "Meeting erstellt",
        warningTitle: "Meeting erstellt – mit Lücken",
        gaps,
        details: followUps > 0 ? `${followUps} Folgetermin(e) angelegt.` : "",
        fallbackDescription: data.template_id
          ? "Agenda aus der Vorlage übernommen."
          : "Das Meeting ist angelegt.",
      });

      if (outcome.severity === "warning") {
        notify.warning(outcome.title, {
          id: progress.id,
          description: outcome.description,
          category: "meetings",
        });
      } else {
        progress.success(outcome.title, { description: outcome.description });
      }
    } catch (error: unknown) {
      debugConsole.error('Error creating meeting:', error);
      progress.error("Meeting konnte nicht erstellt werden", {
        description: "Bitte erneut versuchen. Es wurde kein Meeting angelegt.",
        category: "meetings",
      });
    }
  };

  return { createMeeting };
}
