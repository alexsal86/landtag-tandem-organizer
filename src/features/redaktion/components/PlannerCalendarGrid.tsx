import { useCallback, useMemo, useState } from "react";
import {
  addDays,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  getISOWeek,
  isSameDay,
  isSameMonth,
  isToday,
  startOfMonth,
  startOfWeek,
} from "date-fns";
import { de } from "date-fns/locale";
import { AlertTriangle, FileText, Pencil } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import { PLANNER_ITEM_MIME, PlannerPostCard } from "./PlannerPostCard";
import { isCrowdedDay, parseTopicDrop, PLANNER_TOPIC_MIME } from "@/features/redaktion/utils/plannerRules";
import { PlannerNoteCard } from "./PlannerNoteCard";
import { NOTE_COLORS, type PlannerNote } from "@/features/redaktion/hooks/usePlannerNotes";
import { PLANNER_CREATE_TARGETS, PLANNER_NOTE_COLOR_TARGET_PX } from "@/features/redaktion/utils/plannerA11y";
import type { SocialPlannerItem } from "@/features/redaktion/hooks/useSocialPlannerItems";
import type { SpecialDay } from "@/utils/dashboard/specialDays";
import { ScrollArea } from "@/components/ui/scroll-area";
import { icons, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";

interface Props {
  view: "week" | "month";
  currentDate: Date;
  items: SocialPlannerItem[];
  specialDays: SpecialDay[];
  notes: PlannerNote[];
  onEditItem: (id: string) => void;
  onCreateAtSlot?: (date: Date) => void;
  onCreateNote: (noteDate: string, content: string, color?: string) => Promise<void>;
  onUpdateNote: (id: string, patch: Partial<Pick<PlannerNote, "content" | "color" | "visible_to_all">>) => Promise<void>;
  onDeleteNote: (id: string) => Promise<void>;
  onMoveItem?: (id: string, day: Date) => void;
  onDropTopic?: (topicId: string, scheduledFor: Date) => void;
}

function getGridDays(view: "week" | "month", currentDate: Date) {
  if (view === "week") {
    const start = startOfWeek(currentDate, { locale: de });
    return eachDayOfInterval({ start, end: addDays(start, 6) });
  }
  const monthStart = startOfMonth(currentDate);
  const gridStart = startOfWeek(monthStart, { locale: de });
  const monthEnd = endOfMonth(currentDate);
  const gridEnd = endOfWeek(monthEnd, { locale: de });
  return eachDayOfInterval({ start: gridStart, end: gridEnd });
}

function CrowdedBadge({ count }: { count: number }) {
  return (
    <span
      className="inline-flex items-center gap-0.5 rounded-pill bg-destructive/10 px-1.5 py-0.5 text-[10px] font-medium text-destructive"
      title={`${count} Beiträge an einem Tag – eventuell entzerren`}
    >
      <AlertTriangle className="h-2.5 w-2.5" />{count} Posts
    </span>
  );
}

function DayCell({
  day,
  view,
  isCurrentMonth,
  items,
  specialDays,
  notes,
  onEditItem,
  onCreateAtSlot,
  onCreateNote,
  onUpdateNote,
  onDeleteNote,
  onMoveItem,
  onDropTopic,
}: {
  day: Date;
  view: "week" | "month";
  isCurrentMonth: boolean;
  items: SocialPlannerItem[];
  specialDays: SpecialDay[];
  notes: PlannerNote[];
  onEditItem: (id: string) => void;
  onCreateAtSlot?: (date: Date) => void;
  onCreateNote: (noteDate: string, content: string, color?: string) => Promise<void>;
  onUpdateNote: (id: string, patch: Partial<Pick<PlannerNote, "content" | "color" | "visible_to_all">>) => Promise<void>;
  onDeleteNote: (id: string) => Promise<void>;
  onMoveItem?: (id: string, day: Date) => void;
  onDropTopic?: (topicId: string, scheduledFor: Date) => void;
}) {
  const [dragOver, setDragOver] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [newNoteText, setNewNoteText] = useState("");
  const [newNoteColor, setNewNoteColor] = useState("yellow");

  const today = isToday(day);
  const dateKey = format(day, "yyyy-MM-dd");
  const dayLabel = format(day, "EEE d. MMM", { locale: de });

  const handleAddNote = useCallback(async () => {
    if (!newNoteText.trim()) return;
    try {
      await onCreateNote(dateKey, newNoteText.trim(), newNoteColor);
      setNewNoteText("");
      setNoteOpen(false);
    } catch (err) {
      console.error("Failed to create note:", err);
    }
  }, [dateKey, newNoteColor, newNoteText, onCreateNote]);

  return (
    <div
      className={`relative flex flex-col border-r border-b ${
        view === "week" ? "min-h-[calc(50vh-140px)]" : "min-h-[60px]"
      } ${isCurrentMonth ? "bg-background" : "bg-muted/30"} ${
        today ? "ring-2 ring-inset ring-primary/30" : ""
      } ${dragOver ? "bg-primary/10 ring-2 ring-inset ring-primary" : ""}`}
      onDragOver={(e) => {
        const isTopic = !!onDropTopic && e.dataTransfer.types.includes(PLANNER_TOPIC_MIME);
        const isPost = !!onMoveItem && e.dataTransfer.types.includes(PLANNER_ITEM_MIME);
        if (!isTopic && !isPost) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = isTopic ? "copy" : "move";
        if (!dragOver) setDragOver(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragOver(false);
      }}
      onDrop={(e) => {
        setDragOver(false);
        if (onDropTopic && e.dataTransfer.types.includes(PLANNER_TOPIC_MIME)) {
          e.preventDefault();
          e.stopPropagation();
          const drop = parseTopicDrop(e.dataTransfer.getData(PLANNER_TOPIC_MIME), day);
          if (drop) onDropTopic(drop.topicId, drop.scheduledFor);
          return;
        }
        const id = e.dataTransfer.getData(PLANNER_ITEM_MIME);
        if (!id || !onMoveItem) return;
        e.preventDefault();
        onMoveItem(id, day);
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && onCreateAtSlot) onCreateAtSlot(day);
      }}
    >
      {dragOver && <div className="pointer-events-none absolute inset-x-1 top-1 z-20 rounded border border-primary bg-background/95 px-1 py-2 text-center text-xs font-medium text-primary">Hier am {format(day, "EEE d. MMM", { locale: de })} einplanen</div>}
      {/* Day label (month view only — week header is separate) */}
      {view === "month" && (
        <div className="flex items-center justify-between px-1.5 py-1">
          <span
            className={`text-xs font-medium ${
              today
                ? "flex h-6 w-6 items-center justify-center rounded-full bg-primary text-primary-foreground"
                : isCurrentMonth
                ? "text-foreground"
                : "text-muted-foreground"
            }`}
          >
            {format(day, "d")}
          </span>
          {isCrowdedDay(items.length) && <CrowdedBadge count={items.length} />}
        </div>
      )}
      {view === "week" && isCrowdedDay(items.length) && (
        <div className="flex justify-end px-1.5 pt-1"><CrowdedBadge count={items.length} /></div>
      )}

      <div className="px-1.5 pb-1">
        <div className="grid gap-1 sm:flex sm:gap-1.5">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label={`${PLANNER_CREATE_TARGETS.post.ariaLabel} (${dayLabel})`}
            style={{ minHeight: PLANNER_CREATE_TARGETS.post.minTargetPx }}
            className="h-auto w-full flex-1 gap-1.5 rounded-md border border-dashed border-border/70 px-2 py-2 text-sm text-muted-foreground hover:text-foreground hover:bg-muted/50"
            onClick={(e) => {
              e.stopPropagation();
              onCreateAtSlot?.(day);
            }}
          >
            <Pencil className="h-4 w-4" aria-hidden="true" />
            <span>{PLANNER_CREATE_TARGETS.post.label}</span>
          </Button>
          <Popover open={noteOpen} onOpenChange={setNoteOpen}>
            <PopoverTrigger
              type="button"
              aria-label={`${PLANNER_CREATE_TARGETS.note.ariaLabel} (${dayLabel})`}
              style={{ minHeight: PLANNER_CREATE_TARGETS.note.minTargetPx }}
              className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "h-auto w-full flex-1 gap-1.5 rounded-md border border-dashed border-border/70 px-2 py-2 text-sm text-muted-foreground hover:text-foreground hover:bg-muted/50")}
              onClick={(e) => e.stopPropagation()}
            >
              <FileText className="h-4 w-4" aria-hidden="true" />
              <span>{PLANNER_CREATE_TARGETS.note.label}</span>
            </PopoverTrigger>
            <PopoverContent className="w-64 space-y-2" onClick={(e) => e.stopPropagation()}>
              <Textarea
                placeholder="Notiz…"
                value={newNoteText}
                onChange={(e) => setNewNoteText(e.target.value)}
                className="min-h-[60px] text-xs"
              />
              <div className="flex flex-wrap items-center gap-1.5">
                {NOTE_COLORS.map((c) => (
                  <button
                    key={c.value}
                    type="button"
                    aria-label={`Farbe ${c.label}`}
                    aria-pressed={newNoteColor === c.value}
                    style={{
                      minHeight: PLANNER_NOTE_COLOR_TARGET_PX,
                      minWidth: PLANNER_NOTE_COLOR_TARGET_PX,
                    }}
                    className={`rounded-full border-2 ${c.bg} ${
                      newNoteColor === c.value ? "ring-2 ring-primary ring-offset-1" : ""
                    }`}
                    onClick={() => setNewNoteColor(c.value)}
                  />
                ))}
              </div>
              <Button type="button" size="sm" className="w-full" onClick={() => void handleAddNote()}>
                Notiz hinzufügen
              </Button>
            </PopoverContent>
          </Popover>
        </div>
      </div>

      {/* Content area */}
      <ScrollArea className="flex-1 px-1 pb-1">
        <div className="space-y-1.5">
          {/* Special days */}
          {specialDays.map((sd) => {
            const HintIcon = sd.icon ? (icons as unknown as Record<string, typeof Sparkles>)[sd.icon] ?? Sparkles : Sparkles;
            return (
              <div
                key={`sd-${sd.month}-${sd.day}`}
                className="rounded-md border border-palette-amber/40 bg-palette-amber/10/80 p-1.5 text-[11px]"
              >
                <div className="flex items-center gap-1">
                  <HintIcon className="h-3 w-3 shrink-0 text-palette-amber" />
                  <span className="font-medium text-palette-amber truncate">{sd.name}</span>
                </div>
                {sd.hint && (
                  <p className="text-[10px] text-palette-amber/80 line-clamp-2 mt-0.5">{sd.hint}</p>
                )}
              </div>
            );
          })}

          {/* Notes */}
          {notes.map((note) => (
            <PlannerNoteCard key={note.id} note={note} onUpdate={onUpdateNote} onDelete={onDeleteNote} />
          ))}

          {/* Post cards */}
          {items.map((item) => (
            <PlannerPostCard key={item.id} item={item} onClick={() => onEditItem(item.id)} />
          ))}

        </div>
      </ScrollArea>
    </div>
  );
}

export function PlannerCalendarGrid({
  view,
  currentDate,
  items,
  specialDays,
  notes,
  onEditItem,
  onCreateAtSlot,
  onCreateNote,
  onUpdateNote,
  onDeleteNote,
  onMoveItem,
  onDropTopic,
}: Props) {
  const days = useMemo(() => getGridDays(view, currentDate), [view, currentDate]);

  // Group items by date
  const itemsByDate = useMemo(() => {
    const map = new Map<string, SocialPlannerItem[]>();
    for (const item of items) {
      if (!item.scheduled_for) continue;
      const key = format(new Date(item.scheduled_for), "yyyy-MM-dd");
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(item);
    }
    return map;
  }, [items]);

  // Group notes by date
  const notesByDate = useMemo(() => {
    const map = new Map<string, PlannerNote[]>();
    for (const note of notes) {
      if (!map.has(note.note_date)) map.set(note.note_date, []);
      map.get(note.note_date)!.push(note);
    }
    return map;
  }, [notes]);

  // Group special days by date
  const specialDaysByDate = useMemo(() => {
    const map = new Map<string, SpecialDay[]>();
    for (const sd of specialDays) {
      // Check if this special day falls in any of our grid days
      for (const day of days) {
        if (day.getMonth() + 1 === sd.month && day.getDate() === sd.day) {
          const key = format(day, "yyyy-MM-dd");
          if (!map.has(key)) map.set(key, []);
          map.get(key)!.push(sd);
        }
      }
    }
    return map;
  }, [specialDays, days]);

  const weekDayHeaders = useMemo(
    () =>
      days.slice(0, 7).map((d) => ({
        label: format(d, "EEE", { locale: de }),
        day: d,
      })),
    [days],
  );

  const weeks = useMemo(() => {
    const result: Date[][] = [];
    for (let i = 0; i < days.length; i += 7) {
      result.push(days.slice(i, i + 7));
    }
    return result;
  }, [days]);

  return (
    <div className="rounded-lg border bg-card overflow-hidden">
      {/* Header row */}
      <div className="grid grid-cols-7 border-b bg-muted/30">
        {view === "week"
          ? days.map((d) => {
              const today = isToday(d);
              return (
                <div key={d.toISOString()} className="border-r px-2 py-2 text-center last:border-r-0">
                  <div className="flex items-center justify-center gap-1.5">
                    <span className="text-xs text-muted-foreground">{format(d, "EEE", { locale: de })}</span>
                  <span
                    className={`text-sm font-semibold ${
                      today
                        ? "inline-flex h-7 w-7 items-center justify-center rounded-full bg-primary text-primary-foreground"
                        : "text-foreground"
                    }`}
                  >
                    {format(d, "d")}
                  </span>
                  </div>
                </div>
              );
            })
          : weekDayHeaders.map((h) => (
              <div key={h.label} className="border-r px-2 py-2 text-center text-xs font-medium text-muted-foreground last:border-r-0">
                {h.label}
              </div>
            ))}
      </div>

      {/* Grid body */}
      {view === "week" ? (
        <div className="grid grid-cols-7">
          {days.map((day) => {
            const key = format(day, "yyyy-MM-dd");
            return (
              <DayCell
                key={key}
                day={day}
                view="week"
                isCurrentMonth={true}
                items={itemsByDate.get(key) || []}
                specialDays={specialDaysByDate.get(key) || []}
                notes={notesByDate.get(key) || []}
                onEditItem={onEditItem}
                onCreateAtSlot={onCreateAtSlot}
                onCreateNote={onCreateNote}
                onUpdateNote={onUpdateNote}
                onDeleteNote={onDeleteNote}
                onMoveItem={onMoveItem}
                onDropTopic={onDropTopic}
              />
            );
          })}
        </div>
      ) : (
        weeks.map((week, wi) => (
          <div key={wi} className="grid grid-cols-7">
            {week.map((day) => {
              const key = format(day, "yyyy-MM-dd");
              return (
                <DayCell
                  key={key}
                  day={day}
                  view="month"
                  isCurrentMonth={isSameMonth(day, currentDate)}
                  items={itemsByDate.get(key) || []}
                  specialDays={specialDaysByDate.get(key) || []}
                  notes={notesByDate.get(key) || []}
                  onEditItem={onEditItem}
                  onCreateAtSlot={onCreateAtSlot}
                  onCreateNote={onCreateNote}
                  onUpdateNote={onUpdateNote}
                  onDeleteNote={onDeleteNote}
                  onMoveItem={onMoveItem}
                  onDropTopic={onDropTopic}
                />
              );
            })}
          </div>
        ))
      )}
    </div>
  );
}
