import { useCallback, useEffect, useState } from "react";
import { format, parseISO } from "date-fns";
import { fetchLeaveHandover, handoverOpenCount, isHandoverOverdue, type HandoverItem } from "@/features/timetracking/leaveHandover";
import { supabase } from "@/integrations/supabase/client";
import { notify } from "@/lib/notify";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DeputySelect } from "./DeputySelect";

interface LeaveHandoverDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  leaveId: string | null;
  title: string;
  /** Nur Antragsteller und Führungskraft dürfen Verantwortliche und Frist ändern. */
  canSchedule: boolean;
}

export function LeaveHandoverDialog({ open, onOpenChange, leaveId, title, canSchedule }: LeaveHandoverDialogProps) {
  const [items, setItems] = useState<HandoverItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editAssignee, setEditAssignee] = useState("");
  const [editDue, setEditDue] = useState("");

  const load = useCallback(async () => {
    if (!leaveId) return;
    setLoading(true);
    try {
      setItems(await fetchLeaveHandover(leaveId));
    } catch (error) {
      notify.error(error instanceof Error ? error.message : "Übergabe konnte nicht geladen werden");
    } finally {
      setLoading(false);
    }
  }, [leaveId]);

  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  const toggleItem = async (item: HandoverItem, completed: boolean) => {
    const { error } = await supabase.rpc("complete_leave_handover_item", {
      _item_id: item.item_id,
      _completed: completed,
    });
    if (error) {
      notify.error(error.message);
      return;
    }
    setItems((current) => current.map((row) => (row.item_id === item.item_id ? { ...row, completed } : row)));
  };

  const startEditing = (item: HandoverItem) => {
    setEditingId(item.item_id);
    setEditAssignee(item.assigned_to ?? "");
    setEditDue(item.due_on ?? "");
  };

  const saveSchedule = async (item: HandoverItem) => {
    if (!editAssignee) {
      notify.error("Bitte eine verantwortliche Person wählen");
      return;
    }
    const { error } = await supabase.rpc("schedule_leave_handover_item", {
      _item_id: item.item_id,
      _assigned_to: editAssignee,
      _due_on: editDue || item.due_on || format(new Date(), "yyyy-MM-dd"),
    });
    if (error) {
      notify.error(error.message);
      return;
    }
    setEditingId(null);
    await load();
  };

  const openCount = handoverOpenCount(items);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Übergabe · {title}</DialogTitle>
          <DialogDescription>
            {items.length === 0
              ? "Für diesen Antrag sind keine Übergabe-Punkte hinterlegt."
              : `${openCount} von ${items.length} Punkten offen. Verantwortlich ist standardmäßig die Vertretung, Frist ist der Tag vor Urlaubsbeginn.`}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 max-h-[60vh] overflow-y-auto">
          {loading && <p className="text-sm text-muted-foreground">Lade Übergabe …</p>}
          {!loading && items.length === 0 && (
            <p className="text-sm text-muted-foreground">
              Sobald der Antrag freigegeben ist, entstehen die Punkte aus den aktiven Übergabe-Vorlagen.
            </p>
          )}
          {items.map((item) => {
            const overdue = isHandoverOverdue(item);
            return (
              <div key={item.item_id} className="rounded-lg border p-3 space-y-2">
                <div className="flex items-start gap-3">
                  <Checkbox
                    checked={item.completed}
                    onCheckedChange={(checked) => void toggleItem(item, checked === true)}
                    aria-label={`${item.label} erledigt`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={item.completed ? "line-through text-muted-foreground" : "font-medium"}>{item.label}</span>
                      {item.due_on && (
                        <Badge variant="outline" className={overdue ? "border-palette-red/40 text-palette-red" : ""}>
                          fällig {format(parseISO(item.due_on), "dd.MM.yyyy")}
                          {overdue ? " · überfällig" : ""}
                        </Badge>
                      )}
                      <Badge variant="secondary">{item.assignee_name || (item.assigned_to ? "Unbekannt" : "niemand")}</Badge>
                    </div>
                    {item.description && <p className="text-sm text-muted-foreground mt-1">{item.description}</p>}
                    {item.note && <p className="text-xs text-muted-foreground mt-1">Notiz: {item.note}</p>}
                  </div>
                  {canSchedule && (
                    <Button variant="ghost" size="sm" onClick={() => startEditing(item)} className="h-8 px-2">
                      Planen
                    </Button>
                  )}
                </div>
                {editingId === item.item_id && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 border-t pt-3">
                    <div className="space-y-1">
                      <Label>Verantwortlich</Label>
                      <DeputySelect value={editAssignee} onChange={setEditAssignee} label="Verantwortlich" />
                    </div>
                    <div className="space-y-1">
                      <Label>Frist</Label>
                      <Input type="date" value={editDue} onChange={(event) => setEditDue(event.target.value)} />
                    </div>
                    <div className="sm:col-span-2 flex justify-end gap-2">
                      <Button variant="outline" size="sm" onClick={() => setEditingId(null)}>Abbrechen</Button>
                      <Button size="sm" onClick={() => void saveSchedule(item)}>Speichern</Button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Schließen</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
