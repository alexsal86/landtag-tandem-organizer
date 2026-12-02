import type { ResponseOption } from "@/lib/decisionTemplates";

export type { ResponseOption };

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
  phase?: string | null;
  decided_at?: string | null;
  implementation_started_at?: string | null;
  archived_at: string | null;
  response_deadline?: string | null;
  visible_to_all?: boolean;
  priority?: number;
  response_options?: ResponseOption[];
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
  decision: Pick<DecisionRequest, "response_options" | "participants">,
  summary: DecisionResponseSummary,
): string {
  const responseOptions = decision.response_options;

  if (!isStandardDecisionTemplate(responseOptions) && responseOptions && decision.participants) {
    const optionCounts: Record<string, number> = {};
    decision.participants.forEach((participant) => {
      const responseType = participant.responses[0]?.response_type;
      if (responseType) optionCounts[responseType] = (optionCounts[responseType] || 0) + 1;
    });

    const sortedOptions = [...responseOptions].sort((a, b) => {
      const countDiff = (optionCounts[b.key] || 0) - (optionCounts[a.key] || 0);
      if (countDiff !== 0) return countDiff;
      return responseOptions.findIndex((option) => option.key === a.key)
        - responseOptions.findIndex((option) => option.key === b.key);
    });

    const winningOption = sortedOptions[0];
    const winningCount = winningOption ? (optionCounts[winningOption.key] || 0) : 0;
    if (summary.pending > 0 || summary.total === 0 || !winningOption || winningCount === 0) {
      return "border-l-gray-400";
    }

    return PALETTE_BORDER_COLORS[winningOption.color ?? "gray"] || "border-l-gray-400";
  }

  const hasResponses = summary.yesCount + summary.noCount + summary.questionCount > 0;
  if (summary.questionCount > 0) return "border-l-orange-500";
  if (summary.pending !== 0 || !hasResponses) return "border-l-gray-400";
  if (summary.yesCount > summary.noCount) return "border-l-green-500";
  return "border-l-red-600";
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
    return "border-l-red-600";
  }

  if (responseOptions && participants) {
    const custom = getCustomResponseCounts(participants, responseOptions);
    if (custom.pending > 0 || custom.total === 0) return "border-l-gray-400";
    const sorted = [...custom.counts].sort((a, b) => b.count - a.count);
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
