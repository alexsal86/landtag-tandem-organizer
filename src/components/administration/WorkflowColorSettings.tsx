import { useEffect, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { notify } from "@/lib/notify";
import { debugConsole } from "@/utils/debugConsole";
import { cn } from "@/lib/utils";
import {
  DEFAULT_WORKFLOW_COLORS, WORKFLOW_COLORS, WORKFLOW_COLOR_LABELS, WORKFLOW_COLORS_SETTING_KEY,
  WORKFLOW_TYPES, WORKFLOW_TYPE_LABELS, parseWorkflowColors,
  type WorkflowColor, type WorkflowType,
} from "@/features/workflow-colors/workflowColors";

/**
 * Plattformweite Farben für die Workflow-Chips auf dem Tageszettel.
 * Die Einstellung liegt global (tenant_id null), damit sie in allen Büros gilt.
 */
export function WorkflowColorSettings() {
  const [colors, setColors] = useState<Record<WorkflowType, WorkflowColor>>(DEFAULT_WORKFLOW_COLORS);
  const [settingId, setSettingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadId = async () => {
    const { data } = await supabase.from("app_settings")
      .select("id")
      .is("tenant_id", null)
      .eq("setting_key", WORKFLOW_COLORS_SETTING_KEY)
      .limit(1)
      .maybeSingle();
    setSettingId(data?.id ?? null);
  };

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const { data, error: loadError } = await supabase.from("app_settings")
        .select("id, setting_value")
        .is("tenant_id", null)
        .eq("setting_key", WORKFLOW_COLORS_SETTING_KEY)
        .limit(1)
        .maybeSingle();
      if (cancelled) return;
      if (loadError) {
        debugConsole.error("Workflow-Farben laden", loadError);
        setError("Die gespeicherten Farben konnten nicht geladen werden.");
      } else {
        setColors(parseWorkflowColors(data?.setting_value));
        setSettingId(data?.id ?? null);
      }
      setLoading(false);
    };
    void load();
    return () => { cancelled = true; };
  }, []);

  const save = async () => {
    setSaving(true);
    setError(null);
    const payload = { setting_key: WORKFLOW_COLORS_SETTING_KEY, setting_value: JSON.stringify(colors) };
    const { error: saveError } = settingId
      ? await supabase.from("app_settings").update(payload).eq("id", settingId)
      : await supabase.from("app_settings").insert([{ ...payload, tenant_id: null }]);
    if (saveError) {
      debugConsole.error("Workflow-Farben speichern", saveError);
      setError("Die Farben konnten nicht gespeichert werden.");
    } else {
      if (!settingId) await loadId();
      notify.success("Workflow-Farben gespeichert");
    }
    setSaving(false);
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Workflow-Farben</CardTitle>
        <CardDescription>
          Farbe der Typ-Chips auf dem Tageszettel: dunkle Schrift und dunkler Rand, helle Fläche.
          Die Wahl gilt plattformweit für alle Büros.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {loading ? <p className="text-sm text-muted-foreground">Wird geladen …</p> : WORKFLOW_TYPES.map(type => (
          <div key={type} className="flex flex-wrap items-center gap-3">
            <span className="w-32 shrink-0 text-sm font-medium">{WORKFLOW_TYPE_LABELS[type]}</span>
            <span
              data-workflow-color={colors[type]}
              className="workflow-chip inline-flex h-6 items-center gap-1 rounded-md px-1.5 text-[11px] font-semibold"
            >
              {WORKFLOW_TYPE_LABELS[type]}
              <ArrowUpRight className="size-3" aria-hidden="true" />
            </span>
            <div role="group" aria-label={`Farbe für ${WORKFLOW_TYPE_LABELS[type]}`} className="flex flex-wrap items-center gap-1.5">
              {WORKFLOW_COLORS.map(color => (
                <button
                  key={color}
                  type="button"
                  aria-label={WORKFLOW_COLOR_LABELS[color]}
                  aria-pressed={colors[type] === color}
                  title={WORKFLOW_COLOR_LABELS[color]}
                  onClick={() => setColors(current => ({ ...current, [type]: color }))}
                  className={cn(
                    "size-6 rounded-full border-2 transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    colors[type] === color ? "border-foreground" : "border-transparent",
                  )}
                  style={{ backgroundColor: `hsl(var(--palette-${color}))` }}
                />
              ))}
            </div>
          </div>
        ))}
        {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
        <div className="flex items-center gap-3">
          <Button type="button" onClick={() => void save()} disabled={loading || saving}>
            {saving ? "Speichert …" : "Farben speichern"}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={loading || saving}
            onClick={() => setColors(DEFAULT_WORKFLOW_COLORS)}
          >
            Standard wiederherstellen
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
