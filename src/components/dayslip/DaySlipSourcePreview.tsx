import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Anchor as PopoverAnchor } from "@radix-ui/react-popover";
import { Link } from "react-router-dom";
import { Popover, PopoverContent } from "@/components/ui/popover";
import { supabase } from "@/integrations/supabase/client";
import { sourcePath } from "./daySlipState";
import type { DaySlipSource } from "./dayslipTypes";

const sourceLabels = { task: "Aufgabe", note: "Notiz", case: "Vorgang", decision: "Entscheidung" };
const dateFormat = new Intl.DateTimeFormat("de-DE", {
  weekday: "short", day: "2-digit", month: "2-digit", timeZone: "Europe/Berlin",
});

function dateInfo(label: string, value: string | null) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : `${label} ${dateFormat.format(date)}`;
}

async function loadPreview(source: DaySlipSource, tenantId: string, userId: string) {
  switch (source.type) {
    case "task": {
      const { data, error } = await supabase.from("tasks").select("title,due_date,assigned_to")
        .eq("tenant_id", tenantId).eq("id", source.id).maybeSingle();
      if (error) throw error;
      return data && {
        title: data.title,
        details: [dateInfo("Fällig", data.due_date), data.assigned_to?.split(/[^\w-]+/).includes(userId) ? "Dir zugewiesen" : null],
      };
    }
    case "note": {
      const { data, error } = await supabase.from("quick_notes").select("title,follow_up_date,category")
        .eq("tenant_id", tenantId).eq("id", source.id).is("deleted_at", null).maybeSingle();
      if (error) throw error;
      return data && { title: data.title, details: [dateInfo("Wiedervorlage", data.follow_up_date), data.category] };
    }
    case "case": {
      const { data, error } = await supabase.from("case_items").select("subject,next_action_label,next_action_due_at,due_at")
        .eq("tenant_id", tenantId).eq("id", source.id).maybeSingle();
      if (error) throw error;
      return data && { title: data.subject, details: [data.next_action_label, dateInfo("Fällig", data.next_action_due_at ?? data.due_at)] };
    }
    case "decision": {
      const { data, error } = await supabase.from("task_decisions").select("title,response_deadline,archived_at")
        .eq("tenant_id", tenantId).eq("id", source.id).maybeSingle();
      if (error) throw error;
      return data && { title: data.title, details: [dateInfo("Antwort bis", data.response_deadline), data.archived_at ? "Archiviert" : null] };
    }
  }
}

export type DaySlipPreviewTarget = { source: DaySlipSource; text: string; anchor: HTMLElement };

export function DaySlipSourcePreview({ target, tenantId, userId, onClose }: {
  target: DaySlipPreviewTarget;
  tenantId: string;
  userId: string;
  onClose: () => void;
}) {
  const { source, anchor, text } = target;
  const virtualRef = useMemo(() => ({
    current: {
      getBoundingClientRect: () => {
        const rect = anchor.getBoundingClientRect();
        // In the editor the type chip occupies the rightmost part of the row.
        return anchor.classList.contains("day-slip-item")
          ? new DOMRect(rect.right - 124, rect.top, 120, rect.height)
          : rect;
      },
    },
  }), [anchor]);
  const preview = useQuery({
    queryKey: ["day-slip-source-preview", tenantId, userId, source.type, source.id],
    queryFn: () => loadPreview(source, tenantId, userId),
    retry: false,
  });
  const title = preview.data?.title || text;
  const details = preview.data?.details.filter(Boolean).join(" · ") || source.nextActionLabel;

  return (
    <Popover open onOpenChange={open => { if (!open) onClose(); }}>
      <PopoverAnchor virtualRef={virtualRef} />
      <PopoverContent align="end" sideOffset={8} collisionPadding={12} aria-label="Vorschau der Verknüpfung" className="z-[60] w-64 max-w-[calc(100vw-1.5rem)] space-y-2 rounded-xl bg-background p-3 shadow-xl">
        <p className="text-sm font-semibold [overflow-wrap:anywhere]">{sourceLabels[source.type]}: {title}</p>
        <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
          {preview.isPending ? "Vorschau wird geladen …" : preview.isError ? "Objektinformationen konnten nicht geladen werden." : details || "Keine weiteren Objektinformationen."}
        </p>
        <Link to={sourcePath(source)} onClick={onClose} className="inline-flex rounded-lg border border-green-700 px-3 py-1 text-sm font-semibold text-green-700 hover:bg-green-700/10 dark:border-green-400 dark:text-green-400">
          Öffnen
        </Link>
      </PopoverContent>
    </Popover>
  );
}
