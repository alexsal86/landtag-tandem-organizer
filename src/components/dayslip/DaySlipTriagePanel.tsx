import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Clock3, ExternalLink, FolderArchive, ListTodo, NotebookPen, Scale } from "lucide-react";
import { cn } from "@/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { DaySlipPages } from "./DaySlipPages";
import { DaySlipTaskFields } from "./DaySlipTaskFields";
import { CLOSE_SECTION_LABELS, type DaySlipCloseOverview, type DaySlipCloseSection } from "./daySlipCloseOverview";
import { formatDate, formatTimeStamp, type DaySlipLineEntry, type DaySlipSource, type ResolveTarget, type ResolvedItem, type TaskOptions } from "./dayslipTypes";
import type { SnoozePreset } from "./daySlipNavigation";
import { shortcutPreview } from "./daySlipShortcutPreview";

const SECTIONS: DaySlipCloseSection[] = ["deadlines", "promises", "tasks", "unassigned"];
const EARLIER_PREVIEW = 6;
/** Nur diese Ziele lassen sich per Tastatur wählen; Snooze und Archiv brauchen ihre Angaben. */
const KEYBOARD_TARGETS = [
  { target: "note", label: "Notiz" },
  { target: "task", label: "Aufgabe" },
  { target: "decision", label: "Entscheidung" },
] as const;

type DaySlipTriagePanelProps = {
  overview: DaySlipCloseOverview;
  sources?: Record<string, DaySlipSource>;
  timestamps?: Record<string, { addedAt: string; checkedAt?: string }>;
  resolvedByLineId: Map<string, ResolveTarget>;
  resolvedItems: ResolvedItem[];
  unresolvedCount: number;
  isProcessing: boolean;
  snoozeOptions: SnoozePreset[];
  todayKey: string;
  userId: string;
  users: { id: string; display_name: string }[];
  acknowledged: boolean;
  onAcknowledge: (value: boolean) => void;
  onCarryOver: () => void;
  /** Verlässt die Zuordnung ohne Abschluss, etwa um den Zettel weiterzubearbeiten. */
  onDismiss: () => void;
  onAssign: (lineId: string, text: string, target: ResolveTarget, snoozeUntil?: string, taskOptions?: TaskOptions) => void;
  onUpdateTaskOptions: (lineId: string, options: TaskOptions) => void;
  onOpenSource: (source: DaySlipSource) => void;
};

/** Offene Zeilen bekommen hier ihr Ziel: Notiz, Aufgabe, Entscheidung, Snooze oder Archiv. */
export function DaySlipTriagePanel({
  overview,
  sources,
  timestamps,
  resolvedByLineId,
  resolvedItems,
  unresolvedCount,
  isProcessing,
  snoozeOptions,
  todayKey,
  userId,
  users,
  acknowledged,
  onAcknowledge,
  onCarryOver,
  onDismiss,
  onAssign,
  onUpdateTaskOptions,
  onOpenSource,
}: DaySlipTriagePanelProps) {
  const earlierCount = overview.earlierOpen.length + overview.earlierFollowUps.length;
  // Nur die offenen Gruppen wirken beim Abschluss; Wiedervorlagen und Entschiedenes nicht.
  const previews = useMemo(() => {
    const people = users.map(person => ({ id: person.id, name: person.display_name }));
    const map = new Map<string, NonNullable<ReturnType<typeof shortcutPreview>>>();
    for (const section of SECTIONS) {
      for (const line of overview[section]) {
        // Nur offene Zeilen wirken beim Abschluss; bereits Zugewiesenes bleibt unberührt.
        if (resolvedByLineId.has(line.id)) continue;
        const preview = shortcutPreview(line.text, { todayKey, users: people });
        if (preview) map.set(line.id, preview);
      }
    }
    return map;
  }, [overview, resolvedByLineId, todayKey, users]);

  // Tastatur-Triage: ↑/↓ wandert durch die offenen Einträge, ←/→ wählt das Ziel.
  // Enter weist genau diesem Eintrag das gewählte Ziel zu; Escape geht eine Ebene
  // zurück (Ziel → Liste → Zettel). Es gibt bewusst keine Sammelzuweisung und kein
  // automatisches Abarbeiten: Jede Zeile braucht ihre eigene, bewusste Aktion.
  const lineRefs = useRef(new Map<string, HTMLDivElement>());
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [keyboardTarget, setKeyboardTarget] = useState<ResolveTarget | null>(null);
  const targetLabel = KEYBOARD_TARGETS.find(entry => entry.target === keyboardTarget)?.label;
  const keyboardLines = useMemo(() => [
    ...SECTIONS.flatMap(section => overview[section]),
    ...overview.followUps,
  ].filter(line => !resolvedByLineId.has(line.id)), [overview, resolvedByLineId]);

  // Der erste offene Eintrag bekommt den Tastaturfokus, damit die Triage ohne
  // Maus bedienbar ist. Spätere Listenänderungen stehlen keinen Fokus; nach
  // einer Zuweisung setzt ihn der Enter-Zweig gezielt auf den nächsten Eintrag.
  useEffect(() => {
    const first = keyboardLines[0];
    if (!first) return;
    const frame = requestAnimationFrame(() => lineRefs.current.get(first.id)?.focus());
    return () => cancelAnimationFrame(frame);
    // Nur beim Öffnen der Triage; spätere Änderungen der Liste stehlen keinen Fokus.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const moveFocus = (direction: 1 | -1) => {
    if (!keyboardLines.length) return;
    const current = keyboardLines.findIndex(line => line.id === focusedId);
    const index = current < 0
      ? 0
      : (current + direction + keyboardLines.length) % keyboardLines.length;
    const next = keyboardLines[index];
    if (next) lineRefs.current.get(next.id)?.focus();
  };

  const chooseTarget = (direction: 1 | -1) => {
    const current = KEYBOARD_TARGETS.findIndex(entry => entry.target === keyboardTarget);
    const index = current < 0
      ? direction > 0 ? 0 : KEYBOARD_TARGETS.length - 1
      : (current + direction + KEYBOARD_TARGETS.length) % KEYBOARD_TARGETS.length;
    setKeyboardTarget(KEYBOARD_TARGETS[index].target);
  };

  const handleTriaged = (event: KeyboardEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    const line = target.closest("[data-triage-line]");
    if (!line) return;

    // Escape gilt auch auf einem Ziel-Button: erst das gewählte Ziel, dann die
    // Triage. Es darf nicht bis zum Schließen der ganzen Tageszettel-Leiste
    // durchlaufen; nur Eingabefelder und Popover behalten ihre eigenen Tasten.
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      if (keyboardTarget) setKeyboardTarget(null);
      else onDismiss();
      return;
    }

    // Eingabefelder und Popover behalten ihre übrigen Tasten; die Triage greift
    // nur in ihrer Liste.
    if (target.closest("button, a, input, textarea, select, [role=\"menu\"], [data-radix-popper-content-wrapper]")) return;

    if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      event.stopPropagation();
      const destination = event.key === "Home" ? keyboardLines[0] : keyboardLines[keyboardLines.length - 1];
      if (destination) lineRefs.current.get(destination.id)?.focus();
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      event.stopPropagation();
      moveFocus(event.key === "ArrowDown" ? 1 : -1);
      return;
    }
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      event.preventDefault();
      event.stopPropagation();
      chooseTarget(event.key === "ArrowRight" ? 1 : -1);
      return;
    }
    if (event.key === "Enter") {
      const line = keyboardLines.find(entry => entry.id === focusedId);
      if (!line || !keyboardTarget) return;
      event.preventDefault();
      event.stopPropagation();
      // Genau eine Zeile, kein stilles Abarbeiten der Liste. Danach bleibt die
      // Tastatur im Fluss: Der nächste offene Eintrag bekommt den Fokus, das
      // gewählte Ziel bleibt bestehen und wird nicht automatisch zugewiesen.
      const index = keyboardLines.findIndex(entry => entry.id === line.id);
      const next = keyboardLines[index + 1] ?? keyboardLines[index - 1];
      onAssign(line.id, line.text, keyboardTarget);
      if (next) requestAnimationFrame(() => lineRefs.current.get(next.id)?.focus());
    }
  };

  const renderLine = (entry: DaySlipLineEntry & { assignee?: string; due?: string }, keyboard = false) => {
    const { id, text } = entry;
    const activeTarget = resolvedByLineId.get(id);
    const buttonClass = (target: string) => `rounded p-1 transition-colors ${activeTarget === target ? "bg-palette-green/20 text-palette-green ring-1 ring-palette-green dark:ring-palette-green/50" : "hover:bg-muted"}`;
    const stamp = timestamps?.[id];
    const isHighPriority = /^!!\s*/.test(text);
    const isPriority = !isHighPriority && /^!\s*/.test(text);
    const resolution = resolvedItems.find(item => item.lineId === id);
    const snoozeItem = resolution?.target === "snoozed" ? resolution : undefined;
    const source = sources?.[id];
    const preview = previews.get(id);
    return (
      <div
        key={id}
        ref={node => {
          if (!keyboard) return;
          if (node) lineRefs.current.set(id, node);
          else lineRefs.current.delete(id);
        }}
        data-triage-line={keyboard ? "true" : undefined}
        data-line-id={keyboard ? id : undefined}
        tabIndex={keyboard ? 0 : undefined}
        aria-label={keyboard ? `Eintrag: ${text}` : undefined}
        onFocus={keyboard ? () => setFocusedId(id) : undefined}
        className={cn(
          "flex items-center justify-between gap-2 rounded-md border border-border/60 px-2 py-1.5 text-sm",
          keyboard && "focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:ring-offset-background",
          isHighPriority && "bg-priority-high/10 border-priority-high/40",
          isPriority && "bg-palette-amber/10 border-palette-amber/40",
        )}
      >
        <div className="flex flex-1 flex-col">
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="line-clamp-1">{text}</span>
            {preview && (
              <span
                className="shrink-0 rounded border border-primary/30 bg-primary/5 px-1 py-0.5 text-[10px] text-primary"
                title={preview.hint}
                aria-label={preview.hint}
              >→ {preview.label}</span>
            )}
          </span>
          {entry.assignee && <span className="text-[10px] text-muted-foreground">Zusage an {entry.assignee}{entry.due ? ` · Fällig ${entry.due}` : ""}</span>}
          {entry.due && !entry.assignee && <span className="text-[10px] text-muted-foreground">Fällig {entry.due}</span>}
          <span className="text-[10px] text-muted-foreground">
            {resolution?.persisted ? "Erfolgreich erstellt / verknüpft" : activeTarget && source?.type === activeTarget ? "Verknüpfung vorgemerkt" : activeTarget && ["task", "note", "decision"].includes(activeTarget) ? "Zur Erstellung vorgemerkt" : activeTarget === "snoozed" ? `Wiedervorlage${snoozeItem?.snoozeUntil ? ` bis ${snoozeItem.snoozeUntil}` : ""}` : activeTarget === "archived" ? "Archiviert" : "Gesammelt"}
          </span>
          {source && <button className="flex items-center gap-1 text-left text-xs text-primary underline" onClick={() => onOpenSource(source)}><ExternalLink className="h-3 w-3" />Original öffnen</button>}
          {resolution?.error && <span role="alert" className="text-xs text-destructive">Erstellen fehlgeschlagen: {resolution.error}</span>}
          {activeTarget === "task" && source?.type !== "task" && <DaySlipTaskFields userId={userId} users={users} options={resolution?.taskOptions ?? {}} disabled={!!resolution?.persisted || isProcessing} onChange={value => onUpdateTaskOptions(id, value)} />}
          <span className="text-[10px] text-muted-foreground">
            Erfasst {formatTimeStamp(stamp?.addedAt)} · Abgehakt {formatTimeStamp(stamp?.checkedAt)}
            {snoozeItem?.snoozeUntil && <> · Snooze bis {snoozeItem.snoozeUntil}</>}
            {snoozeItem?.snoozeNote && <> · Grund: {snoozeItem.snoozeNote}</>}
          </span>
        </div>
        <fieldset disabled={isProcessing || !!resolution?.persisted} className="flex items-center gap-1 flex-shrink-0 disabled:opacity-60">
          <button type="button" title="Als Notiz" aria-label="Als Notiz" aria-pressed={activeTarget === "note"} className={buttonClass("note")} onClick={() => onAssign(id, text, "note")}><NotebookPen className="h-4 w-4" /></button>
          <button type="button" title="Als Aufgabe" aria-label="Als Aufgabe" aria-pressed={activeTarget === "task"} className={buttonClass("task")} onClick={() => onAssign(id, text, "task")}><ListTodo className="h-4 w-4" /></button>
          <button type="button" title="Als Entscheidung" aria-label="Als Entscheidung" aria-pressed={activeTarget === "decision"} className={buttonClass("decision")} onClick={() => onAssign(id, text, "decision")}><Scale className="h-4 w-4" /></button>
          <Popover>
            <PopoverTrigger asChild>
              <button type="button" title="Snoozen" aria-label="Snoozen" aria-pressed={activeTarget === "snoozed"} className={buttonClass("snoozed")}>
                <Clock3 className="h-4 w-4" />
              </button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-1" align="end" sideOffset={4}>
              <div className="flex flex-col">
                {snoozeOptions.map(({ label, until }) => (
                  <button key={until} type="button" className="rounded px-3 py-1.5 text-left text-sm hover:bg-muted" onClick={() => onAssign(id, text, "snoozed", until)}>
                    {label} <span className="text-muted-foreground text-xs">({until})</span>
                  </button>
                ))}
              </div>
            </PopoverContent>
          </Popover>
          <button type="button" title="Archivieren" aria-label="Archivieren" aria-pressed={activeTarget === "archived"} className={buttonClass("archived")} onClick={() => onAssign(id, text, "archived")}><FolderArchive className="h-4 w-4" /></button>
        </fieldset>
      </div>
    );
  };

  const renderSection = (section: DaySlipCloseSection) => {
    const lines = overview[section];
    if (lines.length === 0) return null;
    return (
      <section key={section} aria-label={`${CLOSE_SECTION_LABELS[section]} (${lines.length})`} className="space-y-1">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{CLOSE_SECTION_LABELS[section]} · {lines.length}</p>
        {lines.map(line => renderLine(line, true))}
      </section>
    );
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden border-b border-border/60" onKeyDown={handleTriaged}>
      <div className="border-b border-border/60 bg-muted/30 px-4 py-3">
        <div className="flex items-start justify-between gap-2">
          <p className="text-sm font-medium">
            {unresolvedCount > 0 ? `${unresolvedCount} ${unresolvedCount === 1 ? "Eintrag" : "Einträge"} noch offen – was soll damit passieren?` : "Alle heutigen Einträge sind zugewiesen. Du kannst den Tag jetzt abschließen."}
          </p>
          <button type="button" className="shrink-0 text-xs text-muted-foreground underline hover:text-foreground" onClick={onDismiss}>Zurück zum Zettel</button>
        </div>
        {overview.openToday > 0 && (
          <p className="mt-1 text-[11px] text-muted-foreground">
            {overview.deadlines.length} Fristen · {overview.promises.length} Zusagen · {overview.tasks.length} Aufgaben · {overview.unassigned.length} unzugeordnet
            {overview.followUps.length > 0 ? ` · ${overview.followUps.length} Wiedervorlagen` : ""}
          </p>
        )}
        {previews.size > 0 && <p className="mt-1 text-[10px] text-muted-foreground">Kürzel wirken beim Abschluss: → nennt den Ziel-Tag oder den Termin.</p>}
        <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground" aria-live="polite">
          Tastatur: ↑/↓ Eintrag · ←/→ Ziel: <span className={cn("font-medium", targetLabel ? "text-foreground" : "text-muted-foreground")}>{targetLabel ?? "noch keines"}</span> · Enter zuweisen · Esc zurück
        </p>
      </div>

      <DaySlipPages>
        <div className="space-y-3 p-4">
          {unresolvedCount === 0 && (() => {
            const parts: string[] = [];
            const notes = resolvedItems.filter(item => item.target === "note").length;
            const tasks = resolvedItems.filter(item => item.target === "task").length;
            const decisions = resolvedItems.filter(item => item.target === "decision").length;
            const snoozed = resolvedItems.filter(item => item.target === "snoozed").length;
            const archived = resolvedItems.filter(item => item.target === "archived").length;
            if (notes > 0) parts.push(`${notes} Notiz${notes > 1 ? "en" : ""}`);
            if (tasks > 0) parts.push(`${tasks} Aufgabe${tasks > 1 ? "n" : ""}`);
            if (decisions > 0) parts.push(`${decisions} Entscheidung${decisions > 1 ? "en" : ""}`);
            if (snoozed > 0) parts.push(`${snoozed} gesnoozed`);
            if (archived > 0) parts.push(`${archived} archiviert`);
            const summary = parts.length > 0 ? `Zuordnung: ${parts.join(", ")}. Vorgemerkte Einträge werden beim Abschluss verarbeitet.` : "";
            return (
              <div className="rounded border border-palette-green/40 bg-palette-green/10 px-3 py-2 text-xs text-palette-green">
                <p>✓ Alle offenen Punkte wurden zugewiesen.</p>
                {summary && <p className="mt-1 font-medium">{summary}</p>}
              </div>
            );
          })()}

          {/* Offene Punkte aus Vortagen dürfen nicht still verschwinden: übernehmen oder ausdrücklich bestätigen. */}
          {earlierCount > 0 && (
            <section aria-label="Offene Punkte aus Vortagen" className="space-y-2 rounded border border-palette-amber/50 bg-palette-amber/10 px-3 py-2 text-xs text-palette-amber">
              <p className="font-semibold">
                {earlierCount === 1 ? "1 offener Punkt" : `${earlierCount} offene Punkte`} aus Vortagen
                {overview.earlierFollowUps.length > 0 ? ` (${overview.earlierFollowUps.length} fällige Wiedervorlage${overview.earlierFollowUps.length === 1 ? "" : "n"})` : ""}
              </p>
              <ul className="space-y-1">
                {[...overview.earlierFollowUps, ...overview.earlierOpen].slice(0, EARLIER_PREVIEW).map(item => (
                  <li key={`${item.dayKey}:${item.id}`} className="flex items-start justify-between gap-2">
                    <span className="min-w-0 break-words">{item.text}{item.note ? <span className="block text-[10px] opacity-80">Grund: {item.note}</span> : null}</span>
                    <span className="shrink-0 text-[10px] opacity-80">{formatDate(item.dayKey).replace(/^\w+, /, "")}{item.snoozeUntil ? ` · fällig ${item.snoozeUntil}` : ""}</span>
                  </li>
                ))}
              </ul>
              {earlierCount > EARLIER_PREVIEW && <p className="text-[10px] opacity-80">… und {earlierCount - EARLIER_PREVIEW} weitere</p>}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button type="button" className="rounded border border-palette-amber/60 px-2 py-0.5 font-medium hover:bg-palette-amber/20" onClick={onCarryOver}>In heute übernehmen</button>
                <label className="flex items-center gap-1.5">
                  <input type="checkbox" checked={acknowledged} onChange={event => onAcknowledge(event.target.checked)} />
                  Geprüft – ohne Übernahme abschließen
                </label>
              </div>
            </section>
          )}

          {SECTIONS.map(renderSection)}

          {overview.followUps.length > 0 && (
            <section aria-label={`Wiedervorlagen (${overview.followUps.length})`} className="space-y-1">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Wiedervorlagen · {overview.followUps.length}</p>
              {overview.followUps.map(line => renderLine(line, true))}
            </section>
          )}

          {overview.assigned.length > 0 && (
            <details open className="space-y-1 rounded border border-border/50 p-2">
              <summary className="cursor-pointer text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Bereits zugeordnet · {overview.assigned.length}</summary>
              <div className="mt-1 space-y-1">{overview.assigned.map(line => renderLine(line))}</div>
            </details>
          )}
          {overview.archived.length > 0 && (
            <details className="space-y-1 rounded border border-border/50 p-2">
              <summary className="cursor-pointer text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Archiviert · {overview.archived.length}</summary>
              <div className="mt-1 space-y-1">{overview.archived.map(line => renderLine(line))}</div>
            </details>
          )}
        </div>
      </DaySlipPages>
    </div>
  );
}
