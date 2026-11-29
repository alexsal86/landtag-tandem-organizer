import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays, Package, Plus, Timer, Tag, User, Zap, type LucideIcon } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useTaskCategories } from "@/hooks/useTaskCategories";
import { notify } from "@/lib/notify";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { berlinDayKey } from "@/utils/berlinDate";
import { taskTemplateFromAutomationRule } from "@/features/tasks/templates";
import {
  matchQuickCapturePerson,
  parseQuickCapture,
  quickCaptureSuggestions,
  TASK_QUICK_CAPTURE_HINT,
  type QuickCaptureChip,
  type QuickCaptureTemplate,
  type QuickCaptureTokenKind,
} from "@/features/tasks/stafette";

const CHIP_ICONS: Record<QuickCaptureTokenKind, LucideIcon> = {
  due: CalendarDays,
  priority: Zap,
  assignee: User,
  category: Tag,
  minutes: Timer,
  template: Package,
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

const shortDay = (day: string) => `${day.slice(8, 10)}.${day.slice(5, 7)}.`;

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
  const [caret, setCaret] = useState(0);
  const [suggestionsClosed, setSuggestionsClosed] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const { data: taskCategories } = useTaskCategories();

  // Aufgabenpakete sind manuelle Automatisierungsregeln mit genau einer Paketaktion.
  const { data: templateRules } = useQuery({
    queryKey: ["automation-task-packages", tenantId, "active"],
    enabled: Boolean(tenantId),
    queryFn: async () => {
      const { data, error } = await supabase.from("automation_rules")
        .select("id,name,description,module,trigger_type,enabled,actions")
        .eq("tenant_id", tenantId!).eq("module", "tasks").eq("trigger_type", "manual").eq("enabled", true)
        .order("name");
      if (error) throw error;
      return data ?? [];
    },
  });

  const templates = useMemo(
    () => (templateRules ?? []).flatMap((rule): QuickCaptureTemplate[] => {
      const template = taskTemplateFromAutomationRule(rule);
      return template?.id
        ? [{ id: template.id, title: template.title, dueInDays: template.dueInDays, subtaskCount: template.subtasks.length }]
        : [];
    }),
    [templateRules],
  );

  const people = useMemo(
    () =>
      profiles.flatMap((profile) =>
        profile.display_name ? [{ id: profile.user_id, name: profile.display_name }] : [],
      ),
    [profiles],
  );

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
    () => parseQuickCapture(value, { people, categories, templates }),
    [value, people, categories, templates],
  );

  const suggestions = useMemo(
    () => (suggestionsClosed ? null : quickCaptureSuggestions(value, people, caret)),
    [suggestionsClosed, value, people, caret],
  );
  useEffect(() => setHighlight(0), [suggestions?.query]);
  const listOpen = !!suggestions && suggestions.matches.length > 0 && !suggestions.exact;
  const ambiguous = listOpen && suggestions.ambiguous;
  const mentionResolves = !!suggestions && !!matchQuickCapturePerson(suggestions.query, people);
  const defaultCategory = categories.find((category) => category.id === "personal") ?? categories[0] ?? null;
  const unknownCategory = draft.chips.find((chip) => chip.kind === "category" && !chip.resolved);
  const unknownTemplate = draft.chips.find((chip) => chip.kind === "template" && !chip.resolved);
  const isPackage = !!draft.templateId;
  const startDay = draft.dueDate ?? berlinDayKey(new Date());

  const pickPerson = (name: string) => {
    if (!suggestions) return;
    const mention = `@${name}`;
    const next = value.slice(0, suggestions.start) + mention + value.slice(suggestions.end);
    const position = suggestions.start + mention.length;
    setValue(next);
    setSuggestionsClosed(true);
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.setSelectionRange(position, position);
      setCaret(position);
    });
  };

  const reset = () => {
    setValue("");
    setCaret(0);
  };

  /** Chips gehören zur Hauptaufgabe; das Protokoll des Laufs nennt ihre ID. */
  const applyChipsToParent = async (runId: string | undefined) => {
    const patch: Record<string, string> = {};
    if (draft.assigneeId) patch.ball_assignee_id = draft.assigneeId;
    if (draft.category) patch.category = draft.category;
    if (draft.priority) patch.priority = draft.priority;
    if (draft.title) patch.title = draft.title;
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
    if (error) notify.warning("Paket angelegt, Angaben nicht übernommen", { description: error.message });
  };

  const createPackage = async () => {
    if (!draft.templateId || !tenantId || !userId) return;
    setSaving(true);
    try {
      const { data, error } = await supabase.functions.invoke("run-automation-rule", {
        body: {
          ruleId: draft.templateId,
          tenant_id: tenantId,
          dryRun: false,
          idempotencyKey: crypto.randomUUID(),
          sourcePayload: { trigger_event: "manual", start_date: startDay },
        },
      });
      if (error) throw error;
      const runId = (data as { runId?: string } | null)?.runId;
      await applyChipsToParent(runId);
      const subtasks = draft.templateSubtaskCount ?? 0;
      notify.success(`Paket „${draft.templateTitle}“ angelegt`, {
        description: subtasks > 0 ? `1 Haupt- und ${subtasks} Unteraufgaben` : "1 Hauptaufgabe ohne Unteraufgaben",
      });
      reset();
      await onCreated();
    } catch (error) {
      notify.error("Aufgabenpaket konnte nicht angelegt werden", {
        description: error instanceof Error ? error.message : undefined,
      });
    } finally {
      setSaving(false);
    }
  };

  const create = async () => {
    if (saving) return;
    if (unknownCategory) {
      notify.info(`„${unknownCategory.raw}“ ist keine Kategorie dieses Büros – bitte anpassen oder entfernen.`);
      return;
    }
    if (unknownTemplate) {
      notify.info(`„${unknownTemplate.raw}“ ist kein eindeutiges Aufgabenpaket dieses Büros – bitte präzisieren oder entfernen.`);
      return;
    }
    if (ambiguous) return;
    if (isPackage) {
      await createPackage();
      return;
    }
    if (!draft.canCreate) return;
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
      reset();
      await onCreated();
    } catch (error) {
      notify.error("Aufgabe konnte nicht angelegt werden", {
        description: error instanceof Error ? error.message : undefined,
      });
    } finally {
      setSaving(false);
    }
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    const matches = suggestions?.matches ?? [];
    if (event.key === "Escape") {
      setSuggestionsClosed(true);
      return;
    }
    if (listOpen && matches.length > 0) {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setHighlight((current) => Math.min(current + 1, matches.length - 1));
        return;
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        setHighlight((current) => Math.max(current - 1, 0));
        return;
      }
      // Nur wenn der Name noch nicht eindeutig ist, wählt Enter aus – sonst legt es an.
      if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing && (suggestions!.ambiguous || !mentionResolves)) {
        event.preventDefault();
        pickPerson((matches[highlight] ?? matches[0]).name);
        return;
      }
    }
    if (event.key !== "Enter" || event.shiftKey) return;
    event.preventDefault();
    void create();
  };

  const canSubmit = (draft.canCreate || isPackage) && !unknownCategory && !unknownTemplate && !ambiguous;

  return (
    <div className="shrink-0 px-3 pt-3">
      <div className="flex items-center gap-2 rounded-xl border border-input px-3 focus-within:ring-1 focus-within:ring-ring">
        <Plus aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
        <Input
          ref={inputRef}
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            setCaret(event.target.selectionStart ?? event.target.value.length);
            setSuggestionsClosed(false);
          }}
          onClick={(event) => {
            setCaret(event.currentTarget.selectionStart ?? 0);
            setSuggestionsClosed(false);
          }}
          onKeyUp={(event) => setCaret(event.currentTarget.selectionStart ?? 0)}
          onKeyDown={onKeyDown}
          disabled={saving || !tenantId || !userId}
          placeholder={`Aufgabe tippen … ${TASK_QUICK_CAPTURE_HINT}`}
          aria-label="Aufgabe als Einzeiler erfassen"
          aria-describedby="task-quick-capture-hint"
          aria-expanded={listOpen}
          aria-controls="task-quick-capture-people"
          className="border-0 bg-transparent shadow-none focus-visible:ring-0"
        />
        {canSubmit && <span className="shrink-0 text-xs text-muted-foreground">↵</span>}
      </div>
      {listOpen && (
        <div id="task-quick-capture-people" role="listbox" aria-label="Personen vorschlagen" className="mt-2 overflow-hidden rounded-lg border bg-popover shadow-sm">
          {suggestions.ambiguous && (
            <p className="px-3 pt-2 text-caption text-muted-foreground">
              {suggestions.matches.length} Treffer, bitte präzisieren
            </p>
          )}
          {suggestions.matches.map((person, index) => (
            <button
              key={person.id}
              type="button"
              role="option"
              aria-selected={index === highlight}
              className={cn("block w-full px-3 py-1.5 text-left text-sm", index === highlight ? "bg-muted" : "hover:bg-muted/60")}
              onMouseDown={(event) => {
                event.preventDefault();
                pickPerson(person.name);
              }}
            >
              {person.name}
            </button>
          ))}
        </div>
      )}
      {suggestions && !suggestionsClosed && suggestions.matches.length === 0 && suggestions.query.length > 0 && (
        <p className="mt-1 px-1 text-caption text-muted-foreground">Keine Person gefunden – der Text bleibt im Titel.</p>
      )}
      <div aria-live="polite">
        {draft.chips.length > 0 && (
          <div role="list" aria-label="Erkannte Angaben" className="mt-2 flex flex-wrap gap-1.5">
            {draft.chips.map((chip) => (
              <Chip key={`${chip.kind}-${chip.start}`} chip={chip} />
            ))}
          </div>
        )}
        {isPackage && (
          <p className="mt-1 px-1 text-caption text-muted-foreground">
            Start {shortDay(startDay)} · Frist in {draft.templateDueInDays} Tagen ·{" "}
            {(draft.templateSubtaskCount ?? 0) > 0
              ? `legt 1 Haupt- und ${draft.templateSubtaskCount} Unteraufgaben an`
              : "legt 1 Hauptaufgabe ohne Unteraufgaben an"}
            {draft.title ? ` · Hauptaufgabe: „${draft.title}“` : ` · Hauptaufgabe: „${draft.templateTitle}“`}
            {draft.minutes ? " · Minuten werden bei Paketen nicht übernommen" : ""}
          </p>
        )}
        {unknownCategory ? (
          <p className="mt-1 px-1 text-caption text-destructive">
            „{unknownCategory.raw}“ ist keine Kategorie dieses Büros – bitte anpassen oder entfernen.
          </p>
        ) : unknownTemplate ? (
          <p className="mt-1 px-1 text-caption text-destructive">
            „{unknownTemplate.raw}“ ist kein eindeutiges Aufgabenpaket dieses Büros – bitte präzisieren oder entfernen.
          </p>
        ) : !draft.category ? (
          <p className="mt-1 px-1 text-caption text-muted-foreground">
            Ohne #Kategorie: {defaultCategory?.label ?? "Persönlich"} (Standard)
          </p>
        ) : null}
      </div>
      <p id="task-quick-capture-hint" className="mt-1 px-1 text-caption text-muted-foreground">
        Enter legt an · {TASK_QUICK_CAPTURE_HINT} · *Paket startet ein Aufgabenpaket · Posteingang → Aufgabe für Fotos und Sprachnotizen
      </p>
    </div>
  );
}
