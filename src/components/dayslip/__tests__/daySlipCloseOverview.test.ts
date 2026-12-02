import { describe, expect, it } from "vitest";
import {
  buildDaySlipCloseOverview,
  classifyCloseLine,
  collectDueFollowUps,
  collectEarlierOpenPoints,
  groupCloseLines,
} from "../daySlipCloseOverview";
import { emptyDay } from "../daySlipState";
import type { DaySlipDayData, DaySlipStore, ResolvedItem } from "../dayslipTypes";

const today = "2026-12-02";
const users = [
  { id: "me", name: "Ich" },
  { id: "u2", name: "Berta Beispiel" },
];
const day = (lines: { id: string; text: string }[], extra: Partial<DaySlipDayData> = {}): DaySlipDayData => ({
  ...emptyDay(),
  html: lines.map(line => `<p data-line-id="${line.id}">${line.text}</p>`).join(""),
  plainText: lines.map(line => line.text).join("\n"),
  ...extra,
});
const entry = (id: string, text: string) => ({ id, text });

describe("Tagesabschluss-Übersicht", () => {
  it("ordnet Fristen vor Zusagen vor Aufgaben vor Unzugeordnetem zu", () => {
    const deadline = classifyCloseLine({ text: "Frist Akte", todayKey: today, source: { type: "case", id: "c1", reminderDay: today }, users, userId: "me" });
    const dueToday = classifyCloseLine({ text: "+ Rückruf >2.12.", todayKey: today, users, userId: "me" });
    const promise = classifyCloseLine({ text: "+ Rückruf @Berta", todayKey: today, users, userId: "me" });
    const task = classifyCloseLine({ text: "Aufgabe", todayKey: today, source: { type: "task", id: "t1", completeTask: true }, users, userId: "me" });
    const plain = classifyCloseLine({ text: "Irgendwas", todayKey: today, users, userId: "me" });
    expect(deadline.section).toBe("deadlines");
    expect(dueToday.section).toBe("deadlines");
    expect(promise).toMatchObject({ section: "promises", assignee: "Berta Beispiel" });
    expect(task.section).toBe("tasks");
    expect(plain.section).toBe("unassigned");
  });

  it("führt eigene Zuweisungen nicht als Zusage und bereits Entschiedenes getrennt", () => {
    const resolutions: ResolvedItem[] = [
      { lineId: "n", text: "Notiz", target: "note" },
      { lineId: "s", text: "Später", target: "snoozed", snoozeUntil: "2026-12-09" },
      { lineId: "a", text: "Alt", target: "archived" },
    ];
    const grouped = groupCloseLines([entry("n", "Notiz"), entry("s", "Später"), entry("a", "Alt"), entry("o", "Offen")], {
      todayKey: today,
      resolutions,
      users,
      userId: "me",
    });
    expect(grouped.assigned.map(line => line.id)).toEqual(["n"]);
    expect(grouped.followUps.map(line => line.id)).toEqual(["s"]);
    expect(grouped.archived.map(line => line.id)).toEqual(["a"]);
    expect(grouped.unassigned.map(line => line.id)).toEqual(["o"]);
    expect(classifyCloseLine({ text: "+ Rückruf @Berta", todayKey: today, users, userId: "u2" }).section).toBe("unassigned");
  });

  it("findet fällige Wiedervorlagen aus Vortagen, aber keine künftigen oder übernommenen", () => {
    const store: DaySlipStore = {
      "2026-11-28": day([entry("a", "Fällig")], { resolved: [{ lineId: "a", text: "Fällig", target: "snoozed", snoozeUntil: "2026-11-30" }] }),
      "2026-11-29": day([entry("b", "Künftig")], { resolved: [{ lineId: "b", text: "Künftig", target: "snoozed", snoozeUntil: "2026-12-10" }] }),
      "2026-11-30": day([entry("c", "Übernommen")], { resolved: [{ lineId: "c", text: "Übernommen", target: "snoozed" }], carriedTo: { c: today } }),
      "2026-12-01": day([entry("d", "Ohne Datum")], { resolved: [{ lineId: "d", text: "Ohne Datum", target: "snoozed" }] }),
    };
    expect(collectDueFollowUps(store, today).map(item => item.id).sort()).toEqual(["a", "d"]);
  });

  it("sammelt offene Vortagspunkte ohne abgehakte, zugeordnete oder übernommene Zeilen", () => {
    const store: DaySlipStore = {
      "2026-11-30": day([entry("a", "Offen"), entry("b", "Abgehakt"), entry("c", "Zugeordnet"), entry("d", "Übernommen")], {
        struckLineIds: ["b"],
        resolved: [{ lineId: "c", text: "Zugeordnet", target: "note" }],
        carriedTo: { d: today },
      }),
      // Auch ein fälschlich abgeschlossener Tag darf einen offenen Punkt nicht verbergen.
      "2026-12-01": day([entry("e", "Trotz Abschluss offen")], { completedAt: "2026-12-01T18:00:00.000Z" }),
    };
    expect(collectEarlierOpenPoints(store, today)).toMatchObject([
      { id: "e", dayKey: "2026-12-01" },
      { id: "a", dayKey: "2026-11-30" },
    ]);
  });

  it("verlangt eine Bestätigung, solange Vortagspunkte offen sind", () => {
    const store: DaySlipStore = {
      "2026-12-01": day([entry("a", "Offen")]),
    };
    const overview = buildDaySlipCloseOverview({
      store,
      todayKey: today,
      entries: [entry("x", "Heute offen")],
      resolutions: [],
      users,
      userId: "me",
    });
    expect(overview.openToday).toBe(1);
    expect(overview.requiresAcknowledgement).toBe(true);
    expect(overview.earlierOpen).toHaveLength(1);
    const clean = buildDaySlipCloseOverview({ store: { [today]: day([]) }, todayKey: today, entries: [], resolutions: [], users, userId: "me" });
    expect(clean.requiresAcknowledgement).toBe(false);
    expect(clean.openToday).toBe(0);
  });
});
