import { useQuery, useQueryClient } from "@tanstack/react-query";
import { DeputyFocusEditor } from "@/features/appointments/components/DashboardFocusContentFields";
import { useTravelEstimate } from "@/features/appointments/components/useTravelEstimate";
import { focusSettingsColumns, maxDepartureBufferMinutes, type DashboardFocusContent } from "@/features/appointments/dashboardFocus";
import { departureBufferChoices, useDepartureBufferPreference } from "@/features/appointments/departureBuffer";
import { focusSuggestions } from "@/features/appointments/focusSuggestions";
import { useFocusSuggestionSources } from "@/features/appointments/components/useFocusSuggestionSources";
import { useTenant } from "@/hooks/useTenant";
import { Link } from "react-router-dom";
import { caseSourceHref } from "@/features/cases/items/appointmentLink";
import { AppointmentContactCards } from "./AppointmentContactCards";
import React, { useState, useEffect } from "react";
import { debugConsole } from '@/utils/debugConsole';
import { X, Edit, Trash2, MapPin, Clock, Users, Calendar as CalendarIcon, Save, Mail, UserPlus, Check, XIcon, ListTodo, CheckCircle2, FileText, CheckSquare, Megaphone, MessageSquare } from "lucide-react";
import { format, isSameDay } from "date-fns";
import { shiftEndWithStart } from "@/features/appointments/change-alerts/changeModel";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CalendarEvent } from "./types";
import { supabase } from "@/integrations/supabase/client";
import { formatEventDisplay } from "@/lib/timeUtils";
import { GuestManager } from "@/features/appointments/components/GuestManager";
import { TimePickerCombobox } from "@/components/ui/time-picker-combobox";
import { TravelModeSelect } from "./TravelTimeBridge";
import { normalizeTravelMode, travelModeLabels } from "@/features/appointments/travelMode";
import { RichTextDisplay } from "@/components/ui/RichTextDisplay";
import { notify } from "@/lib/notify";
import { AppointmentBriefingStatusCard } from "@/features/appointments/briefing/AppointmentBriefingStatusCard";
import { canDecide } from "@/features/appointment-requests/logic";
import { invitationGuestKey, selectNewGuestEmails } from "@/features/appointments/invitations/invitationRules";
import { useResolvedUserRole } from "@/hooks/useResolvedUserRole";
import {
  getEventTypeColor,
  getEventTypeLabel,
  getPriorityColor,
  getPriorityLabel,
  getGuestStatusColor,
  getGuestStatusText,
  getFeedbackStatusLabel,
  getFeedbackStatusColor,
} from "./appointmentLabels";
import { fetchAppointmentFeedback, fetchAppointmentGuests } from "./appointmentQueries";
import { planningCreatePath, socialPostPath } from "./appointmentNavigation";

interface AppointmentDetailsSidebarProps {
  appointment: CalendarEvent | null;
  open: boolean;
  onClose: () => void;
  onUpdate: () => void;
}

export function AppointmentDetailsSidebar({ 
  appointment, 
  open, 
  onClose,
  onUpdate 
}: AppointmentDetailsSidebarProps) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { currentTenant } = useTenant();
  const { role: resolvedRole } = useResolvedUserRole();
  // Der persönliche Standard ist hier direkt änderbar, nicht nur in den Einstellungen.
  const [departureBufferDefault, setDepartureBufferDefault] = useDepartureBufferPreference();
  const isFocusAppointment = Boolean(appointment?.id
    && !appointment.id.startsWith("blocked-") && !appointment.id.startsWith("external-")
    && appointment.id !== "no-id");
  const reportedChange = appointment?.reportedChange;
  const reportedStart = reportedChange?.newStartTime ? new Date(reportedChange.newStartTime) : null;
  const reportedEndIso = reportedStart && appointment
    ? shiftEndWithStart(appointment.date.toISOString(), appointment.endTime?.toISOString(), reportedStart.toISOString())
    : null;
  const reportedEnd = reportedEndIso ? new Date(reportedEndIso) : null;
  const reportedLocation = reportedChange?.newLocation?.trim() || null;
  const [isDeleting, setIsDeleting] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [focusEdits, setFocusEdits] = useState<DashboardFocusContent & {
    dashboard_contact_id?: string | null; dashboard_focus?: string | null; travel_minutes?: number | null;
    departure_buffer_minutes?: number | null; travel_mode?: string | null;
  }>({});
  const focusSettings = useQuery({
    queryKey: ["calendar-focus-settings", currentTenant?.id, appointment?.id],
    enabled: open && isFocusAppointment && !!currentTenant?.id,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.from("appointments").select(`${focusSettingsColumns},briefing_status`)
        .eq("tenant_id", currentTenant!.id).eq("id", appointment!.id).maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const focusSuggestionSources = useFocusSuggestionSources(
    open && isEditing && appointment && !appointment.id.startsWith("external-") ? appointment.id : null,
  );
  const focusValues = { ...focusSettings.data, ...focusEdits };
  const focusTravel = useTravelEstimate(open && isEditing ? appointment?.location : null);
  const focusProposals = focusSuggestions({
    linkedContacts: focusSuggestionSources.contacts,
    preparation: focusSuggestionSources.preparation,
    travelEstimate: focusTravel.estimate,
    current: {
      dashboard_contact_id: focusValues.dashboard_contact_id ?? null,
      dashboard_contribution: focusValues.dashboard_contribution ?? null,
      dashboard_contribution_minutes: focusValues.dashboard_contribution_minutes ?? null,
      travel_minutes: focusValues.travel_minutes ?? null,
    },
  });
  const [appointmentCategories, setAppointmentCategories] = useState<Array<{ name: string; label: string; color: string | null }>>([]);
  const [guests, setGuests] = useState<Array<{
    id: string;
    name: string;
    email: string;
    status: string;
    responded_at?: string | null;
    response_note?: string | null;
  }>>([]);
  const [isLoadingGuests, setIsLoadingGuests] = useState(false);
  const [isSendingInvitations, setIsSendingInvitations] = useState(false);
  // E-Mail-Adressen der Gäste beim Öffnen der Bearbeitung, um neue Gäste zu erkennen.
  const [guestEmailsAtEdit, setGuestEmailsAtEdit] = useState<string[]>([]);
  const [feedback, setFeedback] = useState<{
    id: string;
    feedback_status: 'pending' | 'completed' | 'skipped';
    notes: string | null;
    completed_at: string | null;
    has_documents: boolean;
    has_tasks: boolean;
  } | null>(null);
  const [editData, setEditData] = useState({
    title: "",
    description: "",
    location: "",
    priority: "medium" as CalendarEvent["priority"],
    category: "meeting" as CalendarEvent["type"],
    date: "",
    startTime: "",
    endTime: ""
  });

  useEffect(() => {
    const fetchCategories = async () => {
      const { data: categoriesData, error } = await supabase
        .from('appointment_categories')
        .select('name, label, color')
        .eq('is_active', true)
        .order('order_index');
      
      if (!error && categoriesData) {
        setAppointmentCategories(categoriesData);
      }
    };

    fetchCategories();
  }, []);

  useEffect(() => {
    if (appointment && appointment.id && !appointment.id.startsWith('blocked-')) {
      fetchGuests();
      fetchFeedback();
    }
  }, [appointment]);

  const fetchGuests = async () => {
    if (!appointment || !appointment.id || appointment.id.startsWith('blocked-')) return;

    setIsLoadingGuests(true);
    try {
      setGuests(await fetchAppointmentGuests(appointment.id));
    } catch (error) {
      debugConsole.error('Error fetching guests:', error);
    } finally {
      setIsLoadingGuests(false);
    }
  };

  const fetchFeedback = async () => {
    if (!appointment || !appointment.id || appointment.id.startsWith('blocked-')) return;

    try {
      setFeedback(await fetchAppointmentFeedback(appointment.id));
    } catch (error) {
      debugConsole.error('Error fetching feedback:', error);
    }
  };

  const sendInvitations = async () => {
    if (!appointment || !appointment.id || !guests.length || appointment.id.startsWith('blocked-')) {
      return;
    }
    setIsSendingInvitations(true);
    try {
      const { data, error } = await supabase.functions.invoke('send-appointment-invitation', {
        body: { 
          appointmentId: appointment.id,
          sendToAll: true 
        }
      });

      if (error) throw error;

      // Zeitstempel und SEQUENCE setzt die Function selbst.
      notify.success("Einladungen versendet", {
        description: `${guests.length} Einladung(en) wurden erfolgreich versendet.`
      
});

      onUpdate();
      fetchGuests();
    } catch (error) {
      debugConsole.error('Error sending invitations:', error);
      notify.error("Fehler", {
        description: `Die Einladungen konnten nicht versendet werden: ${error instanceof Error ? error.message : 'Unbekannter Fehler'}`
});
    } finally {
      setIsSendingInvitations(false);
    }
  };

  const handleEdit = () => {
    if (!appointment) return;
    
    // Calculate end time from start time and duration
    let endTime = "";
    if (appointment.endTime) {
      endTime = appointment.endTime.toTimeString().slice(0, 5);
    } else if (appointment.duration) {
      const [hours, minutes] = appointment.time.split(':').map(Number);
      const durationMinutes = parseInt(appointment.duration.replace(/\D/g, ''));
      const endTotalMinutes = hours * 60 + minutes + durationMinutes;
      const endHours = Math.floor(endTotalMinutes / 60);
      const endMinutes = endTotalMinutes % 60;
      endTime = `${endHours.toString().padStart(2, '0')}:${endMinutes.toString().padStart(2, '0')}`;
    }
    
    setEditData({
      title: appointment.title,
      description: appointment.description || "", // Use appointment description
      location: appointment.location || "",
      priority: appointment.priority,
      category: appointment.type, // Map type to category
      date: appointment.date.toISOString().split('T')[0],
      startTime: appointment.time,
      endTime: endTime
    });
    setFocusEdits({});
    setGuestEmailsAtEdit(guests.map(guest => invitationGuestKey(guest.email)));
    setIsEditing(true);
  };

  const handlePlanningCreate = () => {
    if (!appointment) return;
    navigate(planningCreatePath(appointment));
  };

  const handleSocialPostCreate = (mode: "announcement" | "recap") => {
    if (!appointment) return;
    navigate(socialPostPath(appointment, mode));
  };

  const handleSave = async () => {
    if (!appointment || !appointment.id || appointment.id.startsWith('blocked-')) return;
    
    try {
      // Calculate new start and end times
      const [startHours, startMinutes] = editData.startTime.split(':').map(Number);
      const [endHours, endMinutes] = editData.endTime.split(':').map(Number);
      
      const startTime = new Date(editData.date);
      startTime.setHours(startHours, startMinutes, 0, 0);
      
      const endTime = new Date(editData.date);
      endTime.setHours(endHours, endMinutes, 0, 0);

      const { error } = await supabase
        .from('appointments')
        .update({
          title: editData.title,
          description: editData.description || null,
          location: editData.location || null,
          priority: editData.priority,
          category: editData.category,
          start_time: startTime.toISOString(),
          end_time: endTime.toISOString(),
          ...focusEdits,
        })
        .eq('id', appointment.id);

      if (error) {
        throw error;
      }

      // Gäste angleichen statt löschen und neu anlegen: bestehende Einträge
      // behalten Token, Antwortlink und RSVP-Status (Upsert auf
      // appointment_id + lower(email)), entfernte Gäste werden gelöscht.
      if (guests.length > 0 || guestEmailsAtEdit.length > 0) {
        const { error: guestsError } = await supabase.rpc('upsert_appointment_guests', {
          _appointment_id: appointment.id,
          _guests: guests.map(guest => ({ name: guest.name, email: guest.email })),
        });

        if (guestsError) {
          debugConsole.error('Error saving guests:', guestsError);
        } else {
          // Gespeicherte Gäste inkl. Token und Antwortstatus übernehmen.
          const { data: savedGuests } = await supabase
            .from('appointment_guests')
            .select('id, name, email, status, responded_at, response_note')
            .eq('appointment_id', appointment.id)
            .order('name');

          if (savedGuests) {
            setGuests(savedGuests);
          }

          // Neue Gäste werden gezielt angeschrieben; die Function sendet ein
          // Update ausschließlich bei echter Zeit-/Ortsänderung (SEQUENCE).
          const newGuestIds = selectNewGuestEmails(guestEmailsAtEdit, savedGuests ?? guests)
            .map(email => savedGuests?.find(guest => invitationGuestKey(guest.email) === email)?.id)
            .filter((id): id is string => Boolean(id));

          try {
            const { data: invitationResult, error: invitationError } = await supabase.functions.invoke('send-appointment-invitation', {
              body: {
                appointmentId: appointment.id,
                reason: 'update',
                guestIds: newGuestIds,
              }
            });

            if (invitationError) {
              debugConsole.error('Error sending invitations:', invitationError);
              notify.error("Warnung", {
                description: "Gäste wurden gespeichert, aber Einladungen konnten nicht versendet werden."
});
            } else if (!invitationResult?.skipped) {
              notify.success("Einladungen versendet", {
                description: invitationResult?.message || `Einladungen wurden an ${newGuestIds.length || guests.length} Gäste versendet.`
              
});
            }
          } catch (error) {
            debugConsole.error('Error sending invitations:', error);
            notify.error("Warnung", {
              description: "Gäste wurden gespeichert, aber Einladungen konnten nicht versendet werden."
});
          }
        }
      }

      notify.success("Termin aktualisiert", {
        description: "Die Änderungen wurden erfolgreich gespeichert."
      
});
      
      void qc.invalidateQueries({ queryKey: ["calendar-focus-settings", currentTenant?.id, appointment.id] });
      void qc.invalidateQueries({ queryKey: ["appointment-briefing", "dashboard-focus-status"] });
      void qc.invalidateQueries({ queryKey: ["appointment-briefing", "dashboard-focus"] });
      void qc.invalidateQueries({ queryKey: ["dashboard-rpc-data"] });
      setIsEditing(false);
      onUpdate();
    } catch (error) {
      debugConsole.error('Error updating appointment:', error);
      notify.error("Fehler", {
        description: "Der Termin konnte nicht aktualisiert werden."
});
    }
  };

  // Löschen ohne Absage: nur nach ausdrücklicher Rückfrage im Fehler-Toast.
  const deleteAppointmentWithoutNotice = async (appointmentId: string) => {
    setIsDeleting(true);
    try {
      const { error } = await supabase
        .from('appointments')
        .delete()
        .eq('id', appointmentId);

      if (error) throw error;

      notify.success("Termin gelöscht", {
        description: "Der Termin wurde ohne Absage an die Gäste gelöscht."
      });

      onUpdate();
      onClose();
    } catch (error) {
      debugConsole.error('Error deleting appointment:', error);
      notify.error("Fehler", {
        description: "Der Termin konnte nicht gelöscht werden."
      });
    } finally {
      setIsDeleting(false);
    }
  };

  const handleDelete = async () => {
    if (!appointment || isDeleting) return;
    
    setIsDeleting(true);
    try {
      // Don't delete blocked appointments (they come from event planning)
      if (!appointment.id || appointment.id.startsWith('blocked-')) {
        notify.error("Warnung", {
          description: "Geplante Termine können nicht direkt gelöscht werden."
});
        return;
      }

      // Absage an dieselbe Kalender-UID senden, solange die Gäste noch existieren.
      // Schlägt der Versand fehl, bleibt der Termin bestehen – sonst würden die
      // Gäste ohne Absage verschwinden. Ohne Absage löschen nur nach Rückfrage.
      const appointmentId = appointment.id;
      const { error: cancelError } = await supabase.functions.invoke('send-appointment-invitation', {
        body: { appointmentId, reason: 'cancel' }
      });
      if (cancelError) {
        debugConsole.error('Error sending cancellation:', cancelError);
        notify.error("Absage nicht versendet – Termin bleibt bestehen", {
          description: "Die Absage an die eingeladenen Gäste konnte nicht versendet werden. Der Termin wurde deshalb nicht gelöscht. Bitte erneut versuchen.",
          duration: 12000,
          action: {
            label: "Trotzdem löschen",
            onClick: () => { void deleteAppointmentWithoutNotice(appointmentId); }
          }
        });
        return;
      }

      const { error } = await supabase
        .from('appointments')
        .delete()
        .eq('id', appointment.id);

      if (error) {
        throw error;
      }

      notify.success("Termin gelöscht", {
        description: "Der Termin wurde erfolgreich gelöscht."
      
});
      
      onUpdate();
      onClose();
    } catch (error) {
      debugConsole.error('Error deleting appointment:', error);
      notify.error("Fehler", {
        description: "Der Termin konnte nicht gelöscht werden."
});
    } finally {
      setIsDeleting(false);
    }
  };

  const getGuestStatusIcon = (status: string) => {
    switch (status) {
      case "confirmed":
        return <Check className="h-3 w-3" />;
      case "declined":
        return <XIcon className="h-3 w-3" />;
      case "invited":
        return <Mail className="h-3 w-3" />;
      default:
        return null;
    }
  };

  if (!appointment || !open) return null;

  return (
    <div className="h-full flex flex-col overflow-hidden bg-background border-l border-border">
      {/* Header */}
      <div className="flex items-center justify-between p-4 border-b border-border shrink-0">
        <h2 className="text-lg font-semibold">Termindetails</h2>
        <Button
          variant="ghost"
          size="icon"
          onClick={onClose}
          className="h-7 w-7"
        >
          <X className="h-4 w-4" />
        </Button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-6">
          {/* Title and Type */}
          <div>
            {isEditing ? (
              <div className="space-y-3">
                <Input
                  value={editData.title}
                  onChange={(e) => setEditData({...editData, title: e.target.value})}
                  placeholder="Titel"
                  className="text-xl font-semibold"
                />
                <Select value={editData.priority} onValueChange={(value: CalendarEvent["priority"]) => setEditData({...editData, priority: value})}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="low">Niedrig</SelectItem>
                    <SelectItem value="medium">Mittel</SelectItem>
                    <SelectItem value="high">Hoch</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            ) : (
              <>
                <h2 className="text-2xl font-semibold mb-2">{appointment.title}</h2>
                <div className="flex gap-2">
                  <Badge className={getEventTypeColor(appointment.type)}>
                    {getEventTypeLabel(appointment.type, appointmentCategories)}
                  </Badge>
                  <Badge className={getPriorityColor(appointment.priority)}>
                    Priorität: {getPriorityLabel(appointment.priority)}
                  </Badge>
                </div>
              </>
            )}
          </div>

          {/* Briefing */}
          {appointment.id && !appointment.id.startsWith('blocked-') && !appointment.id.startsWith('external-') && appointment.id !== 'no-id' && (
            <AppointmentBriefingStatusCard
              appointmentId={appointment.id}
              title={appointment.title}
              isDecider={canDecide(resolvedRole)}
              startTime={(() => {
                const d = new Date(appointment.date);
                const [h, m] = (appointment.time || "09:00").split(":").map(Number);
                if (!Number.isNaN(h)) d.setHours(h, Number.isNaN(m) ? 0 : m, 0, 0);
                return d.toISOString();
              })()}
            />
          )}

          {/* Time Information */}
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <CalendarIcon className="h-5 w-5 text-muted-foreground" />
              <div className="flex-1">
                <div className="font-medium">Datum</div>
                {isEditing ? (
                  <Input
                    type="date"
                    value={editData.date}
                    onChange={(e) => setEditData({...editData, date: e.target.value})}
                    className="mt-1"
                  />
                ) : (
                  <>
                    <div className="font-medium">
                      {appointment.date?.toLocaleDateString('de-DE', {
                        weekday: 'long',
                        year: 'numeric',
                        month: 'long',
                        day: 'numeric'
                      })}
                    </div>
                    <div className="text-sm text-muted-foreground">
                      {appointment.date?.toDateString()}
                    </div>
                  </>
                )}
              </div>
            </div>

            <div className="flex items-center gap-3">
              <Clock className="h-5 w-5 text-muted-foreground" />
              <div className="flex-1">
                <div className="font-medium">{appointment.is_all_day ? "Ganztägig" : "Uhrzeit"}</div>
                {isEditing ? (
                  <div className="space-y-2 mt-1">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-xs text-muted-foreground">Startzeit</label>
                        <TimePickerCombobox
                          value={editData.startTime}
                          onChange={(value) => setEditData({...editData, startTime: value})}
                        />
                      </div>
                      <div>
                        <label className="text-xs text-muted-foreground">Endzeit</label>
                        <TimePickerCombobox
                          value={editData.endTime}
                          onChange={(value) => setEditData({...editData, endTime: value})}
                        />
                      </div>
                    </div>
                    {editData.startTime && editData.endTime && (
                      <div className="text-xs text-muted-foreground">
                        Dauer: {(() => {
                          const [startHours, startMinutes] = editData.startTime.split(':').map(Number);
                          const [endHours, endMinutes] = editData.endTime.split(':').map(Number);
                          const startTotalMinutes = startHours * 60 + startMinutes;
                          const endTotalMinutes = endHours * 60 + endMinutes;
                          const durationMinutes = endTotalMinutes - startTotalMinutes;
                          
                          if (durationMinutes <= 0) return "Ungültige Zeitspanne";
                          
                          const hours = Math.floor(durationMinutes / 60);
                          const minutes = durationMinutes % 60;
                          return hours > 0 ? `${hours} Std. ${minutes} Min.` : `${minutes} Min.`;
                        })()}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="text-sm text-muted-foreground">
                    {appointment.is_all_day ? (
                      appointment.endTime ? (
                        `${appointment.date?.toLocaleDateString('de-DE')} - ${appointment.endTime?.toLocaleDateString('de-DE')}`
                      ) : (
                        appointment.date?.toLocaleDateString('de-DE')
                      )
                    ) : reportedStart ? (
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-baseline gap-1.5">
                          <span className="text-muted-foreground line-through decoration-destructive/70 decoration-2">{appointment.time}</span>
                          <span className="font-medium text-destructive">{format(reportedStart, "HH:mm")}</span>
                          {reportedEnd && (
                            <>
                              <span className="text-muted-foreground">–</span>
                              <span className="text-muted-foreground line-through decoration-destructive/70 decoration-2">{format(appointment.endTime ?? appointment.date, "HH:mm")}</span>
                              <span className="font-medium text-destructive">{format(reportedEnd, isSameDay(reportedStart, reportedEnd) ? "HH:mm" : "d.MM. HH:mm")}</span>
                            </>
                          )}
                        </div>
                        <p className="text-caption text-destructive/90">
                          Vom Büro gemeldet{!isSameDay(reportedStart, appointment.date) ? ` · neuer Tag: ${format(reportedStart, "d. MMMM yyyy")}` : ""}
                        </p>
                      </div>
                    ) : (
                      formatEventDisplay(appointment)
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          {isFocusAppointment && !appointment.is_all_day && (
            <div className="flex items-start gap-3">
              <Clock className="h-5 w-5 text-muted-foreground mt-0.5" />
              <div className="min-w-0 flex-1">
                <div className="font-medium">Abfahrtspuffer</div>
                {isEditing ? <>
                  <Input
                    id="calendar-departure-buffer"
                    type="number"
                    min={0}
                    max={maxDepartureBufferMinutes}
                    step={1}
                    className="mt-1 max-w-[10rem]"
                    value={focusValues.departure_buffer_minutes ?? ""}
                    placeholder={`Standard: ${departureBufferDefault}`}
                    disabled={focusSettings.isLoading}
                    onChange={event => {
                      const minutes = event.target.valueAsNumber;
                      if (event.target.value === "" || Number.isInteger(minutes) && minutes >= 0 && minutes <= maxDepartureBufferMinutes) {
                        setFocusEdits(previous => ({
                          ...previous,
                          departure_buffer_minutes: event.target.value === "" ? null : minutes,
                        }));
                      }
                    }}
                  />
                  <p className="mt-1 text-xs text-muted-foreground">
                    Zusätzliche Minuten vor der Abfahrt. Leer = persönlicher Standard ({departureBufferDefault} Min.).
                  </p>
                  <div className="mt-3">
                    <label htmlFor="calendar-departure-buffer-default" className="text-xs font-medium text-muted-foreground">
                      Persönlicher Standard für alle Termine
                    </label>
                    <select
                      id="calendar-departure-buffer-default"
                      className="mt-1 block h-9 w-full max-w-[10rem] rounded-md border bg-background px-2 text-sm"
                      value={departureBufferDefault}
                      onChange={event => setDepartureBufferDefault(Number(event.target.value))}
                    >
                      {departureBufferChoices(departureBufferDefault).map(minutes => (
                        <option key={minutes} value={minutes}>{minutes} Min.</option>
                      ))}
                    </select>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Gilt sofort für Dashboard und Vorschau; die Angabe am Termin oben hat Vorrang.
                    </p>
                  </div>
                  <div className="mt-3">
                    <label className="text-xs font-medium text-muted-foreground">Verkehrsmittel</label>
                    <div className="mt-1">
                      <TravelModeSelect
                        value={normalizeTravelMode(focusValues.travel_mode)}
                        onChange={mode => setFocusEdits(previous => ({ ...previous, travel_mode: mode }))}
                      />
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Auto oder Bahn; gilt für die Fahrtzeit-Brücke und den Abfahrtspuffer.
                    </p>
                  </div>
                </> : <p className="text-sm text-muted-foreground">
                  {focusSettings.isLoading ? "Wird geladen…"
                    : focusSettings.isError ? "Abfahrtspuffer konnte nicht geladen werden."
                      : focusValues.departure_buffer_minutes != null
                        ? `${focusValues.departure_buffer_minutes} Minuten zusätzlich zur Fahrtzeit`
                        : `Persönlicher Standard: ${departureBufferDefault} Minuten`}
                </p>}
                {!isEditing && <p className="mt-0.5 text-xs text-muted-foreground">
                  Verkehrsmittel: {travelModeLabels[normalizeTravelMode(focusValues.travel_mode)]} · In „Bearbeiten“ sind Terminangabe, Verkehrsmittel und persönlicher Standard direkt hier änderbar.
                </p>}
              </div>
            </div>
          )}

          <AppointmentContactCards key={appointment._originalId ?? appointment.id} appointmentId={appointment._originalId ?? appointment.id} />

          {/* Location */}
          <div className="flex items-start gap-3">
            <MapPin className="h-5 w-5 text-muted-foreground mt-0.5" />
            <div className="flex-1">
              <div className="font-medium">Ort</div>
              {isEditing ? (
                <Input
                  value={editData.location}
                  onChange={(e) => setEditData({...editData, location: e.target.value})}
                  placeholder="Ort eingeben"
                  className="mt-1"
                />
              ) : (
                <div className="text-sm text-muted-foreground">
                  {reportedLocation ? (
                    <div className="flex flex-wrap items-baseline gap-1.5">
                      <span className="line-through decoration-destructive/70 decoration-2">{appointment.location || "Kein Ort angegeben"}</span>
                      <span className="font-medium text-destructive">{reportedLocation}</span>
                    </div>
                  ) : appointment.location ? (
                    appointment.location.startsWith?.("Digital") ? (
                      <div className="space-y-1">
                        <div className="font-medium text-palette-blue">🔗 Online-Meeting</div>
                        <div className="text-xs">{appointment.location.replace("Digital - ", "")}</div>
                      </div>
                    ) : (
                      appointment.location
                    )
                  ) : (
                    "Kein Ort angegeben"
                  )}
                </div>
              )}
            </div>
          </div>

          {!isEditing && !!appointment.reportedChange?.notes.length && (
            <div className="flex flex-wrap gap-1.5 pl-8">
              {appointment.reportedChange.notes.map((note, index) => (
                <span key={`${note}-${index}`} className="inline-flex items-center gap-1 rounded-pill bg-palette-amber/15 px-2 py-0.5 text-caption text-palette-amber">
                  <MessageSquare className="h-3 w-3" aria-hidden="true" />
                  {note}
                </span>
              ))}
            </div>
          )}

          {caseSourceHref(appointment.description) && (
            <Link to={caseSourceHref(appointment.description)!} className="inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline">
              Zum verknüpften Vorgang →
            </Link>
          )}

          {isEditing && focusSettings.data && !appointment.is_all_day && (
            <DeputyFocusEditor value={focusValues} suggestions={focusProposals}
              briefingReady={["approved", "completed"].includes(focusSettings.data?.briefing_status ?? "")}
              preparation={focusSuggestionSources.preparation}
              appointment={appointment && {
                title: appointment.title,
                start_time: appointment.date.toISOString(),
                end_time: appointment.endTime?.toISOString() ?? null,
                location: appointment.location ?? null,
                category: null,
                is_all_day: !!appointment.is_all_day,
              }}
              onChange={patch => setFocusEdits(previous => ({ ...previous, ...patch }))} />
          )}

          {/* Description */}
          <div className="flex items-start gap-3">
            <div className="w-5 h-5 flex items-center justify-center mt-0.5">
              <div className="w-2 h-2 bg-muted-foreground rounded-full"></div>
            </div>
            <div className="flex-1">
              <div className="font-medium">Beschreibung</div>
              {isEditing ? (
                <Textarea
                  value={editData.description}
                  onChange={(e) => setEditData({...editData, description: e.target.value})}
                  placeholder="Beschreibung eingeben"
                  className="mt-1 min-h-[60px]"
                />
              ) : (
                <div className="text-sm text-muted-foreground">
                  {appointment.description || "Keine Beschreibung"}
                </div>
              )}
            </div>
          </div>

          {/* Feedback Section */}
          {feedback && appointment.id && !appointment.id.startsWith('blocked-') && (
            <div className="flex items-start gap-3">
              <CheckCircle2 className="h-5 w-5 text-muted-foreground mt-0.5" />
              <div className="flex-1">
                <div className="font-medium mb-2">Feedback</div>
                <div className="space-y-2">
                  <Badge className={getFeedbackStatusColor(feedback.feedback_status)}>
                    {getFeedbackStatusLabel(feedback.feedback_status)}
                  </Badge>
                  {feedback.notes && (
                    <div className="text-sm text-muted-foreground bg-muted/30 p-2 rounded-md">
                      <RichTextDisplay content={feedback.notes} />
                    </div>
                  )}
                  <div className="flex gap-2">
                    {feedback.has_documents && (
                      <Badge variant="outline" className="text-xs">
                        <FileText className="h-3 w-3 mr-1" />
                        Dokumente
                      </Badge>
                    )}
                    {feedback.has_tasks && (
                      <Badge variant="outline" className="text-xs">
                        <CheckSquare className="h-3 w-3 mr-1" />
                        Aufgaben
                      </Badge>
                    )}
                  </div>
                  {feedback.completed_at && (
                    <div className="text-xs text-muted-foreground">
                      Abgeschlossen: {new Date(feedback.completed_at).toLocaleDateString('de-DE', {
                        day: '2-digit',
                        month: '2-digit',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit'
                      })}
                    </div>
                  )}
                  {feedback.id && (
                    <Button
                      variant="link"
                      className="h-auto px-0 text-xs"
                      onClick={() => navigate(`/mywork?tab=feedbackfeed&highlight=${feedback.id}&source=calendar`)}
                    >
                      Rückmeldung im Feed öffnen
                    </Button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Category */}
          {appointment.id && !appointment.id.startsWith('blocked-') && (
            <div className="flex items-start gap-3">
              <div className="w-5 h-5 flex items-center justify-center mt-0.5">
                <div className="w-3 h-3 bg-primary rounded"></div>
              </div>
              <div className="flex-1">
                <div className="font-medium">Kategorie</div>
                {isEditing ? (
                  <Select value={editData.category} onValueChange={(value: CalendarEvent["type"]) => setEditData({...editData, category: value})}>
                    <SelectTrigger className="mt-1">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {appointmentCategories.map((category) => (
                        <SelectItem key={category.name} value={category.name}>
                          {category.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <div className="text-sm text-muted-foreground">
                    {getEventTypeLabel(appointment.type, appointmentCategories)}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Participants */}
          {appointment.participants && appointment.participants.length > 0 && (
            <div className="flex items-start gap-3">
              <Users className="h-5 w-5 text-muted-foreground mt-0.5" />
              <div className="flex-1">
                <div className="font-medium mb-2">
                  Teilnehmer ({appointment.participants.length})
                </div>
                <div className="space-y-2">
                  {appointment.participants.map((participant) => (
                    <div 
                      key={participant.id}
                      className="flex items-center justify-between p-2 bg-muted/50 rounded-md"
                    >
                      <span className="text-sm">{participant.name}</span>
                      <Badge variant="outline" className="text-xs">
                        {participant.role}
                      </Badge>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Guests Section */}
          {appointment.id && !appointment.id.startsWith('blocked-') && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-medium flex items-center gap-2">
                  <Users className="h-4 w-4" />
                  Gäste ({guests.length})
                </h3>
                {guests.length > 0 && !isEditing && (
                  <Button
                    onClick={sendInvitations}
                    variant="outline"
                    size="sm"
                    disabled={isSendingInvitations}
                  >
                    <Mail className="h-3 w-3 mr-1" />
                    {isSendingInvitations ? "Wird gesendet..." : "Einladungen senden"}
                  </Button>
                )}
              </div>

              {isEditing && (
                <div className="mt-3">
                  <GuestManager
                    guests={guests.map(g => ({ name: g.name, email: g.email }))}
                    onGuestsChange={(updatedGuests) => {
                      // Update local guests state immediately
                      const updatedGuestsWithId = updatedGuests.map((guest, index) => ({
                        id: guests[index]?.id || crypto.randomUUID(),
                        name: guest.name,
                        email: guest.email,
                        status: 'pending' as const,
                        responded_at: null,
                        response_note: null,
                      }));
                      setGuests(updatedGuestsWithId);
                    }}
                  />
                </div>
              )}

              {!isEditing && (
                <>
                  {isLoadingGuests ? (
                    <div className="text-sm text-muted-foreground">Lade Gäste...</div>
                  ) : guests.length > 0 ? (
                    <div className="space-y-2">
                      {guests.map((guest) => (
                        <div key={guest.id} className="flex items-center justify-between p-3 bg-muted/50 rounded-lg">
                          <div className="flex-1 min-w-0">
                            <div className="font-medium truncate">{guest.name}</div>
                            <div className="text-sm text-muted-foreground truncate">{guest.email}</div>
                            {guest.response_note && (
                              <div className="text-xs text-muted-foreground mt-1 italic">
                                "{guest.response_note}"
                              </div>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            <Badge className={`text-xs ${getGuestStatusColor(guest.status)}`}>
                              <div className="flex items-center gap-1">
                                {getGuestStatusIcon(guest.status)}
                                {getGuestStatusText(guest.status)}
                              </div>
                            </Badge>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-sm text-muted-foreground bg-muted/50 rounded-lg p-4 text-center">
                      <UserPlus className="h-8 w-8 mx-auto mb-2 text-muted-foreground/50" />
                      <div>Keine Gäste für diesen Termin</div>
                      <div className="text-xs mt-1">
                        Bearbeiten Sie den Termin, um Gäste hinzuzufügen
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex gap-3 pt-4 border-t">
            {isEditing ? (
              <>
                <Button 
                  className="flex-1 gap-2"
                  onClick={handleSave}
                >
                  <Save className="h-4 w-4" />
                  Speichern
                </Button>
                <Button 
                  className="flex-1 gap-2"
                  variant="outline"
                  onClick={() => setIsEditing(false)}
                >
                  Abbrechen
                </Button>
              </>
            ) : (
              <>
                <Button 
                  className="flex-1 gap-2"
                  variant="outline"
                  onClick={handleEdit}
                  disabled={!appointment.id || appointment.id.startsWith('blocked-')}
                >
                  <Edit className="h-4 w-4" />
                  Bearbeiten
                </Button>
                
                {/* Planning Button */}
                {appointment.id && !appointment.id.startsWith('blocked-') && !appointment.id.startsWith('external-') && appointment.id !== 'no-id' && (
                  <Button 
                    className="flex-1 gap-2"
                    variant="secondary"
                    onClick={handlePlanningCreate}
                  >
                    <ListTodo className="h-4 w-4" />
                    Planung
                  </Button>
                )}

                {/* Social-Post Buttons */}
                {appointment.id && !appointment.id.startsWith('blocked-') && !appointment.id.startsWith('external-') && appointment.id !== 'no-id' && (
                  <>
                    <Button
                      className="flex-1 gap-2"
                      variant="outline"
                      onClick={() => handleSocialPostCreate("announcement")}
                      title="Ankündigung 1 Tag vor dem Termin"
                    >
                      <Megaphone className="h-4 w-4" />
                      Ankündigung
                    </Button>
                    <Button
                      className="flex-1 gap-2"
                      variant="outline"
                      onClick={() => handleSocialPostCreate("recap")}
                      title="Rückblick 1 Tag nach dem Termin"
                    >
                      <Megaphone className="h-4 w-4" />
                      Rückblick
                    </Button>
                  </>
                )}
                
                <Button 
                  className="flex-1 gap-2"
                  variant="destructive"
                  onClick={handleDelete}
                  disabled={isDeleting || !appointment.id || appointment.id.startsWith('blocked-')}
                >
                  <Trash2 className="h-4 w-4" />
                  {isDeleting ? "Lösche..." : "Löschen"}
                </Button>
              </>
            )}
          </div>

          {appointment.id && appointment.id.startsWith('blocked-') && (
            <div className="text-xs text-muted-foreground text-center p-3 bg-muted/30 rounded-md">
              Dies ist ein geplanter Termin aus der Terminplanung. 
              Bearbeitung und Löschung sind nur über die Terminplanung möglich.
            </div>
          )}
        </div>
      </div>
  );
}