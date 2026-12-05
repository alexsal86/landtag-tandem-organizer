import type { Json } from "@/integrations/supabase/types";
import type { ResponseOption } from "@/lib/decisionTemplates";
import {
  normalizeDecisionRule,
  type DecisionRule,
  type DecisionRuleType,
} from "@/features/decisions/model";

const RULE_TYPES: DecisionRuleType[] = ["majority", "threshold", "unanimous", "most_votes"];
const OPTION_OUTCOMES: Array<NonNullable<ResponseOption["outcome"]>> = ["accept", "reject", "neutral"];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const isRuleType = (value: unknown): value is DecisionRuleType =>
  typeof value === "string" && RULE_TYPES.some((type) => type === value);

const isTieRule = (value: unknown): value is DecisionRule["tie"] =>
  value === "tie" || value === "accepted" || value === "rejected";

const isOptionOutcome = (value: unknown): value is NonNullable<ResponseOption["outcome"]> =>
  typeof value === "string" && OPTION_OUTCOMES.some((outcome) => outcome === value);

const parseResponseOption = (value: Json): ResponseOption | null => {
  if (!isRecord(value)) return null;
  const { key, label, color, icon, description, requires_comment, recommended, recommendation_reason } = value;
  if (typeof key !== "string" || typeof label !== "string" || typeof color !== "string") return null;

  const option: ResponseOption = { key, label, color };
  if (typeof icon === "string") option.icon = icon;
  if (isOptionOutcome(value.outcome)) option.outcome = value.outcome;
  if (typeof description === "string") option.description = description;
  if (typeof requires_comment === "boolean") option.requires_comment = requires_comment;
  if (typeof recommended === "boolean") option.recommended = recommended;
  if (typeof recommendation_reason === "string") option.recommendation_reason = recommendation_reason;
  return option;
};

/** Parst die Json-Optionen der Datenbank; ein unbekanntes Format bleibt bewusst leer. */
export const parseResponseOptions = (value: Json | null): ResponseOption[] | null => {
  if (!Array.isArray(value)) return null;
  const options = value.flatMap((entry) => {
    const option = parseResponseOption(entry);
    return option ? [option] : [];
  });
  return options.length > 0 ? options : null;
};

/** Parst die gespeicherte Beschlussregel mit echten Laufzeitprüfungen. */
export const parseDecisionRule = (value: Json | null): DecisionRule | null => {
  if (!isRecord(value)) return null;

  const type = isRuleType(value.type) ? value.type : undefined;
  const tie = isTieRule(value.tie) ? value.tie : undefined;
  const threshold = typeof value.threshold === "number"
    ? value.threshold
    : value.threshold === null
      ? null
      : undefined;
  const quorum = typeof value.quorum === "number"
    ? value.quorum
    : value.quorum === null
      ? null
      : undefined;

  return normalizeDecisionRule({ type, tie, threshold, quorum });
};
