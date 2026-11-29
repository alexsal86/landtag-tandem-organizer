import { useMemo, useState } from "react";
import { CalendarDays, Plus, Timer, Tag, User, Zap, type LucideIcon } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useTaskCategories } from "@/hooks/useTaskCategories";
import { notify } from "@/lib/notify";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  parseQuickCapture,
  TASK_QUICK_CAPTURE_HINT,
  type QuickCaptureChip,
  type QuickCaptureTokenKind,
} from "@/features/tasks/stafette";

const CHIP_ICONS: Record<QuickCaptureTokenKind, LucideIcon> = {
  due: CalendarDays,
  priority: Zap,
  assignee: User,
  category: Tag,
  minutes: Timer,
};

function Chip({ chip }: { chip: QuickCaptureChip }) {
  const Icon = CHIP_ICONS[chip.kind];
  return (
    <span
      role="listitem"
      data-kind={chip.kind}
      data-resolved={chip.resolved ? "true" : "false"}
      title={chip.resolved ? `${chip.raw} → ${chip.label}` : `${chip.raw} nicht erkannt – bleibt im Titel`}
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs",
        chip.resolved
          ? "border-border bg-muted text-foreground"
          : "border-dashed border-muted-foreground/60 text-muted-foreground",
      )}
    >
      {chip.kind === "category" && chip.color ? (
        <span aria-hidden="true" className="size-2 rounded-full" style={{ backgroundColor: chip.color }} />
      ) : (
        <Icon aria-hidden="true" className="size-3" />
      )}
      {chip.label}
    </span>
  );
}

interface Props {
  tenantId?: string;
  userId?: string;
  profiles: Array<{ user_id: string; display_name: string | null }>;
  onCreated: () => void | Promise<void>;
}

/** Ein Tippfeld über der Liste: Kürzel werden als Chips sichtbar, Enter legt die Aufgabe an. */
export function TaskQuickCapture({ tenantId, userId, profiles, onCreated }: Props) {
  const [value, setValue] = useState("");
  const [saving, setSaving] = useState(false);
  const { data: taskCategories } = useTaskCategories();

  // #Kategorie kommt aus dem Mandantenkatalog (task_categories), nicht aus einer festen Liste.
  const categories = useMemo(
    () => (taskCategories ?? []).map((category) => ({
      id: category.name,
      label: category.label,
      color: category.color ?? null,
    })),
    [taskCategories],
  );

  const draft = useMemo(
    () =>
      parseQuickCapture(value, {
        people: profiles.flatMap((profile) =>
          profile.display_name ? [{ id: profile.user_id, name: profile.display_name }] : [],
        ),
        categories,
      }),
    [value, profiles, categories],
  );

  const defaultCategory = categories.find((category) => category.id === "personal") ?? categories[0] ?? null;
  const unknownCategory = draft.chips.find((chip) => chip.kind === "category" && !chip.resolved);

  const create = async () => {
    if (!draft.canCreate || saving) return;
    if (unknownCategory) {
      notify.info(`„${unknownCategory.raw}“ ist keine Kategorie dieses Büros – bitte anpassen oder entfernen.`);
      return;
    }
    if (!tenantId || !userId) return;
    setSaving(true);
    try {
      const { error } = await supabase.from("tasks").insert({
        tenant_id: tenantId,
        user_id: userId,
        title: draft.title,
        description: draft.minutes ? `Aufwand: ${draft.minutes} Min.` : null,
        status: "todo",
        priority: draft.priority ?? "medium",
        category: draft.category ?? defaultCategory?.id ?? "personal",
        due_date: draft.dueDate ? new Date(`${draft.dueDate}T12:00:00`).toISOString() : null,
        ball_owner: "office",
        ball_assignee_id: draft.assigneeId,
      });
      if (error) throw error;
      notify.success("Aufgabe angelegt", {
        description: [draft.title, draft.categoryLabel ?? defaultCategory?.label].filter(Boolean).join(" · "),
      });
      setValue("");
      await onCreated();
    } catch (error) {
      notify.error("Aufgabe konnte nicht angelegt werden", {
        description: error instanceof Error ? error.message : undefined,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="shrink-0 px-3 pt-3">
      <div className="flex items-center gap-2 rounded-xl border border-input px-3 focus-within:ring-1 focus-within:ring-ring">
        <Plus aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
        <Input
          value={value}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.shiftKey) return;
            event.preventDefault();
            void create();
          }}
          disabled={saving || !tenantId || !userId}
          placeholder={`Aufgabe tippen … ${TASK_QUICK_CAPTURE_HINT}`}
          aria-label="Aufgabe als Einzeiler erfassen"
          aria-describedby="task-quick-capture-hint"
          className="border-0 bg-transparent shadow-none focus-visible:ring-0"
        />
        {draft.canCreate && !unknownCategory && <span className="shrink-0 text-xs text-muted-foreground">↵</span>}
      </div>
      <div aria-live="polite">
        {draft.chips.length > 0 && (
          <div role="list" aria-label="Erkannte Angaben" className="mt-2 flex flex-wrap gap-1.5">
            {draft.chips.map((chip) => (
              <Chip key={`${chip.kind}-${chip.start}`} chip={chip} />
            ))}
          </div>
        )}
        {unknownCategory ? (
          <p className="mt-1 px-1 text-caption text-destructive">
            „{unknownCategory.raw}“ ist keine Kategorie dieses Büros – bitte anpassen oder entfernen.
          </p>
        ) : !draft.category ? (
          <p className="mt-1 px-1 text-caption text-muted-foreground">
            Ohne #Kategorie: {defaultCategory?.label ?? "Persönlich"} (Standard)
          </p>
        ) : null}
      </div>
      <p id="task-quick-capture-hint" className="mt-1 px-1 text-caption text-muted-foreground">
        Enter legt an · {TASK_QUICK_CAPTURE_HINT} · Text mit Foto oder Sprachnotiz weiter über „Posteingang → Aufgabe“
      </p>
    </div>
  );
}
