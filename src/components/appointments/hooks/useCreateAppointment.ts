import { dressCodeOptions, focusModes, maxDashboardKeyPointLength, maxDashboardKeyPoints } from "@/features/appointments/dashboardFocus";
import { suggestBriefingDue } from "@/features/appointments/briefing";
import { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useForm, type Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { format, addHours } from 'date-fns';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useTenant } from '@/hooks/useTenant';
import { useToast } from '@/components/ui/use-toast';
import { useDistrictDetection } from '@/hooks/useDistrictDetection';
import { saveAppointmentTopics } from '@/hooks/useAppointmentTopics';
import type { AppointmentContactRef, AppointmentGuestInput, CreateAppointmentPayload } from '@/components/planning/sharedTypes';
import { notify } from "@/lib/notify";

const getDefaultStartTime = () => {
  const now = new Date();
  const minutes = now.getMinutes();
  const roundedMinutes = Math.ceil(minutes / 15) * 15;
  const rounded = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours(), roundedMinutes);
  if (roundedMinutes >= 60) { rounded.setHours(rounded.getHours() + 1); rounded.setMinutes(0); }
  return rounded;
};

const formatDateForInput = (date: Date) => format(date, 'yyyy-MM-dd');
const formatTimeForInput = (date: Date) => format(date, 'HH:mm');

const appointmentSchema = z.object({
  title: z.string().min(1, "Titel ist erforderlich"),
  description: z.string().optional(),
  start_date: z.string().min(1, "Startdatum ist erforderlich"),
  start_time: z.string().optional(),
  end_date: z.string().optional(),
  end_time: z.string().optional(),
  location: z.string().optional(),
  priority: z.enum(["low", "medium", "high", "urgent"]),
  category: z.string().min(1, "Kategorie ist erforderlich"),
  status: z.string().min(1, "Status ist erforderlich"),
  reminder_minutes: z.number().min(0),
  dashboard_contact_id: z.string().uuid().nullable().optional(),
  dashboard_focus: z.enum(focusModes),
  dashboard_content: z.object({
    dashboard_contribution: z.string().trim().max(200).nullable().optional(),
    dashboard_contribution_minutes: z.number().int().min(1).max(1440).nullable().optional(),
    dashboard_dress_code: z.enum(dressCodeOptions).nullable().optional(),
    dashboard_key_points: z.array(z.object({
      text: z.string().max(maxDashboardKeyPointLength), visible: z.boolean(),
    })).max(maxDashboardKeyPoints).nullable().optional(),
  }).optional(),
  travel_minutes: z.number().int().min(1).max(1440).optional(),
  departure_buffer_minutes: z.number().int().min(0).max(60).optional(),
  travel_mode: z.enum(["car", "train"]).default("car"),
  is_all_day: z.boolean().default(false),
}).refine((data) => {
  if (data.is_all_day) { return new Date(data.end_date || data.start_date) >= new Date(data.start_date); }
  return new Date(`${data.end_date || data.start_date}T${data.end_time || '00:00'}`) > new Date(`${data.start_date}T${data.start_time || '00:00'}`);
}, { message: "Endzeit muss nach der Startzeit liegen", path: ["end_time"] });

type AppointmentFormValues = z.infer<typeof appointmentSchema>;
type AppointmentCategoryOption = { name: string; label: string };
type AppointmentLocationOption = { id: string; name: string; address?: string };

function parseUnknownError(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  if (typeof error === "string") {
    return error;
  }
  if (typeof error === "object" && error !== null && "message" in error && typeof (error as { message?: unknown }).message === "string") {
    return (error as { message: string }).message;
  }
  return "Ein Fehler ist aufgetreten.";
}

function mapCreateAppointmentPayload(
  values: AppointmentFormValues,
  userId: string,
  tenantId: string,
  hasExternalGuests: boolean,
): CreateAppointmentPayload {
  const startTime = values.is_all_day ? `${values.start_date}T00:00:00` : `${values.start_date}T${values.start_time || "09:00"}:00`;
  const endTime = values.is_all_day ? `${values.end_date || values.start_date}T23:59:59` : `${values.end_date || values.start_date}T${values.end_time || "10:00"}:00`;

  return {
    title: values.title,
    description: values.description,
    start_time: new Date(startTime).toISOString(),
    end_time: new Date(endTime).toISOString(),
    location: values.location,
    priority: values.priority,
    category: values.category,
    status: values.status,
    reminder_minutes: values.reminder_minutes,
    ...(values.dashboard_contact_id ? { dashboard_contact_id: values.dashboard_contact_id } : {}),
    ...(values.dashboard_focus !== "auto" ? { dashboard_focus: values.dashboard_focus } : {}),
    ...values.dashboard_content,
    ...(values.travel_minutes ? { travel_minutes: values.travel_minutes } : {}),
    ...(values.departure_buffer_minutes != null ? { departure_buffer_minutes: values.departure_buffer_minutes } : {}),
    travel_mode: values.travel_mode,
    user_id: userId,
    tenant_id: tenantId,
    is_all_day: values.is_all_day,
    has_external_guests: hasExternalGuests,
  };
}

export function useCreateAppointment(open: boolean, onOpenChange: (open: boolean) => void) {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { currentTenant } = useTenant();
  const [loading, setLoading] = useState(false);
  const [selectedContacts, setSelectedContacts] = useState<ReadonlyArray<AppointmentContactRef>>([]);
  const [appointmentCategories, setAppointmentCategories] = useState<ReadonlyArray<AppointmentCategoryOption>>([]);
  const [appointmentStatuses, setAppointmentStatuses] = useState<ReadonlyArray<AppointmentCategoryOption>>([]);
  const [appointmentLocations, setAppointmentLocations] = useState<ReadonlyArray<AppointmentLocationOption>>([]);
  const [showPollCreator, setShowPollCreator] = useState(false);
  const [isAllDay, setIsAllDay] = useState(false);
  const [showAdvancedOptions, setShowAdvancedOptions] = useState(false);
  const [uploadedFiles, setUploadedFiles] = useState<ReadonlyArray<unknown>>([]);
  const [appointmentGuests, setAppointmentGuests] = useState<AppointmentGuestInput[]>([]);
  const [selectedTopicIds, setSelectedTopicIds] = useState<string[]>([]);
  const { detectDistrict, clearResult } = useDistrictDetection();

  const defaultStart = getDefaultStartTime();
  const form = useForm<AppointmentFormValues>({
    resolver: zodResolver(appointmentSchema) as unknown as Resolver<AppointmentFormValues>,
    mode: "onSubmit" as const,
    defaultValues: {
      title: "", description: "",
      start_date: formatDateForInput(defaultStart), start_time: formatTimeForInput(defaultStart),
      end_date: formatDateForInput(defaultStart), end_time: formatTimeForInput(addHours(defaultStart, 1)),
      location: "", priority: "medium" as const, category: "meeting", status: "planned", reminder_minutes: 15, dashboard_focus: "auto", is_all_day: false, travel_mode: "car",
    },
  });

  useEffect(() => {
    if (open) {
      const urlParams = new URLSearchParams(location.search);
      const startParam = urlParams.get('start');
      const endParam = urlParams.get('end');
      if (startParam) { const d = new Date(startParam); form.setValue('start_date', formatDateForInput(d)); form.setValue('start_time', formatTimeForInput(d)); }
      if (endParam) { const d = new Date(endParam); form.setValue('end_date', formatDateForInput(d)); form.setValue('end_time', formatTimeForInput(d)); }
    }
  }, [open, location.search, form]);

  useEffect(() => {
    if (!open || !user) return;
    Promise.all([
      supabase.from('appointment_categories').select('name, label').eq('is_active', true).order('order_index'),
      supabase.from('appointment_statuses').select('name, label').eq('is_active', true).order('order_index'),
      supabase.from('appointment_locations').select('id, name, address').eq('is_active', true).order('order_index'),
    ]).then(([cats, stats, locs]) => {
      setAppointmentCategories(cats.data || []);
      setAppointmentStatuses(stats.data || []);
      setAppointmentLocations((locs.data || []).map((location: { id: string; name: string; address?: string | null }) => ({ ...location, address: location.address ?? undefined } as AppointmentLocationOption)));
      if (cats.data?.length) form.setValue('category', cats.data[0].name);
      if (stats.data?.length) form.setValue('status', stats.data[0].name);
    });
  }, [user, form, open]);

  const handleLocationDetection = async (loc: string) => {
    if (!loc || loc === "Digital" || !loc.trim()) { clearResult(); return; }
    await detectDistrict(loc);
  };

  const handleAllDayChange = (checked: boolean) => {
    setIsAllDay(checked);
    form.setValue("is_all_day", checked);
    if (checked) { if (!form.getValues("end_date") && form.getValues("start_date")) form.setValue("end_date", form.getValues("start_date")); }
    else {
      if (!form.getValues("start_time")) form.setValue("start_time", formatTimeForInput(getDefaultStartTime()));
      if (!form.getValues("end_time")) { const st = form.getValues("start_time"); form.setValue("end_time", formatTimeForInput(addHours(st ? new Date(`2000-01-01T${st}`) : getDefaultStartTime(), 1))); }
    }
  };

  const handleStartTimeChange = (timeValue: string) => {
    form.setValue("start_time", timeValue);
    if (!isAllDay && timeValue) form.setValue("end_time", formatTimeForInput(addHours(new Date(`2000-01-01T${timeValue}`), 1)));
  };

  const [briefingChoice, setBriefingChoice] = useState<"later" | "none" | "compact" | "full">("later");
  const [briefingAssignee, setBriefingAssignee] = useState("");
  const [briefingDue, setBriefingDue] = useState("");

  const applyBriefingChoice = async (appointmentId: string, startIso: string) => {
    if (briefingChoice === "later") return;
    if (briefingChoice === "none") {
      const r = await supabase.rpc("set_appointment_briefing", { _appointment_id: appointmentId, _decision: "none" });
      if (r.error) notify.warning("Briefing-Entscheidung nicht gespeichert", { description: r.error.message });
      return;
    }
    if (!briefingAssignee) { notify.warning("Briefing nicht vergeben", { description: "Keine Person gewählt." }); return; }
    const due = briefingDue ? new Date(briefingDue).toISOString() : suggestBriefingDue(new Date(startIso)).toISOString();
    const r = await supabase.rpc("set_appointment_briefing", { _appointment_id: appointmentId, _decision: "assigned", _assignee: briefingAssignee, _due: due });
    if (r.error) { notify.warning("Briefing nicht vergeben", { description: r.error.message }); return; }
    await supabase.rpc("set_appointment_briefing_depth", { _appointment_id: appointmentId, _depth: briefingChoice });
  };

  const onSubmit = async (values: AppointmentFormValues) => {
    if (!user || !currentTenant) {
      if (!currentTenant) notify.error("Fehler", { description: "Kein Tenant ausgewählt."
});
      return;
    }
    setLoading(true);
    try {
      const payload = mapCreateAppointmentPayload(values, user.id, currentTenant.id, appointmentGuests.length > 0);

      const { data: appointment, error } = await supabase.from('appointments').insert([payload]).select().single();
      if (error) throw error;

      if (appointment) await applyBriefingChoice(appointment.id, appointment.start_time);
      if (selectedTopicIds.length > 0 && appointment) await saveAppointmentTopics(appointment.id, selectedTopicIds);
      if (selectedContacts.length > 0 && appointment) {
        await supabase.from('appointment_contacts').insert(selectedContacts.map((contact) => ({ appointment_id: appointment.id, contact_id: contact.id, role: 'participant' })));
      }
      if (appointmentGuests.length > 0 && appointment) {
        await supabase.from('appointment_guests').insert(appointmentGuests.map((guest) => ({ appointment_id: appointment.id, tenant_id: currentTenant.id, name: guest.name, email: guest.email, status: 'invited' as const, invitation_token: crypto.randomUUID() + '-' + Date.now() })));
        try {
          const { error: invErr } = await supabase.functions.invoke('send-appointment-invitation', { body: { appointmentId: appointment.id, sendToAll: true } });
          if (invErr) notify.error("Warnung", { description: "Einladungen konnten nicht versendet werden."
});
          else notify.success("Einladungen versendet", { description: `Einladungen wurden an ${appointmentGuests.length} Gäste versendet.` 
});
        } catch (invitationError: unknown) {
          notify.error("Warnung", { description: parseUnknownError(invitationError)
});
        }
      }
      notify.success("Termin erstellt", { description: "Der Termin wurde erfolgreich gespeichert.", category: "calendar" 
});
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["calendar-data"] }),
        queryClient.invalidateQueries({ queryKey: ["dashboard-rpc-data"] }),
      ]);
      onOpenChange(false);
      navigate("/calendar");
    } catch (error: unknown) {
      notify.error("Fehler beim Erstellen", { description: parseUnknownError(error), category: "calendar"
});
    } finally { setLoading(false); }
  };

  return {
    form, loading, isAllDay, showPollCreator, showAdvancedOptions,
    selectedContacts, appointmentCategories, appointmentStatuses, appointmentLocations,
    uploadedFiles, appointmentGuests, selectedTopicIds,
    setShowPollCreator, setShowAdvancedOptions, setUploadedFiles, setAppointmentGuests, setSelectedTopicIds,
    setSelectedContacts,
    briefingChoice, setBriefingChoice, briefingAssignee, setBriefingAssignee, briefingDue, setBriefingDue,
    handleAllDayChange, handleStartTimeChange, handleLocationDetection, onSubmit,
    addContact: (contact: AppointmentContactRef) => { if (!selectedContacts.find((selectedContact) => selectedContact.id === contact.id)) setSelectedContacts([...selectedContacts, contact]); },
    removeContact: (id: string) => setSelectedContacts(selectedContacts.filter(c => c.id !== id)),
    priorityLabels: { low: "Niedrig", medium: "Mittel", high: "Hoch", urgent: "Dringend" } as Record<string, string>,
  };
}
