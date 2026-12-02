import { useState, useEffect } from "react";
import { Archive, Trash2, Download, Settings, Calendar, Flag, Tag } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { debugConsole } from '@/utils/debugConsole';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { getActiveTenantScope } from "@/integrations/supabase/tenantScope";
import { notify } from "@/lib/notify";
import { deleteDecision } from "@/features/decisions/api";
import { useNotificationHighlight } from "@/hooks/useNotificationHighlight";
import { useTenant } from "@/hooks/useTenant";
type ArchivedTaskRow = Tables<"archived_tasks">;
type TaskDecisionRow = Tables<"task_decisions">;
type TaskDecisionResponseRow = Tables<"task_decision_responses">;

interface ArchivedDecisionTaskRelation {
  title: string;
}

interface ArchivedDecisionRow extends Pick<TaskDecisionRow, "id" | "task_id" | "title" | "description" | "created_at" | "archived_at" | "archived_by"> {
  tasks: ArchivedDecisionTaskRelation;
}

interface DecisionResponseCount {
  yes: number;
  no: number;
  question: number;
}

interface ArchivedTask {
  id: string;
  task_id: string;
  title: string;
  description: string | null;
  priority: "low" | "medium" | "high";
  category: "legislation" | "constituency" | "committee" | "personal";
  assigned_to?: string | null;
  progress?: number | null;
  due_date: string | null;
  completed_at: string;
  archived_at: string;
  auto_delete_after_days?: number | null;
}

interface ArchiveSettings {
  auto_delete_after_days?: number | null;
}

interface ArchivedDecision {
  id: string;
  task_id: string | null;
  title: string;
  description: string | null;
  created_at: string;
  archived_at: string;
  archived_by: string;
  task_title: string;
  yes_count: number;
  no_count: number;
  question_count: number;
}

export function TaskArchiveView() {
  const [archivedTasks, setArchivedTasks] = useState<ArchivedTask[]>([]);
  const [archivedDecisions, setArchivedDecisions] = useState<ArchivedDecision[]>([]);
  const [archiveSettings, setArchiveSettings] = useState<ArchiveSettings>({});
  
  const [loading, setLoading] = useState(true);
  // Archivierte Aufgaben werden aus der globalen Suche mit ?highlight=<id> verlinkt.
  const { isHighlighted, highlightRef } = useNotificationHighlight();
  // Nur der Wechselimpuls: den Mandanten selbst lesen Liste und Löschpfad aus
  // derselben zentralen Quelle (getActiveTenantScope).
  const { currentTenant } = useTenant();
  const activeTenantId = currentTenant?.id ?? null;

  useEffect(() => {
    loadArchivedTasks();
    loadArchivedDecisions();
    loadArchiveSettings();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTenantId]);

  const loadArchivedTasks = async () => {
    try {
      const { data, error } = await supabase
        .from('archived_tasks')
        .select('id, task_id, title, description, priority, category, assigned_to, progress, due_date, completed_at, archived_at, auto_delete_after_days')
        .order('archived_at', { ascending: false });

      if (error) throw error;
      // Convert database format to component format
      const formattedTasks: ArchivedTask[] = (data ?? []).map((task: ArchivedTaskRow) => ({
        id: task.id,
        task_id: task.task_id,
        title: task.title,
        description: task.description || '',
        priority: task.priority as ArchivedTask['priority'],
        category: task.category as ArchivedTask['category'],
        assigned_to: task.assigned_to || undefined,
        progress: task.progress || undefined,
        due_date: task.due_date,
        completed_at: task.completed_at,
        archived_at: task.archived_at,
        auto_delete_after_days: task.auto_delete_after_days || undefined,
      }));
      
      setArchivedTasks(formattedTasks);
    } catch (error) {
      debugConsole.error('Error loading archived tasks:', error);
      notify.error("Fehler", {
        description: "Archivierte Aufgaben konnten nicht geladen werden."
});
    } finally {
      setLoading(false);
    }
  };

  const loadArchivedDecisions = async () => {
    // Dieselbe Mandantenquelle wie deleteDecision: nur der zentral geprüfte
    // aktive Mandant. Sonst listet das Archiv Entscheidungen anderer Büros, an
    // denen der RPC-Löschpfad anschließend mit der Mandantenprüfung scheitert.
    const tenantId = getActiveTenantScope()?.tenantId;
    if (!tenantId) {
      setArchivedDecisions([]);
      return;
    }

    try {
      const { data, error } = await supabase
        .from('task_decisions')
        .select(`
          id,
          task_id,
          title,
          description,
          created_at,
          archived_at,
          archived_by,
          tasks!inner (
            title
          )
        `)
        .eq('status', 'archived')
        .eq('tenant_id', tenantId)
        .order('archived_at', { ascending: false });

      if (error) throw error;

      // Get response counts for each decision
      const decisionIds = (data ?? []).map((decision: ArchivedDecisionRow) => decision.id);
      const { data: responses } = await supabase
        .from('task_decision_responses')
        .select('decision_id, response_type')
        .in('decision_id', decisionIds);

      const responseCounts = ((responses ?? []) as Array<Pick<TaskDecisionResponseRow, 'decision_id' | 'response_type'>>).reduce<Record<string, DecisionResponseCount>>((acc, response) => {
        const decisionId = response.decision_id;
        if (!decisionId) return acc;
        if (!acc[decisionId]) {
          acc[decisionId] = { yes: 0, no: 0, question: 0 };
        }
        const rt = response.response_type;
        if (rt === 'yes' || rt === 'no' || rt === 'question') {
          acc[decisionId][rt] += 1;
        }
        return acc;
      }, {});

      const formattedDecisions: ArchivedDecision[] = (data ?? []).map((decision: ArchivedDecisionRow) => ({
        id: decision.id,
        task_id: decision.task_id,
        title: decision.title,
        description: decision.description,
        created_at: decision.created_at,
        archived_at: decision.archived_at || '',
        archived_by: decision.archived_by || '',
        task_title: decision.tasks.title,
        yes_count: responseCounts[decision.id]?.yes || 0,
        no_count: responseCounts[decision.id]?.no || 0,
        question_count: responseCounts[decision.id]?.question || 0,
      }));

      setArchivedDecisions(formattedDecisions);
    } catch (error) {
      debugConsole.error('Error loading archived decisions:', error);
    }
  };

  const loadArchiveSettings = async () => {
    try {
      const { data, error } = await supabase
        .from('task_archive_settings')
        .select('auto_delete_after_days, user_id')
        .single();

      if (error && error.code !== 'PGRST116') throw error;
      setArchiveSettings(data ?? {});
    } catch (error) {
      debugConsole.error('Error loading archive settings:', error);
    }
  };

  const handleArchiveSettingsChange = async (value: string) => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      const newSettings = {
        auto_delete_after_days: value === "never" ? null : parseInt(value)
      };

      const { error } = await supabase
        .from('task_archive_settings')
        .upsert({
          user_id: user.id,
          auto_delete_after_days: newSettings.auto_delete_after_days,
        });

      if (error) throw error;

      setArchiveSettings(newSettings);
      notify.success("Einstellungen gespeichert", {
        description: "Archiv-Einstellungen wurden automatisch aktualisiert."
});
    } catch (error) {
      debugConsole.error('Error saving archive settings:', error);
      notify.error("Fehler", {
        description: "Einstellungen konnten nicht gespeichert werden."
});
    }
  };

  const deleteArchivedTask = async (taskId: string) => {
    try {
      const { error } = await supabase
        .from('archived_tasks')
        .delete()
        .eq('id', taskId);

      if (error) throw error;

      setArchivedTasks(prev => prev.filter(t => t.id !== taskId));
      notify.success("Aufgabe gelöscht", {
        description: "Die archivierte Aufgabe wurde endgültig gelöscht."
});
    } catch (error) {
      debugConsole.error('Error deleting archived task:', error);
      notify.error("Fehler", {
        description: "Aufgabe konnte nicht gelöscht werden."
});
    }
  };

  const deleteArchivedDecision = async (decisionId: string) => {
    try {
      await deleteDecision(decisionId);

      setArchivedDecisions(prev => prev.filter(d => d.id !== decisionId));
      notify.success("Entscheidung gelöscht", {
        description: "Die archivierte Entscheidung wurde endgültig gelöscht."
});
    } catch (error) {
      debugConsole.error('Error deleting archived decision:', error);
      const message = error && typeof error === "object" && "message" in error
        ? String((error as { message?: unknown }).message ?? "")
        : "";
      notify.error("Nicht gelöscht", {
        description: message || "Entscheidung konnte nicht gelöscht werden."
});
    }
  };

  const exportArchivedTasks = () => {
    const csvContent = [
      ['Titel', 'Beschreibung', 'Priorität', 'Kategorie', 'Zugewiesen an', 'Fälligkeitsdatum', 'Abgeschlossen am', 'Archiviert am'].join(','),
      ...archivedTasks.map(task => [
        `"${task.title}"`,
        `"${task.description || ''}"`,
        task.priority,
        task.category,
        `"${task.assigned_to || ''}"`,
        task.due_date,
        task.completed_at,
        task.archived_at
      ].join(','))
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `archived_tasks_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    window.URL.revokeObjectURL(url);
  };

  const getPriorityColor = (priority: ArchivedTask["priority"]) => {
    switch (priority) {
      case "high":
        return "bg-destructive text-destructive-foreground";
      case "medium":
        return "bg-government-gold text-white";
      case "low":
        return "bg-muted text-muted-foreground";
    }
  };

  const getCategoryColor = (category: ArchivedTask["category"]) => {
    switch (category) {
      case "legislation":
        return "bg-primary text-primary-foreground";
      case "committee":
        return "bg-government-blue text-white";
      case "constituency":
        return "bg-palette-purple/20 text-palette-purple";
      case "personal":
        return "bg-palette-orange/20 text-palette-orange";
    }
  };

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    return date.toLocaleDateString("de-DE", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const getTaskDeleteInfo = (task: ArchivedTask) => {
    if (!archiveSettings.auto_delete_after_days) {
      return `Archiviert: ${formatDate(task.archived_at)}`;
    }

    const archivedDate = new Date(task.archived_at);
    const deleteDate = new Date(archivedDate.getTime() + (archiveSettings.auto_delete_after_days * 24 * 60 * 60 * 1000));
    const now = new Date();
    const daysUntilDeletion = Math.max(0, Math.ceil((deleteDate.getTime() - now.getTime()) / (24 * 60 * 60 * 1000)));

    if (daysUntilDeletion === 0) {
      return `Wird heute gelöscht`;
    } else if (daysUntilDeletion === 1) {
      return `Wird morgen gelöscht`;
    } else {
      return `Wird in ${daysUntilDeletion} Tagen gelöscht`;
    }
  };

  if (loading) {
    return <div className="flex items-center justify-center p-8">Lade Archiv...</div>;
  }

  return (
    <div className="min-h-screen bg-gradient-subtle p-6">
      {/* Header */}
      <div className="mb-8">
        <div className="flex justify-between items-center mb-4">
          <div>
            <h1 className="text-3xl font-bold text-foreground mb-2 flex items-center gap-2">
              <Archive className="h-8 w-8" />
              Aufgaben-Archiv
            </h1>
            <p className="text-muted-foreground">
              Verwalten Sie Ihre abgeschlossenen und archivierten Aufgaben
            </p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={exportArchivedTasks} className="gap-2">
              <Download className="h-4 w-4" />
              Export
            </Button>
            <Select 
              value={archiveSettings.auto_delete_after_days?.toString() || "never"} 
              onValueChange={handleArchiveSettingsChange}
            >
              <SelectTrigger className="w-60">
                <SelectValue placeholder="Automatisches Löschen nach..." />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="never">Niemals löschen</SelectItem>
                <SelectItem value="30">30 Tage</SelectItem>
                <SelectItem value="90">90 Tage</SelectItem>
                <SelectItem value="180">180 Tage</SelectItem>
                <SelectItem value="365">1 Jahr</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
        <Card>
          <CardContent className="p-4">
            <div className="text-2xl font-bold">{archivedTasks.length}</div>
            <div className="text-sm text-muted-foreground">Archivierte Aufgaben</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-2xl font-bold">
              {archivedTasks.filter(t => t.priority === "high").length}
            </div>
            <div className="text-sm text-muted-foreground">Hohe Priorität</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-2xl font-bold">
              {archivedTasks.filter(t => 
                archiveSettings.auto_delete_after_days && 
                new Date(t.archived_at).getTime() + (archiveSettings.auto_delete_after_days * 24 * 60 * 60 * 1000) < Date.now()
              ).length}
            </div>
            <div className="text-sm text-muted-foreground">Ablaufend</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-2xl font-bold">
              {new Set(archivedTasks.map(t => t.category)).size}
            </div>
            <div className="text-sm text-muted-foreground">Kategorien</div>
          </CardContent>
        </Card>
      </div>

      {/* Archived Decisions Section */}
      {archivedDecisions.length > 0 && (
        <div className="mb-8">
          <h2 className="text-xl font-semibold mb-4 flex items-center gap-2">
            <Archive className="h-5 w-5" />
            Archivierte Entscheidungen ({archivedDecisions.length})
          </h2>
          <div className="space-y-3">
            {archivedDecisions.map((decision) => (
              <Card key={decision.id} className="border-l-4 border-l-palette-orange bg-card shadow-card">
                <CardContent className="p-4">
                  <div className="flex items-start justify-between">
                    <div className="flex-1">
                      <div className="flex items-center gap-2 mb-2">
                        <h3 className="font-medium text-muted-foreground line-through">{decision.title}</h3>
                        <Badge variant="outline" className="text-palette-orange border-palette-orange">
                          Entscheidung
                        </Badge>
                      </div>
                      
                      {decision.description && (
                        <p className="text-sm text-muted-foreground mb-2">{decision.description}</p>
                      )}
                      
                      <div className="flex items-center gap-4 text-xs text-muted-foreground mb-2">
                        <span>Aufgabe: {decision.task_title}</span>
                        <span>Erstellt: {formatDate(decision.created_at)}</span>
                        <span>Archiviert: {formatDate(decision.archived_at)}</span>
                      </div>
                      
                      <div className="flex items-center gap-4 text-xs">
                        <span className="flex items-center text-palette-green">
                          ✓ {decision.yes_count} Ja
                        </span>
                        <span className="flex items-center text-palette-orange">
                          ? {decision.question_count} Rückfragen
                        </span>
                        <span className="flex items-center text-palette-red">
                          ✗ {decision.no_count} Nein
                        </span>
                      </div>
                    </div>
                    
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => deleteArchivedDecision(decision.id)}
                      className="text-destructive hover:text-destructive"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      )}

      {/* Archived Tasks List */}
      <div className="space-y-4">
        {archivedTasks.length === 0 ? (
          <Card>
            <CardContent className="p-8 text-center">
              <Archive className="h-12 w-12 mx-auto mb-4 text-muted-foreground" />
              <h3 className="text-lg font-semibold mb-2">Keine archivierten Aufgaben</h3>
              <p className="text-muted-foreground">
                Abgeschlossene Aufgaben werden automatisch hier archiviert.
              </p>
            </CardContent>
          </Card>
        ) : (
          archivedTasks.map((task) => (
            <Card
              key={task.id}
              ref={highlightRef(task.id)}
              className={`bg-card shadow-card border-border ${isHighlighted(task.id) ? "notification-highlight" : ""}`}
            >
              <CardContent className="p-6">
                <div className="flex items-start justify-between">
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-2">
                      <h3 className="font-semibold text-lg text-muted-foreground line-through">
                        {task.title}
                      </h3>
                      <Badge className={getPriorityColor(task.priority)} variant="secondary">
                        <Flag className="h-3 w-3 mr-1" />
                        {task.priority === "high" ? "Hoch" : task.priority === "medium" ? "Mittel" : "Niedrig"}
                      </Badge>
                      <Badge className={getCategoryColor(task.category)} variant="secondary">
                        <Tag className="h-3 w-3 mr-1" />
                        {task.category === "legislation" ? "Gesetzgebung" : 
                         task.category === "committee" ? "Ausschuss" :
                         task.category === "constituency" ? "Wahlkreis" : "Persönlich"}
                      </Badge>
                    </div>
                    
                    {task.description && (
                      <p className="text-muted-foreground mb-3">{task.description}</p>
                    )}
                    
                    <div className="flex flex-wrap items-center gap-4 text-sm text-muted-foreground">
                      <div className="flex items-center gap-1">
                        <Calendar className="h-4 w-4" />
                        Abgeschlossen: {formatDate(task.completed_at)}
                      </div>
                      <div className="flex items-center gap-1">
                        <Archive className="h-4 w-4" />
                        {getTaskDeleteInfo(task)}
                      </div>
                      {task.assigned_to && (
                        <div>Zugewiesen an: {task.assigned_to}</div>
                      )}
                    </div>
                  </div>
                  
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => deleteArchivedTask(task.id)}
                    className="text-destructive hover:text-destructive"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </div>
    </div>
  );
}