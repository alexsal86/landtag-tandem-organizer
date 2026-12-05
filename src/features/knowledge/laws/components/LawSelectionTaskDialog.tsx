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
import {
  lawTaskCreationOutcome,
  type LawTaskStepResult,
} from "../taskOutcome";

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

type CreatedTask = { id: string; title: string };

/**
 * Eine Textmarkierung im Gesetzesreader wird mit Norm, Gesetz und direktem
 * Link als Aufgabe übernommen. Die Aufgabe gehört zum aktiven Mandanten; der
 * Aufgabenbereich bleibt die einzige Stelle, an der Aufgaben gepflegt werden.
 *
 * Aufgabenerstellung, Normverknüpfung und Benachrichtigung sind getrennte
 * Erfolgspfade: Nur ein gescheiterter Insert ist ein Fehler der
 * Aufgabenerstellung. Ein fehlgeschlagener Normbezug wird ausdrücklich
 * benannt, der Dialog bleibt offen, und ein erneuter Versuch verknüpft nur die
 * bereits angelegte Aufgabe, statt eine zweite anzulegen.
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
  const [createdTask, setCreatedTask] = useState<CreatedTask | null>(null);
  const [postCreationWarning, setPostCreationWarning] = useState<string | null>(
    null,
  );
  const savingRef = useRef(false);
  const createdTaskRef = useRef<CreatedTask | null>(null);
  const linkStateRef = useRef<"ok" | "failed" | null>(null);
  const notificationStateRef = useRef<"ok" | "failed" | null>(null);

  const createTask = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!createdTaskRef.current && !title.trim()) return;
    if (savingRef.current) return;
    if (!user || !currentTenant) {
      notify.error("Aufgabe konnte nicht erstellt werden.");
      return;
    }
    savingRef.current = true;
    setSaving(true);

    try {
      const existingTask = createdTaskRef.current;
      let task: CreatedTask;
      if (existingTask) {
        task = existingTask;
      } else {
        const html = description
          .trim()
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;")
          .replace(/\r?\n/g, "<br>");
        const { data: created, error } = await supabase
          .from("tasks")
          .insert({
            user_id: user.id,
            tenant_id: currentTenant.id,
            title: title.trim(),
            description: html ? `<p>${html}</p>` : null,
            assigned_to: assignee || null,
            due_date: dueDate
              ? new Date(`${dueDate}T23:59:59`).toISOString()
              : null,
            status: "todo",
            priority: "medium",
            category: "personal",
          })
          .select("id, title")
          .single();
        if (error) throw error;
        if (!created) throw new Error("Aufgabe konnte nicht erstellt werden.");
        task = created;
        createdTaskRef.current = task;
        setCreatedTask(task);
        onCreated?.();
      }

      // Der strukturierte Normbezug ist ein eigener Erfolgspfad. Ein Fehler
      // hier lässt die Aufgabe bestehen; erst der nächste Versuch wiederholt
      // nur diesen Schritt.
      let link: LawTaskStepResult = "skipped";
      if (linkTask) {
        if (linkStateRef.current === "ok") {
          link = "ok";
        } else {
          try {
            await linkTask(task.id);
            linkStateRef.current = "ok";
            link = "ok";
            debugConsole.info("Task linked to norm.");
          } catch (linkError) {
            linkStateRef.current = "failed";
            link = "failed";
            debugConsole.error("Error linking task to norm:", linkError);
          }
        }
      }

      // Die Benachrichtigung ist der dritte Erfolgspfad. Sie wird nur einmal
      // zugestellt; ein Fehler wird gemeldet, ohne die Aufgabe oder ihren
      // Normbezug als gescheitert darzustellen.
      let notification: LawTaskStepResult = "skipped";
      if (assignee && assignee !== user.id) {
        if (notificationStateRef.current === "ok") {
          notification = "ok";
        } else {
          try {
            const delivered = await notifyTaskShared({
              recipientUserId: assignee,
              senderName:
                profiles.find((profile) => profile.user_id === user.id)
                  ?.display_name ?? null,
              itemTitle: task.title,
              itemId: task.id,
              tenantId: currentTenant.id,
            });
            notificationStateRef.current = delivered ? "ok" : "failed";
            notification = notificationStateRef.current;
          } catch (notificationError) {
            notificationStateRef.current = "failed";
            notification = "failed";
            debugConsole.error(
              "Error notifying task assignee:",
              notificationError,
            );
          }
        }
      }

      const outcome = lawTaskCreationOutcome({ link, notification });
      setPostCreationWarning(
        outcome.keepDialogOpen ? (outcome.description ?? null) : null,
      );
      if (outcome.level === "warning" && outcome.description) {
        notify.warning(outcome.title, { description: outcome.description });
      } else {
        notify.success(outcome.title);
      }
      if (!outcome.keepDialogOpen) onClose();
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
          <fieldset
            disabled={saving || Boolean(createdTask)}
            className="space-y-4"
          >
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
          {postCreationWarning && (
            <p className="text-sm text-destructive" role="status">
              {postCreationWarning}
            </p>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={saving}
            >
              {createdTask ? "Schließen" : "Abbrechen"}
            </Button>
            <Button
              type="submit"
              disabled={saving || (!createdTask && !title.trim())}
            >
              {saving
                ? createdTask
                  ? "Wird verknüpft …"
                  : "Wird erstellt …"
                : createdTask
                  ? "Normbezug erneut versuchen"
                  : "Aufgabe erstellen"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
