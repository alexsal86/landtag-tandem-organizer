/**
 * Übergabe zwischen Push-Benachrichtigung und In-App-Toast.
 *
 * Eine geöffnete Anwendung ist kein Grund, einen Systemhinweis zu unterdrücken:
 * Der Service Worker fragt die offenen Fenster, ob die Meldung tatsächlich als
 * Toast übernommen oder aufgrund persönlicher Einstellungen bewusst
 * zurückgehalten wurde. Nur dann bleibt der Push aus. Ohne Antwort zeigt der
 * Service Worker den Systemhinweis, damit nichts verloren geht; ein bereits
 * gezeigter Systemhinweis verhindert danach den doppelten Toast.
 *
 * Die Regeln sind rein und werden von `useNotifications`, dem Service Worker
 * (über dieselbe Kennung) und dem Selbsttest genutzt.
 */
import type { NotificationData } from "@/hooks/useNotifications";
import { entityIdFromData } from "./toastGrouping";
import { resolveNotificationCategory } from "./notificationCategories";
import {
  isCategoryToastEnabled,
  isImportantPriority,
  isPriorityToastEnabled,
  type ToastPriority,
} from "./toastPreferences";
import {
  isWithinQuietHours,
  type ToastDeliveryPreferences,
  type ToastDeliveryReason,
} from "./toastDelivery";

/** Wie lange eine Übergabe-Entscheidung gilt, bevor sie verfällt. */
export const PUSH_HANDOVER_TTL_MS = 2 * 60_000;

/**
 * Gnadenfrist im Fenster: So lange kann die Echtzeit-Meldung noch eintreffen,
 * bevor der Service Worker den Systemhinweis zeigt.
 */
export const PUSH_HANDOVER_GRACE_MS = 900;

/** Wie lange der Service Worker höchstens auf eine Antwort wartet. */
export const PUSH_HANDOVER_ANSWER_TIMEOUT_MS = 1_200;

/**
 * Ergebnis einer Meldung im In-App-Kanal:
 * - `taken-over`: als Toast gezeigt (der Push wäre eine Dopplung).
 * - `muted`: wegen persönlicher Einstellungen bewusst zurückgehalten.
 * - `push-shown`: der Systemhinweis war zuerst da; der Toast entfällt.
 * - `not-taken-over`: nicht gezeigt, aber nicht aus persönlicher Einstellung.
 */
export type PushHandoverOutcome = "taken-over" | "muted" | "push-shown" | "not-taken-over";

export interface PushHandoverPayload {
  title?: string | null;
  body?: string | null;
  /** Die Echtzeit-Meldung führt ihren Text als `message`. */
  message?: string | null;
  priority?: string | null;
  data?: (NotificationData & Record<string, unknown>) | null;
}

const normalizeText = (value: string | null | undefined): string =>
  (value ?? "").replace(/\s+/g, " ").trim().toLowerCase();

const payloadText = (payload: PushHandoverPayload): string =>
  normalizeText(payload.body ?? payload.message).slice(0, 160);

/**
 * Stabile Kennung einer Meldung über beide Wege. Der Push trägt keine
 * Meldungs-ID, deshalb zählen Typ, Objektbezug und Text: Sie sind in
 * Benachrichtigungszeile und Push-Nutzlast identisch.
 */
export const pushHandoverKey = (payload: PushHandoverPayload): string => {
  const data = payload.data ?? {};
  const type = typeof data.type === "string" ? data.type : "";
  const explicitId = typeof data.notification_id === "string" ? data.notification_id : null;
  const entityId = explicitId ?? entityIdFromData(data);
  const title = normalizeText(payload.title);

  return entityId
    ? `push:${type}:${entityId}:${title}`
    : `push-text:${type}:${title}:${payloadText(payload)}`;
};

const outcomes = new Map<string, { outcome: PushHandoverOutcome; at: number }>();

const pruneOutcomes = (now: number): void => {
  for (const [key, entry] of outcomes) {
    if (now - entry.at >= PUSH_HANDOVER_TTL_MS) outcomes.delete(key);
  }
};

export const rememberPushHandover = (
  key: string,
  outcome: PushHandoverOutcome,
  now: number = Date.now(),
): void => {
  pruneOutcomes(now);
  outcomes.set(key, { outcome, at: now });
};

export const readPushHandover = (key: string, now: number = Date.now()): PushHandoverOutcome | null => {
  pruneOutcomes(now);
  return outcomes.get(key)?.outcome ?? null;
};

/** Nur für Tests und den vollständigen Reset nach einem Kontowechsel. */
export const resetPushHandover = (): void => {
  outcomes.clear();
};

/**
 * Unterdrückt der Zustand den Systemhinweis? Übernahme, bewusstes Zurückhalten
 * und ein bereits gezeigter Systemhinweis verhindern eine zweite Anzeige.
 */
export const suppressesPush = (outcome: PushHandoverOutcome | null): boolean =>
  outcome === "taken-over" || outcome === "muted" || outcome === "push-shown";

const SETTINGS_REASONS: ReadonlyArray<ToastDeliveryReason> = [
  "category-muted",
  "priority-muted",
  "scope-important",
  "focus-mode",
  "quiet-hours",
];

export const isDeliberateMuteReason = (reason: ToastDeliveryReason): boolean =>
  SETTINGS_REASONS.includes(reason);

const normalizePriority = (value: unknown): ToastPriority => {
  if (value === "urgent" || value === "high" || value === "low" || value === "medium") return value;
  return "medium";
};

export const pushPayloadPriority = (payload: PushHandoverPayload): ToastPriority =>
  normalizePriority(payload.priority ?? payload.data?.priority);

/**
 * Grund, aus dem die Person diese Meldung bewusst nicht als Hinweis möchte.
 * Dringendes bleibt immer sichtbar und ist nie „bewusst zurückgehalten“.
 * Rein situative Gründe (offene Zentrale, offener Arbeitsbereich, verborgenes
 * Fenster) zählen nicht: Dort übernimmt der Push die Anzeige.
 */
export const deliberateMuteReason = (
  payload: PushHandoverPayload,
  preferences: ToastDeliveryPreferences,
  now: Date = new Date(),
): ToastDeliveryReason | null => {
  const priority = pushPayloadPriority(payload);
  if (priority === "urgent") return null;

  const typeName = typeof payload.data?.type === "string" ? payload.data.type : null;
  const category = resolveNotificationCategory(typeName);

  if (!isCategoryToastEnabled(preferences, category)) return "category-muted";
  if (!isPriorityToastEnabled(preferences, priority)) return "priority-muted";
  if (preferences.toastScope === "important" && !isImportantPriority(priority)) return "scope-important";
  if (preferences.focusMode) return "focus-mode";
  if (preferences.quietHoursEnabled && isWithinQuietHours(now, preferences.quietHoursStart, preferences.quietHoursEnd)) {
    return "quiet-hours";
  }
  return null;
};
