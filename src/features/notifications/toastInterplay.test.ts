/**
 * Zusammenspiel der Toast-Regeln unter realistischen Bedingungen.
 *
 * Die Einzelregeln sind jeweils für sich getestet; dieser Test prüft die
 * Übergänge, an denen in der Praxis Fehler entstehen: Mandantenwechsel,
 * mehrere Tabs, Push plus Realtime, Gruppierung, Schnellaktionen, Ausfälle und
 * Präsentationsschutz.
 */
import { describe, expect, it } from "vitest";

import {
  claimNotificationDisplay,
  shouldOfferToast,
  TOAST_CLAIM_TTL_MS,
  TOAST_MAX_AGE_MS,
} from "./toastDisplayClaim";
import {
  addNotificationToGroup,
  rememberToastGroup,
  toastGroupKey,
  type ToastGroup,
} from "./toastGrouping";
import {
  pushBelongsToContext,
  pushHandoverKey,
  readPushHandover,
  rememberPushHandover,
  suppressesPush,
  type PushHandoverPayload,
} from "./pushHandover";
import { planToastQuickActions } from "./toastQuickActions";
import { shouldRedactToast, REDACTED_TOAST_DESCRIPTION } from "./toastPrivacy";
import { belongsToCurrentToastContext, toastsToDismiss } from "./toastSession";
import type { Notification } from "@/hooks/useNotifications";

const NOW = Date.parse("2026-12-01T12:00:00.000Z");

const notification = (overrides: Partial<Notification> = {}): Notification => ({
  id: "n-1",
  title: "Neuer Kommentar",
  message: "Ein Kommentar wurde ergänzt.",
  data: { type: "case_comment", case_item_id: "case-1" },
  is_read: false,
  priority: "medium",
  created_at: new Date(NOW - 1_000).toISOString(),
  navigation_context: null,
  notification_types: { name: "case_comment", label: "Kommentar", category: "cases" },
  ...overrides,
});

const push = (overrides: Partial<PushHandoverPayload> = {}): PushHandoverPayload => ({
  title: "Neuer Kommentar",
  body: "Ein Kommentar wurde ergänzt.",
  priority: "medium",
  data: {
    type: "case_comment",
    case_item_id: "case-1",
    notification_id: "n-1",
    user_id: "user-a",
    tenant_id: "tenant-a",
  },
  ...overrides,
});

const memoryStorage = () => {
  const values = new Map<string, string>();
  return {
    values,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
  };
};

describe("Toast-Zusammenspiel", () => {
  it("trennt Mandantenwechsel in Anzeige, Push und Tab-Anspruch", () => {
    const oldContext = { userId: "user-a", tenantId: "tenant-a" };
    const newContext = { userId: "user-a", tenantId: "tenant-b" };

    // Sichtbare Hinweise des alten Büros werden geschlossen, neue bleiben.
    expect(toastsToDismiss([
      { id: "old", owner: oldContext },
      { id: "new", owner: newContext },
    ], newContext)).toEqual(["old"]);

    // Ein Push des alten Büros darf den neuen Tab nicht mehr beeinflussen.
    expect(pushBelongsToContext(push(), oldContext)).toBe(true);
    expect(pushBelongsToContext(push(), newContext)).toBe(false);
    expect(pushBelongsToContext(push({ data: { type: "case_comment" } }), newContext)).toBe(false);

    // Ein verspätetes Realtime-Ereignis aus der alten Generation wird verworfen.
    expect(belongsToCurrentToastContext(
      { ...oldContext, generation: 3 },
      { ...newContext, generation: 4 },
    )).toBe(false);

    // Derselbe Anspruch gilt je Konto und Büro getrennt.
    const storage = memoryStorage();
    const base = { storage, notificationId: "n-1", now: NOW };
    expect(claimNotificationDisplay({ ...base, scope: "user-a:tenant-a" })).toBe(true);
    expect(claimNotificationDisplay({ ...base, scope: "user-a:tenant-b" })).toBe(true);
  });

  it("zeigt dieselbe Meldung in parallelen Tabs nur einmal und lässt sie nach Ablauf erneut zu", () => {
    const storage = memoryStorage();
    const base = { storage, scope: "user-a:tenant-a", now: NOW };

    expect(claimNotificationDisplay({ ...base, notificationId: "n-1" })).toBe(true);
    expect(claimNotificationDisplay({ ...base, notificationId: "n-1" })).toBe(false);
    expect(claimNotificationDisplay({ ...base, notificationId: "n-2" })).toBe(true);

    // Nach dem Anspruchsfenster darf die Meldung wieder erscheinen.
    expect(claimNotificationDisplay({
      ...base,
      notificationId: "n-1",
      now: NOW + TOAST_CLAIM_TTL_MS + 1,
    })).toBe(true);
  });

  it("verbindet Push und Realtime über dieselbe Meldungs-ID und respektiert Ablauf und Schutz", () => {
    const realtimeKey = pushHandoverKey({ title: "Neuer Kommentar", message: "Ein Kommentar wurde ergänzt.", notificationId: "n-1", data: { type: "case_comment", case_item_id: "case-1" } });
    const pushKey = pushHandoverKey(push());
    expect(pushKey).toBe(realtimeKey);

    rememberPushHandover(pushKey, "taken-over", NOW);
    expect(readPushHandover(pushKey, NOW + 1_000)).toBe("taken-over");
    expect(suppressesPush("taken-over")).toBe(true);
    expect(readPushHandover(pushKey, NOW + 2 * 60_000 + 1)).toBeNull();

    rememberPushHandover(pushKey, "privacy-hold", NOW);
    expect(suppressesPush(readPushHandover(pushKey, NOW + 1_000))).toBe(true);

    // Unterschiedliche Meldungen mit gleichem Text bleiben getrennt.
    expect(pushHandoverKey({ ...push(), notificationId: "n-2" })).not.toBe(pushKey);
  });

  it("gruppiert nur frische, ungelesene Meldungen zum selben Vorgang", () => {
    const groups = new Map<string, ToastGroup>();
    const first = notification({ id: "n-1" });
    const groupOne = addNotificationToGroup(undefined, first, NOW);
    expect(groupOne).not.toBeNull();
    if (!groupOne) return;
    rememberToastGroup(groups, groupOne, NOW);
    expect(toastGroupKey(first)).toBe(groupOne.key);

    const second = notification({ id: "n-2", message: "Noch ein Kommentar." });
    const groupTwo = addNotificationToGroup(groupOne, second, NOW + 1_000);
    expect(groupTwo?.count).toBe(2);
    expect(groupTwo?.latest.id).toBe("n-2");

    // Dieselbe Meldungs-ID löst keinen zweiten Hinweis aus.
    expect(addNotificationToGroup(groupTwo ?? groupOne, second, NOW + 2_000)).toBe(groupTwo);

    // Gelesene und zu alte Meldungen fließen nicht ein.
    expect(addNotificationToGroup(groupTwo ?? groupOne, notification({ id: "n-3", is_read: true }), NOW)).toBeNull();
    expect(addNotificationToGroup(undefined, notification({
      id: "n-4",
      created_at: new Date(NOW - TOAST_MAX_AGE_MS - 1).toISOString(),
    }), NOW)).toBeNull();
    expect(shouldOfferToast({ isRead: false, createdAt: new Date(NOW - TOAST_MAX_AGE_MS - 1).toISOString(), now: NOW })).toBe(false);

    // Nach dem Fenster beginnt eine neue Gruppe mit frischem Zähler.
    const later = addNotificationToGroup(groupTwo ?? groupOne, notification({ id: "n-5" }), NOW + 2 * 60_000 + 1);
    expect(later?.count).toBe(1);
  });

  it("bietet nur eindeutige Schnellaktionen und keine Protokollbestätigung ohne Prüfsumme", () => {
    const taskActions = planToastQuickActions("task_due", { task_id: "task-1" });
    expect(taskActions.map((action) => action.kind)).toEqual(["task-complete", "task-seen"]);
    expect(taskActions.every((action) => action.targetId === "task-1")).toBe(true);

    expect(planToastQuickActions("employee_protocol_requested", { meeting_id: "m-1" })).toEqual([]);
    expect(planToastQuickActions("employee_protocol_requested", { meeting_id: "m-1", protocol_hash: "abc123" })).toEqual([]);
    const protocol = planToastQuickActions("employee_protocol_requested", {
      meeting_id: "m-1",
      protocol_hash: "abc123",
      protocol_viewable: true,
    });
    expect(protocol).toHaveLength(1);
    expect(protocol[0].protocolHash).toBe("abc123");

    expect(planToastQuickActions("decision_request", { decision_id: "d-1" })).toEqual([]);
  });

  it("schützt Push und Toast im Präsentationsmodus ohne Inhaltsverlust in der Zentrale", () => {
    expect(shouldRedactToast({
      sensitive: true,
      settings: { mode: "auto", presentationMode: true },
      context: { windowFocused: true, fullscreen: false },
    })).toBe(true);
    expect(REDACTED_TOAST_DESCRIPTION).not.toMatch(/Kommentar|Vorgang/);

    expect(shouldRedactToast({
      sensitive: true,
      settings: { mode: "always", presentationMode: false },
      context: { windowFocused: false, fullscreen: false },
    })).toBe(true);

    // „Aus“ hebt nur den automatischen Schutz auf, nicht den Präsentationsmodus.
    expect(shouldRedactToast({
      sensitive: true,
      settings: { mode: "off", presentationMode: false },
      context: { windowFocused: false, fullscreen: false },
    })).toBe(false);
    expect(shouldRedactToast({
      sensitive: true,
      settings: { mode: "off", presentationMode: true },
      context: { windowFocused: true, fullscreen: false },
    })).toBe(true);
  });
});
