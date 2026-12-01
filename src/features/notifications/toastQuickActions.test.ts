import { describe, expect, it } from "vitest";

import { MAX_TOAST_QUICK_ACTIONS, planToastQuickActions } from "./toastQuickActions";

describe("Sofort-Aktionen im Toast", () => {
  it("bietet für eine Aufgaben-Erinnerung Erledigt und Gesehen an", () => {
    const actions = planToastQuickActions("task_due", { task_id: "task-1" });

    expect(actions.map((action) => action.label)).toEqual(["Erledigt", "Gesehen"]);
    expect(actions.every((action) => action.targetId === "task-1")).toBe(true);
    expect(actions[0].kind).toBe("task-complete");
    expect(actions[1].kind).toBe("task-seen");
    expect(actions.length).toBeLessThanOrEqual(MAX_TOAST_QUICK_ACTIONS);
  });

  it("akzeptiert die Kamel-Schreibweise der Aufgaben-ID", () => {
    const actions = planToastQuickActions("task_due", { taskId: "task-2" });

    expect(actions).toHaveLength(2);
    expect(actions[0].targetId).toBe("task-2");
  });

  it("bietet ohne Objektbezug keine Aktion an", () => {
    expect(planToastQuickActions("task_due", {})).toEqual([]);
    expect(planToastQuickActions("employee_protocol_requested", {})).toEqual([]);
    expect(planToastQuickActions("task_due", null)).toEqual([]);
  });

  it("bestätigt nur die freigegebene und einsehbare Protokollfassung", () => {
    // Ohne Prüfsumme wäre nicht erkennbar, ob das Protokoll inzwischen neu
    // freigegeben wurde; dann bleibt die Bestätigung im Gesprächsbereich.
    expect(planToastQuickActions("employee_protocol_requested", { meeting_id: "meeting-1" })).toEqual([]);
    expect(planToastQuickActions("employee_protocol_requested", {
      meeting_id: "meeting-1",
      protocol_hash: "hash-1",
    })).toEqual([]);
    // Auch ein nur behauptetes Kennzeichen muss exakt `true` sein.
    expect(planToastQuickActions("employee_protocol_requested", {
      meeting_id: "meeting-1",
      protocol_hash: "hash-1",
      protocol_viewable: "true",
    })).toEqual([]);

    const actions = planToastQuickActions("employee_protocol_requested", {
      meeting_id: "meeting-1",
      protocol_hash: "hash-1",
      protocol_viewable: true,
    });

    expect(actions).toHaveLength(1);
    expect(actions[0]).toMatchObject({
      kind: "protocol-acknowledge",
      label: "Gelesen & einverstanden",
      targetId: "meeting-1",
      protocolHash: "hash-1",
    });
  });

  it("lässt Vorgänge ohne eindeutigen Ausgang beim Öffnen", () => {
    expect(planToastQuickActions("task_decision_request", { decision_id: "d-1" })).toEqual([]);
    expect(planToastQuickActions("case_item_comment", { case_item_id: "c-1" })).toEqual([]);
    expect(planToastQuickActions(null, { type: "message_received" })).toEqual([]);
  });

  it("nutzt den Typ aus den Daten, wenn kein Meldungstyp übergeben wird", () => {
    const actions = planToastQuickActions(null, { type: "task_due", task_id: "task-3" });

    expect(actions).toHaveLength(2);
  });
});
