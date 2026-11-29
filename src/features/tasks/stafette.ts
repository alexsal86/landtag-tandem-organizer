import { berlinDayKey } from "@/utils/berlinDate";

// Pure rules for the task "Stafette" workspace (who is on the move, next step, resubmission).
export type TaskBallOwner = "office" | "deputy" | "external";
export type TaskZone = "nudged" | "mine" | "waiting" | "resubmission";

export const TASK_BALL_LABELS: Record<TaskBallOwner, string> = {
  office: "Büro",
  deputy: "Abgeordnete/r",
  external: "Extern",
};

export interface StafetteTask {
  ball_owner?: string | null;
  ball_assignee_id?: string | null;
  ball_external_label?: string | null;
  ball_handed_at?: string | null;
  created_at?: string | null;
  completed_at?: string | null;
  stafette_resume_on?: string | null;
  user_id?: string;
  next_action?: string | null;
  next_action_due?: string | null;
  status?: string | null;
  reminder_at?: string | null;
  reminder_note?: string | null;
  nudged_at?: string | null;
  nudged_by?: string | null;
  nudge_seen_at?: string | null;
  nudge_count?: number | null;
}

/** A nudge is active until the recipient marks it as seen. */
export function isNudgeActive(task: StafetteTask): boolean {
  if (!task.nudged_at) return false;
  return !task.nudge_seen_at || new Date(task.nudge_seen_at).getTime() < new Date(task.nudged_at).getTime();
}

/** Nudging is possible when someone else holds the ball (not external) and I have not nudged in the last 24h. */
export function canNudge(task: StafetteTask, meId: string | undefined, now: Date = new Date()): boolean {
  const owner = (task.ball_owner ?? "office") as TaskBallOwner;
  if (owner === "external") return false;
  if (task.ball_assignee_id === meId || (owner === "office" && !task.ball_assignee_id)) return false;
  if (task.nudged_by === meId && task.nudged_at && now.getTime() - new Date(task.nudged_at).getTime() < 24 * 3600_000) return false;
  return true;
}

export interface StafetteEvent {
  id: string;
  type: "system" | "note";
  at: string;
  actorName?: string;
  text: string;
}

const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const parseDay = (s: string) => {
  const [y, m, d] = s.slice(0, 10).split("-").map(Number);
  return new Date(y, m - 1, d);
};

export function stepState(task: StafetteTask): "unset" | "set" {
  return task.next_action && task.next_action.trim() ? "set" : "unset";
}

/** Explicit resubmission controls visibility independently of the deadline. */
export function isOnResubmission(task: StafetteTask, now: Date = new Date()): boolean {
  return !!task.stafette_resume_on && task.stafette_resume_on.slice(0, 10) > berlinDayKey(now);
}

export function isTaskReminderFor(task: StafetteTask, meId: string | undefined, now: Date = new Date()): boolean {
  return !!meId && (task.ball_assignee_id ?? task.user_id) === meId && isReminderDue(task, now);
}

/** A reminder is due once its time has passed; it pulls the task back into "Mein Zug". */
export function isReminderDue(task: StafetteTask, now: Date = new Date()): boolean {
  if (!task.reminder_at) return false;
  const t = new Date(task.reminder_at).getTime();
  return !Number.isNaN(t) && t <= now.getTime();
}

/** Preset reminder times (09:00 local) relative to now. */
export function reminderPreset(kind: "tomorrow" | "3days" | "nextweek", now: Date = new Date()): Date {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 9, 0, 0, 0);
  if (kind === "tomorrow") d.setDate(d.getDate() + 1);
  else if (kind === "3days") d.setDate(d.getDate() + 3);
  else { const dow = d.getDay(); d.setDate(d.getDate() + (((8 - dow) % 7) || 7)); }
  return d;
}

export function taskZone(task: StafetteTask, meId: string | undefined, now: Date = new Date()): TaskZone {
  const owner = task.ball_owner ?? "office";
  const assignedToMe = !!meId && task.ball_assignee_id === meId;
  if (owner !== "external" && assignedToMe && isNudgeActive(task) && task.nudged_by !== meId) return "nudged";
  if (isTaskReminderFor(task, meId, now)) return "mine";
  if (owner === "external" || (!assignedToMe && (owner === "deputy" || task.ball_assignee_id))) return "waiting";
  if (isOnResubmission(task, now)) return "resubmission";
  return "mine";
}

export function groupByZone<T extends StafetteTask>(tasks: T[], meId: string | undefined, now: Date = new Date()) {
  const out: Record<TaskZone, T[]> = { nudged: [], mine: [], waiting: [], resubmission: [] };
  for (const t of tasks) {
    if (t.status === "completed") continue;
    out[taskZone(t, meId, now)].push(t);
  }
  return out;
}

const fmtDay = (s: string) => {
  const d = parseDay(s);
  return `${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}.${d.getFullYear()}`;
};

/** Timeline entries describing the difference between two task states. */
export function stafetteEvents(
  before: StafetteTask,
  after: StafetteTask,
  ctx: { actorName?: string; now?: Date; nameOf?: (id: string) => string | undefined } = {},
): StafetteEvent[] {
  const at = (ctx.now ?? new Date()).toISOString();
  const events: StafetteEvent[] = [];
  const push = (text: string) =>
    events.push({ id: `${at}-${events.length}`, type: "system", at, actorName: ctx.actorName, text });

  const bOwner = (before.ball_owner ?? "office") as TaskBallOwner;
  const aOwner = (after.ball_owner ?? "office") as TaskBallOwner;
  if (bOwner !== aOwner) push(`Am Zug: ${TASK_BALL_LABELS[bOwner]} → ${TASK_BALL_LABELS[aOwner]}`);
  if ((before.ball_assignee_id ?? null) !== (after.ball_assignee_id ?? null) && after.ball_assignee_id) {
    push(`Verantwortlich: ${ctx.nameOf?.(after.ball_assignee_id) ?? "neue Person"}`);
  }
  const bStep = before.next_action?.trim() || "";
  const aStep = after.next_action?.trim() || "";
  if (bStep && !aStep) push(`Schritt erledigt: „${bStep}“`);
  else if (aStep && bStep !== aStep) {
    if (bStep) push(`Schritt erledigt: „${bStep}“`);
    push(`Schritt festgelegt: „${aStep}“${after.next_action_due ? ` bis ${fmtDay(after.next_action_due)}` : ""}`);
  } else if (aStep && (before.next_action_due ?? null) !== (after.next_action_due ?? null)) {
    push(after.next_action_due ? `Frist geändert auf ${fmtDay(after.next_action_due)}` : "Frist entfernt");
  }
  const bRem = before.reminder_at ?? null;
  const aRem = after.reminder_at ?? null;
  if (bRem !== aRem) {
    if (aRem) {
      const d = new Date(aRem);
      push(`Erinnerung gesetzt: ${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}.${d.getFullYear()}${after.reminder_note ? ` – ${after.reminder_note}` : ""}`);
    } else push("Erinnerung erledigt");
  }
  if (before.status !== "completed" && after.status === "completed") push("Aufgabe abgeschlossen");
  return events;
}

export function parseTaskTimeline(raw: unknown): StafetteEvent[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (e): e is StafetteEvent => !!e && typeof e === "object" && typeof (e as StafetteEvent).text === "string" && typeof (e as StafetteEvent).at === "string",
  );
}

export interface ChecklistItem { id: string; text: string; done: boolean }

export function parseChecklist(raw: unknown): ChecklistItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((i): i is ChecklistItem => !!i && typeof i === "object" && typeof (i as ChecklistItem).text === "string")
    .map((i) => ({ id: String(i.id ?? i.text), text: i.text, done: !!i.done }));
}

export function checklistProgress(items: ChecklistItem[]): { done: number; total: number } {
  return { done: items.filter((i) => i.done).length, total: items.length };
}

/** Timeline texts for checklist items that were newly ticked off. */
export function checklistEvents(before: ChecklistItem[], after: ChecklistItem[]): string[] {
  const was = new Map(before.map((i) => [i.id, i.done]));
  return after.filter((i) => i.done && !was.get(i.id)).map((i) => `Checkpunkt erledigt: „${i.text}“`);
}

export type TaskBatchAction = "deputy" | "week" | "nudge";

export const TASK_BATCH_LABELS: Record<TaskBatchAction, string> = {
  deputy: "Zur Freigabe vorlegen",
  week: "Frist +1 Woche",
  nudge: "Anstupsen",
};

/** Upper bound that matches the check inside batch_task_stafette_action. */
export const TASK_BATCH_LIMIT = 200;

export interface TaskBatchItem {
  task_id: string;
  title: string | null;
  eligible: boolean;
  reason: string | null;
  before: string | null;
  after: string | null;
}

export interface TaskBatchPreview {
  action: TaskBatchAction;
  total: number;
  affected: number;
  skipped: number;
  items: TaskBatchItem[];
}

const asText = (value: unknown) => (typeof value === "string" && value.trim() ? value : null);

/** Counts always come from the rows themselves, so a summary can never promise more than it shows. */
export function taskBatchPreview(action: TaskBatchAction, items: TaskBatchItem[]): TaskBatchPreview {
  return {
    action,
    total: items.length,
    affected: items.filter((item) => item.eligible).length,
    skipped: items.filter((item) => !item.eligible).length,
    items,
  };
}

/** Reads the JSON of batch_task_stafette_preview; returns null for unexpected shapes. */
export function parseTaskBatchPreview(raw: unknown): TaskBatchPreview | null {
  if (!raw || typeof raw !== "object") return null;
  const data = raw as Record<string, unknown>;
  if (data.action !== "deputy" && data.action !== "week" && data.action !== "nudge") return null;
  const items = Array.isArray(data.items)
    ? data.items.flatMap((entry): TaskBatchItem[] => {
        if (!entry || typeof entry !== "object") return [];
        const item = entry as Record<string, unknown>;
        if (typeof item.task_id !== "string") return [];
        return [{
          task_id: item.task_id,
          title: asText(item.title),
          eligible: item.eligible === true,
          reason: asText(item.reason),
          before: asText(item.before),
          after: asText(item.after),
        }];
      })
    : [];
  return taskBatchPreview(data.action, items);
}

/** „5 Aufgaben, 2 werden übersprungen“ – the honest summary before anything is written. */
export function batchPreviewSummary(preview: TaskBatchPreview): string {
  const tasks = `${preview.total} ${preview.total === 1 ? "Aufgabe" : "Aufgaben"}`;
  if (preview.skipped === 0) return `${tasks} ${preview.total === 1 ? "wird" : "werden"} bearbeitet`;
  return `${tasks}, ${preview.skipped} ${preview.skipped === 1 ? "wird" : "werden"} übersprungen`;
}

/** Skip reasons grouped, so the dialog explains instead of just counting. */
export function groupBatchSkips(items: TaskBatchItem[]): Array<{ reason: string; count: number }> {
  const counts = new Map<string, number>();
  for (const item of items) {
    if (item.eligible) continue;
    const reason = item.reason ?? "nicht möglich";
    counts.set(reason, (counts.get(reason) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([reason, count]) => ({ reason, count }))
    .sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason));
}

/** One line per change, showing what actually happens to the task. */
export function describeBatchItem(item: TaskBatchItem, action: TaskBatchAction): string {
  if (action === "week") return item.before && item.after ? `Frist ${item.before} → ${item.after}` : "Frist verschieben";
  if (action === "deputy") return item.before ? `Schritt bleibt: „${item.before}“` : `Nächster Schritt: „${item.after ?? "Freigabe prüfen"}“`;
  return "Wird bei der zuständigen Person oben einsortiert";
}

export interface BallLabel {
  owner: TaskBallOwner;
  label: string;
  /** True when the ball sits in the office but no person is named. */
  needsPerson: boolean;
}

/** "Büro (keine Person)" instead of pretending a personal ball for everyone. */
export function ballAssigneeLabel(task: StafetteTask, nameOf?: (id: string) => string | undefined): BallLabel {
  const owner = (task.ball_owner ?? "office") as TaskBallOwner;
  if (owner === "external") {
    return { owner, label: task.ball_external_label?.trim() || TASK_BALL_LABELS.external, needsPerson: false };
  }
  const hasPerson = !!task.ball_assignee_id;
  const name = hasPerson ? nameOf?.(task.ball_assignee_id!)?.trim() : undefined;
  if (owner === "deputy") return { owner, label: name || TASK_BALL_LABELS.deputy, needsPerson: false };
  return { owner, label: name ?? (hasPerson ? TASK_BALL_LABELS.office : "Büro (keine Person)"), needsPerson: !hasPerson };
}

const DAY_MS = 86_400_000;
export const TASK_STALLED_DAYS = 14;

/** Days since the ball moved (fall back to creation) – the honest waiting time. */
export function daysWaiting(task: StafetteTask, now: Date = new Date()): number {
  const stamp = task.ball_handed_at ?? task.created_at;
  if (!stamp) return 0;
  const time = new Date(stamp).getTime();
  if (Number.isNaN(time)) return 0;
  return Math.max(0, Math.floor((now.getTime() - time) / DAY_MS));
}

/** A task without movement for two weeks is silent, not "in Arbeit". */
export function isStalledTask(task: StafetteTask, now: Date = new Date(), days: number = TASK_STALLED_DAYS): boolean {
  if (task.status === "completed") return false;
  const stamp = task.ball_handed_at ?? task.created_at;
  if (!stamp) return false;
  const time = new Date(stamp).getTime();
  if (Number.isNaN(time)) return false;
  return now.getTime() - time > days * DAY_MS;
}

/** Escalation reason: two unanswered nudges, or a stalled task. */
export function escalationFor(task: StafetteTask, now: Date = new Date()): string | null {
  if (task.status === "completed") return null;
  const nudges = task.nudge_count ?? 0;
  if (nudges >= 2 && isNudgeActive(task)) return `${nudges}× angestupst, keine Reaktion`;
  if (isStalledTask(task, now)) return `seit ${daysWaiting(task, now)} Tagen ohne Bewegung`;
  return null;
}

export interface WeekReview<T extends StafetteTask & { id: string; title: string }> {
  noNextStep: T[];
  noBallPerson: T[];
  stalled: T[];
  duplicates: Array<{ title: string; tasks: T[] }>;
  escalate: Array<{ task: T; reason: string }>;
}

/** The weekly cleanup list: missing next steps, unnamed balls, silence, duplicates. */
export function weekReview<T extends StafetteTask & { id: string; title: string }>(tasks: T[], now: Date = new Date()): WeekReview<T> {
  const open = tasks.filter((task) => task.status !== "completed");
  const noNextStep = open.filter((task) => stepState(task) === "unset");
  const noBallPerson = open.filter((task) => ballAssigneeLabel(task).needsPerson);
  const stalled = open.filter((task) => isStalledTask(task, now));
  const groups = new Map<string, T[]>();
  for (const task of open) {
    const key = task.title.trim().toLocaleLowerCase("de").replace(/\s+/g, " ");
    if (key.length < 8) continue;
    groups.set(key, [...(groups.get(key) ?? []), task]);
  }
  const duplicates = [...groups.values()]
    .filter((group) => group.length > 1)
    .map((group) => ({ title: group[0].title.trim(), tasks: group }))
    .sort((a, b) => a.title.localeCompare(b.title, "de"));
  const escalate = open.flatMap((task) => {
    const reason = escalationFor(task, now);
    return reason ? [{ task, reason }] : [];
  });
  return { noNextStep, noBallPerson, stalled, duplicates, escalate };
}

export type SlaLevel = "ok" | "warn" | "critical";

/** Approval waiting time: three days is noticeable, seven is the bottleneck. */
export function slaLevel(days: number): SlaLevel {
  if (days >= 7) return "critical";
  if (days >= 3) return "warn";
  return "ok";
}

export type TaskCommand =
  | { kind: "due"; days: number }
  | { kind: "assign"; query: string }
  | { kind: "wait"; text: string }
  | { kind: "priority"; priority: "high" | "medium" | "low" }
  | { kind: "complete" };

/** One-line task commands ("frist +1w", "an Max", "wartet auf Ministerium"). */
export function parseTaskCommand(input: string): TaskCommand | null {
  const text = input.trim();
  if (!text) return null;
  const relative = /^frist\s*\+?\s*(\d+)\s*(t|tag|tage|w|woche|wochen)?$/i.exec(text);
  if (relative) {
    const amount = Number(relative[1]);
    if (!Number.isFinite(amount) || amount < 0 || amount > 365) return null;
    const unit = (relative[2] ?? "t").toLowerCase();
    return { kind: "due", days: unit.startsWith("w") ? amount * 7 : amount };
  }
  if (/^frist\s+(heute|morgen)$/i.test(text)) return { kind: "due", days: /morgen/i.test(text) ? 1 : 0 };
  const assign = /^an\s+(.{2,})$/i.exec(text);
  if (assign) return { kind: "assign", query: assign[1].trim() };
  const wait = /^wartet auf\s+(.{2,})$/i.exec(text);
  if (wait) return { kind: "wait", text: wait[1].trim() };
  const priority = /^(?:prio|priorität)\s+(hoch|mittel|niedrig)$/i.exec(text);
  if (priority) {
    const value = priority[1].toLowerCase();
    return { kind: "priority", priority: value === "hoch" ? "high" : value === "mittel" ? "medium" : "low" };
  }
  if (/^(erledigt|fertig|abhaken)$/i.test(text)) return { kind: "complete" };
  return null;
}

export function describeTaskCommand(command: TaskCommand, nameOf?: (query: string) => string | undefined): string {
  if (command.kind === "due") {
    if (command.days === 0) return "Frist auf heute setzen";
    if (command.days === 1) return "Frist auf morgen setzen";
    return `Frist in ${command.days} Tagen setzen`;
  }
  if (command.kind === "assign") return `Ball an ${nameOf?.(command.query) ?? command.query} übergeben`;
  if (command.kind === "wait") return `Wartet auf ${command.text}`;
  if (command.kind === "priority") {
    return `Priorität ${command.priority === "high" ? "hoch" : command.priority === "medium" ? "mittel" : "niedrig"}`;
  }
  return "Aufgabe abschließen";
}

export type QuickCaptureTokenKind = "due" | "priority" | "assignee" | "category" | "minutes" | "template";
export type QuickCapturePriority = "high" | "medium" | "low";

export interface QuickCapturePerson { id: string; name: string }
export interface QuickCaptureCategory { id: string; label: string; color?: string | null }
export interface QuickCaptureTemplate { id: string; title: string; dueInDays: number; subtaskCount: number }

/** Rückfallliste, wenn kein Mandantenkatalog übergeben wird; die Oberfläche nutzt task_categories. */
export const TASK_QUICK_CATEGORIES: readonly QuickCaptureCategory[] = [
  { id: "legislation", label: "Gesetzgebung", color: "#3b82f6" },
  { id: "committee", label: "Ausschuss", color: "#8b5cf6" },
  { id: "constituency", label: "Wahlkreis", color: "#22c55e" },
  { id: "personal", label: "Persönlich", color: "#6b7280" },
];

export const QUICK_CAPTURE_PRIORITY_LABELS: Record<QuickCapturePriority, string> = {
  high: "Hoch",
  medium: "Mittel",
  low: "Niedrig",
};

export const TASK_QUICK_CAPTURE_HINT = "morgen · !hoch · @Name · #Kategorie · 45min";

export interface QuickCaptureChip {
  kind: QuickCaptureTokenKind;
  raw: string;
  label: string;
  /** False: als Kürzel gelesen, aber ohne Treffer – der Text bleibt im Titel stehen. */
  resolved: boolean;
  start: number;
  end: number;
  /** Nur bei Kategorie-Chips: Farbe aus dem Mandantenkatalog. */
  color?: string | null;
}

export interface QuickCaptureDraft {
  /** Der Text ohne erkannte Kürzel; Unbekanntes bleibt wörtlich erhalten. */
  title: string;
  chips: QuickCaptureChip[];
  dueDate: string | null;
  priority: QuickCapturePriority | null;
  assigneeId: string | null;
  assigneeName: string | null;
  category: string | null;
  categoryLabel: string | null;
  minutes: number | null;
  templateId: string | null;
  templateTitle: string | null;
  templateDueInDays: number | null;
  templateSubtaskCount: number | null;
  canCreate: boolean;
}

const QUICK_CAPTURE_DAYS = new Map<string, number>([
  ["heute", 0],
  ["morgen", 1],
  ["übermorgen", 2],
  ["uebermorgen", 2],
]);

const QUICK_CAPTURE_PRIORITIES = new Map<string, QuickCapturePriority>([
  ["hoch", "high"],
  ["high", "high"],
  ["mittel", "medium"],
  ["medium", "medium"],
  ["niedrig", "low"],
  ["low", "low"],
]);

const normalizeQuickCapture = (value: string) => value.trim().toLocaleLowerCase("de-DE");

/** Anfang des ganzen Namens oder Anfang eines Namensworts – „Le“ trifft Lena, nicht Müller. */
const quickCaptureNameMatches = (name: string, needle: string): boolean => {
  if (!needle) return true;
  const normalized = normalizeQuickCapture(name);
  if (normalized.startsWith(needle)) return true;
  if (needle.includes(" ")) return false;
  return normalized.split(/\s+/).some((word) => word.startsWith(needle));
};

/**
 * Exakter Name, dann eindeutiger Anfang, dann eindeutiger Namensrest („Müller“) –
 * zwei Personen namens „Max“ bleiben offen, statt eine davon zu raten.
 */
export function matchQuickCapturePerson(name: string, people: QuickCapturePerson[]): QuickCapturePerson | null {
  const needle = normalizeQuickCapture(name);
  if (!needle) return null;
  const exact = people.filter((person) => normalizeQuickCapture(person.name) === needle);
  if (exact.length === 1) return exact[0];
  const prefixed = people.filter((person) => normalizeQuickCapture(person.name).startsWith(needle));
  if (prefixed.length === 1) return prefixed[0];
  const contained = people.filter((person) => normalizeQuickCapture(person.name).includes(needle));
  return contained.length === 1 ? contained[0] : null;
}

/** Kürzel dürfen die Kennung ("ausschuss") oder die Bezeichnung ("Ausschuss") treffen. */
export function matchQuickCaptureCategory(
  name: string,
  categories: readonly QuickCaptureCategory[] = TASK_QUICK_CATEGORIES,
): QuickCaptureCategory | null {
  const needle = normalizeQuickCapture(name);
  if (!needle) return null;
  const exact = categories.filter(
    (category) => normalizeQuickCapture(category.id) === needle || normalizeQuickCapture(category.label) === needle,
  );
  if (exact.length === 1) return exact[0];
  const prefixed = categories.filter((category) => normalizeQuickCapture(category.label).startsWith(needle));
  return prefixed.length === 1 ? prefixed[0] : null;
}

export interface QuickCaptureMention {
  /** Was nach dem @ bis zum Cursor getippt wurde. */
  query: string;
  start: number;
  end: number;
}

export interface QuickCaptureSuggestions extends QuickCaptureMention {
  matches: QuickCapturePerson[];
  /** Mehr als eine Person passt – dann darf Enter nicht raten. */
  ambiguous: boolean;
  /** Der getippte Text ist bereits der volle Name einer Person. */
  exact: boolean;
}

/**
 * Der @-Token, in dem der Cursor steht – auch über Leerzeichen hinweg, solange der Text
 * noch eine Person trifft („@Lena Fi“). Ein abgeschlossener Token hinter einem Leerzeichen
 * liefert nichts, damit die Liste beim Weitertippen nicht im Weg steht.
 */
export function quickCaptureMentionAt(
  input: string,
  caret: number = input.length,
  people: QuickCapturePerson[] = [],
): QuickCaptureMention | null {
  const pos = Math.max(0, Math.min(caret, input.length));
  const tokens = [...input.matchAll(/\S+/g)];
  const current = tokens.findIndex((token) => {
    const start = token.index ?? 0;
    return start <= pos && pos <= start + token[0].length;
  });
  if (current < 0) return null;
  const currentToken = tokens[current];
  const end = (currentToken.index ?? 0) + currentToken[0].length;
  if (pos === end && /\s/.test(input[pos] ?? "")) return null;

  for (let index = current; index >= 0 && current - index <= 3; index -= 1) {
    const token = tokens[index];
    if (!token[0].startsWith("@")) continue;
    const start = token.index ?? 0;
    const query = input.slice(start + 1, pos);
    // Über mehrere Wörter nur, wenn der Text noch auf mindestens eine Person passt.
    const spansWords = index !== current;
    const matchesPerson = people.some((person) => quickCaptureNameMatches(person.name, normalizeQuickCapture(query)));
    if (!spansWords || (query.includes(" ") && matchesPerson)) return { query, start, end };
    return null;
  }
  return null;
}

/**
 * Personenvorschläge für den @-Token am Cursor: Teiltreffer, Anfangstreffer zuerst.
 * Mehr als ein Treffer wird ausdrücklich als mehrdeutig gemeldet, statt einen Namen zu raten.
 */
export function quickCaptureSuggestions(
  input: string,
  people: QuickCapturePerson[],
  caret: number = input.length,
  limit = 6,
): QuickCaptureSuggestions | null {
  const mention = quickCaptureMentionAt(input, caret, people);
  if (!mention) return null;
  const needle = normalizeQuickCapture(mention.query);
  const candidates = needle
    ? people.filter((person) => quickCaptureNameMatches(person.name, needle))
    : people;
  const matches = [...candidates]
    .sort((a, b) => {
      const aStarts = normalizeQuickCapture(a.name).startsWith(needle) ? 0 : 1;
      const bStarts = normalizeQuickCapture(b.name).startsWith(needle) ? 0 : 1;
      return aStarts - bStarts || a.name.localeCompare(b.name, "de");
    })
    .slice(0, limit);
  const exact = !!needle && people.some((person) => normalizeQuickCapture(person.name) === needle);
  return { ...mention, matches, ambiguous: matches.length > 1, exact };
}

/** Vorlagenname exakt, dann eindeutiger Anfang, dann eindeutiger Namensrest. */
export function matchQuickCaptureTemplate(name: string, templates: QuickCaptureTemplate[]): QuickCaptureTemplate | null {
  const needle = normalizeQuickCapture(name);
  if (!needle) return null;
  const exact = templates.filter((template) => normalizeQuickCapture(template.title) === needle);
  if (exact.length === 1) return exact[0];
  const prefixed = templates.filter((template) => normalizeQuickCapture(template.title).startsWith(needle));
  if (prefixed.length === 1) return prefixed[0];
  const contained = templates.filter((template) => normalizeQuickCapture(template.title).includes(needle));
  return contained.length === 1 ? contained[0] : null;
}

const shortDay = (day: string) => {
  const d = parseDay(day);
  return `${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}.`;
};

/**
 * Liest die Einzeiler-Erfassung, ohne etwas zu schreiben: „Rückruf @Lena #Ausschuss !hoch
 * morgen 45min“ ergibt Titel „Rückruf“ plus fünf Chips. Nicht erkannte Kürzel bleiben
 * wörtlich im Titel, damit beim Tippen nichts verschwindet.
 */
export function parseQuickCapture(
  input: string,
  options: { now?: Date; people?: QuickCapturePerson[]; categories?: readonly QuickCaptureCategory[]; templates?: QuickCaptureTemplate[] } = {},
): QuickCaptureDraft {
  const now = options.now ?? new Date();
  const people = options.people ?? [];
  const categories = options.categories ?? TASK_QUICK_CATEGORIES;
  const templates = options.templates ?? [];
  const chips: QuickCaptureChip[] = [];
  const kept: string[] = [];
  let dueDate: string | null = null;
  let priority: QuickCapturePriority | null = null;
  let assignee: QuickCapturePerson | null = null;
  let category: QuickCaptureCategory | null = null;
  let template: QuickCaptureTemplate | null = null;
  let minutes: number | null = null;

  const tokens = [...input.matchAll(/\S+/g)];
  for (let index = 0; index < tokens.length; index += 1) {
    const match = tokens[index];
    const raw = match[0];
    const start = match.index ?? 0;
    const end = start + raw.length;
    const word = raw.toLocaleLowerCase("de-DE");
    const chip = (kind: QuickCaptureTokenKind, label: string, resolved = true) => {
      chips.push({ kind, raw, label, resolved, start, end });
    };

    if (!assignee && raw.length > 1 && raw.startsWith("@")) {
      // Namen mit Leerzeichen: das längste folgende Wortpaket, das noch eine Person trifft.
      let person = matchQuickCapturePerson(raw.slice(1), people);
      let consumed = 1;
      for (let extra = 1; person && index + extra < tokens.length && extra <= 3; extra += 1) {
        const next = tokens[index + extra];
        const longer = matchQuickCapturePerson(input.slice(start + 1, (next.index ?? 0) + next[0].length), people);
        if (!longer) break;
        person = longer;
        consumed = extra + 1;
      }
      if (person) {
        const last = tokens[index + consumed - 1];
        const endPos = (last.index ?? 0) + last[0].length;
        chips.push({ kind: "assignee", raw: input.slice(start, endPos), label: person.name, resolved: true, start, end: endPos });
        assignee = person;
        index += consumed - 1;
        continue;
      }
      chip("assignee", raw, false);
    } else if (!category && raw.length > 1 && raw.startsWith("#")) {
      const found = matchQuickCaptureCategory(raw.slice(1), categories);
      if (found) {
        category = found;
        chips.push({ kind: "category", raw, label: found.label, resolved: true, start, end, color: found.color ?? null });
        continue;
      }
      chip("category", raw, false);
    } else if (!template && raw.length > 1 && raw.startsWith("*")) {
      const found = matchQuickCaptureTemplate(raw.slice(1), templates);
      if (found) {
        template = found;
        chip("template", found.title);
        continue;
      }
      chip("template", raw, false);
    } else if (!priority && raw.length > 1 && raw.startsWith("!")) {
      const value = QUICK_CAPTURE_PRIORITIES.get(word.slice(1));
      if (value) {
        priority = value;
        chip("priority", QUICK_CAPTURE_PRIORITY_LABELS[value]);
        continue;
      }
      chip("priority", raw, false);
    } else if (minutes === null && /^\d{1,3}(?:min|m)$/.test(word)) {
      const value = Number(word.replace(/(?:min|m)$/, ""));
      if (value >= 1 && value <= 600) {
        minutes = value;
        chip("minutes", `${value} Min.`);
        continue;
      }
    } else if (dueDate === null) {
      const days = QUICK_CAPTURE_DAYS.get(word);
      if (days !== undefined) {
        dueDate = shiftDay(null, days, now);
        chip("due", `${raw.charAt(0).toLocaleUpperCase("de-DE")}${raw.slice(1)} · ${shortDay(dueDate)}`);
        continue;
      }
    }
    kept.push(raw);
  }

  const title = kept.join(" ").trim();
  return {
    title,
    chips,
    dueDate,
    priority,
    assigneeId: assignee?.id ?? null,
    assigneeName: assignee?.name ?? null,
    category: category?.id ?? null,
    categoryLabel: category?.label ?? null,
    minutes,
    templateId: template?.id ?? null,
    templateTitle: template?.title ?? null,
    templateDueInDays: template?.dueInDays ?? null,
    templateSubtaskCount: template?.subtaskCount ?? null,
    canCreate: title.length > 0,
  };
}

/** Shift a YYYY-MM-DD date (or today, if empty) by n days. */
export function shiftDay(day: string | null | undefined, days: number, now: Date = new Date()): string {
  const base = day ? parseDay(day) : dayStart(now);
  base.setDate(base.getDate() + days);
  return `${base.getFullYear()}-${String(base.getMonth() + 1).padStart(2, "0")}-${String(base.getDate()).padStart(2, "0")}`;
}
