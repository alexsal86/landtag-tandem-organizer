import { describe, expect, it } from "vitest";
import { appendEntries, emptyDay } from "../daySlipState";
import { linkKey, reconcileDaySlip, type LinkedEntityState } from "../daySlipReconcile";
import type { DaySlipSource } from "../dayslipTypes";

const DAY = "2026-12-01";

const states = (...items: LinkedEntityState[]) => new Map(items.map(item => [linkKey(item.type, item.id), item]));

const dayWith = (source: DaySlipSource, text = "Zeile") => appendEntries(emptyDay(), [{ id: "l1", text, source }]);

describe("Zustandsabgleich Tageszettel", () => {
  it("hakt eine Zeile ab, wenn die verknüpfte Aufgabe erledigt ist", () => {
    const result = reconcileDaySlip(dayWith({ type: "task", id: "t1" }), states({ type: "task", id: "t1", state: "done" }), DAY);

    expect(result.changed).toBe(true);
    expect(result.changes.checked).toEqual(["l1"]);
    expect(result.day.struckLineIds).toEqual(["l1"]);
    expect(result.day.linkSyncedDone).toEqual(["l1"]);
    expect(result.day.html).toContain('data-done="true"');
    expect(result.day.nodes).toBeUndefined();
  });

  it("nimmt bei Wiedereröffnung nur das automatische Häkchen zurück", () => {
    const auto = reconcileDaySlip(dayWith({ type: "task", id: "t1" }), states({ type: "task", id: "t1", state: "done" }), DAY).day;
    const reopened = reconcileDaySlip(auto, states({ type: "task", id: "t1", state: "open" }), DAY);

    expect(reopened.changes.reopened).toEqual(["l1"]);
    expect(reopened.day.struckLineIds).toEqual([]);
    expect(reopened.day.linkSyncedDone).toBeUndefined();
    expect(reopened.day.html).toContain('data-done="false"');

    // Von Hand abgehakt: bleibt stehen, auch wenn das Objekt wieder offen ist.
    const manual = { ...auto, linkSyncedDone: undefined };
    const kept = reconcileDaySlip(manual, states({ type: "task", id: "t1", state: "open" }), DAY);
    expect(kept.changed).toBe(false);
    expect(kept.day.struckLineIds).toEqual(["l1"]);
  });

  it("löst bei Löschung die Verknüpfung und behält den Text", () => {
    const result = reconcileDaySlip(
      dayWith({ type: "note", id: "n1" }, "📝 Notiz"),
      states({ type: "note", id: "n1", state: "deleted" }),
      DAY,
    );

    expect(result.changes.unlinked).toEqual(["l1"]);
    expect(result.day.sources).toEqual({});
    expect(result.day.html).not.toContain("data-source-id");
    expect(result.day.html).toContain("📝 Notiz");
  });

  it("entfernt eine Fristerinnerung, wenn die Frist auf einen anderen Tag wandert", () => {
    const reminder: DaySlipSource = { type: "task", id: "t1", reminderDay: DAY, reminderText: "📋 Anrufen" };
    const day = dayWith(reminder, "📋 Anrufen");

    const moved = reconcileDaySlip(day, states({ type: "task", id: "t1", state: "open", dueDay: "2026-12-02" }), DAY);
    expect(moved.changes.removed).toEqual(["l1"]);
    expect(moved.day.html).toBe("");
    expect(moved.day.sources).toEqual({});
    expect(moved.day.plainText).toBe("");

    const same = reconcileDaySlip(day, states({ type: "task", id: "t1", state: "open", dueDay: DAY }), DAY);
    expect(same.changed).toBe(false);

    // Auf einen anderen Tag übernommen: bleibt als eigenständige Zeile stehen.
    const carried = reconcileDaySlip(day, states({ type: "task", id: "t1", state: "open", dueDay: "2026-12-05" }), "2026-12-02");
    expect(carried.changed).toBe(false);
    expect(carried.day.html).toContain("📋 Anrufen");
  });

  it("löst die Zeile vom nächsten Schritt, wenn der Vorgang einen anderen hat", () => {
    const day = dayWith({ type: "case", id: "c1", nextActionLabel: "Alter Schritt" }, "📁 Vorgang");

    const result = reconcileDaySlip(day, states({ type: "case", id: "c1", state: "open", nextActionLabel: "Neuer Schritt" }), DAY);

    expect(result.changes.relabeled).toEqual(["l1"]);
    expect(result.day.sources?.l1).toEqual({ type: "case", id: "c1" });
    expect(result.day.html).not.toContain("data-source-label");
    expect(result.day.html).toContain('data-source-id="c1"');

    // Schritt unverändert: nichts zu tun.
    const same = reconcileDaySlip(day, states({ type: "case", id: "c1", state: "open", nextActionLabel: "Alter Schritt" }), DAY);
    expect(same.changed).toBe(false);
  });

  it("lässt einen unveränderten Tag unangetastet", () => {
    const day = dayWith({ type: "decision", id: "d1" });
    const result = reconcileDaySlip(day, states({ type: "decision", id: "d1", state: "open" }), DAY);

    expect(result.changed).toBe(false);
    expect(result.day).toBe(day);
  });
});
