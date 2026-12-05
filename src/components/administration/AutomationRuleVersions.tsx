import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { EmptyState, LoadingState } from '@/components/ui-patterns';
import { useTenant } from "@/hooks/useTenant";
import { useToast } from "@/components/ui/use-toast";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Loader2, RotateCcw, Clock } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { de } from "date-fns/locale";
import { notify } from "@/lib/notify";

interface VersionRow {
  id: string;
  version_number: number;
  name: string;
  description: string | null;
  module: string;
  trigger_type: string;
  trigger_config: Json;
  conditions: Json;
  actions: Json;
  enabled: boolean;
  created_at: string;
}

interface AutomationRuleVersionsProps {
  ruleId: string;
  ruleName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRestore: () => void;
}

export function AutomationRuleVersions({
  ruleId,
  ruleName,
  open,
  onOpenChange,
  onRestore,
}: AutomationRuleVersionsProps) {
  const { currentTenant } = useTenant();
  const [versions, setVersions] = useState<VersionRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [restoring, setRestoring] = useState<string | null>(null);

  useEffect(() => {
    if (open && ruleId) loadVersions();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, ruleId]);

  const loadVersions = async () => {
    if (!currentTenant) return;
    setLoading(true);
    const { data, error } = await supabase
      .from("automation_rule_versions")
      .select("id, version_number, name, description, module, trigger_type, trigger_config, conditions, actions, enabled, created_at")
      .eq("rule_id", ruleId)
      .eq("tenant_id", currentTenant.id)
      .order("version_number", { ascending: false });

    if (error) {
      notify.error("Fehler", { description: error.message
});
    } else {
      setVersions((data || []) as unknown as VersionRow[]);
    }
    setLoading(false);
  };

  const restoreVersion = async (version: VersionRow) => {
    setRestoring(version.id);
    const { error } = await supabase
      .from("automation_rules")
      .update({
        name: version.name,
        description: version.description,
        module: version.module,
        trigger_type: version.trigger_type,
        trigger_config: version.trigger_config ?? {},
        conditions: version.conditions ?? {},
        actions: version.actions ?? [],
        enabled: version.enabled,
      })
      .eq("id", ruleId);

    setRestoring(null);
    if (error) {
      notify.error("Fehler", { description: error.message
});
      return;
    }
    notify.success(`Version ${version.version_number} wiederhergestellt`);
    onRestore();
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Clock className="h-5 w-5" /> Versionen: {ruleName}
          </DialogTitle>
          <DialogDescription>
            Jede Änderung an der Regel wird automatisch versioniert.
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <LoadingState variant="list" rows={3} />
        ) : versions.length === 0 ? (
          <EmptyState size="sm" title="Noch keine Versionen" description="Versionen werden beim Speichern automatisch erstellt." />
        ) : (
          <ScrollArea className="max-h-[400px]">
            <div className="space-y-3 pr-3">
              {versions.map((v) => (
                <div key={v.id} className="border rounded-lg p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Badge variant="outline">v{v.version_number}</Badge>
                      <span className="text-sm font-medium">{v.name}</span>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={restoring === v.id}
                      onClick={() => restoreVersion(v)}
                    >
                      {restoring === v.id ? (
                        <Loader2 className="h-3 w-3 animate-spin mr-1" />
                      ) : (
                        <RotateCcw className="h-3 w-3 mr-1" />
                      )}
                      Wiederherstellen
                    </Button>
                  </div>
                  <div className="flex gap-2 flex-wrap text-xs text-muted-foreground">
                    <span>{v.module}</span>
                    <span>·</span>
                    <span>{v.trigger_type}</span>
                    <span>·</span>
                    <span>{v.enabled ? "Aktiv" : "Deaktiviert"}</span>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    {formatDistanceToNow(new Date(v.created_at), { addSuffix: true, locale: de })}
                  </p>
                </div>
              ))}
            </div>
          </ScrollArea>
        )}
      </DialogContent>
    </Dialog>
  );
}
