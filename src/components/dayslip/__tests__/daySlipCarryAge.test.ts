import { describe, expect, it } from "vitest";
import { carryLines, removeLineFromDay, restoreLineToDay } from "../daySlipState";
import { mergeDaySlipsWithBase } from "../daySlipMerge";
import { STALE_CARRY_THRESHOLD, carryAgesForDay, carriedTimes, isStaleCarry, staleCarryAgeLines, staleCarryLines } from "../daySlipCarryAge";
import { normalizeDaySlipDay } from "../daySlipDocument";
import { extractLinesFromHtml, toParagraphHtml, type DaySlipStore } from "../dayslipTypes";

const start = (): DaySlipStore => ({
  "2026-12-01": {
    html: toParagraphHtml({ id: "line-1", text: "Antwort an Frau Muster" }),
    plainText: "Antwort an Frau Muster",
    struckLineIds: [],
  },
});

/** Nimmt eine Zeile an drei aufeinanderfolgenden Tagen mit und liefert den letzten Tag. */
function carryThrice(): { store: DaySlipStore; dayKey: string; lineId: string } {
  let store = start();
  let sourceDayKey = "2026-12-01";
  let lineId = "line-1";
  for (const key of ["2026-12-02", "2026-12-03", "2026-12-04"]) {
    store = carryLines(store, key, [{ id: lineId, text: "Antwort an Frau Muster", sourceDayKey }]);
    lineId = extractLinesFromHtml(store[key].html)[0].id;
    sourceDayKey = key;
  }
  return { store, dayKey: "2026-12-04", lineId };
}

describe("Alte mitgenommene Punkte", () => {
  it("zählt jede Übernahme mit und markiert ab der dritten", () => {
    const { store, dayKey, lineId } = carryThrice();
    expect(carriedTimes(store["2026-12-02"], extractLinesFromHtml(store["2026-12-02"].html)[0].id)).toBe(1);
    expect(store[dayKey].carryCount?.[lineId]).toBe(STALE_CARRY_THRESHOLD);
    expect(isStaleCarry(store[dayKey], lineId)).toBe(true);

    const stale = staleCarryLines(store[dayKey]);
    expect(stale).toHaveLength(1);
    expect(stale[0]).toMatchObject({ id: lineId, text: "Antwort an Frau Muster", count: 3 });
  });

  it("fragt nur bei offenen Zeilen, das Zeichen bleibt auch nach dem Abhaken", () => {
    const { store, dayKey, lineId } = carryThrice();
    const done = { ...store[dayKey], struckLineIds: [lineId] };
    expect(staleCarryLines(done)).toEqual([]);
    expect(isStaleCarry(done, lineId)).toBe(true);
  });

  it("leitet das Alter beim Öffnen aus demselben Text der Vortage ab", () => {
    const text = "Antwort an Frau Muster";
    const store: DaySlipStore = {
      "2026-12-01": { html: toParagraphHtml({ id: "d1", text }), plainText: text },
      "2026-12-02": { html: toParagraphHtml({ id: "d2", text }), plainText: text },
      "2026-12-03": { html: toParagraphHtml({ id: "d3", text }), plainText: text },
      "2026-12-04": { html: toParagraphHtml({ id: "d4", text }), plainText: text },
    };
    const ages = carryAgesForDay(store, "2026-12-04");
    expect(ages.d4).toMatchObject({ count: 3, derived: true, sinceDayKey: "2026-12-01", evidence: "text" });
    expect(staleCarryAgeLines(store["2026-12-04"], ages)).toMatchObject([
      { id: "d4", text, count: 3, derived: true, sinceDayKey: "2026-12-01" },
    ]);
  });

  it("bestätigt die Ableitung über die carriedTo-Kette", () => {
    const text = "Antwort an Frau Muster";
    const store: DaySlipStore = {
      "2026-12-01": { html: toParagraphHtml({ id: "d1", text }), plainText: text, carriedTo: { d1: "2026-12-02" } },
      "2026-12-02": { html: toParagraphHtml({ id: "d2", text }), plainText: text, carriedTo: { d2: "2026-12-03" } },
      "2026-12-03": { html: toParagraphHtml({ id: "d3", text }), plainText: text },
      "2026-12-04": { html: toParagraphHtml({ id: "d4", text }), plainText: text },
    };
    const ages = carryAgesForDay(store, "2026-12-04");
    expect(ages.d4).toMatchObject({ count: 3, derived: true, sinceDayKey: "2026-12-01", evidence: "carriedTo" });
  });

  it("leitet die Herkunft auch bei geändertem Text über carriedTo ab", () => {
    const oldText = "Antwort an Frau Muster";
    const text = "Antwort an Frau Muster (aktualisiert)";
    const store: DaySlipStore = {
      "2026-12-01": { html: toParagraphHtml({ id: "d1", text: oldText }), plainText: oldText, carriedTo: { d1: "2026-12-02" } },
      "2026-12-02": { html: toParagraphHtml({ id: "d2", text }), plainText: text },
      "2026-12-03": { html: toParagraphHtml({ id: "d3", text }), plainText: text },
      "2026-12-04": { html: toParagraphHtml({ id: "d4", text }), plainText: text },
    };
    const ages = carryAgesForDay(store, "2026-12-04");
    expect(ages.d4).toMatchObject({ count: 3, derived: true, sinceDayKey: "2026-12-01", evidence: "carriedTo" });
  });

  it("behält das Alter bei Löschen mit Rückgängig", () => {
    const { store, dayKey, lineId } = carryThrice();
    const { day: without, removed } = removeLineFromDay(store[dayKey], lineId);
    expect(removed?.carryCount).toBe(3);
    const restored = removed ? restoreLineToDay(without, removed) : without;
    expect(restored.carryCount?.[lineId]).toBe(3);
  });

  it("verliert das Alter bei einer Zusammenführung nicht, auch wenn eine Seite es nicht kennt", () => {
    const { store, dayKey } = carryThrice();
    const sheet = store[dayKey];
    const merged = mergeDaySlipsWithBase(sheet, sheet, { ...sheet, carryCount: undefined }).day;
    expect(Object.values(merged.carryCount ?? {})).toContain(3);
  });

  it("verwirft Zähler für Zeilen, die es nicht mehr gibt", () => {
    const { store, dayKey } = carryThrice();
    const normalized = normalizeDaySlipDay({ ...store[dayKey], carryCount: { ...store[dayKey].carryCount, ghost: 9 } });
    expect(normalized?.carryCount?.ghost).toBeUndefined();
  });
});
