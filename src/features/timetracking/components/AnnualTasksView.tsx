import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { debugConsole } from "@/utils/debugConsole";
import { useAuth } from "@/hooks/useAuth";
import { useTenant } from "@/hooks/useTenant";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { useResolvedUserRole } from "@/hooks/useResolvedUserRole";
import { useTenantProfiles } from "@/hooks/useTenantProfiles";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { annualDueDay, annualTaskStatus, canDelegateAnnualTask } from "../annualTaskRules";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { 
  Calendar, 
  CheckCircle2, 
  Clock, 
  AlertTriangle, 
  RefreshCcw, 
  Zap, 
  Users, 
  Info,
  Loader2
} from "lucide-react";
import { format } from "date-fns";
import { de } from "date-fns/locale";
import { cn } from "@/lib/utils";
import { notify } from "@/lib/notify";
import { isRecord } from "@/components/administration/jsonValue";

interface AnnualTask {
  id: string;
  title: string;
  description: string | null;
  category: string;
  due_month: number;
  due_day: number | null;
  is_system_task: boolean | null;
  auto_execute: boolean | null;
  execute_function: string | null;
}

interface AnnualTaskCompletion {
  id: string;
  annual_task_id: string | null;
  year: number;
  completed_at: string | null;
  completed_by: string | null;
  notes: string | null;
  linked_task_id: string | null;
}

interface AnnualTaskWithStatus extends AnnualTask {
  completion?: AnnualTaskCompletion;
  status: 'completed' | 'due' | 'upcoming' | 'overdue';
}

interface ExecutionResult {
  success: boolean;
  affected_employees?: number;
  archived_year?: number;
  new_year?: number;
  message?: string;
}

const parseExecutionResult = (value: unknown): ExecutionResult | null => {
  if (!isRecord(value) || typeof value.success !== "boolean") return null;
  return {
    success: value.success,
    affected_employees: typeof value.affected_employees === "number" ? value.affected_employees : undefined,
    archived_year: typeof value.archived_year === "number" ? value.archived_year : undefined,
    new_year: typeof value.new_year === "number" ? value.new_year : undefined,
    message: typeof value.message === "string" ? value.message : undefined,
  };
};

const MONTH_NAMES = [
  "Januar", "Februar", "März", "April", "Mai", "Juni",
  "Juli", "August", "September", "Oktober", "November", "Dezember"
];

const CATEGORY_LABELS: Record<string, string> = {
  employee: "Mitarbeiter",
  admin: "Administration",
  calendar: "Kalender",
  system: "System",
};

const CATEGORY_COLORS: Record<string, string> = {
  employee: "bg-palette-blue/20 text-palette-blue",
  admin: "bg-palette-purple/20 text-palette-purple",
  calendar: "bg-palette-green/20 text-palette-green",
  system: "bg-muted text-foreground",
};

const FUNCTION_DESCRIPTIONS = {
  execute_reset_vacation_days: {
    title: "Urlaubstage zurücksetzen",
    actions: [
      "Archiviert Urlaubsstatistik des Vorjahres",
      "Berechnet Resturlaub für alle Mitarbeiter",
      "Überträgt Resturlaub ins neue Jahr (verfällt am 31. März)",
    ],
  },
  execute_archive_sick_days: {
    title: "Krankentage archivieren",
    actions: [
      "Speichert Krankentage-Statistik des Vorjahres",
      "Erstellt Jahresübersicht für jeden Mitarbeiter",
    ],
  },
  execute_expire_carry_over: {
    title: "Resturlaub verfallen lassen",
    actions: [
      "Setzt alle übertragenen Urlaubstage auf 0",
      "Dokumentiert verfallene Tage",
    ],
  },
  generate_current_year_stats: {
    title: "Jahresstatistik erstellen",
    actions: [
      "Erstellt Statistik für das aktuelle Jahr",
      "Berechnet genommene Urlaubstage",
      "Erfasst Krankentage",
    ],
  },
} satisfies Record<string, { title: string; actions: string[] }>;

type AnnualTaskFunction = keyof typeof FUNCTION_DESCRIPTIONS;

const isAnnualTaskFunction = (value: string | null): value is AnnualTaskFunction =>
  value !== null && Object.prototype.hasOwnProperty.call(FUNCTION_DESCRIPTIONS, value);

export function AnnualTasksView() {
  const { user } = useAuth();
  const { currentTenant } = useTenant();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { isAdmin } = useResolvedUserRole();
  const { data: profiles } = useTenantProfiles();
  const [delegatingTask, setDelegatingTask] = useState<AnnualTaskWithStatus | null>(null);
  const [assignee, setAssignee] = useState("office");
  const [delegating, setDelegating] = useState(false);
  const [loading, setLoading] = useState(true);
  const [tasks, setTasks] = useState<AnnualTaskWithStatus[]>([]);
  const [selectedTask, setSelectedTask] = useState<AnnualTaskWithStatus | null>(null);
  const [completionNotes, setCompletionNotes] = useState("");
  const [completing, setCompleting] = useState(false);
  const [enableAutoExecute, setEnableAutoExecute] = useState(false);
  const [affectedCount, setAffectedCount] = useState<number | null>(null);
  const [executionResult, setExecutionResult] = useState<ExecutionResult | null>(null);
  const [generatingStats, setGeneratingStats] = useState(false);
  const [generatingPreviousStats, setGeneratingPreviousStats] = useState(false);

  const currentYear = new Date().getFullYear();

  useEffect(() => {
    loadTasks();
  }, [currentTenant?.id]);

  useEffect(() => {
    if (selectedTask) {
      setEnableAutoExecute(selectedTask.auto_execute || false);
      // Load affected employee count if task has execute function
      if (selectedTask.execute_function) {
        loadAffectedCount();
      }
    }
  }, [selectedTask]);

  const loadTasks = async () => {
    if (!currentTenant) return;
    setLoading(true);

    try {
      const { data: tasksData, error: tasksError } = await supabase
        .from("annual_tasks")
        .select("id,title,description,category,due_month,due_day,is_system_task,auto_execute,execute_function")
        .eq("tenant_id", currentTenant.id)
        .order("due_month", { ascending: true });

      if (tasksError) throw tasksError;

      const taskIds = (tasksData || []).map(t => t.id);
      if (taskIds.length === 0) {
        setTasks([]);
        setLoading(false);
        return;
      }

      const { data: completionsData, error: completionsError } = await supabase
        .from("annual_task_completions")
        .select("id,annual_task_id,year,completed_at,completed_by,notes,linked_task_id")
        .in("annual_task_id", taskIds)
        .eq("year", currentYear);

      if (completionsError) throw completionsError;

      const completionMap = new Map<string, AnnualTaskCompletion>(
        ((completionsData || []) as AnnualTaskCompletion[])
          .filter((c) => c.annual_task_id !== null)
          .map((c) => [c.annual_task_id as string, c])
      );

      const tasksWithStatus: AnnualTaskWithStatus[] = ((tasksData || []) as AnnualTask[]).map((task) => {
        const completion = completionMap.get(task.id);
        const status = annualTaskStatus(task, currentYear, completion?.completed_at);

        return { ...task, completion, status };
      });

      setTasks(tasksWithStatus);
    } catch (error) {
      debugConsole.error("Error loading annual tasks:", error);
      notify.actionError("Jahresaufgaben laden", {
        error,
        impact: "Die Liste bleibt möglicherweise unvollständig.",
        nextStep: "Laden Sie die Ansicht neu.",
      });
    } finally {
      setLoading(false);
    }
  };

  const handleDelegate = async () => {
    if (!delegatingTask || !currentTenant || !isAdmin) return;
    setDelegating(true);
    try {
      const { data, error } = await supabase.rpc("spawn_annual_task_to_stafette", {
        _annual_task_id: delegatingTask.id,
        _year: currentYear,
        ...(assignee !== "office" ? { _assignee: assignee } : {}),
      });
      if (error) throw error;
      if (!data) throw new Error("Keine verknüpfte Aufgabe zurückgegeben");
      await queryClient.invalidateQueries({ queryKey: ["my-work-tasks"] });
      setDelegatingTask(null);
      await loadTasks();
      notify.success("Jahresaufgabe ins Büro übergeben");
    } catch (error) {
      notify.actionError("Jahresaufgabe übergeben", {
        error,
        impact: "Die Aufgabe wurde nicht ins Büro übergeben.",
        nextStep: "Laden Sie die Jahresaufgaben neu und versuchen Sie es erneut.",
      });
    } finally {
      setDelegating(false);
    }
  };

  const loadAffectedCount = async () => {
    if (!currentTenant) return;
    
    try {
      // Get tenant user IDs first
      const { data: memberships } = await supabase
        .from("user_tenant_memberships")
        .select("user_id")
        .eq("tenant_id", currentTenant.id)
        .eq("is_active", true);
      
      if (!memberships || memberships.length === 0) {
        setAffectedCount(0);
        return;
      }
      
      const userIds = (memberships as Array<{ user_id: string }>).map((m) => m.user_id);
      
      // Count employees managed by these users
      const { count } = await supabase
        .from("employee_settings")
        .select("id", { count: 'exact', head: true })
        .in("admin_id", userIds);
      
      setAffectedCount(count || 0);
    } catch (error) {
      debugConsole.error("Error loading affected count:", error);
      setAffectedCount(null);
    }
  };

  const handleMarkComplete = async () => {
    if (!selectedTask || !user || !currentTenant || selectedTask.completion?.linked_task_id) return;
    setCompleting(true);
    setExecutionResult(null);

    try {
      let result: ExecutionResult | null = null;

      // Execute the function if available
      if (selectedTask.execute_function) {
        if (!isAnnualTaskFunction(selectedTask.execute_function)) {
          notify.error("Unbekannte Jahresfunktion", {
            description: "Die hinterlegte Funktion ist in dieser Ansicht nicht verfügbar.",
          });
          setCompleting(false);
          return;
        }
        const { data, error } = await supabase.rpc(
          selectedTask.execute_function,
          { p_tenant_id: currentTenant.id }
        );

        if (error) {
          debugConsole.error("Function execution error:", error);
          notify.actionError("Jahresaufgabe abschließen", {
            error,
            impact: "Die Aufgabe bleibt offen.",
            nextStep: "Laden Sie die Jahresaufgaben neu und versuchen Sie es erneut.",
          });
          setCompleting(false);
          return;
        }

        result = parseExecutionResult(data);
        if (!result) {
          notify.error("Ungültiges Funktionsergebnis", {
            description: "Die Jahresfunktion hat kein auswertbares Ergebnis geliefert.",
          });
          setCompleting(false);
          return;
        }
        setExecutionResult(result);
      }

      // Update auto_execute setting if changed
      if (selectedTask.is_system_task && enableAutoExecute !== selectedTask.auto_execute) {
        await supabase
          .from("annual_tasks")
          .update({ auto_execute: enableAutoExecute })
          .eq("id", selectedTask.id)
          .eq("tenant_id", currentTenant.id);
      }

      // Mark task as completed
      const { error } = await supabase
        .from("annual_task_completions")
        .upsert({
          annual_task_id: selectedTask.id,
          year: currentYear,
          completed_at: new Date().toISOString(),
          completed_by: user.id,
          notes: completionNotes || (result ? JSON.stringify(result) : null),
        }, {
          onConflict: 'annual_task_id,year'
        });

      if (error) throw error;

      const successMessage = result 
        ? `${result.message || 'Aufgabe erledigt'} (${result.affected_employees || 0} Mitarbeiter betroffen)`
        : "Aufgabe als erledigt markiert";

      notify.success("Erfolgreich", { description: successMessage 
});
      
      // Close dialog after short delay to show result
      setTimeout(() => {
        setSelectedTask(null);
        setCompletionNotes("");
        setExecutionResult(null);
        loadTasks();
      }, result ? 2000 : 500);

    } catch (error: unknown) {
      debugConsole.error("Error completing task:", error);
      notify.actionError("Jahresaufgabe abschließen", {
        error,
        impact: "Die Aufgabe bleibt offen.",
        nextStep: "Laden Sie die Jahresaufgaben neu und versuchen Sie es erneut.",
      });
    } finally {
      setCompleting(false);
    }
  };

  const getStatusIcon = (status: AnnualTaskWithStatus['status']) => {
    switch (status) {
      case 'completed':
        return <CheckCircle2 className="h-4 w-4 text-palette-green" />;
      case 'overdue':
        return <AlertTriangle className="h-4 w-4 text-palette-red" />;
      case 'due':
        return <Clock className="h-4 w-4 text-palette-orange" />;
      default:
        return <Calendar className="h-4 w-4 text-muted-foreground" />;
    }
  };

  const getStatusBadge = (status: AnnualTaskWithStatus['status']) => {
    switch (status) {
      case 'completed':
        return <Badge variant="default" className="bg-palette-green">Erledigt</Badge>;
      case 'overdue':
        return <Badge variant="destructive">Überfällig</Badge>;
      case 'due':
        return <Badge variant="secondary" className="bg-palette-orange/20 text-palette-orange">Fällig</Badge>;
      default:
        return <Badge variant="outline">Anstehend</Badge>;
    }
  };

  const getFunctionInfo = (functionName: string | null) => {
    if (!functionName) return null;
    return FUNCTION_DESCRIPTIONS[functionName] || null;
  };

  const handleGenerateStats = async () => {
    if (!currentTenant) return;
    setGeneratingStats(true);
    
    try {
      const { data, error } = await supabase.rpc(
        'generate_current_year_stats',
        { p_tenant_id: currentTenant.id }
      );

      if (error) throw error;

      const result = parseExecutionResult(data);
      if (!result) throw new Error("Ungültiges Ergebnis der Jahresstatistik.");
      notify.success("Jahresstatistik erstellt", { 
        description: `${result.affected_employees || 0} Mitarbeiter wurden aktualisiert.`
      
});
    } catch (error: unknown) {
      debugConsole.error("Error generating stats:", error);
      notify.actionError("Jahresstatistik erstellen", {
        error,
        impact: "Die Statistik wurde nicht erstellt.",
        nextStep: "Laden Sie die Ansicht neu und versuchen Sie es erneut.",
      });
    } finally {
      setGeneratingStats(false);
    }
  };

  const handleGeneratePreviousYearStats = async () => {
    if (!currentTenant) return;
    setGeneratingPreviousStats(true);
    
    try {
      const { data, error } = await supabase.rpc(
        'generate_yearly_stats_for_year',
        { p_tenant_id: currentTenant.id, p_year: currentYear - 1 }
      );

      if (error) throw error;

      const result = data as { success: boolean; year: number; affected_employees: number };
      notify.success(`Jahresstatistik ${currentYear - 1} erstellt`, { 
        description: `${result.affected_employees || 0} Mitarbeiter wurden archiviert.`
      
});
    } catch (error: unknown) {
      debugConsole.error("Error generating previous year stats:", error);
      notify.actionError("Vorjahresstatistik erstellen", {
        error,
        impact: "Die Vorjahresstatistik wurde nicht erstellt.",
        nextStep: "Laden Sie die Ansicht neu und versuchen Sie es erneut.",
      });
    } finally {
      setGeneratingPreviousStats(false);
    }
  };

  const overdueCount = tasks.filter(t => t.status === 'overdue').length;
  const dueCount = tasks.filter(t => t.status === 'due').length;
  const completedCount = tasks.filter(t => t.status === 'completed').length;

  if (loading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <RefreshCcw className="h-5 w-5" />
            Jährliche Aufgaben
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-12 bg-muted animate-pulse rounded" />
            ))}
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <RefreshCcw className="h-5 w-5" />
            Jährliche Aufgaben {currentYear}
          </CardTitle>
          <CardDescription>
            Wiederkehrende Aufgaben die jedes Jahr anfallen
          </CardDescription>
          <div className="flex gap-2 mt-2 flex-wrap">
            {overdueCount > 0 && (
              <Badge variant="destructive">{overdueCount} überfällig</Badge>
            )}
            {dueCount > 0 && (
              <Badge variant="secondary">{dueCount} fällig</Badge>
            )}
            <Badge variant="outline">{completedCount}/{tasks.length} erledigt</Badge>
            <div className="flex gap-2 ml-auto">
              <Button 
                variant="outline" 
                size="sm" 
                onClick={handleGeneratePreviousYearStats}
                disabled={generatingPreviousStats}
              >
                {generatingPreviousStats ? (
                  <>
                    <Loader2 className="h-3 w-3 mr-1 animate-spin" />
                    Erstelle...
                  </>
                ) : (
                  <>
                    <RefreshCcw className="h-3 w-3 mr-1" />
                    Statistik {currentYear - 1} erstellen
                  </>
                )}
              </Button>
              <Button 
                variant="outline" 
                size="sm" 
                onClick={handleGenerateStats}
                disabled={generatingStats}
              >
                {generatingStats ? (
                  <>
                    <Loader2 className="h-3 w-3 mr-1 animate-spin" />
                    Erstelle...
                  </>
                ) : (
                  <>
                    <RefreshCcw className="h-3 w-3 mr-1" />
                    Statistik {currentYear} erstellen
                  </>
                )}
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {tasks.length === 0 ? (
            <p className="text-center text-muted-foreground py-4">
              Keine jährlichen Aufgaben definiert
            </p>
          ) : (
            <ScrollArea className="h-[400px]">
              <div className="space-y-2">
                {tasks.map((task) => (
                  <div
                    key={task.id}
                    className={cn(
                      "flex items-start gap-3 p-3 rounded-lg border bg-card hover:bg-muted/50 transition-colors",
                      task.status === 'overdue' && "border-l-4 border-l-palette-red",
                      task.status === 'due' && "border-l-4 border-l-palette-orange",
                      task.status === 'completed' && "border-l-4 border-l-palette-green"
                    )}
                  >
                    <div className="mt-0.5">
                      {getStatusIcon(task.status)}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={cn(
                          "font-medium text-sm",
                          task.status === 'completed' && "line-through text-muted-foreground"
                        )}>
                          {task.title}
                        </span>
                        <Badge className={CATEGORY_COLORS[task.category] || ""}>
                          {CATEGORY_LABELS[task.category] || task.category}
                        </Badge>
                        {getStatusBadge(task.status)}
                        {task.completion?.linked_task_id && task.status !== "completed" && <Badge variant="outline">Im Büro</Badge>}
                        {task.auto_execute && (
                          <Badge variant="outline" className="gap-1">
                            <Zap className="h-3 w-3" />
                            Auto
                          </Badge>
                        )}
                        {task.execute_function && (
                          <Badge variant="outline" className="gap-1 text-palette-blue">
                            <Zap className="h-3 w-3" />
                            Aktion
                          </Badge>
                        )}
                      </div>
                      {task.description && (
                        <p className="text-xs text-muted-foreground mt-1">
                          {task.description}
                        </p>
                      )}
                      <p className="text-xs text-muted-foreground mt-1">
                        Fällig: {MONTH_NAMES[task.due_month - 1]}
                        {task.due_day && `, ${task.due_day}.`}
                      </p>
                      {task.completion?.completed_at && (
                        <p className="text-xs text-palette-green mt-1">
                          Erledigt am {format(new Date(task.completion.completed_at), "dd.MM.yyyy", { locale: de })}
                        </p>
                      )}
                    </div>
                    <div className="flex shrink-0 flex-col gap-2">
                    {task.completion?.linked_task_id && (
                      <Button variant="outline" size="sm" onClick={() => navigate(`/tasks?id=${task.completion?.linked_task_id}`)}>
                        Büroaufgabe öffnen
                      </Button>
                    )}
                    {isAdmin && canDelegateAnnualTask(task, task.completion) && (
                      <Button variant="outline" size="sm" onClick={() => { setAssignee("office"); setDelegatingTask(task); }}>
                        Ins Büro geben
                      </Button>
                    )}
                    {task.status !== 'completed' && !task.completion?.linked_task_id && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setSelectedTask(task)}
                      >
                        {task.execute_function ? "Ausführen" : "Erledigen"}
                      </Button>
                    )}
                    </div>
                  </div>
                ))}
              </div>
            </ScrollArea>
          )}
        </CardContent>
      </Card>

      <Dialog open={!!delegatingTask} onOpenChange={(open) => { if (!open && !delegating) setDelegatingTask(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Jahresaufgabe ins Büro geben</DialogTitle>
            <DialogDescription>{delegatingTask?.title} · {currentYear}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <Label>Zuständig</Label>
            <Select value={assignee} onValueChange={setAssignee} disabled={delegating}>
              <SelectTrigger aria-label="Zuständige Person"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="office">Büroleitung (automatisch)</SelectItem>
                {profiles.map(profile => <SelectItem key={profile.user_id} value={profile.user_id}>{profile.display_name || "Teammitglied"}</SelectItem>)}
              </SelectContent>
            </Select>
            <p className="text-caption text-muted-foreground">Frist: {delegatingTask ? format(new Date(`${annualDueDay(delegatingTask, currentYear)}T12:00:00`), "dd.MM.yyyy") : ""}</p>
          </div>
          <DialogFooter>
            <Button variant="outline" disabled={delegating} onClick={() => setDelegatingTask(null)}>Abbrechen</Button>
            <Button disabled={delegating} onClick={() => void handleDelegate()}>{delegating && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Ins Büro geben</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Enhanced Completion Dialog */}
      <Dialog open={!!selectedTask} onOpenChange={(open) => {
        if (!open) {
          setSelectedTask(null);
          setCompletionNotes("");
          setExecutionResult(null);
        }
      }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {selectedTask?.execute_function ? (
                <>
                  <Zap className="h-5 w-5 text-palette-blue" />
                  Aufgabe ausführen
                </>
              ) : (
                "Aufgabe als erledigt markieren"
              )}
            </DialogTitle>
            <DialogDescription>
              {selectedTask?.title}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            {/* Task Description */}
            {selectedTask?.description && (
              <p className="text-sm text-muted-foreground">{selectedTask.description}</p>
            )}

            {/* Function Actions Preview */}
            {selectedTask?.execute_function && (
              <div className="bg-palette-blue/10 rounded-lg p-4 space-y-3">
                <div className="flex items-center gap-2 text-palette-blue">
                  <Info className="h-4 w-4" />
                  <span className="font-medium text-sm">Diese Aufgabe führt folgende Aktionen aus:</span>
                </div>
                <ul className="space-y-1.5 text-sm text-palette-blue">
                  {getFunctionInfo(selectedTask.execute_function)?.actions.map((action, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <span className="text-palette-blue">•</span>
                      {action}
                    </li>
                  ))}
                </ul>
                {affectedCount !== null && (
                  <div className="flex items-center gap-2 pt-2 border-t border-palette-blue/30">
                    <Users className="h-4 w-4 text-palette-blue" />
                    <span className="text-sm text-palette-blue">
                      Betroffene Mitarbeiter: <strong>{affectedCount}</strong>
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Execution Result */}
            {executionResult && (
              <div className={cn(
                "rounded-lg p-4",
                executionResult.success 
                  ? "bg-palette-green/10 text-palette-green"
                  : "bg-palette-red/10 text-palette-red"
              )}>
                <div className="flex items-center gap-2">
                  {executionResult.success ? (
                    <CheckCircle2 className="h-5 w-5" />
                  ) : (
                    <AlertTriangle className="h-5 w-5" />
                  )}
                  <span className="font-medium">{executionResult.message}</span>
                </div>
                {executionResult.affected_employees !== undefined && (
                  <p className="text-sm mt-1">
                    {executionResult.affected_employees} Mitarbeiter betroffen
                  </p>
                )}
              </div>
            )}

            {/* Auto Execute Toggle */}
            {selectedTask?.is_system_task && selectedTask?.execute_function && !executionResult && (
              <>
                <Separator />
                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <Label htmlFor="auto-execute" className="text-sm font-medium">
                      Automatisch ausführen
                    </Label>
                    <p className="text-xs text-muted-foreground">
                      Aufgabe wird automatisch zum Fälligkeitsdatum ausgeführt
                    </p>
                  </div>
                  <Switch
                    id="auto-execute"
                    checked={enableAutoExecute}
                    onCheckedChange={setEnableAutoExecute}
                  />
                </div>
              </>
            )}

            {/* Notes */}
            {!executionResult && (
              <div>
                <Label className="text-sm font-medium">Notizen (optional)</Label>
                <Textarea
                  value={completionNotes}
                  onChange={(e) => setCompletionNotes(e.target.value)}
                  placeholder="Anmerkungen zur Erledigung..."
                  className="mt-1"
                />
              </div>
            )}
          </div>

          <DialogFooter>
            {!executionResult && (
              <>
                <Button variant="outline" onClick={() => setSelectedTask(null)}>
                  Abbrechen
                </Button>
                <Button onClick={handleMarkComplete} disabled={completing}>
                  {completing ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      Wird ausgeführt...
                    </>
                  ) : selectedTask?.execute_function ? (
                    <>
                      <Zap className="h-4 w-4 mr-2" />
                      Jetzt ausführen
                    </>
                  ) : (
                    "Als erledigt markieren"
                  )}
                </Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
