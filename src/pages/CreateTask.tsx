import { useContactTaskContext } from "@/features/responsibilities/useContactTaskContext";
import { ResponsibilityContextFields } from "@/features/responsibilities/ResponsibilityContextFields";
import { ResponsibleSuggestion } from "@/features/responsibilities/ResponsibleSuggestion";
import { useState, useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, Plus, Tag } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { useTenant } from "@/hooks/useTenant";
import { MultiSelect } from "@/components/ui/multi-select-simple";
import { TopicSelector } from "@/components/topics/TopicSelector";
import { useCreateTaskWithTopics } from "@/hooks/useTaskTopics";
import { debugConsole } from "@/utils/debugConsole";
import { notifyTaskShared } from "@/utils/shareNotifications";
import type { Tables, TablesInsert } from "@/integrations/supabase/types";
import { notify } from "@/lib/notify";

type ProfileOption = Pick<Tables<"profiles">, "id" | "display_name" | "user_id"> & { isCurrentUser: boolean };
type TaskCategoryOption = Pick<Tables<"task_categories">, "name" | "label">;
type TaskStatusOption = Pick<Tables<"task_statuses">, "name" | "label">;
type TaskInsert = TablesInsert<"tasks">;

export default function CreateTask() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const contactId = searchParams.get('contact');
  const contactContext = useContactTaskContext(contactId);
  const [topicsTouched,setTopicsTouched] = useState(false);
  const { currentTenant } = useTenant();
  const tenantId = currentTenant?.id ?? null;
  const { saveTaskTopics } = useCreateTaskWithTopics();
  const [matrixAssignee,setMatrixAssignee] = useState<string|null>(null);
  const [loading, setLoading] = useState(false);
  const [userProfiles, setUserProfiles] = useState<ProfileOption[]>([]);
  const [_currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [taskCategories, setTaskCategories] = useState<TaskCategoryOption[]>([]);
  const [_taskStatuses, setTaskStatuses] = useState<TaskStatusOption[]>([]);
  const [formData, setFormData] = useState({
    title: "",
    description: "",
    priority: "medium",
    category: "personal",
    dueDate: "",
    assignedTo: [] as string[],
    topicIds: [] as string[],
    regionIds: [] as string[],
    committeeIds: [] as string[],
  });

  const selectedTopicIds = topicsTouched ? formData.topicIds : contactContext.data?.topicIds ?? formData.topicIds;

  debugConsole.log('🔍 CreateTask component render - formData:', formData);

  // Load user profiles and task configurations
  useEffect(() => {
    const loadData = async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return;

        setCurrentUserId(user.id);

        const [
          { data: profiles, error: profilesError },
          { data: categories, error: categoriesError },
          { data: statuses, error: statusesError },
          assigneeOptions,
        ] = await Promise.all([
          supabase.from('profiles').select('id, display_name, user_id').order('display_name'),
          supabase.from('task_categories').select('name, label').eq('is_active', true).order('order_index'),
          supabase.from('task_statuses').select('name, label').eq('is_active', true).order('order_index'),
          tenantId
            ? supabase.rpc('list_task_assignees', { p_tenant_id: tenantId }).then((result) => result.data)
            : Promise.resolve(null),
        ]);

        if (profilesError) throw profilesError;
        if (categoriesError) throw categoriesError;
        if (statusesError) throw statusesError;

        // Ansprechpersonen der zugeordneten Seite (etwa parlamentarische
        // Berater der Fraktion) stammen aus der Empfängerauswahl des
        // Mandanten; sie werden nur für die Zuweisung angeboten und erhalten
        // keinen Zugriff auf die übrigen Bürodaten.
        const partnerProfiles = (assigneeOptions ?? [])
          .filter((entry) => entry.is_linked)
          .map((entry) => ({
            id: entry.user_id,
            user_id: entry.user_id,
            display_name: `${entry.display_name} · ${entry.tenant_name}`,
            isCurrentUser: false,
          }));

        const seenProfileIds = new Set<string>();
        const sortedProfiles = [
          ...(profiles || []).map((profile) => ({
            ...profile,
            isCurrentUser: profile.user_id === user.id,
          })),
          ...partnerProfiles,
        ]
          .filter((profile) => {
            if (seenProfileIds.has(profile.user_id)) return false;
            seenProfileIds.add(profile.user_id);
            return true;
          })
          .sort((a, b) => {
            if (a.isCurrentUser) return -1;
            if (b.isCurrentUser) return 1;
            return 0;
          });

        setUserProfiles(sortedProfiles);
        setTaskCategories(categories || []);
        setTaskStatuses(statuses || []);

        // Set default category if available
        if (categories && categories.length > 0) {
          setFormData(prev => ({ ...prev, category: categories[0].name }));
        }
      } catch (error) {
        debugConsole.error('Error loading data:', error);
      }
    };

    loadData();
  }, [tenantId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (contactId && !contactContext.data) return;
    setLoading(true);

      debugConsole.log('📝 Starting task creation process');
      debugConsole.log('📝 Current tenant:', currentTenant);
      debugConsole.log('📝 Form data:', formData);

      try {
        // Validate required fields
        if (!formData.title.trim()) {
          notify.error("Fehler", {
            description: "Bitte geben Sie einen Titel für die Aufgabe ein."
});
          return;
        }

        // Get current user
        const { data: { user }, error: userError } = await supabase.auth.getUser();
        debugConsole.log('📝 User auth check:', { user: user?.id, error: userError });
        
        if (userError || !user) {
          debugConsole.error('❌ Auth error:', userError);
          notify.error("Fehler", {
            description: "Sie müssen angemeldet sein, um Aufgaben zu erstellen."
});
          return;
        }

        // Validate tenant
        if (!currentTenant?.id) {
          debugConsole.error('❌ No tenant available:', currentTenant);
          notify.error("Fehler", { 
            description: "Kein Tenant ausgewählt. Bitte laden Sie die Seite neu."
});
          return;
        }

        // Create task with assigned_to as comma-separated string
        const taskData: TaskInsert = {
          title: formData.title.trim(),
          ...(contactContext.data ? {source_type:"contact",source_id:contactContext.data.id} : {}),
          description: formData.description?.trim() || null,
          priority: formData.priority,
          category: formData.category || 'personal',
          due_date: formData.dueDate ? new Date(formData.dueDate).toISOString() : null,
          user_id: user.id,
          status: "todo",
          tenant_id: currentTenant.id,
          assigned_to: formData.assignedTo.length > 0 ? formData.assignedTo.join(', ') : null
        };

        debugConsole.log('📝 Inserting task with assigned_to field:', taskData);

        // Insert task
        const { data: insertedTask, error: insertError } = await supabase
          .from('tasks')
          .insert(taskData)
          .select()
          .single();

        if (insertError) {
          debugConsole.error('❌ Task creation error:', insertError);
          debugConsole.error('❌ Error details:', {
            message: insertError.message,
            details: insertError.details,
            hint: insertError.hint,
            code: insertError.code
          });
          
          throw new Error(insertError.message);
        }

        if (matrixAssignee && insertedTask) {
          const handover = await supabase.rpc('assign_from_responsibility_matrix', {p_tenant:currentTenant.id,p_kind:'task',p_id:insertedTask.id,p_user:matrixAssignee});
          if (handover.error) notify.error("Aufgabe erstellt, Übergabe fehlgeschlagen", {description:handover.error.message});
        }
        debugConsole.log('✅ Task created successfully:', insertedTask);

        const { data: senderProfile } = await supabase
          .from("profiles")
          .select("display_name")
          .eq("user_id", user.id)
          .maybeSingle();

        const assigneeIds = formData.assignedTo.filter((assigneeId) => assigneeId !== user.id);
        await Promise.all(
          assigneeIds.map((assigneeId) =>
            notifyTaskShared({
              recipientUserId: assigneeId,
              senderName: senderProfile?.display_name,
              itemTitle: insertedTask.title,
              itemId: insertedTask.id,
              tenantId: currentTenant?.id,
            })
          )
        );
        
        // Save topics if any selected
        if (selectedTopicIds.length > 0) {
          await saveTaskTopics(insertedTask.id, selectedTopicIds);
        }
        
        notify.success("Aufgabe erstellt", {
          description: "Die neue Aufgabe wurde erfolgreich erstellt.",
          category: "tasks",
});

        // Reset form
        setFormData({
          title: "",
          description: "",
          priority: "medium",
          category: "personal",
          dueDate: "",
          assignedTo: [],
          topicIds: [],
          regionIds: [],
          committeeIds: [],
        });

        navigate("/tasks");
    } catch (error) {
      debugConsole.error('❌ Error creating task:', error);
      notify.error("Fehler", {
        description: `Aufgabe konnte nicht erstellt werden: ${error instanceof Error ? error.message : 'Unbekannter Fehler'}`
});
    } finally {
      setLoading(false);
    }
  };

  return (
    <main id="main-content" className="min-h-screen bg-gradient-subtle p-6" tabIndex={-1}>
      <div className="max-w-2xl mx-auto">
        {/* Header */}
        <div className="mb-8">
          <Button
            variant="ghost"
            onClick={() => navigate("/")}
            className="mb-4 gap-2"
          >
            <ArrowLeft className="h-4 w-4" />
            Zurück zu Aufgaben
          </Button>
          <h1 className="text-3xl font-bold text-foreground mb-2">Neue Aufgabe erstellen</h1>
          <p className="text-muted-foreground">
            Erstellen Sie eine neue Aufgabe für Ihr Aufgabenmanagement
          </p>
        </div>

        {/* Form */}
        <Card className="bg-card shadow-card border-border">
          <CardHeader>
            <CardTitle>Aufgabendetails</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-6">
              <div className="space-y-2">
                <Label htmlFor="title">Titel *</Label>
                <Input
                  id="title"
                  value={formData.title}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  placeholder="Titel der Aufgabe eingeben..."
                  required
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="description">Beschreibung</Label>
                <Textarea
                  id="description"
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  placeholder="Detaillierte Beschreibung der Aufgabe..."
                  rows={4}
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="priority">Priorität</Label>
                  <Select
                    value={formData.priority}
                    onValueChange={(value) => setFormData({ ...formData, priority: value })}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Priorität wählen" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="low">Niedrig</SelectItem>
                      <SelectItem value="medium">Mittel</SelectItem>
                      <SelectItem value="high">Hoch</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="category">Kategorie</Label>
                  <Select
                    value={formData.category}
                    onValueChange={(value) => setFormData({ ...formData, category: value })}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Kategorie wählen" />
                    </SelectTrigger>
                    <SelectContent>
                      {taskCategories.map((category) => (
                        <SelectItem key={category.name} value={category.name}>
                          {category.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="dueDate">Fälligkeitsdatum (optional)</Label>
                  <Input
                    id="dueDate"
                    type="date"
                    value={formData.dueDate}
                    onChange={(e) => setFormData({ ...formData, dueDate: e.target.value })}
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="assignedTo">Zuweisungen (optional)</Label>
                  <MultiSelect
                    options={userProfiles.map((profile) => ({
                      value: profile.user_id,
                      label: profile.display_name || `User ${profile.user_id.slice(0, 8)}`
                    }))}
                    selected={formData.assignedTo}
                    onChange={(selected) => setFormData({ ...formData, assignedTo: selected })}
                    placeholder="Personen auswählen..."
                  />
                </div>
              </div>

              {contactContext.data&&<p className="text-sm">Kontakt-Aufgabe: {contactContext.data.name}</p>}
              {contactContext.error&&<p role="alert" className="text-destructive">{contactContext.error.message}</p>}
              {/* Topics Section */}
              <div className="space-y-2">
                <Label className="flex items-center gap-2">
                  <Tag className="h-4 w-4" />
                  Themen (optional)
                </Label>
                <TopicSelector
                  selectedTopicIds={selectedTopicIds}
                  onTopicsChange={(topicIds) => {setTopicsTouched(true);setFormData({ ...formData, topicIds });}}
                  placeholder="Themen zuweisen..."
                />
                <ResponsibilityContextFields regionIds={formData.regionIds} committeeIds={formData.committeeIds} onChange={patch=>setFormData(previous=>({...previous,...patch}))} />
                <ResponsibleSuggestion context={{...formData,topicIds:selectedTopicIds}} onAccept={setMatrixAssignee} />
                {matrixAssignee&&<p className="text-sm">Übergabe an {userProfiles.find(profile=>profile.user_id===matrixAssignee)?.display_name ?? "ausgewählte Person"} beim Erstellen vorgemerkt. <Button type="button" variant="link" onClick={()=>setMatrixAssignee(null)}>Zurücknehmen</Button></p>}
              </div>

              <div className="flex gap-4 pt-4">
                <Button type="submit" disabled={loading || (!!contactId && !contactContext.data)} className="gap-2">
                  <Plus className="h-4 w-4" />
                  {loading ? "Wird erstellt..." : "Aufgabe erstellen"}
                </Button>
                <Button type="button" variant="outline" onClick={() => navigate("/")}>
                  Abbrechen
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}