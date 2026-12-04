import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { debugConsole } from "@/utils/debugConsole";
import {
  DEFAULT_WORKFLOW_COLORS, WORKFLOW_COLORS_SETTING_KEY, parseWorkflowColors,
  type WorkflowColor, type WorkflowType,
} from "./workflowColors";

/** Die plattformweite Farbwahl; fehlt sie, gelten die Standardfarben. */
export function useWorkflowColors(): Record<WorkflowType, WorkflowColor> {
  const [colors, setColors] = useState<Record<WorkflowType, WorkflowColor>>(DEFAULT_WORKFLOW_COLORS);

  useEffect(() => {
    let cancelled = false;
    void supabase.from("app_settings")
      .select("setting_value")
      .is("tenant_id", null)
      .eq("setting_key", WORKFLOW_COLORS_SETTING_KEY)
      .limit(1)
      .maybeSingle()
      .then(({ data, error }) => {
        if (error) {
          debugConsole.warn("Workflow-Farben konnten nicht geladen werden", error);
          return;
        }
        if (!cancelled) setColors(parseWorkflowColors(data?.setting_value));
      });
    return () => { cancelled = true; };
  }, []);

  return colors;
}
