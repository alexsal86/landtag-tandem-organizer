import { describe, expect, it } from "vitest";
import { emptyDay, carryLines, moveLineToDay } from "../daySlipState";
import { applyLocalUndo, localUndoBetween } from "../daySlipLocalUndo";
import { toDayKey, toParagraphHtml, type DaySlipDayData, type DaySlipStore } from "../dayslipTypes";

const today = toDayKey(new Date());
const yesterday = "2026-01-05";
const day = (lines: Array<{ id: string; text: string }>): DaySlipDayData => ({
  ...emptyDay(),
  html: lines.map(line => toParagraphHtml(line)).join(""),
  plainText: lines.map(line => line.text).join("\n"),
});

describe("Begrenztes lokales Rückgängig", () => {
  it("entfernt eine unveränderte automatisch übernommene Zeile", () => {
    const before: DaySlipStore = { [today]: emptyDay() };
    const after: DaySlipStore = { [today]: day([{ id: "carried", text: "Alter Punkt" }]) };

    const undo = localUndoBetween(before, after);
    expect(undo?.insertions).toEqual([{ dayKey: today, lineId: "carried", text: "Alter Punkt", source: undefined }]);
    expect(applyLocalUndo(after, undo!)![today].html).toBe("");
  });

  it("lässt eine inzwischen bearbeitete oder abgehakte Zeile stehen", () => {
    const before: DaySlipStore = { [today]: emptyDay() };
    const after: DaySlipStore = { [today]: day([{ id: "carried", text: "Alter Punkt" }]) };
    const undo = localUndoBetween(before, after)!;

    const edited: DaySlipStore = { [today]: day([{ id: "carried", text: "Alter Punkt geändert" }]) };
    expect(applyLocalUndo(edited, undo)).toBeNull();

    const checked: DaySlipStore = { [today]: { ...after[today], struckLineIds: ["carried"] } };
    expect(applyLocalUndo(checked, undo)).toBeNull();

    const typedDone: DaySlipStore = {
      [today]: {
        ...after[today],
        html: `<p data-line-id="carried" data-done="true">Alter Punkt</p>`,
        struckLineIds: [],
      },
    };
    expect(applyLocalUndo(typedDone, undo)).toBeNull();
  });

  it("nimmt eine Übernahme samt Vermerk zurück, nicht aber eine weitergezogene Zeile", () => {
    const before: DaySlipStore = {
      [yesterday]: day([{ id: "old", text: "Alter Punkt" }]),
      [today]: emptyDay(),
    };
    const after = carryLines(before, today, [{ id: "old", text: "Alter Punkt", sourceDayKey: yesterday }]);
    const undo = localUndoBetween(before, after);
    expect(undo?.insertions[0]).toMatchObject({ dayKey: today, text: "Alter Punkt" });
    expect(undo?.carries).toContainEqual({ dayKey: yesterday, lineId: "old", targetDayKey: today });
    const restored = applyLocalUndo(after, undo!)!;
    expect(restored[today].html).toBe("");
    expect(restored[yesterday].carriedTo).toBeUndefined();

    const movedAgain = {
      ...after,
      [yesterday]: { ...after[yesterday], carriedTo: { old: "2026-01-09" } },
    };
    expect(applyLocalUndo(movedAgain, undo!)).toBeNull();
  });

  it("nimmt eine unveränderte Verschiebung zurück", () => {
    const target = "2026-12-20";
    const before: DaySlipStore = {
      [today]: day([{ id: "move", text: "Bericht" }]),
    };
    const after = moveLineToDay(before, today, "move", "Bericht", undefined, target);
    const undo = localUndoBetween(before, after);
    const restored = applyLocalUndo(after, undo!)!;
    expect(restored[today]).toMatchObject({ html: toParagraphHtml({ id: "move", text: "Bericht" }) });
    expect(restored[today].carriedTo).toBeUndefined();
    expect(restored[target].html).toBe("");
  });
});
