import { CASE_DOCUMENT_BUCKET } from "@/features/documents/documentStorage";
import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/components/ui/use-toast";
import { buildCaseItemInteractionInsertPayload } from "@/features/cases/shared/utils/caseInteropAdapters";
import { debugConsole } from "@/utils/debugConsole";
import { CaseFile } from "./useCaseFiles";
import type { Tables, TablesInsert, TablesUpdate } from "@/integrations/supabase/types";
import { notify } from "@/lib/notify";

export interface CaseFileContact {
  id: string;
  case_file_id: string;
  contact_id: string;
  role: string;
  notes: string | null;
  created_at: string;
  contact?: {
    id: string;
    name: string;
    email: string | null;
    phone: string | null;
    organization: string | null;
    position: string | null;
    avatar_url: string | null;
    contact_type: string | null;
  };
}

export interface CaseFileDocument {
  id: string;
  case_file_id: string;
  document_id: string;
  relevance: string;
  notes: string | null;
  created_at: string;
  document?: {
    id: string;
    title: string;
    file_name: string;
    file_type: string | null;
    created_at: string;
  };
}

export interface CaseFileTask {
  id: string;
  case_file_id: string;
  task_id: string;
  notes: string | null;
  created_at: string;
  task?: {
    id: string;
    title: string;
    status: string;
    priority: string;
    due_date: string | null;
    description: string | null;
  };
}

export interface CaseFileAppointment {
  id: string;
  case_file_id: string;
  appointment_id: string;
  notes: string | null;
  created_at: string;
  appointment?: {
    id: string;
    title: string;
    start_time: string;
    end_time: string;
    location: string | null;
    status: string | null;
  };
}

export interface CaseFileLetter {
  id: string;
  case_file_id: string;
  letter_id: string;
  notes: string | null;
  created_at: string;
  letter?: {
    id: string;
    title: string;
    subject: string | null;
    status: string;
    created_at: string;
  };
}

export interface CaseFileNote {
  id: string;
  case_file_id: string;
  user_id: string;
  content: string;
  is_pinned: boolean;
  created_at: string;
  updated_at: string;
  profile?: {
    display_name: string | null;
    avatar_url: string | null;
  };
}

export interface CaseFileTimelineEntry {
  id: string;
  case_file_id: string;
  event_date: string;
  event_type: string;
  title: string;
  description: string | null;
  source_type: string | null;
  source_id: string | null;
  created_by: string | null;
  created_at: string;
}

export interface CaseItemInteraction {
  id: string;
  case_file_id: string;
  created_by: string;
  interaction_type: "call" | "email" | "social" | "meeting" | "note" | "letter" | "system";
  direction: "inbound" | "outbound" | "internal";
  subject: string;
  details: string | null;
  is_resolution: boolean;
  source_type: "contacts" | "documents" | "letters" | "tasks" | null;
  source_id: string | null;
  created_at: string;
  updated_at: string;
}

export const CONTACT_ROLES = [
  { value: 'initiator', label: 'Initiator' },
  { value: 'stakeholder', label: 'Stakeholder' },
  { value: 'expert', label: 'Experte' },
  { value: 'supporter', label: 'Unterstützer' },
  { value: 'opponent', label: 'Gegner' },
  { value: 'witness', label: 'Zeuge' },
  { value: 'other', label: 'Sonstiges' },
];

export const DOCUMENT_RELEVANCE = [
  { value: 'primary', label: 'Primär' },
  { value: 'supporting', label: 'Unterstützend' },
  { value: 'reference', label: 'Referenz' },
];

type CaseFileRow = Tables<"case_files">;
type CaseFileNoteUpdate = TablesUpdate<"case_file_notes">;
type CaseItemInteractionInsert = TablesInsert<"case_item_interactions">;

export const useCaseFileDetails = (caseFileId: string | null) => {
  const [caseFile, setCaseFile] = useState<CaseFile | null>(null);
  const [contacts, setContacts] = useState<CaseFileContact[]>([]);
  const [documents, setDocuments] = useState<CaseFileDocument[]>([]);
  const [tasks, setTasks] = useState<CaseFileTask[]>([]);
  const [appointments, setAppointments] = useState<CaseFileAppointment[]>([]);
  const [letters, setLetters] = useState<CaseFileLetter[]>([]);
  const [notes, setNotes] = useState<CaseFileNote[]>([]);
  const [timeline, setTimeline] = useState<CaseFileTimelineEntry[]>([]);
  const [interactions, setInteractions] = useState<CaseItemInteraction[]>([]);
  const [loading, setLoading] = useState(true);
  
  const { user } = useAuth();

  const fetchCaseFile = useCallback(async () => {
    if (!caseFileId) {
      setLoading(false);
      return;
    }

    try {
      const { data, error } = await supabase
        .from('case_files')
        .select('id, title, description, case_type, status, priority, reference_number, start_date, target_date, assigned_to, user_id, tenant_id, created_at, updated_at, tags, visibility, is_private, case_scale, processing_status, processing_statuses, current_status_note, current_status_updated_at, risks_and_opportunities')
        .eq('id', caseFileId)
        .single();

      if (error) throw error;
      setCaseFile((data as CaseFileRow | null) as CaseFile | null);
    } catch (error) {
      debugConsole.error('Error fetching case file:', error);
    }
  }, [caseFileId]);

  const fetchContacts = useCallback(async () => {
    if (!caseFileId) return;

    try {
      const { data, error } = await supabase
        .from('case_file_contacts')
        .select(`
          *,
          contact:contacts(id, name, email, phone, organization, position, avatar_url, contact_type)
        `)
        .eq('case_file_id', caseFileId)
        .order('created_at', { ascending: false });

      if (error) throw error;
      setContacts((data || []) as CaseFileContact[]);
    } catch (error) {
      debugConsole.error('Error fetching contacts:', error);
    }
  }, [caseFileId]);

  const fetchDocuments = useCallback(async () => {
    if (!caseFileId) return;

    try {
      const { data, error } = await supabase
        .from('case_file_documents')
        .select(`
          *,
          document:documents(id, title, file_name, file_type, created_at)
        `)
        .eq('case_file_id', caseFileId)
        .order('created_at', { ascending: false });

      if (error) throw error;
      setDocuments((data || []) as CaseFileDocument[]);
    } catch (error) {
      debugConsole.error('Error fetching documents:', error);
    }
  }, [caseFileId]);

  const fetchTasks = useCallback(async () => {
    if (!caseFileId) return;

    try {
      const { data, error } = await supabase
        .from('case_file_tasks')
        .select(`
          *,
          task:tasks(id, title, status, priority, due_date, description)
        `)
        .eq('case_file_id', caseFileId)
        .order('created_at', { ascending: false });

      if (error) throw error;
      setTasks((data || []) as CaseFileTask[]);
    } catch (error) {
      debugConsole.error('Error fetching tasks:', error);
    }
  }, [caseFileId]);

  const fetchAppointments = useCallback(async () => {
    if (!caseFileId) return;

    try {
      const { data, error } = await supabase
        .from('case_file_appointments')
        .select(`
          *,
          appointment:appointments(id, title, start_time, end_time, location, status)
        `)
        .eq('case_file_id', caseFileId)
        .order('created_at', { ascending: false });

      if (error) throw error;
      setAppointments((data || []) as CaseFileAppointment[]);
    } catch (error) {
      debugConsole.error('Error fetching appointments:', error);
    }
  }, [caseFileId]);

  const fetchLetters = useCallback(async () => {
    if (!caseFileId) return;

    try {
      const { data, error } = await supabase
        .from('case_file_letters')
        .select(`
          *,
          letter:letters(id, title, subject, status, created_at)
        `)
        .eq('case_file_id', caseFileId)
        .order('created_at', { ascending: false });

      if (error) throw error;
      setLetters((data || []) as CaseFileLetter[]);
    } catch (error) {
      debugConsole.error('Error fetching letters:', error);
    }
  }, [caseFileId]);

  const fetchNotes = useCallback(async () => {
    if (!caseFileId) return;

    try {
      const { data, error } = await supabase
        .from('case_file_notes')
        .select('id, case_file_id, user_id, content, is_pinned, created_at, updated_at')
        .eq('case_file_id', caseFileId)
        .order('is_pinned', { ascending: false })
        .order('created_at', { ascending: false });

      if (error) throw error;
      setNotes((data || []) as CaseFileNote[]);
    } catch (error) {
      debugConsole.error('Error fetching notes:', error);
    }
  }, [caseFileId]);

  const fetchTimeline = useCallback(async () => {
    if (!caseFileId) return;

    try {
      const { data, error } = await supabase
        .from('case_file_timeline')
        .select('id, case_file_id, event_date, event_type, title, description, source_type, source_id, created_by, created_at')
        .eq('case_file_id', caseFileId)
        .order('event_date', { ascending: false });

      if (error) throw error;
      setTimeline((data || []) as CaseFileTimelineEntry[]);
    } catch (error) {
      debugConsole.error('Error fetching timeline:', error);
    }
  }, [caseFileId]);

  const fetchInteractions = useCallback(async () => {
    if (!caseFileId) return;
    const { data, error } = await supabase
      .from("case_item_interactions")
      .select("id, case_file_id, case_item_id, interaction_type, subject, summary, details, direction, interaction_at, source_type, source_id, is_resolution, created_by, created_at, updated_at, visibility, payload, tenant_id")
      .eq("case_file_id", caseFileId)
      .order("created_at", { ascending: false });

    if (error) {
      debugConsole.error("Error fetching interactions:", error);
      return;
    }

    setInteractions((data || []) as unknown as CaseItemInteraction[]);
  }, [caseFileId]);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    await Promise.all([
      fetchCaseFile(),
      fetchContacts(),
      fetchDocuments(),
      fetchTasks(),
      fetchAppointments(),
      fetchLetters(),
      fetchNotes(),
      fetchTimeline(),
      fetchInteractions(),
    ]);
    setLoading(false);
  }, [fetchCaseFile, fetchContacts, fetchDocuments, fetchTasks, fetchAppointments, fetchLetters, fetchNotes, fetchTimeline, fetchInteractions]);


  // Helper to create timeline entry
  const createTimelineEntry = async (
    eventType: string,
    title: string,
    sourceType: string,
    sourceId: string
  ) => {
    if (!caseFileId || !user) return;
    
    try {
      const { error } = await supabase.from('case_file_timeline').insert([{
        case_file_id: caseFileId,
        event_date: new Date().toISOString(),
        event_type: eventType,
        title,
        source_type: sourceType,
        source_id: sourceId,
        created_by: user.id,
      }]);
      if (error) {
        notify.warning('Verlaufseintrag konnte nicht gespeichert werden', { description: error.message });
        return;
      }
      await fetchTimeline();
    } catch (error) {
      debugConsole.error('Error creating timeline entry:', error);
    }
  };

  // Add functions
  const addContact = async (contactId: string, role: string = 'stakeholder', notes?: string, contactName?: string) => {
    if (!caseFileId) return false;

    try {
      const { error } = await supabase
        .from('case_file_contacts')
        .insert([{
          case_file_id: caseFileId,
          contact_id: contactId,
          role,
          notes,
        }]);

      if (error) throw error;
      await fetchContacts();
      
      // Create automatic timeline entry
      await createTimelineEntry(
        'note',
        `Kontakt verknüpft: ${contactName || 'Unbekannt'} (${role})`,
        'contact',
        contactId
      );
      
      notify.success("Kontakt hinzugefügt");
      return true;
    } catch (error: unknown) {
      const code = error && typeof error === 'object' && 'code' in error ? (error as {code: string}).code : '';
      if (code === '23505') {
        notify.error("Kontakt bereits verknüpft");
      } else {
        notify.error("Fehler beim Hinzufügen");
      }
      return false;
    }
  };

  const removeContact = async (id: string) => {
    try {
      const { error } = await supabase.from('case_file_contacts').delete().eq('id', id);
      if (error) throw error;
      await fetchContacts();
      notify.success("Kontakt entfernt");
      return true;
    } catch (error) {
      notify.error("Fehler beim Entfernen");
      return false;
    }
  };

  const addDocument = async (documentId: string, relevance: string = 'supporting', notes?: string, documentTitle?: string) => {
    if (!caseFileId) return false;

    try {
      const { error } = await supabase
        .from('case_file_documents')
        .insert([{
          case_file_id: caseFileId,
          document_id: documentId,
          relevance,
          notes,
        }]);

      if (error) throw error;
      await fetchDocuments();
      
      // Create automatic timeline entry
      await createTimelineEntry(
        'document',
        `Dokument hinzugefügt: ${documentTitle || 'Unbekannt'}`,
        'document',
        documentId
      );
      
      notify.success("Dokument hinzugefügt");
      return true;
    } catch (error: unknown) {
      const code = error && typeof error === 'object' && 'code' in error ? (error as {code: string}).code : '';
      if (code === '23505') {
        notify.error("Dokument bereits verknüpft");
      } else {
        notify.error("Fehler beim Hinzufügen");
      }
      return false;
    }
  };

  const uploadDocument = async (file: File, title: string, relevance: string, notes: string, tenantId: string) => {
    if (!caseFileId || !user) return false;
    const storage = supabase.storage.from(CASE_DOCUMENT_BUCKET);
    const extension = file.name.match(/\.[a-z0-9]+$/i)?.[0] ?? "";
    const path = `case-files/${tenantId}/${user.id}/${caseFileId}/${crypto.randomUUID()}${extension}`;
    const upload = await storage.upload(path, file);
    if (upload.error) {
      notify.error("Datei konnte nicht hochgeladen werden", { description: upload.error.message });
      return false;
    }

    const result = await supabase.rpc("create_case_file_document", {
      p_case_file_id: caseFileId,
      p_tenant_id: tenantId,
      p_title: title,
      p_file_name: file.name,
      p_file_path: path,
      p_file_size: file.size,
      p_file_type: file.type,
      p_relevance: relevance,
      p_notes: notes,
    });
    if (result.error) {
      // A connection failure can happen after commit. Remove the file only after a confirmed rejection.
      const rejected = /^[0-9A-Z]{5}$/.test(result.error.code) || result.error.code === "PGRST202";
      if (rejected) {
        const cleanup = await storage.remove([path]);
        if (cleanup.error) debugConsole.error("Error removing rejected case file upload:", cleanup.error);
      }
      await fetchDocuments();
      notify.error(rejected ? "Dokument konnte nicht abgelegt werden" : "Ablage konnte nicht bestätigt werden", {
        description: rejected ? result.error.message : "Prüfen Sie die Dokumentenliste der Akte, bevor Sie es erneut versuchen.",
      });
      return false;
    }

    await Promise.all([fetchDocuments(), fetchTimeline()]);
    notify.success("Dokument in der Akte abgelegt");
    return true;
  };

  const removeDocument = async (id: string) => {
    try {
      const { error } = await supabase.from('case_file_documents').delete().eq('id', id);
      if (error) throw error;
      await fetchDocuments();
      notify.success("Dokument entfernt");
      return true;
    } catch (error) {
      notify.error("Fehler beim Entfernen");
      return false;
    }
  };

  const addTask = async (taskId: string, notes?: string, taskTitle?: string) => {
    if (!caseFileId) return false;

    try {
      const { error } = await supabase
        .from('case_file_tasks')
        .insert([{
          case_file_id: caseFileId,
          task_id: taskId,
          notes,
        }]);

      if (error) throw error;
      await fetchTasks();
      
      // Create automatic timeline entry
      await createTimelineEntry(
        'note',
        `Aufgabe verknüpft: ${taskTitle || 'Unbekannt'}`,
        'task',
        taskId
      );
      
      notify.success("Aufgabe hinzugefügt");
      return true;
    } catch (error: unknown) {
      const code = error && typeof error === 'object' && 'code' in error ? (error as {code: string}).code : '';
      if (code === '23505') {
        notify.error("Aufgabe bereits verknüpft");
      } else {
        notify.error("Fehler beim Hinzufügen");
      }
      return false;
    }
  };

  const removeTask = async (id: string) => {
    try {
      const { error } = await supabase.from('case_file_tasks').delete().eq('id', id);
      if (error) throw error;
      await fetchTasks();
      notify.success("Aufgabe entfernt");
      return true;
    } catch (error) {
      notify.error("Fehler beim Entfernen");
      return false;
    }
  };

  const addAppointment = async (appointmentId: string, notes?: string, appointmentTitle?: string) => {
    if (!caseFileId) return false;

    try {
      const { error } = await supabase
        .from('case_file_appointments')
        .insert([{
          case_file_id: caseFileId,
          appointment_id: appointmentId,
          notes,
        }]);

      if (error) throw error;
      await fetchAppointments();
      
      // Create automatic timeline entry
      await createTimelineEntry(
        'meeting',
        `Termin verknüpft: ${appointmentTitle || 'Unbekannt'}`,
        'appointment',
        appointmentId
      );
      
      notify.success("Termin hinzugefügt");
      return true;
    } catch (error: unknown) {
      const code = error && typeof error === 'object' && 'code' in error ? (error as { code: string }).code : '';
      if (code === '23505') {
        notify.error("Termin bereits verknüpft");
      } else {
        notify.error("Fehler beim Hinzufügen");
      }
      return false;
    }
  };

  const removeAppointment = async (id: string) => {
    try {
      const { error } = await supabase.from('case_file_appointments').delete().eq('id', id);
      if (error) throw error;
      await fetchAppointments();
      notify.success("Termin entfernt");
      return true;
    } catch (error) {
      notify.error("Fehler beim Entfernen");
      return false;
    }
  };

  const addLetter = async (letterId: string, notes?: string, letterTitle?: string) => {
    if (!caseFileId) return false;

    try {
      const { error } = await supabase
        .from('case_file_letters')
        .insert([{
          case_file_id: caseFileId,
          letter_id: letterId,
          notes,
        }]);

      if (error) throw error;
      await fetchLetters();
      
      // Create automatic timeline entry
      await createTimelineEntry(
        'correspondence',
        `Brief verknüpft: ${letterTitle || 'Unbekannt'}`,
        'letter',
        letterId
      );
      
      notify.success("Brief hinzugefügt");
      return true;
    } catch (error: unknown) {
      const code = error && typeof error === 'object' && 'code' in error ? (error as { code: string }).code : '';
      if (code === '23505') {
        notify.error("Brief bereits verknüpft");
      } else {
        notify.error("Fehler beim Hinzufügen");
      }
      return false;
    }
  };

  const removeLetter = async (id: string) => {
    try {
      const { error } = await supabase.from('case_file_letters').delete().eq('id', id);
      if (error) throw error;
      await fetchLetters();
      notify.success("Brief entfernt");
      return true;
    } catch (error) {
      notify.error("Fehler beim Entfernen");
      return false;
    }
  };

  const addNote = async (content: string) => {
    if (!caseFileId || !user) return false;

    try {
      const { error } = await supabase
        .from('case_file_notes')
        .insert([{
          case_file_id: caseFileId,
          user_id: user.id,
          content,
        }]);

      if (error) throw error;
      await fetchNotes();
      notify.success("Notiz hinzugefügt");
      return true;
    } catch (error) {
      notify.error("Fehler beim Hinzufügen");
      return false;
    }
  };

  const updateNote = async (id: string, content: string, isPinned?: boolean) => {
    try {
      const updates: CaseFileNoteUpdate = { content };
      if (isPinned !== undefined) updates.is_pinned = isPinned;

      const { error } = await supabase
        .from('case_file_notes')
        .update(updates)
        .eq('id', id);

      if (error) throw error;
      await fetchNotes();
      return true;
    } catch (error) {
      notify.error("Fehler beim Aktualisieren");
      return false;
    }
  };

  const deleteNote = async (id: string) => {
    try {
      const { error } = await supabase.from('case_file_notes').delete().eq('id', id);
      if (error) throw error;
      await fetchNotes();
      notify.success("Notiz gelöscht");
      return true;
    } catch (error) {
      notify.error("Fehler beim Löschen");
      return false;
    }
  };

  const addTimelineEntry = async (entry: Omit<CaseFileTimelineEntry, 'id' | 'case_file_id' | 'created_at' | 'created_by'>) => {
    if (!caseFileId || !user) return false;

    try {
      const { error } = await supabase
        .from('case_file_timeline')
        .insert([{
          ...entry,
          case_file_id: caseFileId,
          created_by: user.id,
        }]);

      if (error) throw error;
      await fetchTimeline();
      notify.success("Ereignis hinzugefügt");
      return true;
    } catch (error) {
      notify.error("Fehler beim Hinzufügen");
      return false;
    }
  };

  const deleteTimelineEntry = async (id: string) => {
    try {
      const { error } = await supabase.from('case_file_timeline').delete().eq('id', id);
      if (error) throw error;
      await fetchTimeline();
      notify.success("Ereignis gelöscht");
      return true;
    } catch (error) {
      notify.error("Fehler beim Löschen");
      return false;
    }
  };

  const toCaseItemSourceChannel = (
    value: CaseItemInteraction["interaction_type"],
  ): "phone" | "email" | "social" | "in_person" | "other" => {
    switch (value) {
      case "email":
      case "social":
        return value;
      case "meeting":
        return "in_person";
      case "letter":
        return "email";
      default:
        return "other";
    }
  };

  const addInteraction = async (interaction: {
    case_file_id: string;
    interaction_type: CaseItemInteraction["interaction_type"];
    direction: CaseItemInteraction["direction"];
    subject: string;
    details?: string;
    is_resolution: boolean;
    source_type?: "contacts" | "documents" | "letters" | "tasks";
    source_id?: string;
  }) => {
    if (!user) return false;
    const { error } = await supabase
      .from("case_item_interactions")
      .insert({
        case_file_id: interaction.case_file_id,
        interaction_type: toCaseItemSourceChannel(interaction.interaction_type),
        direction: interaction.direction,
        subject: interaction.subject,
        details: interaction.details ?? null,
        is_resolution: interaction.is_resolution,
        source_type: interaction.source_type ?? null,
        source_id: interaction.source_id ?? null,
        created_by: user.id,
      });

    if (error) {
      notify.error("Fehler beim Hinzufügen");
      return false;
    }

    await fetchInteractions();
    notify.success("Interaktion hinzugefügt");
    return true;
  };

  const updateCurrentStatus = async (note: string) => {
    if (!caseFileId) return false;

    try {
      const { error } = await supabase
        .from('case_files')
        .update({
          current_status_note: note,
          current_status_updated_at: new Date().toISOString(),
        })
        .eq('id', caseFileId);

      if (error) throw error;
      await fetchCaseFile();
      notify.success("Aktueller Stand aktualisiert");
      return true;
    } catch (error) {
      notify.error("Fehler beim Aktualisieren");
      return false;
    }
  };

  const updateRisksOpportunities = async (data: { risks: string[]; opportunities: string[] }) => {
    if (!caseFileId) return false;

    try {
      const { error } = await supabase
        .from('case_files')
        .update({ risks_and_opportunities: data as unknown as import('@/integrations/supabase/types').Json })
        .eq('id', caseFileId);

      if (error) throw error;
      await fetchCaseFile();
      notify.success("Risiken & Chancen aktualisiert");
      return true;
    } catch (error) {
      notify.error("Fehler beim Aktualisieren");
      return false;
    }
  };

  const completeTask = async (taskId: string) => {
    try {
      const { error } = await supabase
        .from('tasks')
        .update({ status: 'completed' })
        .eq('id', taskId);

      if (error) throw error;
      await fetchTasks();
      notify.success("Aufgabe abgeschlossen");
      return true;
    } catch (error) {
      notify.error("Fehler beim Abschließen");
      return false;
    }
  };

  const updateAssignedTo = async (userId: string | null) => {
    if (!caseFileId) return false;

    try {
      const { error } = await supabase
        .from('case_files')
        .update({ assigned_to: userId })
        .eq('id', caseFileId);

      if (error) throw error;
      await fetchCaseFile();
      notify.success("Zuständiger Bearbeiter aktualisiert");
      return true;
    } catch (error) {
      notify.error("Fehler beim Aktualisieren");
      return false;
    }
  };

  const assignFromMatrix = async (userId: string | null) => {
    const tenantId = caseFile?.tenant_id;
    if (!caseFileId || !tenantId) return false;

    try {
      if (!userId) {
        const { error } = await supabase.from('case_files').update({ assigned_to: null }).eq('id', caseFileId);
        if (error) throw error;
        await fetchCaseFile();
        notify.success("Zuständiger Bearbeiter aktualisiert");
        return true;
      }
      const { error } = await supabase.rpc('assign_from_responsibility_matrix', {
        p_tenant: tenantId, p_kind: 'case_file', p_id: caseFileId, p_user: userId,
      });

      if (error) throw error;
      await fetchCaseFile();
      notify.success("Zuständiger Bearbeiter aktualisiert");
      return true;
    } catch (error) {
      notify.error("Fehler beim Aktualisieren");
      return false;
    }
  };

  const updateProcessingStatuses = async (statuses: string[]) => {
    if (!caseFileId) return false;

    try {
      const { error } = await supabase
        .from('case_files')
        .update({ processing_statuses: statuses })
        .eq('id', caseFileId);

      if (error) throw error;
      await fetchCaseFile();
      notify.success("Bearbeitungsstatus aktualisiert");
      return true;
    } catch (error) {
      notify.error("Fehler beim Aktualisieren");
      return false;
    }
  };

  useEffect(() => {
    if (caseFileId) {
      fetchAll();
    }
  }, [caseFileId, fetchAll]);

  return {
    caseFile,
    contacts,
    documents,
    tasks,
    appointments,
    letters,
    notes,
    timeline,
    interactions,
    loading,
    refresh: fetchAll,
    addContact,
    removeContact,
    addDocument,
    uploadDocument,
    removeDocument,
    addTask,
    removeTask,
    addAppointment,
    removeAppointment,
    addLetter,
    removeLetter,
    addNote,
    updateNote,
    deleteNote,
    addTimelineEntry,
    deleteTimelineEntry,
    addInteraction,
    updateCurrentStatus,
    updateRisksOpportunities,
    completeTask,
    updateAssignedTo,
    assignFromMatrix,
    updateProcessingStatuses,
  };
};
