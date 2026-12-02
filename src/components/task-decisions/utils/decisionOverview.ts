/**
 * Kompatibilitätsschicht für bestehende Importe. Typen und Regeln liegen
 * zentral in src/features/decisions/model.ts.
 */
export type { DecisionRequest, ResponseOption } from "@/features/decisions/model";
export {
  getResponseSummary,
  getDecisionBorderColor as getBorderColor,
  getAvatarParticipants,
} from "@/features/decisions/model";
