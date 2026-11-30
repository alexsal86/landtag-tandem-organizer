// "Wer ist am Zug?" – Ball-Logik für Vorgänge (reine Funktionen, testbar).

export type BallOwner = "office" | "citizen" | "ministry" | "authority" | "fraction" | "snoozed";
export type ParliamentaryTool = "none" | "inquiry" | "onsite_visit" | "speech" | "letter";

export const BALL_OWNERS: { value: BallOwner; label: string; short: string; dotClass: string }[] = [
  { value: "office", label: "Büro am Zug", short: "Büro", dotClass: "bg-success" },
  { value: "citizen", label: "Wartet auf Bürger", short: "Bürger", dotClass: "bg-warning" },
  { value: "authority", label: "Bei der Verwaltung", short: "Verwaltung", dotClass: "bg-success" },
  { value: "fraction", label: "In der Fraktion", short: "Fraktion", dotClass: "bg-accent-foreground/60" },
  { value: "snoozed", label: "Ruhend / Wiedervorlage", short: "Ruhend", dotClass: "bg-muted-foreground/50" },
];

export const PARLIAMENTARY_TOOLS: { value: ParliamentaryTool; label: string }[] = [
  { value: "none", label: "Kein Instrument" },
  { value: "inquiry", label: "Kleine Anfrage" },
  { value: "onsite_visit", label: "Ortstermin" },
  { value: "speech", label: "Rede / Plenum" },
  { value: "letter", label: "Brief" },
];

export function ballMeta(owner: string | null | undefined) {
  return BALL_OWNERS.find((b) => b.value === (owner === "ministry" ? "authority" : owner)) ?? BALL_OWNERS[0];
}

/** Parlamentarische Antwortfrist bei Ministerien (Kalendertage). */
export const MINISTRY_RESPONSE_DAYS = 21;

/** Vorschläge in Kalendertagen; vorhandene oder ausdrücklich gesetzte Fristen bleiben erhalten. */
export const DEFAULT_RESPONSE_DAYS: Record<BallOwner, number> = {
  office: 3,
  citizen: 14,
  ministry: MINISTRY_RESPONSE_DAYS,
  authority: MINISTRY_RESPONSE_DAYS,
  fraction: 7,
  snoozed: 14,
};

/** Ergänzt beim Wechsel der Zuständigkeit eine bearbeitbare Frist. */
export function withAutoDeadline<T extends { ball_owner?: string | null; next_action_due_at?: string | null; next_action_label?: string | null }>(
  current: TriageItem,
  patch: T,
  now: Date = new Date(),
): T {
  const days = patch.ball_owner ? DEFAULT_RESPONSE_DAYS[patch.ball_owner as BallOwner] : undefined;
  if (days === undefined || current.next_action_due_at || Object.prototype.hasOwnProperty.call(patch, "next_action_due_at")) return patch;
  const due = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, 12);
  return {
    ...patch,
    next_action_due_at: due.toISOString(),
    ...((patch.ball_owner === "ministry" || patch.ball_owner === "authority") ? {
      next_action_label: patch.next_action_label ?? current.next_action_label ?? (patch.ball_owner === "ministry" ? "Antwort des Ministeriums nachhalten" : "Antwort der Verwaltung nachhalten"),
    } : {}),
  };
}

export type TriageFilter = "all" | "mine" | "resubmission" | "office" | "waiting" | "due_soon" | "no_next_action";

export type TriageItem = {
  ball_owner?: string | null;
  next_action_label?: string | null;
  next_action_due_at?: string | null;
  next_action_assignee_id?: string | null;
  owner_user_id?: string | null;
  intake_payload?: { assignee_ids?: string[] } | null;
  /** Beginn der aktuellen Zuständigkeit; Grundlage der tatsächlichen Wartezeit. */
  ball_since?: string | null;
  /** Anlage des Vorgangs; Ausgangspunkt, wenn kein Zuständigkeitswechsel belegt ist. */
  created_at?: string | null;
};

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/** Tage bis zur Frist des nächsten Schritts (negativ = überfällig), null wenn keine Frist. */
export function daysUntilNextAction(item: TriageItem, now: Date = new Date()): number | null {
  if (!item.next_action_due_at) return null;
  const due = new Date(item.next_action_due_at);
  if (Number.isNaN(due.getTime())) return null;
  return Math.round((startOfDay(due) - startOfDay(now)) / 86_400_000);
}

/**
 * Beginn der tatsächlichen Wartezeit: der letzte Wechsel der Zuständigkeit, sonst die
 * Anlage des Vorgangs. Eine spätere Sachbearbeitung (`updated_at`) setzt sie nicht zurück,
 * weil sonst jede Notiz ein seit Wochen wartendes Nachfassen wieder auf null setzen würde.
 */
export function caseWaitingSince(item: Pick<TriageItem, "ball_since" | "created_at">): string | null {
  return item.ball_since ?? item.created_at ?? null;
}

/** Kalendertage seit Beginn der Wartezeit auf eine Antwort. */
export function daysWaitingForReply(item: TriageItem, now: Date = new Date()): number | null {
  const since = caseWaitingSince(item);
  if (!since) return null;
  const started = new Date(since);
  if (Number.isNaN(started.getTime())) return null;
  return Math.max(0, Math.round((startOfDay(now) - startOfDay(started)) / 86_400_000));
}

/**
 * Nachfassen ohne gespeicherte Frist: Sobald die für die Gegenstelle übliche Antwortzeit
 * (`DEFAULT_RESPONSE_DAYS`) verstrichen ist, ist ein Nachfassen fachlich angemessen. Die
 * Funktion nennt dann die Wartezeit in Tagen und setzt selbst keine Frist.
 */
export function waitingForReplyDays(item: TriageItem, now: Date = new Date()): number | null {
  const days = daysWaitingForReply(item, now);
  if (days === null) return null;
  const usual = DEFAULT_RESPONSE_DAYS[(item.ball_owner || "office") as BallOwner];
  return days >= usual ? days : null;
}

/** "Frist nah" = überfällig oder innerhalb der nächsten 3 Tage. */
export const DUE_SOON_DAYS = 3;

export function matchesTriage(item: TriageItem, filter: TriageFilter, userId: string | null, now: Date = new Date()): boolean {
  const owner = item.ball_owner || "office";
  switch (filter) {
    case "all":
      return true;
    case "mine":
      return !!userId && (item.owner_user_id === userId || (Array.isArray(item.intake_payload?.assignee_ids) && item.intake_payload.assignee_ids.includes(userId)) || item.next_action_assignee_id === userId);
    case "resubmission":
      return isOnResubmission(item, now);
    case "office":
      return owner === "office";
    case "waiting":
      return owner === "citizen" || owner === "ministry" || owner === "authority" || owner === "fraction";
    case "due_soon": {
      const d = daysUntilNextAction(item, now);
      return d !== null && d <= DUE_SOON_DAYS;
    }
    case "no_next_action":
      return owner === "office" && !item.next_action_label?.trim();
  }
}

export function countTriage(items: TriageItem[], userId: string | null, now: Date = new Date()): Record<TriageFilter, number> {
  const filters: TriageFilter[] = ["all", "mine", "resubmission", "office", "waiting", "due_soon", "no_next_action"];
  return Object.fromEntries(filters.map((f) => [f, items.filter((i) => matchesTriage(i, f, userId, now)).length])) as Record<TriageFilter, number>;
}

export function isPersonalCaseAction(item: TriageItem & { status: string }, userId: string, now = new Date()) {
  return item.status !== "erledigt" && item.status !== "archiviert"
    && matchesTriage(item, "office", userId, now)
    && !matchesTriage(item, "resubmission", userId, now)
    && (item.next_action_assignee_id ?? item.owner_user_id) === userId;
}

/**
 * Wartet auf eine Antwort von außen (Bürger, Ministerium, Verwaltung, Fraktion) und der
 * gespeicherte Nachfass-Termin ist erreicht – oder es gibt keine Frist und die für die
 * Gegenstelle übliche Antwortzeit ist verstrichen. Ein noch nicht fälliger Termin bleibt
 * ohne Handlungsbedarf; die Wartezeit begründet nur eine Empfehlung, nie eine Frist.
 */
export function isWaitingCaseFollowUp(item: TriageItem & { status: string }, userId: string, now = new Date()) {
  const owner = item.ball_owner || "office";
  if (owner === "office" || owner === "snoozed") return false;
  if (item.status === "erledigt" || item.status === "archiviert") return false;
  if ((item.next_action_assignee_id ?? item.owner_user_id) !== userId) return false;
  const days = daysUntilNextAction(item, now);
  if (days !== null) return days <= 0;
  return waitingForReplyDays(item, now) !== null;
}

export const TRIAGE_FILTERS: { value: TriageFilter; label: string; hint: string }[] = [
  { value: "mine", label: "Mein Ball", hint: "Vorgänge, die du bearbeitest oder bei denen dir der nächste Schritt zugewiesen ist" },
  { value: "resubmission", label: "Wiedervorlage", hint: "Vorgänge mit einem festgelegten Schritt und einer Frist nach heute" },
  { value: "all", label: "Alle", hint: "Alle nicht archivierten Vorgänge" },
];

/** Ein Schritt gilt als festgelegt, sobald ein Text gespeichert ist. */
export function stepState(item: TriageItem): "none" | "set" {
  return item.next_action_label?.trim() ? "set" : "none";
}

/** Wiedervorlage = festgelegter Schritt mit Frist nach heute. Ab dem Fristtag kehrt der Vorgang in die Liste zurück. */
export function isOnResubmission(item: TriageItem, now: Date = new Date()): boolean {
  if (stepState(item) !== "set") return false;
  const d = daysUntilNextAction(item, now);
  return d !== null && d > 0;
}

const OWNER_PHRASE: Record<BallOwner, string> = {
  office: "beim Büro",
  citizen: "bei der Bürgerin / dem Bürger",
  ministry: "beim Ministerium",
  authority: "bei der Verwaltung",
  fraction: "bei der Fraktion",
  snoozed: "ruhend",
};

export function resubmissionHint(item: TriageItem, now: Date = new Date()): string | null {
  if (!isOnResubmission(item, now)) return null;
  const due = new Date(item.next_action_due_at!);
  const date = `${String(due.getDate()).padStart(2, "0")}.${String(due.getMonth() + 1).padStart(2, "0")}.`;
  const owner = ballMeta(item.ball_owner).value;
  const where = owner === "snoozed" ? "ruht" : `liegt ${OWNER_PHRASE[owner]}`;
  return `Wiedervorlage: Der Vorgang ${where} und erscheint am ${date} wieder als fälliger Vorgang.`;
}

export type BallChangeEvent = { title: string; note?: string; responsibleName?: string };

const fmtDate = (iso: string | null | undefined) => {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : `${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}.${d.getFullYear()}`;
};

/** Verlaufseinträge für eine Änderung an „Wer ist am Zug?“ / nächstem Schritt. */
export function ballChangeEvents(
  prev: TriageItem,
  patch: Partial<TriageItem>,
  nameOf: (id: string | null | undefined) => string | null = () => null,
  now: Date = new Date(),
): BallChangeEvent[] {
  const next = { ...prev, ...patch };
  const ownerChanged = patch.ball_owner !== undefined && (patch.ball_owner || "office") !== (prev.ball_owner || "office");
  const labelChanged = patch.next_action_label !== undefined && (patch.next_action_label ?? "") !== (prev.next_action_label ?? "");
  const dueChanged = patch.next_action_due_at !== undefined && fmtDate(patch.next_action_due_at) !== fmtDate(prev.next_action_due_at);
  const assigneeChanged = patch.next_action_assignee_id !== undefined && (patch.next_action_assignee_id ?? null) !== (prev.next_action_assignee_id ?? null);
  if (!ownerChanged && !labelChanged && !dueChanged && !assigneeChanged) return [];

  const hasStep = stepState(next) === "set";
  const resubmission = isOnResubmission(next, now);
  const title = hasStep
    ? `${labelChanged ? "Neuer Schritt festgelegt" : "Schritt geändert"}${resubmission ? " + Wiedervorlage" : ""}`
    : labelChanged ? "Schritt entfernt" : ownerChanged ? "Am Zug geändert" : "Schritt geändert";
  const responsibleName = nameOf(next.next_action_assignee_id ?? next.owner_user_id ?? next.intake_payload?.assignee_ids?.[0]);
  const note = [
    ownerChanged ? `${ballMeta(prev.ball_owner).short} → ${ballMeta(next.ball_owner).short}` : null,
    hasStep ? next.next_action_label!.trim() : labelChanged ? prev.next_action_label?.trim() : null,
    fmtDate(next.next_action_due_at) ? `Frist: ${fmtDate(next.next_action_due_at)}` : dueChanged ? "Frist entfernt" : null,
  ].filter(Boolean).join(" · ");
  return [{ title, ...(note ? { note } : {}), ...(responsibleName ? { responsibleName } : {}) }];
}
