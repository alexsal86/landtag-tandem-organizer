import { afterEach, describe, expect, it } from "vitest";

import {
  deliberateMuteReason,
  isDeliberateMuteReason,
  PUSH_HANDOVER_TTL_MS,
  pushBelongsToContext,
  pushHandoverKey,
  readPushHandover,
  rememberPushHandover,
  resetPushHandover,
  suppressesPush,
  type PushHandoverPayload,
} from "./pushHandover";
import type { ToastDeliveryPreferences } from "./toastDelivery";

const preferences = (over: Partial<ToastDeliveryPreferences> = {}): ToastDeliveryPreferences => ({
  toastScope: "all",
  focusMode: false,
  quietHoursEnabled: false,
  quietHoursStart: "22:00",
  quietHoursEnd: "06:00",
  ...over,
});

const payload = (over: Partial<PushHandoverPayload> = {}): PushHandoverPayload => ({
  title: "Neuer Kommentar",
  body: "Bitte prüfen",
  priority: "medium",
  data: { type: "case_item_comment", case_item_id: "case-1" },
  ...over,
});

describe("Übergabe zwischen Push und Toast", () => {
  afterEach(() => resetPushHandover());

  it("erkennt dieselbe Meldung aus Push und Echtzeit", () => {
    const fromPush = payload();
    const fromRealtime: PushHandoverPayload = {
      title: "Neuer Kommentar",
      message: "Bitte prüfen",
      priority: "medium",
      data: { type: "case_item_comment", case_item_id: "case-1" },
    };

    expect(pushHandoverKey(fromPush)).toBe(pushHandoverKey(fromRealtime));
    expect(pushHandoverKey(fromPush)).toContain("case-1");
    expect(pushHandoverKey(payload({ data: { type: "case_item_comment", case_item_id: "case-2" } })))
      .not.toBe(pushHandoverKey(fromPush));
    expect(pushHandoverKey(payload({ data: { type: "task_assigned" }, title: "Aufgabe" })))
      .not.toBe(pushHandoverKey(fromPush));
  });

  it("trennt Meldungen mit gleichem Titel und Objekt über ihre Zeilen-ID", () => {
    const data = { type: "case_item_comment", case_item_id: "case-1" };
    const firstPush = payload({ data: { ...data, notification_id: "meldung-1" } });
    const secondPush = payload({ data: { ...data, notification_id: "meldung-2" } });
    const firstRealtime = payload({ data, notificationId: "meldung-1" });

    expect(pushHandoverKey(firstPush)).not.toBe(pushHandoverKey(secondPush));
    // Push (data.notification_id) und Echtzeit-Meldung (notificationId) finden
    // dieselbe Zeile wieder, obwohl Titel und Objektbezug gleich sind.
    expect(pushHandoverKey(firstPush)).toBe(pushHandoverKey(firstRealtime));
    expect(pushHandoverKey(firstPush)).toContain("meldung-1");
  });

  it("unterscheidet Meldungen ohne ID auch nach ihrem Text", () => {
    const sameEntity = { type: "case_item_comment", case_item_id: "case-1" };
    const first = payload({ data: sameEntity, title: "Neuer Kommentar", body: "Bitte prüfen" });
    const second = payload({ data: sameEntity, title: "Neuer Kommentar", body: "Bitte freigeben" });

    expect(pushHandoverKey(first)).not.toBe(pushHandoverKey(second));
  });

  it("lässt nur den Tab mit passendem Konto und Büro antworten", () => {
    const scoped = payload({
      data: {
        type: "case_item_comment",
        case_item_id: "case-1",
        notification_id: "meldung-1",
        user_id: "user-a",
        tenant_id: "tenant-1",
      },
    });

    expect(pushBelongsToContext(scoped, { userId: "user-a", tenantId: "tenant-1" })).toBe(true);
    expect(pushBelongsToContext(scoped, { userId: "user-b", tenantId: "tenant-1" })).toBe(false);
    expect(pushBelongsToContext(scoped, { userId: "user-a", tenantId: "tenant-2" })).toBe(false);
    // Ohne Empfängerkennung ist die Meldung nicht eindeutig zuzuordnen.
    expect(pushBelongsToContext(payload(), { userId: null, tenantId: null })).toBe(false);
    expect(pushBelongsToContext(payload(), { userId: "user-a", tenantId: "tenant-1" })).toBe(false);
  });

  it("unterdrückt den Push nur bei Übernahme, bewusstem Zurückhalten oder gezeigtem Hinweis", () => {
    expect(suppressesPush("taken-over")).toBe(true);
    expect(suppressesPush("muted")).toBe(true);
    expect(suppressesPush("push-shown")).toBe(true);
    expect(suppressesPush("privacy-hold")).toBe(true);
    expect(suppressesPush("not-taken-over")).toBe(false);
    expect(suppressesPush(null)).toBe(false);
  });

  it("hält eine Meldung nur aus persönlichen Einstellungen zurück", () => {
    expect(deliberateMuteReason(payload(), preferences())).toBeNull();
    expect(deliberateMuteReason(payload(), preferences({ disabledToastCategories: ["cases"] }))).toBe("category-muted");
    expect(deliberateMuteReason(payload(), preferences({ disabledToastPriorities: ["medium"] }))).toBe("priority-muted");
    expect(deliberateMuteReason(payload(), preferences({ toastScope: "important" }))).toBe("scope-important");
    expect(deliberateMuteReason(payload(), preferences({ focusMode: true }))).toBe("focus-mode");
    expect(deliberateMuteReason(
      payload(),
      preferences({ quietHoursEnabled: true }),
      new Date("2026-12-01T23:30:00"),
    )).toBe("quiet-hours");
  });

  it("hält Dringendes nie bewusst zurück", () => {
    expect(deliberateMuteReason(
      payload({ priority: "urgent" }),
      preferences({ focusMode: true, quietHoursEnabled: true, disabledToastPriorities: ["urgent"] }),
      new Date("2026-12-01T23:30:00"),
    )).toBeNull();
  });

  it("wertet situative Gründe nicht als bewusstes Zurückhalten", () => {
    expect(isDeliberateMuteReason("inbox-open")).toBe(false);
    expect(isDeliberateMuteReason("workspace-open")).toBe(false);
    expect(isDeliberateMuteReason("app-hidden")).toBe(false);
    expect(isDeliberateMuteReason("category-muted")).toBe(true);
  });

  it("vergisst Übergaben nach kurzer Zeit", () => {
    const key = "push:test:case-1";
    rememberPushHandover(key, "taken-over", 1_000);

    expect(readPushHandover(key, 1_000 + PUSH_HANDOVER_TTL_MS - 1)).toBe("taken-over");
    expect(readPushHandover(key, 1_000 + PUSH_HANDOVER_TTL_MS)).toBeNull();
  });
});
