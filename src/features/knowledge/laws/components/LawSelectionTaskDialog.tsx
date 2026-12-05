import { useId, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/hooks/useAuth";
import { useTenant } from "@/hooks/useTenant";
import { useTenantProfiles } from "@/hooks/useTenantProfiles";
import { supabase } from "@/integrations/supabase/client";
import { notify } from "@/lib/notify";
import { notifyTaskShared } from "@/utils/shareNotifications";
import { debugConsole } from "@/utils/debugConsole";

interface LawSelectionTaskDialogProps {
  text: string;
  provisionReference: string;
  lawTitle: string;
  lawShortTitle?: string;
  lawUrl: string;
  /** Strukturierter Normbezug; der Aufrufer prüft Berechtigung und Ziel. */
  linkTask?: (taskId: string) => Promise<unknown>;
  onClose: () => void;
  onCreated?: () => void;
}

/**
 * Eine Textmarkierung im Gesetzesreader wird mit Norm, Gesetz und direktem
 * Link als Aufgabe übernommen. Die Aufgabe gehört zum aktiven Mandanten; der
 * Aufgabenbereich bleibt die einzige Stelle, an der Aufgaben gepflegt werden.
 */
export function LawSelectionTaskDialog({
  text,
  provisionReference,
  lawTitle,
  lawShortTitle = "",
  lawUrl,
  linkTask,
  onClose,
  onCreated,
}: LawSelectionTaskDialogProps) {
  const fieldId = useId();
  const { user } = useAuth();
  const { currentTenant } = useTenant();
  const {
    data: profiles,
    isLoading,
    error: profilesError,
  } = useTenantProfiles();
  const source = [lawTitle, provisionReference].filter(Boolean).join(", ");
  const [title, setTitle] = useState(text.slice(0, 100));
  const [description, setDescription] = useState(
    `„${text}“\n\nQuelle: ${source}${lawShortTitle ? ` (${lawShortTitle})` : ""}\n${lawUrl}`,
  );
  const [assignee, setAssignee] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  const createTask = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!title.trim() || savingRef.current) return;
    if (!user || !currentTenant) {
      notify.error("Aufgabe konnte nicht erstellt werden.");
      return;
    }
    savingRef.current = true;
    setSaving(true);

    try {
      const html = description
        .trim()
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/\r?\n/g, "<br>");
      const { data: createdTask, error } = await supabase
        .from("tasks")
        .insert({
          user_id: user.id,
          tenant_id: currentTenant.id,
          title: title.trim(),
          description: html ? `<p>${html}</p>` : null,
          assigned_to: assignee || null,
          due_date: dueDate ? new Date(`${dueDate}T23:59:59`).toISOString() : null,
          status: "todo",
          priority: "medium",
          category: "personal",
        })
        .select("id, title")
        .single();
      if (error) throw error;
      if (linkTask) {
        // Der strukturierte Normbezug ergänzt den Text der Aufgabe; die
        // Aufgabe selbst bleibt allein im Aufgabenbereich pflegbar.
        try {
          await linkTask(createdTask.id);
        } catch (linkError) {
          debugConsole.error("Error linking task to norm:", linkError);
        }
      }
      let notificationDelivered = true;
      if (assignee && assignee !== user.id) {
        notificationDelivered = await notifyTaskShared({
          recipientUserId: assignee,
          senderName:
            profiles.find((profile) => profile.user_id === user.id)
              ?.display_name ?? null,
          itemTitle: createdTask.title,
          itemId: createdTask.id,
          tenantId: currentTenant.id,
        });
      }
      if (notificationDelivered) {
        notify.success("Aufgabe erstellt");
      } else {
        notify.warning("Aufgabe erstellt – Benachrichtigung fehlgeschlagen", {
          description:
            "Die Aufgabe wurde angelegt und zugewiesen, die zuständige Person wurde aber nicht benachrichtigt.",
        });
      }
      onCreated?.();
      onClose();
    } catch (error) {
      debugConsole.error("Error creating task from law selection:", error);
      notify.error("Aufgabe konnte nicht erstellt werden.");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !savingRef.current) onClose();
      }}
    >
      <DialogContent
        className="max-h-[90dvh] overflow-y-auto"
        onKeyDown={(event) => {
          if (event.key === "Escape") event.stopPropagation();
        }}
      >
        <DialogHeader>
          <DialogTitle>Aufgabe aus Auswahl</DialogTitle>
          <DialogDescription>
            Der markierte Ausschnitt wird mit Norm und Gesetzeslink als
            Beschreibung übernommen. Ergänze bei Bedarf Zuständigkeit und Frist.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={createTask} className="space-y-4">
          <fieldset disabled={saving} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor={`${fieldId}-title`}>Titel</Label>
              <Input
                id={`${fieldId}-title`}
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor={`${fieldId}-description`}>Beschreibung</Label>
              <Textarea
                id={`${fieldId}-description`}
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                rows={6}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor={`${fieldId}-assignee`}>Zuständig</Label>
              <select
                id={`${fieldId}-assignee`}
                className="h-9 w-full rounded-md border bg-background px-3 text-sm"
                value={assignee}
                onChange={(event) => setAssignee(event.target.value)}
                disabled={isLoading || Boolean(profilesError)}
              >
                <option value="">Ohne Zuweisung</option>
                {profiles.map((profile) => (
                  <option key={profile.user_id} value={profile.user_id}>
                    {profile.display_name || profile.user_id}
                  </option>
                ))}
              </select>
              {profilesError && (
                <p className="text-xs text-destructive">
                  Zuständige Personen konnten nicht geladen werden.
                </p>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor={`${fieldId}-due`}>Fällig am</Label>
              <Input
                id={`${fieldId}-due`}
                type="date"
                value={dueDate}
                onChange={(event) => setDueDate(event.target.value)}
              />
            </div>
          </fieldset>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={saving}
            >
              Abbrechen
            </Button>
            <Button type="submit" disabled={saving || !title.trim()}>
              {saving ? "Wird erstellt …" : "Aufgabe erstellen"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
