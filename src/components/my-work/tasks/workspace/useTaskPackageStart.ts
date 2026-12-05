import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { notify } from "@/lib/notify";
import { taskTemplateFromAutomationRule, type TaskTemplate } from "@/features/tasks/templates";
import type { QuickCaptureTemplate } from "@/features/tasks/stafette";
import type { Database } from "@/integrations/supabase/types";

export interface TaskPackageStartInput {
  templateId: string;
  templateTitle: string;
  subtaskCount: number;
  startDate: string;
  /** Ersetzt den Vorlagentitel der Hauptaufgabe, wenn mitgetippt. */
  title?: string | null;
  assigneeId?: string | null;
  category?: string | null;
  priority?: string | null;
}

/** Chips gehören zur Hauptaufgabe; das Protokoll des Laufs nennt ihre ID. */
async function applyChipsToParent(runId: string | undefined, patch: Database["public"]["Tables"]["tasks"]["Update"]) {
  if (!runId || Object.keys(patch).length === 0) return;
  const { data: run } = await supabase.from("automation_rule_runs")
    .select("result_payload").eq("id", runId).maybeSingle();
  const timeline = (run?.result_payload as { timeline?: Array<{ type?: string; parent_task_id?: string | null }> } | null)?.timeline ?? [];
  const parentId = timeline.find((entry) => entry?.type === "task_package" && entry.parent_task_id)?.parent_task_id ?? null;
  if (!parentId) {
    notify.warning("Paket angelegt, Angaben nicht übernommen", { description: "Die Hauptaufgabe war im Lauf-Protokoll nicht auffindbar." });
    return;
  }
  const { error } = await supabase.from("tasks").update(patch).eq("id", parentId);
  if (error) {
    notify.warning("Paket angelegt, Angaben nicht übernommen", {
      description: "Die Aufgaben wurden angelegt, die zusätzlichen Angaben fehlen aber. Öffnen Sie die Hauptaufgabe und ergänzen Sie sie erneut.",
    });
  }
}

/**
 * Eine Abfrage für Dialog und Einzeiler: volle Vorlagen, damit beide unter demselben
 * Query-Schlüssel dieselben Objekte mit Unteraufgaben sehen.
 */
export function useTaskPackageTemplates(tenantId?: string, enabled = true) {
  return useQuery({
    queryKey: ["automation-task-packages", tenantId, "active"],
    enabled: Boolean(tenantId) && enabled,
    queryFn: async (): Promise<TaskTemplate[]> => {
      const { data, error } = await supabase.from("automation_rules")
        .select("id,name,description,module,trigger_type,enabled,actions")
        .eq("tenant_id", tenantId!).eq("module", "tasks").eq("trigger_type", "manual").eq("enabled", true)
        .order("name");
      if (error) throw error;
      return (data ?? []).flatMap((rule) => {
        const template = taskTemplateFromAutomationRule(rule);
        return template ? [template] : [];
      });
    },
  });
}

/**
 * Startet die manuellen Aufgabenpakete des Büros über den bestehenden
 * Automatisierungslauf; Zuständigkeit, Kategorie, Priorität und ein abweichender
 * Titel werden anschließend auf die Hauptaufgabe geschrieben.
 */
export function useTaskPackageStart(tenantId?: string) {
  const { data: fullTemplates } = useTaskPackageTemplates(tenantId);

  const templates = useMemo(
    () => (fullTemplates ?? []).flatMap((template): QuickCaptureTemplate[] => template.id
      ? [{ id: template.id, title: template.title, dueInDays: template.dueInDays, subtaskCount: template.subtasks.length }]
      : []),
    [fullTemplates],
  );

  const startPackage = async (input: TaskPackageStartInput): Promise<boolean> => {
    try {
      const { data, error } = await supabase.functions.invoke("run-automation-rule", {
        body: {
          ruleId: input.templateId,
          tenant_id: tenantId,
          dryRun: false,
          idempotencyKey: crypto.randomUUID(),
          sourcePayload: { trigger_event: "manual", start_date: input.startDate },
        },
      });
      if (error) throw error;
      const runId = (data as { runId?: string } | null)?.runId;
      const patch: Database["public"]["Tables"]["tasks"]["Update"] = {};
      if (input.assigneeId) patch.ball_assignee_id = input.assigneeId;
      if (input.category) patch.category = input.category;
      if (input.priority) patch.priority = input.priority;
      if (input.title) patch.title = input.title;
      await applyChipsToParent(runId, patch);
      notify.success(`Paket „${input.templateTitle}“ angelegt`, {
        description: input.subtaskCount > 0
          ? `1 Haupt- und ${input.subtaskCount} Unteraufgaben`
          : "1 Hauptaufgabe ohne Unteraufgaben",
      });
      return true;
    } catch (error) {
      notify.actionError("Aufgabenpaket anlegen", {
        error,
        impact: "Es wurden keine Aufgaben angelegt.",
        nextStep: "Prüfen Sie die Vorlage und versuchen Sie es erneut.",
      });
      return false;
    }
  };

  return { templates, startPackage };
}
