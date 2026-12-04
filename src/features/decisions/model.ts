import type { ResponseOption } from "@/lib/decisionTemplates";

export type { ResponseOption };

/** Beschlusswert einer einzelnen Antwortoption. */
export type DecisionOptionOutcome = "accept" | "reject" | "neutral";

export type DecisionRuleType = "majority" | "threshold" | "unanimous" | "most_votes";

export type DecisionOutcomeKind =
  | "accepted"
  | "rejected"
  | "tie"
  | "selected"
  | "no_votes"
  | "no_quorum";

/** Konfigurierbare Beschlussregel einer Entscheidung. */
export interface DecisionRule {
  type: DecisionRuleType;
  threshold?: number | null;
  quorum?: number | null;
  tie?: "tie" | "accepted" | "rejected";
}

export const DEFAULT_DECISION_RULE: DecisionRule = {
  type: "majority",
  threshold: null,
  quorum: null,
  tie: "tie",
};

const DECISION_RULE_TYPES: DecisionRuleType[] = ["majority", "threshold", "unanimous", "most_votes"];
const DECISION_TIE_RULES: Array<DecisionRule["tie"]> = ["tie", "accepted", "rejected"];
const DECISION_OPTION_OUTCOMES: DecisionOptionOutcome[] = ["accept", "reject", "neutral"];

const clampFraction = (value: unknown, fallback: number): number => {
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric)) return fallback;
  return Math.min(1, Math.max(0.01, numeric));
};

export function normalizeDecisionRule(rule?: Partial<DecisionRule> | null): DecisionRule {
  const type = rule?.type && DECISION_RULE_TYPES.includes(rule.type) ? rule.type : "majority";
  return {
    type,
    threshold: type === "threshold" ? clampFraction(rule?.threshold, 0.5) : null,
    quorum: rule?.quorum === null || rule?.quorum === undefined ? null : clampFraction(rule.quorum, 0.5),
    tie: rule?.tie && DECISION_TIE_RULES.includes(rule.tie) ? rule.tie : "tie",
  };
}

const ACCEPT_OPTION_KEYS = new Set([
  "yes", "approve", "approved", "accept", "accepted", "ja", "zustimmung", "acknowledged",
]);
const REJECT_OPTION_KEYS = new Set([
  "no", "reject", "rejected", "decline", "declined", "nein", "ablehnung",
]);

/** Expliziter Beschlusswert, sonst Ableitung aus dem Optionsschlüssel. */
export function inferOptionOutcome(
  key: string,
  option?: Pick<ResponseOption, "outcome"> | null,
): DecisionOptionOutcome {
  const explicit = option?.outcome;
  if (explicit && DECISION_OPTION_OUTCOMES.includes(explicit)) return explicit;

  const normalized = key.trim().toLowerCase();
  if (ACCEPT_OPTION_KEYS.has(normalized)) return "accept";
  if (REJECT_OPTION_KEYS.has(normalized)) return "reject";
  return "neutral";
}

export interface DecisionOutcomeOption {
  key: string;
  label: string;
  outcome: DecisionOptionOutcome;
  count: number;
}

export interface DecisionOutcomeResult {
  outcome: DecisionOutcomeKind;
  winner: { key: string; label: string } | null;
  accept: number;
  reject: number;
  neutral: number;
  answered: number;
  participants: number;
  yes: number;
  no: number;
  question: number;
  rule: DecisionRule;
  options: DecisionOutcomeOption[];
}

const countValue = (value: unknown): number => {
  const numeric = typeof value === "number" ? value : Number(value);
  return Number.isFinite(numeric) && numeric > 0 ? Math.floor(numeric) : 0;
};

/**
 * Wertet einen Beschluss über alle konfigurierten Optionen aus. Dieselbe Logik
 * liegt serverseitig in decision_outcome_for; die Oberfläche nutzt sie für die
 * Vorschau, der verbindliche Beschluss kommt aus decide_decision.
 */
export function computeDecisionOutcome(
  ruleInput: Partial<DecisionRule> | null | undefined,
  responseOptions: ResponseOption[] | null | undefined,
  counts: Record<string, number>,
  participants: number,
): DecisionOutcomeResult {
  const rule = normalizeDecisionRule(ruleInput);
  const options: DecisionOutcomeOption[] = [];
  const seen = new Set<string>();

  for (const option of responseOptions ?? []) {
    const key = option.key?.trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    options.push({
      key,
      label: option.label || key,
      outcome: inferOptionOutcome(key, option),
      count: countValue(counts[key]),
    });
  }

  for (const [key, count] of Object.entries(counts)) {
    if (seen.has(key) || countValue(count) === 0) continue;
    seen.add(key);
    options.push({
      key,
      label: key,
      outcome: inferOptionOutcome(key),
      count: countValue(count),
    });
  }

  const accept = options.filter((option) => option.outcome === "accept").reduce((sum, option) => sum + option.count, 0);
  const reject = options.filter((option) => option.outcome === "reject").reduce((sum, option) => sum + option.count, 0);
  const neutral = options.filter((option) => option.outcome === "neutral").reduce((sum, option) => sum + option.count, 0);
  const answered = accept + reject + neutral;

  const hasDecisiveOptions = options.some((option) => option.outcome === "accept" || option.outcome === "reject");
  const maxCount = options.reduce((max, option) => Math.max(max, option.count), 0);
  const maxOptions = options.filter((option) => option.count === maxCount);
  const winnerOption = maxCount > 0 ? maxOptions[0] : undefined;

  let outcome: DecisionOutcomeKind;
  if (answered === 0) {
    outcome = "no_votes";
  } else if (rule.quorum !== null && rule.quorum !== undefined && participants > 0
    && answered / participants < rule.quorum) {
    outcome = "no_quorum";
  } else if (rule.type === "most_votes" || !hasDecisiveOptions) {
    if (maxCount === 0) outcome = "no_votes";
    else if (maxOptions.length > 1) outcome = "tie";
    else outcome = "selected";
  } else if (rule.type === "unanimous") {
    outcome = reject === 0 && accept > 0 ? "accepted" : "rejected";
  } else if (rule.type === "threshold") {
    outcome = accept + reject === 0
      ? "tie"
      : accept / (accept + reject) >= (rule.threshold ?? 0.5) ? "accepted" : "rejected";
  } else if (accept > reject) {
    outcome = "accepted";
  } else if (reject > accept) {
    outcome = "rejected";
  } else {
    outcome = rule.tie === "accepted" ? "accepted" : rule.tie === "rejected" ? "rejected" : "tie";
  }

  return {
    outcome,
    winner: outcome === "selected" && winnerOption ? { key: winnerOption.key, label: winnerOption.label } : null,
    accept,
    reject,
    neutral,
    answered,
    participants,
    yes: countValue(counts.yes),
    no: countValue(counts.no),
    question: countValue(counts.question),
    rule,
    options,
  };
}

export function countDecisionResponses(participants: ResponseHolder[] = []): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const participant of participants) {
    const responseType = participant.responses[0]?.response_type;
    if (!responseType) continue;
    counts[responseType] = (counts[responseType] ?? 0) + 1;
  }
  return counts;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const isDecisionOutcomeResult = (value: unknown): value is DecisionOutcomeResult => {
  if (!isRecord(value)) return false;
  return typeof value.outcome === "string"
    && Array.isArray(value.options)
    && isRecord(value.rule)
    && typeof value.accept === "number"
    && typeof value.reject === "number";
};

/** Verbindliches Ergebnis, sonst Live-Auswertung aus den Antworten. */
export function resolveDecisionOutcome(
  decision: {
    decision_result?: unknown;
    decision_rule?: DecisionRule | null;
    response_options?: ResponseOption[] | null;
    participants?: ResponseHolder[];
  },
): DecisionOutcomeResult {
  if (isDecisionOutcomeResult(decision.decision_result)) return decision.decision_result;

  const participants = decision.participants ?? [];
  return computeDecisionOutcome(
    decision.decision_rule,
    decision.response_options,
    countDecisionResponses(participants),
    participants.length,
  );
}

export interface DecisionOutcomeMeta {
  label: string;
  description: string;
  badgeClassName: string;
}

export function decisionOutcomeMeta(result: DecisionOutcomeResult): DecisionOutcomeMeta {
  switch (result.outcome) {
    case "accepted":
      return {
        label: "Angenommen",
        description: "Die erforderliche Zustimmung wurde erreicht.",
        badgeClassName: "border-palette-green text-palette-green bg-palette-green/10",
      };
    case "rejected":
      return {
        label: "Abgelehnt",
        description: "Die erforderliche Zustimmung wurde nicht erreicht.",
        badgeClassName: "border-palette-red text-palette-red bg-palette-red/10",
      };
    case "selected":
      return {
        label: result.winner ? `Gewählt: ${result.winner.label}` : "Option gewählt",
        description: "Die häufigste Antwortoption wurde gewählt.",
        badgeClassName: "border-palette-blue text-palette-blue bg-palette-blue/10",
      };
    case "tie":
      return {
        label: "Stimmengleichheit",
        description: "Es gibt keine eindeutige Mehrheit.",
        badgeClassName: "border-palette-orange text-palette-orange bg-palette-orange/10",
      };
    case "no_quorum":
      return {
        label: "Kein Quorum",
        description: "Es haben zu wenige Teilnehmende geantwortet.",
        badgeClassName: "border-palette-orange text-palette-orange bg-palette-orange/10",
      };
    default:
      return {
        label: "Keine Stimmen",
        description: "Es liegt keine gültige Antwort vor.",
        badgeClassName: "border-muted-foreground/40 text-muted-foreground",
      };
  }
}

/** Serverseitig gepflegte Phase einer Entscheidung. */
export type DecisionPhase = "voting" | "questions" | "decided" | "implementation" | "archived";

export interface DecisionPhaseMeta {
  label: string;
  description: string;
  badgeClassName: string;
}

export const DECISION_PHASES: DecisionPhase[] = [
  "voting",
  "questions",
  "decided",
  "implementation",
  "archived",
];

export const DECISION_PHASE_META: Record<DecisionPhase, DecisionPhaseMeta> = {
  voting: {
    label: "Abstimmung",
    description: "Die Abstimmung läuft; es fehlen noch Antworten.",
    badgeClassName: "border-slate-300 text-slate-700",
  },
  questions: {
    label: "Rückfragen offen",
    description: "Mindestens eine Rückfrage wartet auf eine Antwort.",
    badgeClassName: "border-palette-orange text-palette-orange",
  },
  decided: {
    label: "Beschlossen",
    description: "Der Beschluss ist verbindlich; Voten und Inhalte sind eingefroren.",
    badgeClassName: "border-palette-green text-palette-green",
  },
  implementation: {
    label: "In Umsetzung",
    description: "Der Beschluss wird umgesetzt.",
    badgeClassName: "border-sky-600 text-sky-700",
  },
  archived: {
    label: "Archiviert",
    description: "Die Entscheidung ist abgeschlossen und archiviert.",
    badgeClassName: "border-muted-foreground/40 text-muted-foreground",
  },
};

const LEGACY_PHASE_MAP: Record<string, DecisionPhase> = {
  voting: "voting",
  questions: "questions",
  decided: "decided",
  implementation: "implementation",
  archived: "archived",
  // Altbestand vor dem Phasenmodell.
  open: "voting",
  active: "voting",
};

export function normalizeDecisionPhase(
  phase: string | null | undefined,
  legacyStatus?: string | null,
  archivedAt?: string | null,
): DecisionPhase {
  if (archivedAt) return "archived";
  const candidate = LEGACY_PHASE_MAP[phase ?? ""] ?? LEGACY_PHASE_MAP[legacyStatus ?? ""];
  return candidate ?? "voting";
}

export function decisionPhaseMeta(
  phase: string | null | undefined,
  legacyStatus?: string | null,
  archivedAt?: string | null,
): DecisionPhaseMeta {
  return DECISION_PHASE_META[normalizeDecisionPhase(phase, legacyStatus, archivedAt)];
}

export function isOpenDecisionPhase(phase: DecisionPhase): boolean {
  return phase === "voting" || phase === "questions";
}

/** Kanonische Profilform für Ersteller und Teilnehmende. */
export interface DecisionProfile {
  user_id: string;
  display_name: string | null;
  badge_color: string | null;
  avatar_url: string | null;
}

export interface DecisionResponseRecord {
  id: string;
  response_type: string;
  comment: string | null;
  creator_response: string | null;
  parent_response_id?: string | null;
  created_at: string;
  updated_at?: string | null;
}

export interface DecisionParticipantRecord {
  id: string;
  user_id: string;
  profile: {
    display_name: string | null;
    badge_color: string | null;
    avatar_url: string | null;
  };
  responses: DecisionResponseRecord[];
}

/** Felder, die jede Entscheidung unabhängig von der Ansicht hat. */
export interface DecisionBase {
  id: string;
  title: string;
  description: string | null;
  created_by: string;
  created_at: string;
  status: string;
  /** Zielmandant der Entscheidung; bei persönlichen Fraktionsverfahren nicht der aktive Büromandant. */
  tenant_id?: string;
  tenant_name?: string;
  tenant_type?: "buero" | "fraktion";
  /** Persönliche Stimmberechtigung im Zielkontext (nur Fraktionsverfahren). */
  can_vote?: boolean;
  /** Verfahrensart der bestehenden Fraktionsoberfläche. */
  procedure_kind?: "beschluss" | "mitzeichnung" | "fachliche_freigabe";
  /** Verbindliche Entwurfsfassung, nur lesend projiziert. */
  draft_version?: string;
  draft_hash?: string;
  phase?: string | null;
  decided_at?: string | null;
  implementation_started_at?: string | null;
  archived_at: string | null;
  response_deadline?: string | null;
  visible_to_all?: boolean;
  priority?: number;
  response_options?: ResponseOption[];
  decision_rule?: DecisionRule | null;
  decision_result?: unknown;
}

/** Entscheidung in der Übersicht (Liste, Karten, Sidebar). */
export interface DecisionRequest extends DecisionBase {
  task_id: string | null;
  participant_id: string | null;
  archived_by: string | null;
  task: {
    title: string;
  } | null;
  hasResponded: boolean;
  isParticipant?: boolean;
  isStandalone: boolean;
  isCreator: boolean;
  attachmentCount?: number;
  attachmentFiles?: Array<{ id: string; file_name: string; file_path: string }>;
  topicIds?: string[];
  creator?: DecisionProfile;
  participants?: DecisionParticipantRecord[];
  /** Fehlgeschlagene Folgeaktionen (persistente Wiederholung). */
  followUpFailed?: number;
  /** Folgeaktionen, die auf ihre nächste Wiederholung warten. */
  followUpPending?: number;
}

export interface DecisionResponseSummary {
  yesCount: number;
  noCount: number;
  questionCount: number;
  otherCount: number;
  pending: number;
  total: number;
}

/**
 * Eine Antwortzählung für alle Ansichten. Gezählt wird die erste (Wurzel-)
 * Antwort je Teilnehmer, unabhängig von der Anzeige.
 */
type ResponseHolder = { responses: Array<{ response_type: string }> };

export function getResponseSummary(
  participants: ResponseHolder[] = [],
): DecisionResponseSummary {
  let yesCount = 0;
  let noCount = 0;
  let questionCount = 0;
  let otherCount = 0;

  for (const participant of participants) {
    const responseType = participant.responses[0]?.response_type;
    if (!responseType) continue;
    if (responseType === "yes") yesCount += 1;
    else if (responseType === "no") noCount += 1;
    else if (responseType === "question") questionCount += 1;
    else otherCount += 1;
  }

  return {
    yesCount,
    noCount,
    questionCount,
    otherCount,
    pending: participants.length - (yesCount + noCount + questionCount + otherCount),
    total: participants.length,
  };
}

export interface CustomResponseCount {
  key: string;
  label: string;
  color: string;
  count: number;
}

export function getCustomResponseCounts(
  participants: ResponseHolder[] = [],
  responseOptions: ResponseOption[],
): { counts: CustomResponseCount[]; pending: number; total: number } {
  const counts = responseOptions.map((option) => ({
    key: option.key,
    label: option.label,
    color: option.color ?? "gray",
    count: participants.filter((p) => p.responses[0]?.response_type === option.key).length,
  }));
  const responded = counts.reduce((sum, count) => sum + count.count, 0);
  return { counts, pending: participants.length - responded, total: participants.length };
}

export function isStandardDecisionTemplate(options?: ResponseOption[]): boolean {
  if (!options || options.length === 0) return true;
  const keys = options.map((option) => option.key).sort();
  if (keys.length === 2 && keys[0] === "no" && keys[1] === "yes") return true;
  if (keys.length === 3 && keys[0] === "no" && keys[1] === "question" && keys[2] === "yes") return true;
  return false;
}

const PALETTE_BORDER_COLORS: Record<string, string> = {
  green: "border-l-green-600",
  red: "border-l-red-600",
  orange: "border-l-orange-500",
  yellow: "border-l-yellow-500",
  blue: "border-l-blue-600",
  purple: "border-l-purple-600",
  lime: "border-l-lime-600",
  gray: "border-l-gray-400",
};

/**
 * Rahmenfarbe der Übersichtskarte (Palette-Klassen). Bei eigenen
 * Antwortvorlagen gewinnt die häufigste Option; sonst gilt die klassische
 * Ja/Nein/Rückfrage-Logik.
 */
export function getDecisionBorderColor(
  decision: Pick<DecisionRequest, "response_options" | "participants" | "decision_rule" | "decision_result">,
  summary: DecisionResponseSummary,
): string {
  if (summary.pending !== 0 || summary.total === 0) return "border-l-gray-400";

  const outcome = resolveDecisionOutcome(decision);
  if (outcome.question > 0 || outcome.outcome === "no_quorum") return "border-l-orange-500";
  if (outcome.outcome === "accepted") return "border-l-green-500";
  if (outcome.outcome === "rejected") return "border-l-red-600";
  if (outcome.outcome === "tie") return "border-l-orange-500";
  if (outcome.outcome === "selected" && outcome.winner) {
    const winner = decision.response_options?.find((option) => option.key === outcome.winner?.key);
    return PALETTE_BORDER_COLORS[winner?.color ?? "gray"] || "border-l-gray-400";
  }
  return "border-l-gray-400";
}

/** Rahmenfarbe der Karten in „Meine Arbeit“ (einfache Farbklassen). */
export function getPlainDecisionBorderColor(
  summary: DecisionResponseSummary,
  responseOptions?: ResponseOption[],
  participants?: ResponseHolder[],
): string {
  if (isStandardDecisionTemplate(responseOptions)) {
    const hasResponses = summary.yesCount + summary.noCount + summary.questionCount > 0;
    if (summary.questionCount > 0) return "border-l-orange-500";
    if (summary.pending !== 0 || !hasResponses) return "border-l-gray-400";
    if (summary.yesCount > summary.noCount) return "border-l-green-500";
    if (summary.yesCount < summary.noCount) return "border-l-red-600";
    return "border-l-orange-500";
  }

  if (responseOptions && participants) {
    const custom = getCustomResponseCounts(participants, responseOptions);
    if (custom.pending > 0 || custom.total === 0) return "border-l-gray-400";
    const sorted = [...custom.counts].sort((a, b) => b.count - a.count);
    if (sorted.length > 1 && sorted[0].count > 0 && sorted[0].count === sorted[1].count) {
      return "border-l-orange-500";
    }
    if (sorted.length > 0 && sorted[0].count > 0) {
      return PALETTE_BORDER_COLORS[sorted[0].color] || "border-l-gray-400";
    }
    return "border-l-green-500";
  }

  return "border-l-gray-400";
}

export function getAvatarParticipants(decision: Pick<DecisionRequest, "participants">) {
  return (decision.participants || []).map((participant) => ({
    user_id: participant.user_id,
    display_name: participant.profile?.display_name || null,
    badge_color: participant.profile?.badge_color || null,
    avatar_url: participant.profile?.avatar_url || null,
    response_type: participant.responses[0]?.response_type || null,
  }));
}
